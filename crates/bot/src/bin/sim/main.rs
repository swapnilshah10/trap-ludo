//! Plays bot games on the engine and prints balance numbers.
//! Run with `--help` for the options.

// The bots keep this private, and the frozen baseline needs the same moves.
#[allow(dead_code)]
#[path = "../../model.rs"]
mod model;
mod old_medium;
mod players;

use bot::Level;
use engine::{
    Cell, Event, Game, Layout, Length, Phase, SIDE_LEN, Seat, SlideKind, TRACK_LEN, TrapKind,
    Traps, seats_for,
};
use players::Player;
use rand::rngs::StdRng;
use rand::{Rng, SeedableRng};

const HELP: &str = "\
Usage: sim [options]
  --players 2,3,4        player counts, one column each (default 2,3,4)
  --layout NAME,...      standard, first, none, custom (default standard)
  --levels LEVEL,...     easy, medium, hard, old-medium (the first version of
                         medium), plain (a medium that ignores the options),
                         casual and random (simulated beginners).
                         Dealt to seats in turn and rotated so that no level
                         keeps a seat (default medium)
  --games N              games per column (default 2000)
  --seed N               (default 1)
  --threads N            (default 4)
  --markers A,B,...      marker offsets per side, for every layout
  --ladders A-B,...      ladders per side as offsets, for layout custom
  --snakes A-B,...       snakes per side as offsets, for layout custom
  --dice 1|2             1 rolls a single die, so there is no choice of dice
                         (default 2)
  --safe A,B,...         safe offsets per side, for every layout
  --length normal|blitz  (default normal)
  --teams on|off         only with 4 players (default off)
  --traps classic|mixed  (default classic)
  --clock N              seconds on the blitz clock (default 120)
  --pace N               seconds per roll (default 6, or 4 in blitz)";

/// A game longer than this counts as unfinished.
const MAX_ROLLS: u32 = 10_000;

struct Options {
    players: Vec<u8>,
    layouts: Vec<String>,
    levels: Vec<Player>,
    games: u64,
    seed: u64,
    threads: u64,
    dice: u64,
    markers: Option<Vec<Cell>>,
    safe: Option<Vec<Cell>>,
    ladders: Vec<(Cell, Cell)>,
    snakes: Vec<(Cell, Cell)>,
    rules: engine::Options,
    clock: f64,
    /// Assumed time per roll, including the animation.
    pace: Option<f64>,
}

impl Options {
    fn pace(&self) -> f64 {
        self.pace.unwrap_or(match self.rules.length {
            Length::Normal => 6.0,
            Length::Blitz => 4.0,
        })
    }
}

#[derive(Default)]
struct Record {
    /// Player indexes. Two in teams, none in an unfinished game.
    winners: Vec<usize>,
    kinds: Vec<TrapKind>,
    kinds_fired: Vec<TrapKind>,
    first: usize,
    shift: usize,
    turns: u32,
    rolls: u32,
    traps: u32,
    bluffs: u32,
    snakes: u32,
    ladders: u32,
    captures: u32,
    lead_changes: u32,
}

fn main() {
    let opts = match parse(std::env::args().skip(1)) {
        Ok(opts) => opts,
        Err(message) => {
            eprintln!("{message}\n\n{HELP}");
            std::process::exit(2);
        }
    };
    let mut columns = Vec::new();
    for name in &opts.layouts {
        let layout = match layout(name, &opts) {
            Ok(layout) => layout,
            Err(message) => {
                eprintln!("{message}");
                std::process::exit(2);
            }
        };
        for &players in &opts.players {
            let records = run(&opts, &layout, players);
            columns.push((
                format!("{name} {players}p"),
                summary(&records, players, &opts),
            ));
        }
    }
    println!(
        "{} games per column, players {}, seed {}, no people",
        opts.games,
        opts.levels
            .iter()
            .map(|l| l.name())
            .collect::<Vec<_>>()
            .join(","),
        opts.seed
    );
    print_table(&columns);
}

fn parse(mut args: impl Iterator<Item = String>) -> Result<Options, String> {
    fn list<T>(text: &str, item: impl Fn(&str) -> Option<T>) -> Result<Vec<T>, String> {
        text.split(',')
            .map(|s| item(s).ok_or_else(|| format!("bad value: {s}")))
            .collect()
    }
    let offset = |s: &str| s.parse().ok().filter(|&c| c < SIDE_LEN);
    let pair = |s: &str| {
        let (a, b) = s.split_once('-')?;
        Some((offset(a)?, offset(b)?))
    };
    let mut opts = Options {
        players: vec![2, 3, 4],
        layouts: vec!["standard".into()],
        levels: vec![Player::Bot(Level::Medium)],
        games: 2000,
        seed: 1,
        threads: 4,
        dice: 2,
        markers: None,
        safe: None,
        ladders: vec![],
        snakes: vec![],
        rules: engine::Options::default(),
        clock: 120.0,
        pace: None,
    };
    while let Some(key) = args.next() {
        if key == "--help" {
            println!("{HELP}");
            std::process::exit(0);
        }
        let value = args.next().ok_or(format!("{key} needs a value"))?;
        let number = || {
            value
                .parse::<u64>()
                .map_err(|_| format!("bad value: {value}"))
        };
        match key.as_str() {
            "--players" => {
                opts.players = list(&value, |s| s.parse().ok().filter(|n| (2..=4).contains(n)))?;
            }
            "--layout" => opts.layouts = list(&value, |s| Some(s.to_string()))?,
            "--levels" => {
                opts.levels = list(&value, Player::parse)?;
            }
            "--games" => opts.games = number()?.max(1),
            "--seed" => opts.seed = number()?,
            "--threads" => opts.threads = number()?.max(1),
            "--dice" => {
                opts.dice = number()?;
                if !(1..=2).contains(&opts.dice) {
                    return Err("--dice must be 1 or 2".into());
                }
            }
            "--length" => {
                opts.rules.length = match value.as_str() {
                    "normal" => Length::Normal,
                    "blitz" => Length::Blitz,
                    _ => return Err(format!("bad value: {value}")),
                }
            }
            "--traps" => {
                opts.rules.traps = match value.as_str() {
                    "classic" => Traps::Classic,
                    "mixed" => Traps::Mixed,
                    _ => return Err(format!("bad value: {value}")),
                }
            }
            "--teams" => opts.rules.teams = value == "on",
            "--clock" => opts.clock = number()? as f64,
            "--pace" => opts.pace = Some(number()?.max(1) as f64),
            "--markers" => opts.markers = Some(list(&value, offset)?),
            "--safe" => opts.safe = Some(list(&value, offset)?),
            "--ladders" => opts.ladders = list(&value, pair)?,
            "--snakes" => opts.snakes = list(&value, pair)?,
            _ => return Err(format!("unknown option {key}")),
        }
    }
    if opts.rules.teams && opts.players != [4] {
        return Err("--teams on needs --players 4".into());
    }
    Ok(opts)
}

fn layout(name: &str, opts: &Options) -> Result<Layout, String> {
    let cells = |offsets: &[Cell]| -> Vec<Cell> {
        (0..TRACK_LEN)
            .filter(|c| offsets.contains(&(c % SIDE_LEN)))
            .collect()
    };
    let slides = |pairs: &[(Cell, Cell)]| -> Vec<(Cell, Cell)> {
        (0..TRACK_LEN)
            .step_by(usize::from(SIDE_LEN))
            .flat_map(|side| pairs.iter().map(move |&(a, b)| (side + a, side + b)))
            .collect()
    };
    let mut layout = Layout::standard();
    match name {
        "standard" => {}
        // The first version, which looked too crowded.
        "first" => {
            layout.ladders = slides(&[(1, 7), (2, 11)]);
            layout.snakes = slides(&[(12, 3), (10, 4)]);
            layout.placeable = cells(&[3, 4, 5, 6, 7, 9, 11]);
        }
        "none" => {
            layout.ladders.clear();
            layout.snakes.clear();
        }
        "custom" => {
            layout.ladders = slides(&opts.ladders);
            layout.snakes = slides(&opts.snakes);
        }
        _ => return Err(format!("unknown layout {name}")),
    }
    if let Some(markers) = &opts.markers {
        layout.placeable = cells(markers);
    }
    if let Some(safe) = &opts.safe {
        layout.safe = cells(safe);
    }
    Ok(layout)
}

/// Results depend on the seed only, not on the number of threads.
fn run(opts: &Options, layout: &Layout, players: u8) -> Vec<Record> {
    if opts.levels.contains(&Player::Bot(Level::Hard)) {
        bot::prepare(layout);
    }
    std::thread::scope(|scope| {
        let workers: Vec<_> = (0..opts.threads)
            .map(|worker| {
                scope.spawn(move || {
                    (worker..opts.games)
                        .step_by(opts.threads as usize)
                        .map(|game| play(opts, layout, players, game))
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        workers
            .into_iter()
            .flat_map(|w| w.join().expect("worker panicked"))
            .collect()
    })
}

fn level_of(opts: &Options, seat_index: usize, shift: usize) -> Player {
    opts.levels[(seat_index + shift) % opts.levels.len()]
}

fn play(opts: &Options, layout: &Layout, players: u8, number: u64) -> Record {
    let mut rng = StdRng::seed_from_u64(opts.seed.wrapping_mul(1_000_003).wrapping_add(number));
    let seats = seats_for(players);
    let n = seats.len();
    let index = |s: Seat| seats.iter().position(|&x| x == s).expect("known seat");
    let mut rec = Record {
        first: number as usize % n,
        shift: number as usize / n,
        ..Record::default()
    };
    let shift = rec.shift;
    let mut game = Game::with_options(seats, seats[rec.first], layout.clone(), opts.rules)
        .expect("checked options");
    for &s in seats {
        let view = game.view(Some(s));
        let player = level_of(opts, index(s), shift);
        let (cells, real) = player.place(&view, s, &mut rng);
        let kind = bot::choose_trap(&view, s, Level::Medium, &mut rng);
        rec.kinds.push(kind);
        game.place_trap(s, cells, real, kind)
            .expect("bot markers are valid");
    }
    let mut leader = None;
    rec.turns = 1;
    while game.phase() != Phase::Over && rec.rolls < MAX_ROLLS {
        if opts.rules.length == Length::Blitz && f64::from(rec.rolls) * opts.pace() >= opts.clock {
            game.time_up().expect("a blitz is running");
        }
        let turn = game.turn();
        let events = if game.phase() == Phase::Rolling {
            rec.rolls += 1;
            let mut dice = [rng.random_range(1..=6), rng.random_range(1..=6)];
            if opts.dice == 1 {
                dice[1] = dice[0];
            }
            game.roll(turn, dice)
        } else {
            let view = game.view(Some(turn));
            let mv = level_of(opts, index(turn), shift).play(&view, turn, &mut rng);
            game.play(turn, mv)
        }
        .expect("bot plays by the rules");
        for event in events {
            match event {
                Event::Turn { .. } => {
                    rec.turns += 1;
                    let now = sole_leader(&game);
                    if now.is_some() && now != leader {
                        rec.lead_changes += u32::from(leader.is_some());
                        leader = now;
                    }
                }
                Event::Trapped { kind, .. } => {
                    rec.traps += 1;
                    rec.kinds_fired.push(kind);
                }
                Event::Bluffed { .. } => rec.bluffs += 1,
                Event::Captured { .. } => rec.captures += 1,
                Event::Slid { kind, .. } => match kind {
                    SlideKind::Snake => rec.snakes += 1,
                    SlideKind::Ladder => rec.ladders += 1,
                },
                Event::Won { seats, .. } => rec.winners = seats.into_iter().map(index).collect(),
                _ => {}
            }
        }
    }
    rec
}

/// The player with the most total progress, or `None` on a tie.
fn sole_leader(game: &Game) -> Option<Seat> {
    let mut totals: Vec<(i32, Seat)> = game
        .view(None)
        .seats
        .iter()
        .map(|s| (s.tokens.iter().map(|&t| i32::from(t)).sum(), s.seat))
        .collect();
    totals.sort_unstable_by(|a, b| b.cmp(a));
    (totals[0].0 > totals[1].0).then_some(totals[0].1)
}

type Rows = Vec<(String, String)>;

fn summary(records: &[Record], players: u8, opts: &Options) -> Rows {
    let games = records.len() as f64;
    let n = usize::from(players);
    let mean = |f: fn(&Record) -> u32| records.iter().map(|r| f64::from(f(r))).sum::<f64>() / games;
    let spread = |f: fn(&Record) -> u32, scale: f64| {
        let mut all: Vec<u32> = records.iter().map(f).collect();
        all.sort_unstable();
        let at = |q: f64| f64::from(all[(q * (games - 1.0)).round() as usize]) * scale;
        (at(0.5), at(0.1), at(0.9))
    };
    let share = |hits: usize, of: f64| {
        let p = hits as f64 / of;
        let error = (p * (1.0 - p) / of).sqrt();
        format!("{:.1}% ±{:.1}", 100.0 * p, 100.0 * error)
    };
    let mut rows: Rows = Vec::new();
    let mut row = |name: &str, value: String| rows.push((name.to_string(), value));

    let (mid, low, high) = spread(|r| r.turns, 1.0);
    row(
        "turns median (p10-p90)",
        format!("{mid:.0} ({low:.0}-{high:.0})"),
    );
    let (mid, low, high) = spread(|r| r.rolls, 1.0);
    row(
        "rolls median (p10-p90)",
        format!("{mid:.0} ({low:.0}-{high:.0})"),
    );
    let (mid, low, high) = spread(|r| r.rolls, opts.pace() / 60.0);
    row("minutes", format!("{mid:.1} ({low:.1}-{high:.1})"));
    for i in 0..4 {
        let value = if i < n {
            share(
                records.iter().filter(|r| r.winners.contains(&i)).count(),
                games,
            )
        } else {
            "-".into()
        };
        row(&format!("wins, player {}", i + 1), value);
    }
    for i in 0..4 {
        let value = if i < n {
            let hits = records
                .iter()
                .filter(|r| r.winners.contains(&((r.first + i) % n)));
            share(hits.count(), games)
        } else {
            "-".into()
        };
        row(&format!("wins, turn order {}", i + 1), value);
    }
    row("traps fired per game", format!("{:.2}", mean(|r| r.traps)));
    row(
        "games with a trap fired",
        share(records.iter().filter(|r| r.traps > 0).count(), games),
    );
    row(
        "bluffs called per game",
        format!("{:.2}", mean(|r| r.bluffs)),
    );
    row("snakes per game", format!("{:.2}", mean(|r| r.snakes)));
    row("ladders per game", format!("{:.2}", mean(|r| r.ladders)));
    row("captures per game", format!("{:.2}", mean(|r| r.captures)));
    // Counted per capture and per trap event: two traps on one cell count twice.
    row(
        "tokens sent home per player",
        format!("{:.2}", mean(|r| r.captures + r.traps) / f64::from(players)),
    );
    row(
        "lead changes per game",
        format!("{:.2}", mean(|r| r.lead_changes)),
    );
    row(
        "unfinished games",
        records
            .iter()
            .filter(|r| r.winners.is_empty())
            .count()
            .to_string(),
    );
    for (name, level) in Player::NAMES {
        if opts.levels.len() < 2 || !opts.levels.contains(&level) {
            continue;
        }
        // Wins per seat held, so that a fair share is 1 / players.
        let held: usize = records
            .iter()
            .map(|r| {
                (0..n)
                    .filter(|&i| level_of(opts, i, r.shift) == level)
                    .count()
            })
            .sum();
        let wins = records
            .iter()
            .flat_map(|r| r.winners.iter().map(|&w| level_of(opts, w, r.shift)))
            .filter(|&l| l == level);
        row(&format!("wins, {name}"), share(wins.count(), held as f64));
    }
    if opts.rules.traps == Traps::Mixed {
        for kind in [
            TrapKind::Home,
            TrapKind::Freeze,
            TrapKind::Swap,
            TrapKind::Steal,
        ] {
            let count = |f: &dyn Fn(&Record) -> usize| records.iter().map(f).sum::<usize>();
            let held = count(&|r| r.kinds.iter().filter(|&&k| k == kind).count());
            let wins = count(&|r| r.winners.iter().filter(|&&i| r.kinds[i] == kind).count());
            let fired = count(&|r| r.kinds_fired.iter().filter(|&&k| k == kind).count());
            row(&format!("wins, chose {kind:?}"), share(wins, held as f64));
            let per_game = fired as f64 / games;
            row(
                &format!("{kind:?} fired per game"),
                format!("{per_game:.2}"),
            );
        }
    }
    rows
}

fn print_table(columns: &[(String, Rows)]) {
    let Some((_, first)) = columns.first() else {
        return;
    };
    print!("{:<28}", "");
    for (name, _) in columns {
        print!("{name:>18}");
    }
    println!();
    for (i, (label, _)) in first.iter().enumerate() {
        print!("{label:<28}");
        for (_, rows) in columns {
            print!("{:>18}", rows[i].1);
        }
        println!();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn win_rate(levels: &str, games: u64) -> f64 {
        let args = [
            "--players",
            "2",
            "--levels",
            levels,
            "--games",
            &games.to_string(),
        ];
        let opts = parse(args.into_iter().map(String::from)).expect("valid options");
        let first = opts.levels[0];
        let records = run(&opts, &Layout::standard(), 2);
        let wins = records.iter().filter(|r| {
            r.winners
                .iter()
                .any(|&w| level_of(&opts, w, r.shift) == first)
        });
        wins.count() as f64 / games as f64
    }

    /// The first games of a new player should feel good. The beginner is
    /// simulated, so this guards the goal but does not prove it for people.
    #[test]
    fn casual_beginner_beats_easy_in_80_to_90_percent() {
        let rate = win_rate("casual,easy", 4_000); // Standard error 0.5 points.
        assert!((0.86..0.905).contains(&rate), "Casual wins {rate:.3}");
    }

    /// A single human against bots gets an Easy partner.
    #[test]
    fn casual_with_easy_partner_beats_easy_team() {
        let args = "--players 4 --teams on --levels casual,easy,easy,easy --games 4000";
        let opts = parse(args.split(' ').map(String::from)).expect("valid options");
        let records = run(&opts, &Layout::standard(), 4);
        let wins = records.iter().filter(|r| {
            r.winners
                .iter()
                .any(|&w| level_of(&opts, w, r.shift) == Player::Casual)
        });
        let rate = wins.count() as f64 / 4_000.0; // Standard error 0.6 points.
        assert!((0.825..0.875).contains(&rate), "Casual wins {rate:.3}");
    }

    #[test]
    fn medium_beats_the_first_medium() {
        let rate = win_rate("medium,old-medium", 1_000);
        assert!(rate > 0.6, "Medium wins {rate:.3}");
    }

    /// Slow without optimisation: `cargo test --release -p bot -- --ignored`.
    #[test]
    #[ignore = "solves the Hard tables, which takes minutes in a debug build"]
    fn hard_beats_medium() {
        let rate = win_rate("hard,medium", 4_000);
        assert!(rate > 0.58, "Hard wins {rate:.3}");
    }
}
