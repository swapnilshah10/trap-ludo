use bot::{Level, choose_markers, choose_move};
use engine::{Game, HOME, Layout, Phase, Seat, seats_for};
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
        let (cells, real) = choose_markers(&game.view(Some(s)), s, level_of(s), &mut rng);
        assert!(cells.iter().all(|c| layout.placeable.contains(c)));
        assert!(cells[0] != cells[1] && cells[0] != cells[2] && cells[1] != cells[2]);
        game.place(s, cells, real).expect("valid markers");
    }
    for _ in 0..5_000 {
        let turn = game.turn();
        match game.phase() {
            Phase::Rolling => {
                let dice = [rng.random_range(1..=6), rng.random_range(1..=6)];
                game.roll(turn, dice).expect("roll");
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
fn position_does_not_reveal_the_real_marker() {
    let game = Game::new(seats_for(4), 0, Layout::standard());
    let view = game.view(Some(1));
    let mut rng = StdRng::seed_from_u64(7);
    for level in LEVELS {
        let mut by_rank = [0u32; 3];
        let mut used = std::collections::HashSet::new();
        for _ in 0..6_000 {
            let (cells, real) = choose_markers(&view, 1, level, &mut rng);
            let real = cells[usize::from(real)];
            by_rank[cells.iter().filter(|&&c| c < real).count()] += 1;
            used.insert(real);
        }
        // Expected 2000 each, standard deviation about 37.
        assert!(
            by_rank.iter().all(|n| (1_800..2_200).contains(n)),
            "{by_rank:?}"
        );
        assert!(
            used.len() >= 10,
            "only {} cells hold a real trap",
            used.len()
        );
    }
}
