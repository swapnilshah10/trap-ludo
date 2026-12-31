//! The state machine: placing, rolling, moving, over.

use crate::{
    BonusReason, Cell, Event, GameView, HOME, Layout, MAX_ROLLS_PER_TURN, MarkerView, Move, Phase,
    Progress, RuleError, Seat, SeatView, YARD, cell_of,
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Player {
    pub(crate) seat: Seat,
    pub(crate) placed: bool,
    pub(crate) tokens: [Progress; 2],
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Marker {
    pub(crate) id: u8,
    pub(crate) owner: Seat,
    pub(crate) cell: Cell,
    pub(crate) real: bool,
}

/// One game from placement to the win. A rejected call never changes it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Game {
    pub(crate) layout: Layout,
    pub(crate) phase: Phase,
    /// In seat order, which is also the turn order.
    pub(crate) players: Vec<Player>,
    /// In id order.
    pub(crate) markers: Vec<Marker>,
    pub(crate) turn: Seat,
    pub(crate) dice: Option<[u8; 2]>,
    pub(crate) rolls_used: u8,
    pub(crate) ranking: Vec<Seat>,
}

impl Game {
    /// Starts in `Placing`. Seats are played in ascending order.
    ///
    /// # Panics
    /// If a seat is above 3, or `first` is not one of `seats`.
    pub fn new(seats: &[Seat], first: Seat, layout: Layout) -> Self {
        let mut seats = seats.to_vec();
        seats.sort_unstable();
        seats.dedup();
        assert!(seats.iter().all(|&s| s < 4), "seats must be 0 to 3");
        assert!(seats.contains(&first), "the first seat must be in the game");
        Game {
            layout,
            phase: Phase::Placing,
            players: seats
                .into_iter()
                .map(|seat| Player {
                    seat,
                    placed: false,
                    tokens: [0, YARD],
                })
                .collect(),
            markers: Vec::new(),
            turn: first,
            dice: None,
            rolls_used: 0,
            ranking: Vec::new(),
        }
    }

    /// `real` is the index into `cells`.
    pub fn place(
        &mut self,
        seat: Seat,
        cells: [Cell; 3],
        real: u8,
    ) -> Result<Vec<Event>, RuleError> {
        let player = self.index_of(seat)?;
        if self.phase != Phase::Placing {
            return Err(RuleError::WrongPhase);
        }
        if self.players[player].placed {
            return Err(RuleError::AlreadyPlaced);
        }
        let real_cell = *cells.get(real as usize).ok_or(RuleError::BadMarkers)?;
        let mut sorted = cells;
        sorted.sort_unstable();
        let distinct = sorted[0] != sorted[1] && sorted[1] != sorted[2];
        if !distinct || !sorted.iter().all(|c| self.layout.placeable.contains(c)) {
            return Err(RuleError::BadMarkers);
        }

        // Ids follow the owner's cells in sorted order, so neither the id nor
        // the list position depends on which marker is real or on the order in
        // which the cells were sent. They also stay the same after placement.
        for (rank, cell) in (0u8..).zip(sorted) {
            self.markers.push(Marker {
                id: seat * 3 + rank,
                owner: seat,
                cell,
                real: cell == real_cell,
            });
        }
        self.markers.sort_unstable_by_key(|m| m.id);
        self.players[player].placed = true;

        let mut events = vec![Event::Placed { seat }];
        if self.players.iter().all(|p| p.placed) {
            self.phase = Phase::Rolling;
            events.push(Event::PlacementDone);
            events.push(Event::Turn { seat: self.turn });
        }
        Ok(events)
    }

    /// Dice are 1..=6 and come from the caller. With no legal move the turn
    /// passes at once: the events hold `NoMove` then `Turn`.
    pub fn roll(&mut self, seat: Seat, dice: [u8; 2]) -> Result<Vec<Event>, RuleError> {
        self.check_actor(seat, Phase::Rolling)?;
        if !dice.iter().all(|d| (1..=6).contains(d)) {
            return Err(RuleError::BadDice);
        }
        self.dice = Some(dice);
        self.rolls_used += 1;
        self.phase = Phase::Moving;

        let mut events = vec![Event::Rolled { seat, dice }];
        if self.legal_moves().is_empty() {
            events.push(Event::NoMove { seat });
            self.pass_turn(&mut events);
        }
        Ok(events)
    }

    /// Accepts exactly the moves in [`Game::legal_moves`].
    pub fn play(&mut self, seat: Seat, mv: Move) -> Result<Vec<Event>, RuleError> {
        let player = self.check_actor(seat, Phase::Moving)?;
        if !self.legal_moves().contains(&mv) {
            return Err(RuleError::IllegalMove);
        }
        let dice = self.dice.ok_or(RuleError::WrongPhase)?;
        let pips = dice[mv.die as usize];
        let token = mv.token;
        let from = self.players[player].tokens[token as usize];
        let mut to = target(from, pips).ok_or(RuleError::IllegalMove)?;
        let mut events = vec![Event::Moved {
            seat,
            token,
            die: mv.die,
            from,
            to,
        }];

        if let Some((kind, end)) = self.layout.slide(seat, to) {
            events.push(Event::Slid {
                seat,
                token,
                kind,
                from: to,
                to: end,
            });
            to = end;
        }

        let mut trapped = false;
        let mut captured = false;
        if let Some(cell) = cell_of(seat, to) {
            trapped = self.spring_markers(seat, token, cell, &mut events);
            captured = !trapped && self.capture(seat, cell, &mut events);
        }
        self.players[player].tokens[token as usize] = if trapped { YARD } else { to };

        let reached_home = to == HOME;
        if reached_home {
            events.push(Event::ReachedHome { seat, token });
        }
        if self.players[player].tokens == [HOME; 2] {
            self.finish(seat, &mut events);
            return Ok(events);
        }

        let reason = if trapped {
            Some(BonusReason::Trapped)
        } else if reached_home {
            Some(BonusReason::Home)
        } else if captured {
            Some(BonusReason::Capture)
        } else if pips == 6 {
            Some(BonusReason::Six)
        } else {
            None
        };
        match reason {
            Some(reason) if self.rolls_used < MAX_ROLLS_PER_TURN => {
                self.dice = None;
                self.phase = Phase::Rolling;
                events.push(Event::Bonus { seat, reason });
            }
            _ => self.pass_turn(&mut events),
        }
        Ok(events)
    }

    /// Moves of the player to move, ordered by token then die. Empty outside
    /// `Moving`. When both dice are equal only die 0 is listed, and `play`
    /// rejects die 1, so there is one way to name each move.
    pub fn legal_moves(&self) -> Vec<Move> {
        let (Phase::Moving, Some(dice)) = (self.phase, self.dice) else {
            return Vec::new();
        };
        let Ok(player) = self.index_of(self.turn) else {
            return Vec::new();
        };
        let dies = if dice[0] == dice[1] { 0..1u8 } else { 0..2u8 };
        (0u8..)
            .zip(self.players[player].tokens)
            .flat_map(|(token, from)| dies.clone().map(move |die| (Move { token, die }, from)))
            .filter(|(mv, from)| target(*from, dice[mv.die as usize]).is_some())
            .map(|(mv, _)| mv)
            .collect()
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    /// The seat to move. During `Placing` it is the seat that will start.
    pub fn turn(&self) -> Seat {
        self.turn
    }

    /// `false` for a seat that is not in the game.
    pub fn has_placed(&self, seat: Seat) -> bool {
        self.index_of(seat).is_ok_and(|p| self.players[p].placed)
    }

    /// `None` is a spectator or shared screen: no secrets at all.
    pub fn view(&self, viewer: Option<Seat>) -> GameView {
        GameView {
            phase: self.phase,
            layout: self.layout.clone(),
            seats: self
                .players
                .iter()
                .map(|p| SeatView {
                    seat: p.seat,
                    placed: p.placed,
                    tokens: p.tokens,
                })
                .collect(),
            markers: self
                .markers
                .iter()
                .filter(|m| self.phase != Phase::Placing || viewer == Some(m.owner))
                .map(|m| MarkerView {
                    id: m.id,
                    owner: m.owner,
                    cell: m.cell,
                    real: (viewer == Some(m.owner)).then_some(m.real),
                })
                .collect(),
            turn: self.turn,
            dice: self.dice.filter(|_| self.phase == Phase::Moving),
            legal: self.legal_moves(),
            rolls_used: self.rolls_used,
            ranking: self.ranking.clone(),
        }
    }

    fn index_of(&self, seat: Seat) -> Result<usize, RuleError> {
        self.players
            .iter()
            .position(|p| p.seat == seat)
            .ok_or(RuleError::UnknownSeat)
    }

    fn check_actor(&self, seat: Seat, phase: Phase) -> Result<usize, RuleError> {
        let player = self.index_of(seat)?;
        if self.phase != phase {
            Err(RuleError::WrongPhase)
        } else if self.turn != seat {
            Err(RuleError::NotYourTurn)
        } else {
            Ok(player)
        }
    }

    /// Reveals and removes the opponent markers on `cell`. Returns whether one
    /// of them was real.
    fn spring_markers(
        &mut self,
        seat: Seat,
        token: u8,
        cell: Cell,
        events: &mut Vec<Event>,
    ) -> bool {
        let hit = |m: &Marker| m.owner != seat && m.cell == cell;
        // Fakes are reported first, so that a trap is the last thing shown
        // before the token leaves the cell.
        events.extend(
            self.markers
                .iter()
                .filter(|m| hit(m) && !m.real)
                .map(|m| Event::Bluffed {
                    seat,
                    token,
                    cell,
                    owner: m.owner,
                }),
        );
        let trappers: Vec<Seat> = self
            .markers
            .iter()
            .filter(|m| hit(m) && m.real)
            .map(|m| m.owner)
            .collect();
        events.extend(trappers.iter().map(|&owner| Event::Trapped {
            seat,
            token,
            cell,
            owner,
        }));

        let mut ids = Vec::new();
        self.markers.retain(|m| {
            let gone = hit(m) || trappers.contains(&m.owner);
            if gone {
                ids.push(m.id);
            }
            !gone
        });
        if !ids.is_empty() {
            events.push(Event::MarkersRemoved { ids });
        }
        !trappers.is_empty()
    }

    /// Sends every opponent token on `cell` to its yard, unless the cell is safe.
    fn capture(&mut self, by: Seat, cell: Cell, events: &mut Vec<Event>) -> bool {
        if self.layout.is_safe(cell) {
            return false;
        }
        let mut any = false;
        for player in self.players.iter_mut().filter(|p| p.seat != by) {
            let seat = player.seat;
            for (token, progress) in (0u8..).zip(player.tokens.iter_mut()) {
                if cell_of(seat, *progress) == Some(cell) {
                    *progress = YARD;
                    any = true;
                    events.push(Event::Captured {
                        by,
                        seat,
                        token,
                        cell,
                    });
                }
            }
        }
        any
    }

    fn pass_turn(&mut self, events: &mut Vec<Event>) {
        let next = self
            .players
            .iter()
            .map(|p| p.seat)
            .find(|&s| s > self.turn)
            .unwrap_or(self.players[0].seat);
        self.turn = next;
        self.dice = None;
        self.rolls_used = 0;
        self.phase = Phase::Rolling;
        events.push(Event::Turn { seat: next });
    }

    fn finish(&mut self, winner: Seat, events: &mut Vec<Event>) {
        self.phase = Phase::Over;
        self.dice = None;
        // The winner has the highest possible total, so it always comes first.
        // The sort is stable: equal totals stay in seat order.
        let mut order: Vec<&Player> = self.players.iter().collect();
        order.sort_by_key(|p| {
            std::cmp::Reverse(p.tokens.iter().map(|&t| i16::from(t)).sum::<i16>())
        });
        self.ranking = order.into_iter().map(|p| p.seat).collect();
        events.push(Event::Won { seat: winner });
    }
}

/// Where `pips` take a token before any slide, or `None` if it cannot move.
fn target(from: Progress, pips: u8) -> Option<Progress> {
    if from == YARD {
        return matches!(pips, 1 | 6).then_some(0);
    }
    let to = from + pips as Progress;
    (from != HOME && to <= HOME).then_some(to)
}
