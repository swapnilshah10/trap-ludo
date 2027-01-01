//! The daily board.

use super::*;

const SECRET: &[u8] = b"a secret for tests only";

/// Plays a run with a simple plan: leave the yard and gain the most. Returns the number of rolls.
fn run(daily: &Daily) -> u32 {
    let mut g = daily.game();
    loop {
        let n = g.rolls_total();
        assert!(n < 1000, "board {} does not end", daily.number());
        let mut events = g.roll(0, daily.die(n)).unwrap();
        assert_eq!(g.rolls_total(), n + 1);
        assert_eq!(g.view(None).rolls_total, n + 1);
        if g.phase() == Phase::Moving {
            let v = g.view(Some(0));
            let gain = |m: &Move| {
                let from = v.seats[0].tokens[usize::from(m.token)];
                if from == YARD {
                    return 9;
                }
                let to = from + v.die.unwrap() as Progress;
                v.layout.slide(0, to).map_or(to, |s| s.1) - from
            };
            let best = *v.legal.iter().max_by_key(|m| gain(m)).unwrap();
            events.extend(g.play(0, best).unwrap());
        }
        assert!(!events.iter().any(|e| matches!(e, Event::Bonus { .. })));
        if g.phase() == Phase::Over {
            let won = Event::Won {
                seat: 0,
                seats: vec![0],
            };
            assert_eq!(events.last(), Some(&won));
            return n + 1;
        }
        assert_eq!(events.last(), Some(&Event::Turn { seat: 0 }));
    }
}

#[test]
fn a_board_is_the_same_every_time_and_differs_by_day_and_secret() {
    let a = Daily::new(3, SECRET);
    let b = Daily::new(3, SECRET);
    assert_eq!(a.game(), b.game());
    let dice = |d: &Daily| (0..50).map(|n| d.die(n)).collect::<Vec<_>>();
    assert_eq!(dice(&a), dice(&b));
    assert_ne!(dice(&a), dice(&Daily::new(9, SECRET)));
    assert_ne!(dice(&a), dice(&Daily::new(3, b"another secret for tests")));
    // The order of the calls does not matter.
    assert_eq!(b.die(7), dice(&a)[7]);
    assert!(!format!("{a:?}").contains("secret"));
}

/// These values may never change: see the note at the top of daily.rs.
#[test]
fn boards_are_pinned() {
    let d = Daily::new(1, SECRET);
    let dice: Vec<_> = (0..8).map(|n| d.die(n)).collect();
    let traps: Vec<_> = d.game().traps.iter().map(|t| t.cell).collect();
    assert_eq!((dice, traps), (PINNED_DICE.to_vec(), PINNED_TRAPS.to_vec()));
}

#[test]
fn a_run_starts_with_two_hidden_traps_of_milo() {
    for number in 1..200 {
        let g = Daily::new(number, SECRET).game();
        assert_eq!(g.traps.len(), 2);
        assert_ne!(g.traps[0].cell, g.traps[1].cell);
        let l = &g.layout;
        assert!(
            g.traps
                .iter()
                .all(|t| t.owner == MILO && l.placeable.contains(&t.cell))
        );
        let v = g.view(Some(0));
        assert_eq!((v.phase, v.turn), (Phase::Rolling, 0));
        assert_eq!(v.seats.len(), 1);
        assert_eq!(v.seats[0].tokens, [0, YARD]);
        assert_eq!(v.options, Options::default());
    }
}

#[test]
fn dice_are_spread_evenly() {
    let mut faces = [0u32; 6];
    for number in 1..=3000 {
        let daily = Daily::new(number, SECRET);
        for n in 0..2 {
            faces[usize::from(daily.die(n)) - 1] += 1;
        }
    }
    // 1000 expected in each.
    assert!(faces.iter().all(|n| (850..1150).contains(n)), "{faces:?}");
}

#[test]
fn a_sprung_trap_leaves_the_other_one() {
    let mut g = Daily::new(6, SECRET).game();
    g.traps.clear();
    set_trap(&mut g, MILO, 5, TrapKind::Home);
    set_trap(&mut g, MILO, 9, TrapKind::Home);
    set_tokens(&mut g, 0, [3, 6]);
    let events = turn(&mut g, 2, mv(0));
    assert_eq!(
        events[1..],
        [
            Event::Trapped {
                seat: 0,
                token: 0,
                cell: 5,
                owner: MILO,
                kind: TrapKind::Home
            },
            Event::Turn { seat: 0 }
        ]
    );
    assert_eq!(g.traps.len(), 1);
}

#[test]
fn day_numbers_change_at_midnight_in_india() {
    let day_one = 1_798_655_400; // 2026-12-30T18:30:00Z
    assert_eq!(daily_number(0), 0);
    assert_eq!(daily_number(day_one - 1), 0);
    assert_eq!(daily_number(day_one), 1);
    assert_eq!(daily_number(day_one + 86_399), 1);
    assert_eq!(daily_number(day_one + 86_400), 2);
    for n in [1, 2, 400] {
        assert_eq!(daily_number(daily_starts_at(n)), n);
        assert_eq!(daily_number(daily_starts_at(n) - 1), n - 1);
    }
}

#[test]
fn every_daily_layout_is_a_fair_board() {
    let all: Vec<_> = (0..6).map(Layout::daily).collect();
    assert_eq!(all[0], Layout::standard());
    for (i, l) in all.iter().enumerate() {
        assert!(!all[..i].contains(l));
        assert_eq!((l.ladders.len(), l.snakes.len()), (4, 4));
        assert_eq!((l.placeable.len(), l.safe.len()), (16, 8));
        assert!(l.placeable.windows(2).all(|w| w[0] < w[1]));
        let slides = || l.ladders.iter().chain(&l.snakes);
        let is_start = |c| slides().any(|s| s.0 == c);
        assert!(l.placeable.iter().all(|&c| !l.is_safe(c) && !is_start(c)));
        for &(from, to) in slides() {
            assert_eq!(from / SIDE_LEN, to / SIDE_LEN);
            assert!(!l.is_safe(from) && !l.is_safe(to) && !is_start(to));
        }
        assert!(l.ladders.iter().all(|(a, b)| a < b));
        assert!(l.snakes.iter().all(|(a, b)| a > b));
    }
}

#[test]
fn daily_runs_end_after_a_reasonable_number_of_rolls() {
    for layout in 0..6 {
        let mut rolls: Vec<u32> = (1..=400)
            .map(|i| run(&Daily::new(layout + 6 * i, SECRET)))
            .collect();
        rolls.sort_unstable();
        let (low, median, high) = (rolls[0], rolls[200], rolls[399]);
        println!("layout {layout}: {low} to {high} rolls, median {median}");
        assert!((25..=65).contains(&median), "layout {layout}: {median}");
        assert!(high < 200, "layout {layout}: {high}");
    }
}

const PINNED_DICE: [u8; 8] = [5, 2, 5, 3, 3, 3, 1, 5];
const PINNED_TRAPS: [Cell; 2] = [40, 33];
