//! Classic Ludo in numbers, for the page /ludo-odds (web/src/seo/articles.tsx).
//! It is not the game of this project: no traps, snakes or ladders.
//!
//! `cargo run --release -p bot --bin classic`
//!
//! Rules: four tokens each, all in the yard. A 6 brings one out. 52 cells, five
//! cells of home column, exact roll home. Extra roll for a 6, a capture and a
//! token home. The third 6 in a row is not played and ends the turn. Start cells
//! and stars are safe. No blocks. The first player with all tokens home wins.

use rand::{Rng, SeedableRng, rngs::StdRng};

const YARD: i32 = -1;
const HOME: i32 = 56;
const GAMES: u32 = 200_000;

#[derive(Clone, Copy, PartialEq)]
enum Player {
    /// Any legal move.
    Random,
    /// Capture, else home, else bring one out, else flee or reach safety, else the front token.
    Sensible,
}

struct Game {
    seats: Vec<i32>,
    tokens: Vec<[i32; 4]>,
}

impl Game {
    fn cell(&self, who: usize, progress: i32) -> Option<i32> {
        (0..=50)
            .contains(&progress)
            .then(|| (13 * self.seats[who] + progress) % 52)
    }

    fn safe(cell: i32) -> bool {
        matches!(cell % 13, 0 | 8)
    }

    fn target(from: i32, die: i32) -> Option<i32> {
        match from {
            HOME => None,
            YARD => (die == 6).then_some(0),
            _ => (from + die <= HOME).then_some(from + die),
        }
    }

    fn victims(&self, who: usize, to: i32) -> Vec<(usize, usize)> {
        let Some(cell) = self.cell(who, to).filter(|c| !Self::safe(*c)) else {
            return vec![];
        };
        let mut found = vec![];
        for other in (0..self.tokens.len()).filter(|o| *o != who) {
            for (i, p) in self.tokens[other].iter().enumerate() {
                if self.cell(other, *p) == Some(cell) {
                    found.push((other, i));
                }
            }
        }
        found
    }

    /// A rival stands 1 to 6 cells behind.
    fn in_danger(&self, who: usize, progress: i32) -> bool {
        let Some(cell) = self.cell(who, progress).filter(|c| !Self::safe(*c)) else {
            return false;
        };
        (0..self.tokens.len()).filter(|o| *o != who).any(|other| {
            self.tokens[other].iter().any(|p| {
                self.cell(other, *p).is_some_and(|c| {
                    let gap = (cell - c).rem_euclid(52);
                    (1..=6).contains(&gap) && p + gap <= 50
                })
            })
        })
    }

    fn score(&self, who: usize, from: i32, to: i32) -> i32 {
        let captures = self.victims(who, to).len() as i32;
        captures * 1000
            + if to == HOME { 500 } else { 0 }
            + if from == YARD { 400 } else { 0 }
            + if self.in_danger(who, from) { 200 } else { 0 }
            - if self.in_danger(who, to) { 200 } else { 0 }
            + from
    }
}

#[derive(Default)]
struct Totals {
    wins: Vec<u32>,
    rolls: u64,
    turns: u64,
    captures: u64,
    lengths: Vec<u32>,
}

fn play(players: &[Player], first: usize, rng: &mut StdRng, all: &mut Totals) {
    let seats = match players.len() {
        2 => vec![0, 2],
        n => (0..n as i32).collect(),
    };
    let mut g = Game {
        seats,
        tokens: vec![[YARD; 4]; players.len()],
    };
    let (mut who, mut rolls) = (first, 0);
    loop {
        all.turns += 1;
        let mut sixes = 0;
        loop {
            let die = rng.random_range(1..=6);
            rolls += 1;
            sixes = if die == 6 { sixes + 1 } else { 0 };
            if sixes == 3 {
                break;
            }
            let moves: Vec<(usize, i32)> = (0..4)
                .filter_map(|i| Game::target(g.tokens[who][i], die).map(|to| (i, to)))
                .collect();
            let choice = match players[who] {
                _ if moves.is_empty() => None,
                Player::Random => Some(moves[rng.random_range(0..moves.len())]),
                Player::Sensible => moves
                    .iter()
                    .copied()
                    .max_by_key(|(i, to)| g.score(who, g.tokens[who][*i], *to)),
            };
            let mut again = die == 6;
            if let Some((i, to)) = choice {
                let hit = g.victims(who, to);
                all.captures += hit.len() as u64;
                again |= !hit.is_empty() || to == HOME;
                for (other, token) in hit {
                    g.tokens[other][token] = YARD;
                }
                g.tokens[who][i] = to;
                if g.tokens[who].iter().all(|p| *p == HOME) {
                    all.wins[who] += 1;
                    all.rolls += u64::from(rolls);
                    all.lengths.push(rolls);
                    return;
                }
            }
            if !again {
                break;
            }
        }
        who = (who + 1) % players.len();
    }
}

/// `first` is the player who starts every game; without it the start rotates.
fn run(name: &str, players: &[Player], first: Option<usize>) {
    let threads = 6;
    let parts: Vec<Totals> = std::thread::scope(|s| {
        let tasks: Vec<_> = (0..threads)
            .map(|t| {
                s.spawn(move || {
                    let mut rng = StdRng::seed_from_u64(2027 + t);
                    let mut all = Totals {
                        wins: vec![0; players.len()],
                        ..Totals::default()
                    };
                    for g in 0..GAMES / threads as u32 {
                        let start = first.unwrap_or(g as usize % players.len());
                        play(players, start, &mut rng, &mut all);
                    }
                    all
                })
            })
            .collect();
        tasks.into_iter().map(|t| t.join().unwrap()).collect()
    });
    let mut lengths: Vec<u32> = parts.iter().flat_map(|p| p.lengths.clone()).collect();
    lengths.sort_unstable();
    let games = lengths.len() as f64;
    let sum = |f: fn(&Totals) -> u64| parts.iter().map(f).sum::<u64>() as f64 / games;
    let wins: Vec<String> = (0..players.len())
        .map(|i| {
            let won: u32 = parts.iter().map(|p| p.wins[i]).sum();
            format!("{:.1}%", 100.0 * f64::from(won) / games)
        })
        .collect();
    let at = |share: f64| lengths[(games * share) as usize];
    println!(
        "{name}: wins {}; rolls {:.0} (middle half {} to {}); turns each {:.0}; captures {:.1}",
        wins.join(" "),
        sum(|p| p.rolls),
        at(0.25),
        at(0.75),
        sum(|p| p.turns) / players.len() as f64,
        sum(|p| p.captures),
    );
}

fn main() {
    use Player::{Random, Sensible};
    println!("{GAMES} games each");
    for n in 2..=4 {
        run(
            &format!("{n} sensible, player 1 starts"),
            &vec![Sensible; n],
            Some(0),
        );
        run(
            &format!("{n} random, player 1 starts"),
            &vec![Random; n],
            Some(0),
        );
    }
    run("sensible against random", &[Sensible, Random], None);
    run(
        "sensible against 3 random",
        &[Sensible, Random, Random, Random],
        None,
    );
}
