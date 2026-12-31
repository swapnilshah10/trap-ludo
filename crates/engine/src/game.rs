//! The state machine: placing, rolling, moving, over.

use crate::{
    BonusReason, Cell, Event, GameView, HOME, Layout, Length, MAX_ROLLS_PER_TURN, MarkerView, Move,
    Options, Phase, Progress, RuleError, Seat, SeatView, TrapKind, Traps, YARD, cell_of,
    progress_at,
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Player {
    pub(crate) seat: Seat,
    pub(crate) placed: bool,
    pub(crate) tokens: [Progress; 2],
    /// Misses the next turn.
    pub(crate) frozen: bool,
}

impl Player {
    fn total(&self) -> i16 {
        self.tokens.iter().map(|&t| i16::from(t)).sum()
    }

    fn home(&self) -> usize {
        self.tokens.iter().filter(|&&t| t == HOME).count()
    }

    fn furthest(&self) -> Progress {
        self.tokens[0].max(self.tokens[1])
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Marker {
    pub(crate) id: u8,
    pub(crate) owner: Seat,
    pub(crate) cell: Cell,
    pub(crate) real: bool,
    /// Means nothing on a fake.
    pub(crate) kind: TrapKind,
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
    pub(crate) winners: Vec<Seat>,
    pub(crate) options: Options,
    /// A solo run against markers that nobody owns or knows.
    pub(crate) daily: bool,
    pub(crate) rolls_total: u32,
    /// The seat that started. A round ends before its next turn.
    pub(crate) first: Seat,
    /// The seat whose place in the round is being played. It differs from
    /// `turn` only while a stolen turn is played.
    pub(crate) slot: Seat,
    /// Blitz: the game ends with the current round.
    pub(crate) last_round: bool,
}

impl Game {
    /// A classic game. Starts in `Placing`. Seats are played in ascending order.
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
                    frozen: false,
                })
                .collect(),
            markers: Vec::new(),
            turn: first,
            dice: None,
            rolls_used: 0,
            ranking: Vec::new(),
            winners: Vec::new(),
            options: Options::default(),
            daily: false,
            rolls_total: 0,
            first,
            slot: first,
            last_round: false,
        }
    }

    /// Like [`Game::new`], with room options. `BadOptions` if teams are asked
    /// for without all four seats.
    ///
    /// # Panics
    /// Like [`Game::new`].
    pub fn with_options(
        seats: &[Seat],
        first: Seat,
        layout: Layout,
        options: Options,
    ) -> Result<Self, RuleError> {
        let mut game = Self::new(seats, first, layout);
        if options.teams && game.players.len() != 4 {
            return Err(RuleError::BadOptions);
        }
        game.options = options;
        Ok(game)
    }

    /// The run of one daily board, ready for the first roll.
    pub(crate) fn solo(layout: Layout, markers: Vec<Marker>) -> Self {
        let mut game = Self::new(&[0], 0, layout);
        game.players[0].placed = true;
        game.phase = Phase::Rolling;
        game.markers = markers;
        game.daily = true;
        game
    }

    /// Places a `Home` trap. `real` is the index into `cells`.
    pub fn place(
        &mut self,
        seat: Seat,
        cells: [Cell; 3],
        real: u8,
    ) -> Result<Vec<Event>, RuleError> {
        self.place_trap(seat, cells, real, TrapKind::Home)
    }

    /// Like [`Game::place`], with the kind of the real trap. Without mixed
    /// traps, any kind but `Home` is `BadMarkers`.
    pub fn place_trap(
        &mut self,
        seat: Seat,
        cells: [Cell; 3],
        real: u8,
        kind: TrapKind,
    ) -> Result<Vec<Event>, RuleError> {
        let player = self.index_of(seat)?;
        if self.phase != Phase::Placing {
            return Err(RuleError::WrongPhase);
        }
        if self.players[player].placed {
            return Err(RuleError::AlreadyPlaced);
        }
        if self.options.traps == Traps::Classic && kind != TrapKind::Home {
            return Err(RuleError::BadMarkers);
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
                kind,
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
        self.rolls_total += 1;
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

        self.players[player].tokens[token as usize] = to;
        let mut captured = false;
        if let Some(cell) = cell_of(seat, to) {
            match self.spring_markers(seat, token, cell, &mut events) {
                Some((TrapKind::Home, _)) => {
                    self.players[player].tokens[token as usize] = YARD;
                    self.roll_again_or_pass(Some(BonusReason::Trapped), &mut events);
                    return Ok(events);
                }
                Some((TrapKind::Freeze, _)) => {
                    self.players[player].frozen = true;
                    self.pass_turn(&mut events);
                    return Ok(events);
                }
                Some((TrapKind::Swap, owner)) => {
                    self.swap(seat, token, owner, &mut events);
                    self.pass_turn(&mut events);
                    return Ok(events);
                }
                Some((TrapKind::Steal, owner)) => {
                    self.hand_over(seat, owner, &mut events);
                    return Ok(events);
                }
                None => captured = self.capture(seat, cell, &mut events),
            }
        }

        let reached_home = to == HOME;
        if reached_home {
            events.push(Event::ReachedHome { seat, token });
            if self.has_won(seat) {
                self.finish(Some(seat), &mut events);
                return Ok(events);
            }
        }
        let reason = if reached_home {
            Some(BonusReason::Home)
        } else if captured {
            Some(BonusReason::Capture)
        } else if pips == 6 {
            Some(BonusReason::Six)
        } else {
            None
        };
        self.roll_again_or_pass(reason, &mut events);
        Ok(events)
    }

    /// Blitz: the clock has run out. The round in progress is played to its
    /// end, and then the game ends by itself. Call it in `Rolling` or `Moving`,
    /// at any point of a turn. A second call does nothing and gives no events.
    pub fn time_up(&mut self) -> Result<Vec<Event>, RuleError> {
        if self.options.length != Length::Blitz {
            return Err(RuleError::BadOptions);
        }
        if !matches!(self.phase, Phase::Rolling | Phase::Moving) {
            return Err(RuleError::WrongPhase);
        }
        if std::mem::replace(&mut self.last_round, true) {
            return Ok(Vec::new());
        }
        Ok(vec![Event::TimeUp])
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

    pub fn options(&self) -> Options {
        self.options
    }

    /// Rolls by everyone so far. In a daily run this is also the index of the
    /// next dice pair, see [`crate::Daily::dice`].
    pub fn rolls_total(&self) -> u32 {
        self.rolls_total
    }

    /// The other seat of the team. `None` without teams.
    pub fn partner(&self, seat: Seat) -> Option<Seat> {
        (self.options.teams && seat < 4).then(|| (seat + 2) % 4)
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
                .filter(|m| self.phase != Phase::Placing || self.knows(viewer, m.owner))
                .map(|m| MarkerView {
                    id: m.id,
                    owner: m.owner,
                    cell: m.cell,
                    real: self.knows(viewer, m.owner).then_some(m.real),
                    kind: (m.real && self.knows(viewer, m.owner)).then_some(m.kind),
                })
                .collect(),
            turn: self.turn,
            dice: self.dice.filter(|_| self.phase == Phase::Moving),
            legal: self.legal_moves(),
            rolls_used: self.rolls_used,
            ranking: self.ranking.clone(),
            options: self.options,
            winners: self.winners.clone(),
            frozen: self
                .players
                .iter()
                .filter(|p| p.frozen)
                .map(|p| p.seat)
                .collect(),
            rolls_total: self.rolls_total,
        }
    }

    /// Whether the viewer may know which marker of `owner` is real.
    fn knows(&self, viewer: Option<Seat>, owner: Seat) -> bool {
        !self.daily && viewer.is_some_and(|v| self.same_side(v, owner))
    }

    fn same_side(&self, a: Seat, b: Seat) -> bool {
        a == b || self.partner(a) == Some(b)
    }

    fn player(&self, seat: Seat) -> Option<&Player> {
        self.players.iter().find(|p| p.seat == seat)
    }

    fn player_mut(&mut self, seat: Seat) -> Option<&mut Player> {
        self.players.iter_mut().find(|p| p.seat == seat)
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

    /// Reveals and removes the opponent markers on `cell`. If one of them was
    /// real, returns what happens and through whose trap.
    ///
    /// Several real traps on one cell act as one: the owner who comes first in
    /// turn order after `seat` decides.
    fn spring_markers(
        &mut self,
        seat: Seat,
        token: u8,
        cell: Cell,
        events: &mut Vec<Event>,
    ) -> Option<(TrapKind, Seat)> {
        let partner = self.partner(seat);
        let hit = |m: &Marker| m.owner != seat && Some(m.owner) != partner && m.cell == cell;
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
        let traps: Vec<(Seat, TrapKind)> = self
            .markers
            .iter()
            .filter(|m| hit(m) && m.real)
            .map(|m| (m.owner, m.kind))
            .collect();
        let acting = traps
            .iter()
            .min_by_key(|(owner, _)| (owner + 4 - seat) % 4)
            .map(|&(owner, kind)| (self.effect(kind, seat, token, owner), owner));
        if let Some((kind, _)) = acting {
            events.extend(traps.iter().map(|&(owner, _)| Event::Trapped {
                seat,
                token,
                cell,
                owner,
                kind,
            }));
        }

        let daily = self.daily;
        let mut ids = Vec::new();
        self.markers.retain(|m| {
            // A daily board has two real traps, so the others can still bluff.
            let caught = !daily && traps.iter().any(|&(owner, _)| owner == m.owner);
            let gone = hit(m) || caught;
            if gone {
                ids.push(m.id);
            }
            !gone
        });
        if !ids.is_empty() {
            events.push(Event::MarkersRemoved { ids });
        }
        acting
    }

    /// What a trap really does. A swap needs a token to swap with, and a steal
    /// needs an owner who can still play. Without it they act as `Home`.
    fn effect(&self, kind: TrapKind, seat: Seat, token: u8, owner: Seat) -> TrapKind {
        let possible = match kind {
            TrapKind::Home | TrapKind::Freeze => true,
            TrapKind::Swap => self.best_swap(seat, token, owner).is_some(),
            TrapKind::Steal => self.player(owner).is_some_and(|p| p.home() < 2),
        };
        if possible { kind } else { TrapKind::Home }
    }

    /// The swap that moves the owner forward the most, as (owner's token, its
    /// new progress, the victim's new progress). Both must stay on cells that
    /// their seats can visit, and the victim must go back.
    fn best_swap(&self, seat: Seat, token: u8, owner: Seat) -> Option<(u8, Progress, Progress)> {
        let victim_from = self.player(seat)?.tokens[token as usize];
        let owner_to = progress_at(owner, cell_of(seat, victim_from)?)?;
        // The furthest gain is the token that is furthest behind.
        (0u8..)
            .zip(self.player(owner)?.tokens)
            .filter_map(|(i, from)| {
                let victim_to = progress_at(seat, cell_of(owner, from)?)?;
                (owner_to > from && victim_to < victim_from).then_some((from, i, victim_to))
            })
            .min()
            .map(|(_, i, victim_to)| (i, owner_to, victim_to))
    }

    fn swap(&mut self, seat: Seat, token: u8, owner: Seat, events: &mut Vec<Event>) {
        let Some((owner_token, owner_to, to)) = self.best_swap(seat, token, owner) else {
            return;
        };
        let mut set = |seat, token: u8, to| {
            self.player_mut(seat)
                .map(|p| std::mem::replace(&mut p.tokens[token as usize], to))
                .unwrap_or(to)
        };
        let from = set(seat, token, to);
        let owner_from = set(owner, owner_token, owner_to);
        events.push(Event::Swapped {
            seat,
            token,
            from,
            to,
            owner,
            owner_token,
            owner_from,
            owner_to,
        });
    }

    /// Sends every opponent token on `cell` to its yard, unless the cell is safe.
    fn capture(&mut self, by: Seat, cell: Cell, events: &mut Vec<Event>) -> bool {
        if self.layout.is_safe(cell) {
            return false;
        }
        let partner = self.partner(by);
        let mut any = false;
        let rivals = |p: &&mut Player| p.seat != by && Some(p.seat) != partner;
        for player in self.players.iter_mut().filter(rivals) {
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

    fn roll_again_or_pass(&mut self, reason: Option<BonusReason>, events: &mut Vec<Event>) {
        let seat = self.turn;
        // In teams a player can finish before the game does.
        let can_play = self.player(seat).is_some_and(|p| p.home() < 2);
        match reason {
            Some(reason) if can_play && !self.daily && self.rolls_used < MAX_ROLLS_PER_TURN => {
                self.dice = None;
                self.phase = Phase::Rolling;
                events.push(Event::Bonus { seat, reason });
            }
            _ => self.pass_turn(events),
        }
    }

    /// Ends the current turn and starts the next one that can be played. A
    /// stolen turn does not move the place in the round.
    pub(crate) fn pass_turn(&mut self, events: &mut Vec<Event>) {
        loop {
            let next = self
                .players
                .iter()
                .map(|p| p.seat)
                .find(|&s| s > self.slot)
                .unwrap_or(self.players[0].seat);
            if next == self.first && self.last_round {
                self.finish(None, events);
                return;
            }
            self.slot = next;
            if self.player(next).is_some_and(|p| p.home() < 2) && !self.thaw(next, events) {
                self.start_turn(next, events);
                return;
            }
        }
    }

    /// A steal trap: `by` plays now. The stolen turn is the next turn of `by`,
    /// so a frozen owner misses it.
    fn hand_over(&mut self, seat: Seat, by: Seat, events: &mut Vec<Event>) {
        events.push(Event::Stolen { seat, by });
        if self.thaw(by, events) {
            self.pass_turn(events);
        } else {
            self.start_turn(by, events);
        }
    }

    /// Uses up the missed turn of a frozen seat. Returns whether there was one.
    fn thaw(&mut self, seat: Seat, events: &mut Vec<Event>) -> bool {
        let frozen = self
            .player_mut(seat)
            .is_some_and(|p| std::mem::take(&mut p.frozen));
        if frozen {
            events.push(Event::Skipped { seat });
        }
        frozen
    }

    fn start_turn(&mut self, seat: Seat, events: &mut Vec<Event>) {
        self.turn = seat;
        self.dice = None;
        self.rolls_used = 0;
        self.phase = Phase::Rolling;
        events.push(Event::Turn { seat });
    }

    /// Two tokens home, or three of a team.
    fn has_won(&self, seat: Seat) -> bool {
        let home = |seat| self.player(seat).map_or(0, Player::home);
        match self.partner(seat) {
            Some(partner) => home(seat) + home(partner) >= 3,
            None => home(seat) == 2,
        }
    }

    /// Ends the game. `winner` brought the last token home. Without it the
    /// time is up and the highest total wins.
    fn finish(&mut self, winner: Option<Seat>, events: &mut Vec<Event>) {
        // Total, tokens home, furthest token, and in a blitz who moved later
        // in the round. A game without a clock keeps equal totals in seat
        // order, as the sort below is stable.
        let score = |sides: &[&Player]| {
            let total: i16 = sides.iter().map(|p| p.total()).sum();
            if self.options.length == Length::Normal {
                return (total, 0, 0, 0);
            }
            (
                total,
                sides.iter().map(|p| p.home()).sum::<usize>(),
                sides.iter().map(|p| p.furthest()).max().unwrap_or(YARD),
                sides
                    .iter()
                    .map(|p| (p.seat + 4 - self.first) % 4)
                    .max()
                    .unwrap_or(0),
            )
        };
        let team = |seat: Seat| -> Vec<&Player> {
            self.players
                .iter()
                .filter(|p| self.same_side(seat, p.seat))
                .collect()
        };
        let mut order: Vec<&Player> = self.players.iter().collect();
        order.sort_by_key(|p| {
            let won = winner.is_some_and(|w| self.same_side(w, p.seat));
            std::cmp::Reverse((won, score(&team(p.seat)), score(&[p])))
        });
        let ranking: Vec<Seat> = order.into_iter().map(|p| p.seat).collect();
        let best = ranking[0];
        self.winners = ranking
            .iter()
            .copied()
            .filter(|&s| self.same_side(best, s))
            .collect();
        self.ranking = ranking;
        self.phase = Phase::Over;
        self.dice = None;
        events.push(Event::Won {
            seat: best,
            seats: self.winners.clone(),
        });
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
