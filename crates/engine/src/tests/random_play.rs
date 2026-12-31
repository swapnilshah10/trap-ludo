//! Random games, with every invariant checked after every step.

use super::*;
use rand::prelude::*;

const GAMES: u64 = 3000;
/// Far above any real game. Reaching it means that a game does not end.
const MAX_STEPS: usize = 20_000;

fn random_cells(rng: &mut StdRng, layout: &Layout) -> [Cell; 3] {
    let picked: Vec<Cell> = layout.placeable.choose_multiple(rng, 3).copied().collect();
    picked.try_into().unwrap()
}

fn check_board(g: &Game) {
    let l = &g.layout;
    for p in &g.players {
        for &t in &p.tokens {
            assert!((YARD..=HOME).contains(&t));
            let Some(cell) = cell_of(p.seat, t) else {
                continue;
            };
            assert!(l.slide_from(cell).is_none(), "resting on a slide start");
            for q in g.players.iter().filter(|q| q.seat != p.seat) {
                let shares = q.tokens.iter().any(|&u| cell_of(q.seat, u) == Some(cell));
                assert!(!shares || l.is_safe(cell), "two seats on an unsafe cell");
            }
            let on_marker = g
                .markers
                .iter()
                .any(|m| m.owner != p.seat && m.cell == cell);
            assert!(!on_marker, "resting on an opponent marker");
        }
        // A real trap that has gone takes the owner's fakes with it.
        let own: Vec<_> = g.markers.iter().filter(|m| m.owner == p.seat).collect();
        assert!(own.len() <= 3);
        assert_eq!(
            own.iter().filter(|m| m.real).count(),
            usize::from(!own.is_empty() && p.placed)
        );
    }
    assert!(g.markers.iter().all(|m| l.placeable.contains(&m.cell)));
    assert!(g.markers.windows(2).all(|w| w[0].id < w[1].id));
    assert!(g.rolls_used <= MAX_ROLLS_PER_TURN);
}

fn check_views(g: &Game) {
    let placing = g.phase == Phase::Placing;
    for viewer in [None, Some(0), Some(1), Some(2), Some(3)] {
        let v = g.view(viewer);
        for m in &v.markers {
            let own = viewer == Some(m.owner);
            assert_eq!(m.real.is_some(), own);
            assert!(own || !placing);
        }
        if !placing {
            assert_eq!(v.markers.len(), g.markers.len());
        }
        assert_eq!(v.dice.is_some(), g.phase == Phase::Moving);
        assert_eq!(v.legal.is_empty(), g.phase != Phase::Moving);
        assert_eq!(v.ranking.is_empty(), g.phase != Phase::Over);
    }
}

/// Tries every token and die, legal or not, and wrong seats and phases.
fn check_moves(g: &Game) {
    let legal = g.legal_moves();
    for token in 0..3 {
        for die in 0..3 {
            let m = mv(token, die);
            let mut copy = g.clone();
            let result = copy.play(g.turn, m);
            assert_eq!(result.is_ok(), legal.contains(&m));
            if result.is_err() {
                assert_eq!(copy, *g);
            }
        }
    }
    let mut copy = g.clone();
    for seat in (0..5).filter(|&s| s != g.turn) {
        assert!(
            copy.play(seat, legal.first().copied().unwrap_or(mv(0, 0)))
                .is_err()
        );
        assert!(copy.roll(seat, [1, 2]).is_err());
    }
    if g.phase != Phase::Rolling {
        assert!(copy.roll(g.turn, [1, 2]).is_err());
    }
    assert!(copy.roll(g.turn, [0, 7]).is_err());
    assert_eq!(copy, *g);
}

/// Checks which seat acts next against what the events say.
fn check_events(before: &Game, after: &Game, events: &[Event]) {
    let count = |f: fn(&Event) -> bool| events.iter().filter(|e| f(e)).count();
    let turns = count(|e| matches!(e, Event::Turn { .. }));
    let bonuses = count(|e| matches!(e, Event::Bonus { .. }));
    let wins = count(|e| matches!(e, Event::Won { .. }));
    let ends = usize::from(after.phase != Phase::Moving);
    assert_eq!(turns + bonuses + wins, ends);
    if turns == 1 {
        assert_ne!(after.turn, before.turn);
        assert_eq!(after.rolls_used, 0);
    } else {
        assert_eq!(after.turn, before.turn);
    }
    let removed: usize = events
        .iter()
        .map(|e| match e {
            Event::MarkersRemoved { ids } => ids.len(),
            _ => 0,
        })
        .sum();
    assert_eq!(before.markers.len() - after.markers.len(), removed);
}

fn play_game(players: u8, seed: u64) {
    let mut rng = StdRng::seed_from_u64(seed);
    let seats = seats_for(players);
    let first = *seats.choose(&mut rng).unwrap();
    let mut g = Game::new(seats, first, Layout::standard());

    // The twin differs only in which marker of `secret` is real. Everyone else
    // must see the same views and events until a marker of `secret` is sprung.
    let secret = *seats.choose(&mut rng).unwrap();
    let mut twin = Some(g.clone());
    let mut order = seats.to_vec();
    order.shuffle(&mut rng);
    for seat in order {
        let cells = random_cells(&mut rng, &g.layout);
        let real = rng.random_range(0..3);
        let events = g.place(seat, cells, real).unwrap();
        if let Some(t) = &mut twin {
            let other = if seat == secret { (real + 1) % 3 } else { real };
            assert_eq!(t.place(seat, cells, other).unwrap(), events);
        }
        check_views(&g);
        check_board(&g);
    }

    for _ in 0..MAX_STEPS {
        let seat = g.turn();
        let before = g.clone();
        let (events, twin_events) = match g.phase() {
            Phase::Rolling => {
                let dice = [rng.random_range(1..=6), rng.random_range(1..=6)];
                let events = g.roll(seat, dice).unwrap();
                (events, twin.as_mut().map(|t| t.roll(seat, dice).unwrap()))
            }
            Phase::Moving => {
                let m = *g.legal_moves().choose(&mut rng).unwrap();
                let events = g.play(seat, m).unwrap();
                (events, twin.as_mut().map(|t| t.play(seat, m).unwrap()))
            }
            Phase::Over => {
                let winner = g.players.iter().find(|p| p.tokens == [HOME; 2]).unwrap();
                assert_eq!(g.ranking[0], winner.seat);
                assert_eq!(g.ranking.len(), seats.len());
                return;
            }
            Phase::Placing => unreachable!(),
        };
        check_board(&g);
        check_views(&g);
        check_moves(&g);
        check_events(&before, &g, &events);

        let sprung = events.iter().any(|e| {
            matches!(e, Event::Bluffed { owner, .. } | Event::Trapped { owner, .. } if *owner == secret)
        });
        if sprung {
            twin = None;
        }
        if let Some(t) = &twin {
            assert_eq!(twin_events.unwrap(), events);
            assert_eq!(t.view(None), g.view(None));
            for &viewer in seats.iter().filter(|&&s| s != secret) {
                assert_eq!(t.view(Some(viewer)), g.view(Some(viewer)));
            }
        }
    }
    panic!("game with seed {seed} did not end");
}

#[test]
fn random_games_for_two() {
    (0..GAMES).for_each(|seed| play_game(2, seed));
}

#[test]
fn random_games_for_three() {
    (0..GAMES).for_each(|seed| play_game(3, seed));
}

#[test]
fn random_games_for_four() {
    (0..GAMES).for_each(|seed| play_game(4, seed));
}
