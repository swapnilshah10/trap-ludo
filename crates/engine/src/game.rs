//! The state machine: placing, rolling, moving, over.

use crate::{
    BonusReason, Cell, Event, GameView, HOME, Layout, Length, MAX_PIECES, MAX_ROLLS_PER_TURN,
    MIN_PIECES, Move, Near, Options, Phase, Progress, RuleError, Seat, SeatView, TrapKind, Traps,
    Unsprung, YARD, cell_of, progress_at, traps_each,
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Player {
    pub(crate) seat: Seat,
    pub(crate) placed: bool,
    pub(crate) tokens: Vec<Progress>,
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
        self.tokens.iter().copied().max().unwrap_or(YARD)
    }
}

/// A trap that has not fired yet. No view holds it before the game is over.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Trap {
    pub(crate) owner: Seat,
    pub(crate) cell: Cell,
    pub(crate) kind: TrapKind,
    pub(crate) near: Option<Near>,
}

/// One game from placement to the win. A rejected call never changes it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Game {
    pub(crate) layout: Layout,
    pub(crate) phase: Phase,
    /// In seat order, which is also the turn order.
    pub(crate) players: Vec<Player>,
    /// In seat order of the owners, so the order of placing leaves no trace.
    pub(crate) traps: Vec<Trap>,
    pub(crate) turn: Seat,
    pub(crate) die: Option<u8>,
    pub(crate) rolls_used: u8,
    /// Until the game is over: the seats that have finished, best first.
    pub(crate) ranking: Vec<Seat>,
    pub(crate) winners: Vec<Seat>,
    pub(crate) options: Options,
    /// A solo run against traps that belong to no player.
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
                    tokens: start_tokens(Options::default().pieces),
                    frozen: false,
                })
                .collect(),
            traps: Vec::new(),
            turn: first,
            die: None,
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
    /// for without all four seats, or `pieces` is not 1 to 4.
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
        let pieces = MIN_PIECES..=MAX_PIECES;
        if !pieces.contains(&options.pieces) || (options.teams && game.players.len() != 4) {
            return Err(RuleError::BadOptions);
        }
        game.options = options;
        for player in &mut game.players {
            player.tokens = start_tokens(options.pieces);
        }
        Ok(game)
    }

    /// The run of one daily board, ready for the first roll.
    pub(crate) fn solo(layout: Layout, traps: Vec<Trap>) -> Self {
        let mut game = Self::new(&[0], 0, layout);
        game.players[0].placed = true;
        game.phase = Phase::Rolling;
        game.traps = traps;
        game.daily = true;
        game
    }

    /// Hides a `Home` trap. Call it once for each of the [`traps_each`] traps.
    pub fn place(&mut self, seat: Seat, cell: Cell) -> Result<Vec<Event>, RuleError> {
        self.place_trap(seat, cell, TrapKind::Home)
    }

    /// Like [`Game::place`], with the kind of the trap. Without mixed traps,
    /// any kind but `Home` is `BadTrap`.
    pub fn place_trap(
        &mut self,
        seat: Seat,
        cell: Cell,
        kind: TrapKind,
    ) -> Result<Vec<Event>, RuleError> {
        let player = self.index_of(seat)?;
        if self.phase != Phase::Placing {
            return Err(RuleError::WrongPhase);
        }
        if self.players[player].placed {
            return Err(RuleError::AlreadyPlaced);
        }
        let allowed = self.options.traps == Traps::Mixed || kind == TrapKind::Home;
        if !allowed || !self.open_cells(seat).contains(&cell) {
            return Err(RuleError::BadTrap);
        }
        self.traps.push(Trap {
            owner: seat,
            cell,
            kind,
            near: None,
        });
        self.traps.sort_unstable_by_key(|t| (t.owner, t.cell));
        self.players[player].placed = self.hidden(seat) == traps_each(self.options.pieces);

        let mut events = vec![Event::Placed { seat }];
        if self.players.iter().all(|p| p.placed) {
            self.phase = Phase::Rolling;
            events.push(Event::PlacementDone);
            events.push(Event::Turn { seat: self.turn });
        }
        Ok(events)
    }

    /// The traps of `seat` that have not fired. They are a secret: only for the
    /// record of a game on the server, never for a message to anybody.
    pub fn traps_of(&self, seat: Seat) -> Vec<(Cell, TrapKind)> {
        let own = self.traps.iter().filter(|t| t.owner == seat);
        own.map(|t| (t.cell, t.kind)).collect()
    }

    /// Where `seat` can hide its next trap: not on its own first one. This tells
    /// where that is, so it is only for who places for the seat.
    pub fn open_cells(&self, seat: Seat) -> Vec<Cell> {
        let taken = |c| self.traps.iter().any(|t| t.owner == seat && t.cell == c);
        let cells = self.layout.placeable.iter().copied();
        cells.filter(|&c| !taken(c)).collect()
    }

    fn hidden(&self, seat: Seat) -> u8 {
        self.traps.iter().filter(|t| t.owner == seat).count() as u8
    }

    /// The die is 1..=6 and comes from the caller. With no legal move the turn
    /// passes at once: the events hold `NoMove` then `Turn`.
    pub fn roll(&mut self, seat: Seat, die: u8) -> Result<Vec<Event>, RuleError> {
        self.check_actor(seat, Phase::Rolling)?;
        if !(1..=6).contains(&die) {
            return Err(RuleError::BadDice);
        }
        self.die = Some(die);
        self.rolls_used += 1;
        self.rolls_total += 1;
        self.phase = Phase::Moving;

        let mut events = vec![Event::Rolled { seat, die }];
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
        let pips = self.die.ok_or(RuleError::WrongPhase)?;
        let token = mv.token;
        let from = self.players[player].tokens[token as usize];
        let mut to = target(from, pips).ok_or(RuleError::IllegalMove)?;
        let mut events = vec![Event::Moved {
            seat,
            token,
            from,
            to,
        }];

        let landing = to;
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
        self.note_near(seat, from, landing, to);

        self.players[player].tokens[token as usize] = to;
        let mut captured = false;
        if let Some(cell) = cell_of(seat, to) {
            match self.spring_traps(seat, token, cell, &mut events) {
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
            if self.options.teams {
                if self.team_has_won(seat) {
                    self.finish(Some(seat), &mut events);
                    return Ok(events);
                }
            } else if self.players[player].home() == self.pieces() {
                self.take_place(seat, &mut events);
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

    /// Moves of the player to move, ordered by token. Empty outside `Moving`.
    pub fn legal_moves(&self) -> Vec<Move> {
        let (Phase::Moving, Some(die)) = (self.phase, self.die) else {
            return Vec::new();
        };
        let Some(player) = self.player(self.turn) else {
            return Vec::new();
        };
        (0u8..)
            .zip(&player.tokens)
            .filter(|&(_, &from)| target(from, die).is_some())
            .map(|(token, _)| Move { token })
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
    /// next die, see [`crate::Daily::die`].
    pub fn rolls_total(&self) -> u32 {
        self.rolls_total
    }

    /// The other seat of the team. `None` without teams.
    pub fn partner(&self, seat: Seat) -> Option<Seat> {
        (self.options.teams && seat < 4).then(|| (seat + 2) % 4)
    }

    /// Whether the place of `seat` is decided. Always `false` in teams until
    /// the game is over.
    pub fn has_finished(&self, seat: Seat) -> bool {
        self.ranking.contains(&seat)
    }

    /// All seats, best first, as if the game ended now: who has finished, then
    /// the others by total progress.
    pub fn standings(&self) -> Vec<Seat> {
        if self.phase == Phase::Over {
            self.ranking.clone()
        } else {
            self.order(None)
        }
    }

    /// `false` for a seat that is not in the game.
    pub fn has_placed(&self, seat: Seat) -> bool {
        self.index_of(seat).is_ok_and(|p| self.players[p].placed)
    }

    /// `None` is a spectator or shared screen. No view holds a trap before the
    /// game is over, so today every viewer gets the same.
    pub fn view(&self, _viewer: Option<Seat>) -> GameView {
        GameView {
            phase: self.phase,
            layout: self.layout.clone(),
            seats: self
                .players
                .iter()
                .map(|p| SeatView {
                    seat: p.seat,
                    placed: p.placed,
                    armed: self.hidden(p.seat) > 0,
                    traps: self.hidden(p.seat),
                    tokens: p.tokens.clone(),
                })
                .collect(),
            turn: self.turn,
            die: self.die.filter(|_| self.phase == Phase::Moving),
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
            traps_each: traps_each(self.options.pieces),
            unsprung: if self.phase == Phase::Over && !self.daily {
                let trap = |t: &Trap| Unsprung {
                    owner: t.owner,
                    cell: t.cell,
                    kind: t.kind,
                    near: t.near,
                };
                self.traps.iter().map(trap).collect()
            } else {
                Vec::new()
            },
        }
    }

    /// Remembers who came close to which trap, for the results. `landing` is
    /// where the die led, and `to` is where the token stopped after a slide.
    fn note_near(&mut self, seat: Seat, from: Progress, landing: Progress, to: Progress) {
        let partner = self.partner(seat);
        for t in &mut self.traps {
            if t.owner == seat || Some(t.owner) == partner {
                continue;
            }
            let Some(at) = progress_at(seat, t.cell) else {
                continue;
            };
            let beside = (to - at).abs() == 1;
            // A token that leaves the yard passes nothing.
            let over = from != YARD && from < at && at < landing;
            if beside || (over && !t.near.is_some_and(|n| n.beside)) {
                t.near = Some(Near { seat, beside });
            }
        }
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

    /// Fires and uses up the opponent traps on `cell`. Returns what happens
    /// and through whose trap.
    ///
    /// Several traps on one cell act as one: the owner who comes first in turn
    /// order after `seat` decides.
    fn spring_traps(
        &mut self,
        seat: Seat,
        token: u8,
        cell: Cell,
        events: &mut Vec<Event>,
    ) -> Option<(TrapKind, Seat)> {
        let partner = self.partner(seat);
        let hit = |t: &Trap| t.owner != seat && Some(t.owner) != partner && t.cell == cell;
        let sprung: Vec<(Seat, TrapKind)> = self
            .traps
            .iter()
            .filter(|t| hit(t))
            .map(|t| (t.owner, t.kind))
            .collect();
        let (owner, kind) = sprung
            .iter()
            .copied()
            .min_by_key(|(owner, _)| (owner + 4 - seat) % 4)?;
        let kind = self.effect(kind, seat, token, owner);
        events.extend(sprung.iter().map(|&(owner, _)| Event::Trapped {
            seat,
            token,
            cell,
            owner,
            kind,
        }));
        self.traps.retain(|t| !hit(t));
        Some((kind, owner))
    }

    /// What a trap really does. A swap needs a token to swap with, and a steal
    /// needs an owner who can still play. Without it they act as `Home`.
    fn effect(&self, kind: TrapKind, seat: Seat, token: u8, owner: Seat) -> TrapKind {
        let possible = match kind {
            TrapKind::Home | TrapKind::Freeze => true,
            TrapKind::Swap => self.best_swap(seat, token, owner).is_some(),
            TrapKind::Steal => self.player(owner).is_some_and(|p| p.home() < self.pieces()),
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
            .zip(self.player(owner)?.tokens.iter().copied())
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
        // In teams a player can have all tokens home before the team has won.
        let can_play = self.player(seat).is_some_and(|p| p.home() < self.pieces());
        match reason {
            Some(reason) if can_play && !self.daily && self.rolls_used < MAX_ROLLS_PER_TURN => {
                self.die = None;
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
            if self.player(next).is_some_and(|p| p.home() < self.pieces())
                && !self.thaw(next, events)
            {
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
        self.die = None;
        self.rolls_used = 0;
        self.phase = Phase::Rolling;
        events.push(Event::Turn { seat });
    }

    fn pieces(&self) -> usize {
        usize::from(self.options.pieces)
    }

    /// All tokens of the team home but one.
    fn team_has_won(&self, seat: Seat) -> bool {
        let team = self.players.iter().filter(|p| self.same_side(seat, p.seat));
        team.map(Player::home).sum::<usize>() >= 2 * self.pieces() - 1
    }

    /// `seat` has all tokens home. The others play on while there is a place
    /// to play for, so the game ends when only one of them is left.
    fn take_place(&mut self, seat: Seat, events: &mut Vec<Event>) {
        self.ranking.push(seat);
        if self.ranking.len() + 1 >= self.players.len() {
            self.finish(None, events);
            return;
        }
        events.push(Event::Finished {
            seat,
            place: self.ranking.len() as u8,
        });
        self.pass_turn(events);
    }

    /// Ends the game. `winner` is a seat of the team that has won. Without it,
    /// see [`Game::order`].
    fn finish(&mut self, winner: Option<Seat>, events: &mut Vec<Event>) {
        let ranking = self.order(winner);
        let best = ranking[0];
        self.winners = ranking
            .iter()
            .copied()
            .filter(|&s| self.same_side(best, s))
            .collect();
        self.ranking = ranking;
        self.phase = Phase::Over;
        self.die = None;
        events.push(Event::Won {
            seat: best,
            seats: self.winners.clone(),
        });
    }

    /// All seats, best first: the team of `winner`, then who has finished, in
    /// that order, then the highest total.
    fn order(&self, winner: Option<Seat>) -> Vec<Seat> {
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
            let place = self.ranking.iter().position(|&s| s == p.seat);
            // Larger is better: 0 for who has not finished.
            let finished = place.map_or(0, |i| self.players.len() - i);
            std::cmp::Reverse((won, finished, score(&team(p.seat)), score(&[p])))
        });
        order.into_iter().map(|p| p.seat).collect()
    }
}

/// Token 0 on the start cell, the others in the yard.
fn start_tokens(pieces: u8) -> Vec<Progress> {
    let mut tokens = vec![YARD; usize::from(pieces)];
    tokens[0] = 0;
    tokens
}

/// Where `pips` take a token before any slide, or `None` if it cannot move.
fn target(from: Progress, pips: u8) -> Option<Progress> {
    if from == YARD {
        return matches!(pips, 1 | 6).then_some(0);
    }
    let to = from + pips as Progress;
    (from != HOME && to <= HOME).then_some(to)
}
