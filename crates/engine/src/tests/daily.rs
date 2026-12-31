//! The daily board.

use super::*;

const SECRET: &[u8] = b"a secret for tests only";

/// Plays a run with a simple plan: leave the yard, gain the most, and rather
/// not step on a flag. Returns the number of rolls.
fn run(daily: &Daily) -> u32 {
    let mut g = daily.game();
    loop {
        let n = g.rolls_total();
        assert!(n < 1000, "board {} does not end", daily.number());
        let mut events = g.roll(0, daily.dice(n)).unwrap();
        assert_eq!(g.rolls_total(), n + 1);
        assert_eq!(g.view(None).rolls_total, n + 1);
        if g.phase() == Phase::Moving {
            let v = g.view(Some(0));
            let gain = |m: &Move| {
                let from = v.seats[0].tokens[usize::from(m.token)];
                if from == YARD {
                    return 9;
                }
                let to = from + v.dice.unwrap()[usize::from(m.die)] as Progress;
                let to = v.layout.slide(0, to).map_or(to, |s| s.1);
                let flag = cell_of(0, to).is_some_and(|c| v.markers.iter().any(|m| m.cell == c));
                to - from - if flag { 5 } else { 0 }
            };
            let best = *v.legal.iter().max_by_key(|m| gain(m)).unwrap();
            events.extend(g.play(0, best).unwrap());
        }
        assert!(!events.iter().any(|e| matches!(e, Event::Bonus { .. })));
        for viewer in [None, Some(0), Some(MILO)] {
            let v = g.view(viewer);
            let hidden = |m: &MarkerView| m.real.is_none() && m.kind.is_none();
            assert!(v.markers.iter().all(hidden));
        }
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
    let dice = |d: &Daily| (0..50).map(|n| d.dice(n)).collect::<Vec<_>>();
    assert_eq!(dice(&a), dice(&b));
    assert_ne!(dice(&a), dice(&Daily::new(9, SECRET)));
    assert_ne!(dice(&a), dice(&Daily::new(3, b"another secret for tests")));
    // The order of the calls does not matter.
    assert_eq!(b.dice(7), dice(&a)[7]);
    assert!(!format!("{a:?}").contains("secret"));
}

/// These values may never change: see the note at the top of daily.rs.
#[test]
fn boards_are_pinned() {
    let d = Daily::new(1, SECRET);
    let dice: Vec<_> = (0..8).map(|n| d.dice(n)).collect();
    let flags: Vec<_> = d.game().markers.iter().map(|m| (m.cell, m.real)).collect();
    assert_eq!(dice, PINNED_DICE);
    assert_eq!(flags, PINNED_FLAGS);
}

#[test]
fn a_run_starts_with_six_flags_of_milo() {
    for number in 1..200 {
        let g = Daily::new(number, SECRET).game();
        assert_eq!(g.markers.iter().filter(|m| m.real).count(), 2);
        let v = g.view(Some(0));
        assert_eq!((v.phase, v.turn), (Phase::Rolling, 0));
        assert_eq!(v.seats.len(), 1);
        assert_eq!(v.seats[0].tokens, [0, YARD]);
        assert_eq!(v.options, Options::default());
        let ids: Vec<_> = v.markers.iter().map(|m| m.id).collect();
        assert_eq!(ids, [6, 7, 8, 9, 10, 11]);
        assert!(v.markers.windows(2).all(|w| w[0].cell < w[1].cell));
        for m in &v.markers {
            assert!(m.owner == MILO && v.layout.placeable.contains(&m.cell));
        }
    }
}

#[test]
fn real_flags_and_dice_are_spread_evenly() {
    let mut real_at = [0; 6];
    let mut faces = [0; 6];
    for number in 1..=3000 {
        let daily = Daily::new(number, SECRET);
        for (i, m) in daily.game().markers.iter().enumerate() {
            real_at[i] += u32::from(m.real);
        }
        for d in daily.dice(number % 40) {
            faces[usize::from(d) - 1] += 1;
        }
    }
    // 1000 expected in each.
    for n in real_at.into_iter().chain(faces) {
        assert!((850..1150).contains(&n), "{real_at:?} {faces:?}");
    }
}

#[test]
fn a_sprung_flag_removes_only_the_flags_on_its_cell() {
    let mut g = Daily::new(6, SECRET).game();
    g.markers.clear();
    let flags = [(5, true), (7, false), (9, true), (18, false)];
    set_markers(&mut g, MILO, &flags);
    set_tokens(&mut g, 0, [3, 6]);
    let events = turn(&mut g, [2, 1], mv(0, 0));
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
            Event::MarkersRemoved { ids: vec![6] },
            Event::Turn { seat: 0 }
        ]
    );
    let events = turn(&mut g, [2, 1], mv(1, 1));
    assert_eq!(events[2], Event::MarkersRemoved { ids: vec![7] });
    assert_eq!(g.markers.len(), 2);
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
        assert!((15..=45).contains(&median), "layout {layout}: {median}");
        assert!(high < 120, "layout {layout}: {high}");
    }
}

const PINNED_DICE: [[u8; 2]; 8] = [
    [1, 1],
    [3, 1],
    [6, 5],
    [6, 4],
    [3, 6],
    [3, 5],
    [5, 4],
    [6, 6],
];
const PINNED_FLAGS: [(Cell, bool); 6] = [
    (14, false),
    (18, false),
    (27, true),
    (31, false),
    (44, false),
    (50, true),
];
