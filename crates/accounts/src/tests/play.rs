//! Random games of every kind, played by the real engine.

use std::time::{Duration, SystemTime};

use engine::{Event, Game, Layout, Length, Move, Options, Phase, TrapKind, Traps};

use super::site::{bot, events};
use crate::{GameMode, GameRecord};

/// Small and repeatable, good enough to play games.
struct Dice(u64);

impl Dice {
    fn next(&mut self, below: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        ((self.0 >> 33) % below as u64) as usize
    }
}

pub struct Played {
    pub record: GameRecord,
    pub end: Game,
    /// The game before each move, and the move.
    pub moves: Vec<(Game, Move)>,
}

/// `seeds` games for each combination of the room options.
pub fn every_kind_of_game(seeds: u64) -> Vec<(u64, Options)> {
    let mut all = Vec::new();
    for length in [Length::Normal, Length::Blitz] {
        for teams in [false, true] {
            for traps in [Traps::Classic, Traps::Mixed] {
                let options = Options {
                    length,
                    teams,
                    traps,
                };
                all.extend((0..seeds).map(|seed| (seed, options)));
            }
        }
    }
    all
}

pub fn play(seed: u64, options: Options) -> Played {
    let mut dice = Dice(seed);
    let seats = [0, 1, 2, 3];
    let layout = Layout::standard();
    let first = dice.next(4) as u8;
    let mut game = Game::with_options(&seats, first, layout.clone(), options).unwrap();
    let mut log = Vec::new();
    let mut moves = Vec::new();
    let mut markers = Vec::new();
    for seat in seats {
        let start = dice.next(layout.placeable.len() - 2);
        let cells = [0, 1, 2].map(|i| layout.placeable[start + i]);
        let real = dice.next(3) as u8;
        let kind = match (options.traps, dice.next(4)) {
            (Traps::Classic, _) | (_, 0) => TrapKind::Home,
            (_, 1) => TrapKind::Freeze,
            (_, 2) => TrapKind::Swap,
            _ => TrapKind::Steal,
        };
        log.extend(game.place_trap(seat, cells, real, kind).unwrap());
        markers.push((seat, cells, real, kind));
    }
    let time_up = 40 + dice.next(40);
    let mut steps = 0;
    while game.phase() != Phase::Over {
        steps += 1;
        if options.length == Length::Blitz && steps == time_up {
            log.extend(game.time_up().unwrap());
        }
        let seat = game.turn();
        if game.phase() == Phase::Rolling {
            let roll = [dice.next(6) as u8 + 1, dice.next(6) as u8 + 1];
            log.extend(game.roll(seat, roll).unwrap());
        } else {
            let legal = game.legal_moves();
            let chosen = legal[dice.next(legal.len())];
            moves.push((game.clone(), chosen));
            log.extend(game.play(seat, chosen).unwrap());
        }
    }
    let view = game.view(None);
    let ended_at = SystemTime::now();
    Played {
        record: GameRecord {
            mode: GameMode::Online,
            game_no: 1,
            started_at: ended_at - Duration::from_secs(100),
            ended_at,
            finished: true,
            players: seats.map(|s| bot(s, "easy")).to_vec(),
            options,
            markers,
            events: events(&log),
            ranking: view.ranking,
            winners: view.winners,
        },
        end: game,
        moves,
    }
}

/// The owners whose fakes a move springs, found by really playing it.
pub fn fakes_hit(before: &Game, mv: Move) -> Vec<u8> {
    let mut game = before.clone();
    let events = game.play(game.turn(), mv).unwrap();
    let owners = events.iter().filter_map(|e| match e {
        Event::Bluffed { owner, .. } => Some(*owner),
        _ => None,
    });
    owners.collect()
}
