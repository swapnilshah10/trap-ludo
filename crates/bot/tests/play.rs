use bot::{Level, choose_move, choose_trap, choose_trap_cell};
use engine::{Game, HOME, Layout, Length, Options, Phase, Seat, TrapKind, Traps, seats_for};
use rand::rngs::StdRng;
use rand::{Rng, SeedableRng};

const LEVELS: [Level; 3] = [Level::Easy, Level::Medium, Level::Hard];

/// Plays one game to the end, checking every bot answer. Returns the winner.
fn play(levels: &[Level], first: usize, seed: u64) -> Seat {
    let mut rng = StdRng::seed_from_u64(seed);
    let seats = seats_for(levels.len() as u8);
    let level_of = |s: Seat| levels[seats.iter().position(|&x| x == s).unwrap()];
    let layout = Layout::standard();
    let mut game = Game::new(seats, seats[first], layout.clone());
    for &s in seats {
        let cell = choose_trap_cell(&game.view(Some(s)), s, level_of(s), &mut rng);
        assert!(layout.placeable.contains(&cell));
        game.place(s, cell).expect("valid trap");
    }
    for _ in 0..5_000 {
        let turn = game.turn();
        match game.phase() {
            Phase::Rolling => {
                let die = rng.random_range(1..=6);
                game.roll(turn, die).expect("roll");
            }
            Phase::Moving => {
                let view = game.view(Some(turn));
                let mv = choose_move(&view, turn, level_of(turn), &mut rng);
                assert!(view.legal.contains(&mv));
                game.play(turn, mv).expect("legal move");
            }
            Phase::Over => {
                let view = game.view(None);
                let won = view
                    .seats
                    .iter()
                    .find(|s| s.seat == view.ranking[0])
                    .unwrap();
                assert_eq!(won.tokens, [HOME; 2]);
                return won.seat;
            }
            Phase::Placing => unreachable!("everyone has placed"),
        }
    }
    panic!("game with seed {seed} did not end");
}

#[test]
fn every_level_is_always_legal() {
    for players in 2..=4 {
        for level in LEVELS {
            let games = if level == Level::Hard { 6 } else { 60 };
            for seed in 0..games {
                play(&vec![level; players], seed as usize % players, seed);
            }
        }
    }
}

#[test]
fn mixed_levels_are_always_legal() {
    for seed in 0..12 {
        play(
            &[Level::Hard, Level::Easy, Level::Medium, Level::Easy],
            0,
            seed,
        );
    }
}

#[test]
fn hard_clearly_beats_easy() {
    let games = 80;
    let wins = (0..games)
        .filter(|&g| {
            // Four combinations of seat and first turn, equally often.
            let hard = g as usize % 2;
            let mut levels = [Level::Easy; 2];
            levels[hard] = Level::Hard;
            play(&levels, g as usize / 2 % 2, 1_000 + g) == seats_for(2)[hard]
        })
        .count();
    assert!(
        wins * 10 >= games as usize * 7,
        "Hard won {wins} of {games}"
    );
}

#[test]
fn every_option_is_played_to_the_end() {
    let teams = |players: u8| {
        if players == 4 {
            vec![false, true]
        } else {
            vec![false]
        }
    };
    let mut kinds = std::collections::HashSet::new();
    for players in 2..=4 {
        for (length, traps, teams) in [Length::Normal, Length::Blitz]
            .into_iter()
            .flat_map(|l| [Traps::Classic, Traps::Mixed].map(|t| (l, t)))
            .flat_map(|(l, t)| teams(players).into_iter().map(move |x| (l, t, x)))
        {
            let mut options = Options {
                length,
                teams,
                traps,
                ..Options::default()
            };
            for seed in 0..45 {
                options.pieces = (seed % 4) as u8 + 1;
                let level = LEVELS[seed as usize % 3];
                let mut rng = StdRng::seed_from_u64(seed);
                let seats = seats_for(players);
                let mut game =
                    Game::with_options(seats, seats[0], Layout::standard(), options).unwrap();
                for &s in seats {
                    while !game.has_placed(s) {
                        let mut view = game.view(Some(s));
                        view.layout.placeable = game.open_cells(s);
                        let cell = choose_trap_cell(&view, s, level, &mut rng);
                        let kind = choose_trap(&view, s, level, &mut rng);
                        assert!(traps == Traps::Mixed || kind == TrapKind::Home);
                        kinds.insert(format!("{kind:?}"));
                        game.place_trap(s, cell, kind).expect("valid trap");
                    }
                }
                let mut steps = 0;
                while game.phase() != Phase::Over {
                    steps += 1;
                    assert!(steps < 5_000, "{options:?} with seed {seed} did not end");
                    if length == Length::Blitz && steps == 50 {
                        game.time_up().unwrap();
                    }
                    let turn = game.turn();
                    if game.phase() == Phase::Rolling {
                        let die = rng.random_range(1..=6);
                        game.roll(turn, die).expect("roll");
                    } else {
                        let mv = choose_move(&game.view(Some(turn)), turn, level, &mut rng);
                        game.play(turn, mv).expect("legal move");
                    }
                }
            }
        }
    }
    assert_eq!(kinds.len(), 4);
}

/// One team of Medium that knows its partner, against one that plays alone.
#[test]
fn medium_helps_its_partner() {
    let options = Options {
        teams: true,
        ..Options::default()
    };
    let games = 600;
    let mut wins = 0;
    for seed in 0..games {
        let mut rng = StdRng::seed_from_u64(seed);
        let helps = |s: Seat| u64::from(s) % 2 == seed % 2;
        let first = (seed / 2 % 4) as Seat;
        let mut game =
            Game::with_options(seats_for(4), first, Layout::standard(), options).unwrap();
        while game.phase() != Phase::Over {
            let seat = (0..4).find(|&s| !game.has_placed(s)).unwrap_or(game.turn());
            let mut view = game.view(Some(seat));
            if !helps(seat) {
                view.options = Options::default();
            }
            match game.phase() {
                Phase::Placing => {
                    let cell = choose_trap_cell(&view, seat, Level::Medium, &mut rng);
                    game.place(seat, cell).unwrap();
                }
                Phase::Rolling => {
                    let die = rng.random_range(1..=6);
                    game.roll(seat, die).unwrap();
                }
                _ => {
                    let mv = choose_move(&view, seat, Level::Medium, &mut rng);
                    game.play(seat, mv).unwrap();
                }
            }
        }
        let view = game.view(None);
        wins += u32::from(helps(view.winners[0]));
    }
    // The simulator gives 59% over 8000 games.
    assert!(wins >= 324, "won {wins} of {games}");
}
