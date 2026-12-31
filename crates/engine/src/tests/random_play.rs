//! Random games of every combination of options, with every invariant checked
//! after every step.

use super::*;
use rand::prelude::*;

/// Far above any real game. Reaching it means that a game does not end.
const MAX_STEPS: usize = 20_000;
const KINDS: [TrapKind; 4] = [
    TrapKind::Home,
    TrapKind::Freeze,
    TrapKind::Swap,
    TrapKind::Steal,
];

fn mates(o: Options, a: Seat, b: Seat) -> bool {
    a == b || (o.teams && a % 2 == b % 2)
}

fn random_cells(rng: &mut StdRng, layout: &Layout) -> [Cell; 3] {
    let picked: Vec<Cell> = layout.placeable.choose_multiple(rng, 3).copied().collect();
    picked.try_into().unwrap()
}

fn check_board(g: &Game) {
    let l = &g.layout;
    // A freeze, swap or steal can leave rivals or markers under a token.
    let strict = g.options.traps == Traps::Classic;
    let rivals = |a, b| !mates(g.options, a, b);
    let over = g.phase == Phase::Over;
    for p in &g.players {
        for &t in &p.tokens {
            assert!((YARD..=HOME).contains(&t));
            let Some(cell) = cell_of(p.seat, t) else {
                continue;
            };
            assert!(l.slide_from(cell).is_none(), "resting on a slide start");
            for q in g.players.iter().filter(|q| rivals(q.seat, p.seat)) {
                let shares = q.tokens.iter().any(|&u| cell_of(q.seat, u) == Some(cell));
                assert!(
                    !strict || !shares || l.is_safe(cell),
                    "two seats on an unsafe cell"
                );
            }
            let on_marker = g
                .markers
                .iter()
                .any(|m| rivals(m.owner, p.seat) && m.cell == cell);
            assert!(!strict || !on_marker, "resting on an opponent marker");
        }
        // A real trap that has gone takes the owner's fakes with it.
        let own: Vec<_> = g.markers.iter().filter(|m| m.owner == p.seat).collect();
        assert!(own.len() <= 3);
        assert_eq!(
            own.iter().filter(|m| m.real).count(),
            usize::from(!own.is_empty() && p.placed)
        );
        if p.frozen {
            assert!(!strict);
            assert!(over || p.seat != g.turn, "a frozen seat to move");
        }
    }
    assert!(g.markers.iter().all(|m| l.placeable.contains(&m.cell)));
    assert!(g.markers.windows(2).all(|w| w[0].id < w[1].id));
    assert!(g.rolls_used <= MAX_ROLLS_PER_TURN);
    assert!(
        over || tokens(g, g.turn) != [HOME; 2],
        "a finished seat to move"
    );
}

fn check_views(g: &Game) {
    let placing = g.phase == Phase::Placing;
    for viewer in [None, Some(0), Some(1), Some(2), Some(3)] {
        let v = g.view(viewer);
        for m in &v.markers {
            let may_know = viewer.is_some_and(|v| mates(g.options, v, m.owner));
            assert!(may_know || !placing);
            let truth = g.markers.iter().find(|t| t.id == m.id).unwrap();
            assert_eq!(m.real, may_know.then_some(truth.real));
            assert_eq!(m.kind, (may_know && truth.real).then_some(truth.kind));
        }
        if !placing {
            assert_eq!(v.markers.len(), g.markers.len());
        }
        let over = g.phase == Phase::Over;
        assert_eq!(v.dice.is_some(), g.phase == Phase::Moving);
        assert_eq!(v.legal.is_empty(), g.phase != Phase::Moving);
        assert_eq!(v.ranking.is_empty(), !over);
        assert_eq!(v.winners.is_empty(), !over);
        assert_eq!(v.options, g.options);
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

/// Follows the game through its events alone.
struct Replay {
    tokens: [[Progress; 2]; 4],
    /// Turns that each seat had or missed, without the stolen ones.
    turns: [u32; 4],
    stolen: bool,
}

impl Replay {
    fn set(&mut self, seat: Seat, token: u8, from: Option<Progress>, to: Progress) {
        let t = &mut self.tokens[usize::from(seat)][usize::from(token)];
        assert!(from.is_none_or(|f| f == *t), "an event starts elsewhere");
        *t = to;
    }

    fn apply(&mut self, events: &[Event]) {
        for e in events {
            match *e {
                Event::Moved {
                    seat,
                    token,
                    from,
                    to,
                    ..
                }
                | Event::Slid {
                    seat,
                    token,
                    from,
                    to,
                    ..
                } => self.set(seat, token, Some(from), to),
                Event::Trapped {
                    seat,
                    token,
                    kind: TrapKind::Home,
                    ..
                }
                | Event::Captured { seat, token, .. } => self.set(seat, token, None, YARD),
                Event::Swapped {
                    seat,
                    token,
                    from,
                    to,
                    owner,
                    owner_token,
                    owner_from,
                    owner_to,
                } => {
                    assert!(to < from && owner_to > owner_from);
                    assert_eq!(cell_of(seat, from), cell_of(owner, owner_to));
                    assert_eq!(cell_of(seat, to), cell_of(owner, owner_from));
                    self.set(seat, token, Some(from), to);
                    self.set(owner, owner_token, Some(owner_from), owner_to);
                }
                Event::Stolen { .. } => self.stolen = true,
                Event::Turn { seat } | Event::Skipped { seat }
                    if !std::mem::take(&mut self.stolen) =>
                {
                    self.turns[usize::from(seat)] += 1;
                }
                _ => {}
            }
        }
    }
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
        assert_eq!(events.last(), Some(&Event::Turn { seat: after.turn }));
        assert_eq!(after.rolls_used, 0);
        if before.options.traps == Traps::Classic {
            assert_ne!(after.turn, before.turn);
        }
    } else {
        assert_eq!(after.turn, before.turn);
    }
    let kinds: Vec<_> = events
        .iter()
        .filter_map(|e| match e {
            Event::Trapped { kind, .. } => Some(*kind),
            _ => None,
        })
        .collect();
    assert!(kinds.windows(2).all(|w| w[0] == w[1]));
    let kind = kinds.first().copied();
    let swaps = count(|e| matches!(e, Event::Swapped { .. }));
    let steals = count(|e| matches!(e, Event::Stolen { .. }));
    assert_eq!(swaps, usize::from(kind == Some(TrapKind::Swap)));
    assert_eq!(steals, usize::from(kind == Some(TrapKind::Steal)));
    if kind.is_some() {
        assert_eq!(count(|e| matches!(e, Event::Captured { .. })), 0);
        assert!(kind == Some(TrapKind::Home) || bonuses == 0);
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

fn check_end(g: &Game, replay: &Replay) {
    let v = g.view(None);
    let o = g.options;
    assert_eq!(v.ranking.len(), g.players.len());
    assert_eq!(v.winners[..], v.ranking[..v.winners.len()]);
    assert_eq!(v.winners.len(), if o.teams { 2 } else { 1 });
    assert!(v.winners.iter().all(|&w| mates(o, w, v.winners[0])));
    let side = |seat: Seat| -> Vec<Progress> {
        let players = g.players.iter().filter(|p| mates(o, p.seat, seat));
        players.flat_map(|p| p.tokens).collect()
    };
    let best = side(v.winners[0]);
    let needed = if o.teams { 3 } else { 2 };
    if best.iter().filter(|&&t| t == HOME).count() >= needed {
        return;
    }
    // Only the clock can end a game earlier. Then everyone had equal turns,
    // except those who had finished.
    assert!(g.last_round);
    let sum = |side: &[Progress]| side.iter().map(|&t| i32::from(t)).sum::<i32>();
    let most = replay.turns.iter().max().unwrap();
    for p in &g.players {
        assert!(sum(&side(p.seat)) <= sum(&best));
        if p.tokens != [HOME; 2] {
            assert_eq!(&replay.turns[usize::from(p.seat)], most);
        }
    }
}

fn play_game(players: u8, options: Options, seed: u64) -> Vec<Event> {
    let mut rng = StdRng::seed_from_u64(seed);
    let seats = seats_for(players);
    let first = *seats.choose(&mut rng).unwrap();
    let layout = Layout::daily(rng.random_range(0..6));
    let mut g = Game::with_options(seats, first, layout.clone(), options).unwrap();
    if options == Options::default() {
        assert_eq!(g, Game::new(seats, first, layout));
    }
    let time_up_at = rng.random_range(0..150);
    let mut all = Vec::new();
    let mut replay = Replay {
        tokens: [[0, YARD]; 4],
        turns: [0; 4],
        stolen: false,
    };

    // The twin differs only in the real marker of `secret` and its kind.
    // Everyone else must see the same views and events until it is sprung.
    let secret = *seats.choose(&mut rng).unwrap();
    let mut twin = Some(g.clone());
    let mut order = seats.to_vec();
    order.shuffle(&mut rng);
    for seat in order {
        let cells = random_cells(&mut rng, &g.layout);
        let real = rng.random_range(0..3);
        let pick = rng.random_range(0..4);
        let kind = |i: usize| match options.traps {
            Traps::Classic => TrapKind::Home,
            Traps::Mixed => KINDS[i % 4],
        };
        let events = g.place_trap(seat, cells, real, kind(pick)).unwrap();
        if let Some(t) = &mut twin {
            let shift = u8::from(seat == secret);
            let kind = kind(pick + usize::from(shift));
            let other = t.place_trap(seat, cells, (real + shift) % 3, kind);
            assert_eq!(other.unwrap(), events);
        }
        check_views(&g);
        check_board(&g);
        replay.apply(&events);
        all.extend(events);
    }

    for step in 0..MAX_STEPS {
        if g.phase() == Phase::Over {
            check_end(&g, &replay);
            return all;
        }
        if options.length == Length::Blitz {
            if step == time_up_at {
                assert_eq!(g.time_up().unwrap(), [Event::TimeUp]);
                if let Some(t) = &mut twin {
                    t.time_up().unwrap();
                }
            }
            // At most eight turns, each with three rolls and three moves.
            assert!(step < time_up_at + 48, "the last round does not end");
        }
        let seat = g.turn();
        let before = g.clone();
        let (events, twin_events) = if g.phase() == Phase::Rolling {
            let dice = [rng.random_range(1..=6), rng.random_range(1..=6)];
            let events = g.roll(seat, dice).unwrap();
            (events, twin.as_mut().map(|t| t.roll(seat, dice).unwrap()))
        } else {
            let m = *g.legal_moves().choose(&mut rng).unwrap();
            let events = g.play(seat, m).unwrap();
            (events, twin.as_mut().map(|t| t.play(seat, m).unwrap()))
        };
        replay.apply(&events);
        for p in &g.players {
            assert_eq!(p.tokens, replay.tokens[usize::from(p.seat)]);
        }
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
            for &viewer in seats.iter().filter(|&&s| !mates(options, s, secret)) {
                assert_eq!(t.view(Some(viewer)), g.view(Some(viewer)));
            }
        }
        all.extend(events);
    }
    panic!("game with seed {seed} did not end");
}

fn play_games(players: u8, teams: bool, length: Length) {
    for traps in [Traps::Classic, Traps::Mixed] {
        let options = Options {
            length,
            teams,
            traps,
        };
        let mut kinds = [0; 4];
        let mut skipped = 0;
        for seed in 0..1000 {
            for e in play_game(players, options, seed) {
                match e {
                    Event::Trapped { kind, .. } => kinds[kind as usize] += 1,
                    Event::Skipped { .. } => skipped += 1,
                    _ => {}
                }
            }
        }
        // The games really reach the rules that they are meant to check.
        let mixed = traps == Traps::Mixed;
        assert!(kinds[0] > 20);
        for n in kinds[1..].iter().chain([&skipped]) {
            assert!(if mixed { *n > 20 } else { *n == 0 }, "{kinds:?} {skipped}");
        }
    }
}

#[test]
fn random_games_for_two() {
    play_games(2, false, Length::Normal);
}

#[test]
fn random_games_for_three() {
    play_games(3, false, Length::Normal);
}

#[test]
fn random_games_for_four() {
    play_games(4, false, Length::Normal);
}

#[test]
fn random_games_for_teams() {
    play_games(4, true, Length::Normal);
}

#[test]
fn random_blitz_games_for_two() {
    play_games(2, false, Length::Blitz);
}

#[test]
fn random_blitz_games_for_three() {
    play_games(3, false, Length::Blitz);
}

#[test]
fn random_blitz_games_for_four() {
    play_games(4, false, Length::Blitz);
}

#[test]
fn random_blitz_games_for_teams() {
    play_games(4, true, Length::Blitz);
}
