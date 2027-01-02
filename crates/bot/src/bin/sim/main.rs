//! Plays bot games on the engine and prints who wins.
//! `sim --players 2 --levels casual,easy [--pieces 1,2,3,4] [--games 20000]
//! [--teams on] [--length blitz] [--traps mixed] [--threads 6]`

mod players;

use engine::{Game, Layout, Length, Options, Phase, Seat, Traps, seats_for};
use players::Player;
use rand::rngs::StdRng;
use rand::{Rng, SeedableRng};

/// Rolls in a blitz game before the time is up: 120 s at 4 s a roll.
const BLITZ_ROLLS: u32 = 30;

struct Setup {
    /// Dealt to seats in turn and rotated, so that no level keeps a seat.
    levels: Vec<Player>,
    players: u8,
    games: u64,
    threads: u64,
    rules: Options,
}

/// The winners of one game, as indexes into `levels`.
fn play(setup: &Setup, number: u64) -> Vec<usize> {
    let mut rng = StdRng::seed_from_u64(number);
    let seats = seats_for(setup.players);
    let n = u64::from(setup.players);
    let shift = (number % n) as usize;
    // Every seat gets the first turn equally often for every shift.
    let first = seats[(number / n % n) as usize];
    let level = |seat: Seat| {
        let i = seats.iter().position(|&s| s == seat).unwrap_or(0);
        (i + shift) % setup.levels.len()
    };
    let mut game =
        Game::with_options(seats, first, Layout::standard(), setup.rules).expect("valid options");
    for &s in seats {
        let player = setup.levels[level(s)];
        while !game.has_placed(s) {
            let mut view = game.view(Some(s));
            view.layout.placeable = game.open_cells(s);
            let (cell, kind) = player.place(&view, s, &mut rng);
            game.place_trap(s, cell, kind).expect("valid trap");
        }
    }
    let mut rolls = 0;
    while game.phase() != Phase::Over {
        let turn = game.turn();
        if game.phase() == Phase::Rolling {
            if setup.rules.length == Length::Blitz && rolls == BLITZ_ROLLS {
                game.time_up().expect("blitz");
            }
            if game.phase() != Phase::Over {
                rolls += 1;
                let die = rng.random_range(1..=6);
                game.roll(turn, die).expect("roll");
            }
        } else {
            let view = game.view(Some(turn));
            let mv = setup.levels[level(turn)].play(&view, turn, &mut rng);
            game.play(turn, mv).expect("legal move");
        }
        assert!(rolls < 20_000, "game {number} did not end");
    }
    let winners = game.view(None).winners;
    winners.into_iter().map(level).collect()
}

/// Share of the games that each level of `setup` won. The result depends on
/// the number of games only, not on the number of threads.
fn shares(setup: &Setup) -> Vec<f64> {
    if setup.levels.contains(&Player::Bot(bot::Level::Hard)) && setup.rules.pieces == 2 {
        bot::prepare(&Layout::standard());
    }
    let mut wins = vec![0u64; setup.levels.len()];
    std::thread::scope(|scope| {
        let workers: Vec<_> = (0..setup.threads)
            .map(|k| {
                scope.spawn(move || {
                    let mut wins = vec![0u64; setup.levels.len()];
                    for game in (k..setup.games).step_by(setup.threads as usize) {
                        let mut won = play(setup, game);
                        won.sort_unstable();
                        won.dedup();
                        won.into_iter().for_each(|w| wins[w] += 1);
                    }
                    wins
                })
            })
            .collect();
        for worker in workers {
            let part = worker.join().expect("a game");
            wins.iter_mut().zip(part).for_each(|(w, p)| *w += p);
        }
    });
    wins.iter()
        .map(|&w| w as f64 / setup.games as f64)
        .collect()
}

fn main() {
    let mut setup = Setup {
        levels: vec![],
        players: 2,
        games: 20_000,
        threads: 6,
        rules: Options::default(),
    };
    let mut pieces = vec![1, 2, 3, 4];
    let mut args = std::env::args().skip(1);
    while let Some(key) = args.next() {
        let value = args.next().expect("every option needs a value");
        match key.as_str() {
            "--players" => setup.players = value.parse().expect("players"),
            "--levels" => {
                setup.levels = value
                    .split(',')
                    .map(|l| Player::parse(l).expect("level"))
                    .collect();
            }
            "--pieces" => {
                pieces = value
                    .split(',')
                    .map(|p| p.parse().expect("pieces"))
                    .collect();
            }
            "--games" => setup.games = value.parse().expect("games"),
            "--threads" => setup.threads = value.parse().expect("threads"),
            "--teams" => setup.rules.teams = value == "on",
            "--length" if value == "blitz" => setup.rules.length = Length::Blitz,
            "--traps" if value == "mixed" => setup.rules.traps = Traps::Mixed,
            _ => panic!("unknown option {key} {value}"),
        }
    }
    assert!(!setup.levels.is_empty(), "--levels is needed");
    for p in pieces {
        setup.rules.pieces = p;
        let start = std::time::Instant::now();
        let shares = shares(&setup);
        let line: Vec<String> = setup
            .levels
            .iter()
            .zip(shares)
            .map(|(l, s)| format!("{} {:.1}", l.name(), 100.0 * s))
            .collect();
        println!(
            "{p} pieces: {} ({:.0} s)",
            line.join(", "),
            start.elapsed().as_secs_f64()
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Share of the games that the first level won. The simulator is repeatable,
    /// so these tests do not flake.
    fn share(levels: &str, players: u8, pieces: u8, teams: bool, games: u64) -> f64 {
        let setup = Setup {
            levels: levels.split(',').filter_map(Player::parse).collect(),
            players,
            games,
            threads: 2,
            rules: Options {
                teams,
                pieces,
                ..Options::default()
            },
        };
        shares(&setup)[0]
    }

    #[test]
    fn casual_beginner_usually_beats_easy() {
        for (pieces, low) in [(2, 0.68), (3, 0.80), (4, 0.80)] {
            let won = share("casual,easy", 2, pieces, false, 2_000);
            assert!((low..0.92).contains(&won), "{pieces} pieces: {won}");
        }
    }

    #[test]
    fn casual_with_easy_partner_usually_beats_easy_team() {
        for (pieces, low) in [(2, 0.66), (3, 0.76), (4, 0.80)] {
            let won = share("casual,easy,easy,easy", 4, pieces, true, 1_000);
            assert!((low..0.92).contains(&won), "{pieces} pieces: {won}");
        }
    }

    #[test]
    fn medium_beats_casual() {
        let won = share("medium,casual", 2, 2, false, 2_000);
        assert!(won > 0.56, "{won}");
    }

    #[test]
    fn medium_clearly_beats_easy() {
        let won = share("medium,easy", 2, 2, false, 2_000);
        assert!(won > 0.74, "{won}");
    }

    /// Without the exact table, which takes long to work out in a debug build.
    #[test]
    fn hard_beats_medium() {
        let won = share("hard,medium", 2, 4, false, 200);
        assert!(won > 0.5, "{won}");
    }
}
