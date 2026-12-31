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
    markers: Vec<(Seat, [Cell; 3], u8, TrapKind)>,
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
            markers: Vec::new(),
            events: Vec::new(),
            turn_counted: false,
        }
    }

    pub fn add(&mut self, game: &Game, events: &[Event]) {
        let ms = u32::try_from(self.started.elapsed().as_millis()).unwrap_or(u32::MAX);
        for event in events {
            match event {
                // Read now: markers disappear from the board during the game.
                Event::PlacementDone => self.read_markers(game),
                Event::Turn { .. } => self.turn_counted = false,
                _ => {}
            }
            self.events.push(TimedEvent {
                ms,
                event: event.clone(),
            });
        }
    }

    /// Takes the markers from each owner's own view, so it does not matter who
    /// placed them: the player, a bot, or the server after a timeout.
    fn read_markers(&mut self, game: &Game) {
        self.markers = self
            .players
            .iter()
            .filter_map(|p| {
                let view = game.view(Some(p.seat));
                let own: Vec<_> = view.markers.iter().filter(|m| m.owner == p.seat).collect();
                let cells = own.iter().map(|m| m.cell).collect::<Vec<_>>();
                let real = own.iter().position(|m| m.real == Some(true))?;
                Some((
                    p.seat,
                    cells.try_into().ok()?,
                    u8::try_from(real).ok()?,
                    own[real].kind.unwrap_or_default(),
                ))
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
        let finished = game.phase() == Phase::Over;
        if game.phase() == Phase::Placing {
            self.read_markers(game);
        }
        if !finished {
            // Nobody stayed, whether they pressed "leave" or closed the page.
            for p in self.players.iter_mut().filter(|p| p.bot.is_none()) {
                p.left_early = true;
            }
        }
        let view = game.view(None);
        GameRecord {
            mode: self.mode,
            game_no: self.game_no,
            started_at: self.started_at,
            // Not `now()`: the system clock may have been set in the meantime.
            ended_at: self.started_at + self.started.elapsed(),
            finished,
            players: self.players,
            markers: self.markers,
            events: self.events,
            ranking: view.ranking,
            options: view.options,
            winners: view.winners,
        }
    }
}
