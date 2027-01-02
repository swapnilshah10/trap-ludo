//! Collects the record of one game while it is played.

use std::time::SystemTime;

use accounts::{GameMode, GameRecord, Identity, PlayerRecord, TimedEvent};
use engine::{Cell, Event, Game, Phase, Seat, TrapKind};
use tokio::time::Instant;

pub struct History {
    mode: GameMode,
    game_no: u32,
    started_at: SystemTime,
    started: Instant,
    /// In the order of the room's slots.
    players: Vec<PlayerRecord>,
    traps: Vec<(Seat, Cell, TrapKind)>,
    events: Vec<TimedEvent>,
    /// The current turn is already counted as an autopilot turn.
    turn_counted: bool,
}

impl History {
    pub fn new(mode: GameMode, game_no: usize, players: Vec<PlayerRecord>) -> Self {
        Self {
            mode,
            game_no: u32::try_from(game_no).unwrap_or(u32::MAX),
            started_at: SystemTime::now(),
            started: Instant::now(),
            players,
            traps: Vec::new(),
            events: Vec::new(),
            turn_counted: false,
        }
    }

    pub fn add(&mut self, game: &Game, events: &[Event]) {
        let ms = u32::try_from(self.started.elapsed().as_millis()).unwrap_or(u32::MAX);
        for event in events {
            match event {
                // Read now: a trap is gone once it fires.
                Event::PlacementDone => self.read_traps(game),
                Event::Turn { .. } => self.turn_counted = false,
                _ => {}
            }
            self.events.push(TimedEvent {
                ms,
                event: event.clone(),
            });
        }
    }

    /// Takes the traps from the game, so it does not matter who hid them: the
    /// player, a bot, or the server after a timeout.
    fn read_traps(&mut self, game: &Game) {
        self.traps = self
            .players
            .iter()
            .flat_map(|p| {
                let traps = game.traps_of(p.seat).into_iter();
                traps.map(|(cell, kind)| (p.seat, cell, kind))
            })
            .collect();
    }

    /// The server rolls or moves for the human in slot `i`.
    pub fn autopilot(&mut self, i: usize) {
        if !std::mem::replace(&mut self.turn_counted, true) {
            self.players[i].autopilot_turns += 1;
        }
    }

    pub fn left(&mut self, i: usize) {
        self.players[i].left_early = true;
    }

    pub fn identified(&mut self, i: usize, identity: &Identity) {
        if let Some(old) = &mut self.players[i].identity {
            old.clone_from(identity);
        }
    }

    pub fn finish(mut self, game: &Game) -> GameRecord {
        let view = game.view(None);
        let over = view.phase == Phase::Over;
        // Once the first place is decided the game counts, also when nobody
        // stayed until the last one was.
        let finished = !view.ranking.is_empty();
        if game.phase() == Phase::Placing {
            self.read_traps(game);
        }
        if !over {
            // Nobody stayed, whether they pressed "leave" or closed the page.
            for p in self.players.iter_mut().filter(|p| p.bot.is_none()) {
                p.left_early |= !view.ranking.contains(&p.seat);
            }
        }
        let (ranking, winners) = match view.ranking.first() {
            Some(&first) if !over => (game.standings(), vec![first]),
            _ => (view.ranking, view.winners),
        };
        GameRecord {
            mode: self.mode,
            game_no: self.game_no,
            started_at: self.started_at,
            // Not `now()`: the system clock may have been set in the meantime.
            ended_at: self.started_at + self.started.elapsed(),
            finished,
            players: self.players,
            traps: self.traps,
            events: self.events,
            ranking,
            options: view.options,
            winners,
        }
    }
}
