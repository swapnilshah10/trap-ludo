//! One table with one screen. It follows crates/server/src/room.rs for a room
//! with a single connection: same messages, order and delays. What only makes
//! sense with other people is left out: joining, turn limits and the autopilot.

use bot::Level;
use engine::{
    Event, Game, Layout, Length, MAX_PIECES, MIN_PIECES, Move, Options, Phase, RuleError, Seat,
    TrapKind, seats_for,
};
use rand::{Rng, RngCore};
use serde::{Deserialize, Serialize};

use crate::proto::{
    CHAT_KEEP, ChatLine, ClientMsg, ErrorCode, Player, PlayerKind, RoomInfo, RoomMode, ServerMsg,
    chosen_seats_are_fair,
};
use crate::text::{clean_chat, clean_name};

/// Room codes of the server never contain L or O, so this one is never taken.
pub const CODE: &str = "LOCAL";
/// There is nobody to keep out, but the client expects a key.
pub const KEY: &str = "offline";
/// Raise this when a saved table can no longer be read.
const SAVE_VERSION: u32 = 3;

/// Fills open seats.
const STAND_IN: Level = Level::Medium;
const BOT_NAMES: [&str; 4] = ["Rocky", "Coco", "Ziggy", "Momo"];

// All times in milliseconds, as in crates/server/src/config.rs.
const BOT_ROLL_DELAY: u64 = 900;
const BOT_MOVE_DELAY: u64 = 1100;
const BOT_PLACE_DELAY: u64 = 1500;
/// For a roll and its move together.
const TURN: u64 = 30_000;
const BLITZ_TURN: u64 = 8000;
const BLITZ_CLOCK: u64 = 120_000;
const BLITZ_BOT_PERCENT: u64 = 50;
const REACT_EVERY: u64 = 1000;

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
enum Kind {
    Human,
    Bot(Level),
    Open,
}

#[derive(Clone, Serialize, Deserialize)]
struct Slot {
    seat: Seat,
    name: String,
    kind: Kind,
    wins: u32,
}

/// The blitz clock.
#[derive(Clone, Copy, Serialize, Deserialize)]
enum Clock {
    Off,
    /// Starts when all traps are hidden.
    Waiting(u64),
    /// Holds the end time.
    Running(u64),
    /// Nobody looks at the table.
    Paused(u64),
    /// Zero in the last round, or what was left at the end of the game.
    Stopped(u64),
}

/// Everything that goes into a game. Doing it again gives the same game, so
/// this is all that has to be saved.
#[derive(Clone, Copy, Serialize, Deserialize)]
enum Act {
    Place(Seat, u8, TrapKind),
    Roll(Seat, u8),
    Play(Seat, Move),
    TimeUp,
}

fn apply(game: &mut Game, act: Act) -> Result<Vec<Event>, RuleError> {
    match act {
        Act::Place(seat, cell, kind) => game.place_trap(seat, cell, kind),
        Act::Roll(seat, die) => game.roll(seat, die),
        Act::Play(seat, mv) => game.play(seat, mv),
        Act::TimeUp => game.time_up(),
    }
}

/// The part of a table that is saved.
#[derive(Serialize, Deserialize)]
struct Room {
    version: u32,
    mode: RoomMode,
    options: Options,
    slots: Vec<Slot>,
    games_played: usize,
    seq: u64,
    chat: Vec<ChatLine>,
    next_chat_id: u64,
    clock: Clock,
    /// Of the current game. Empty in the lobby and before the first trap.
    acts: Vec<Act>,
}

impl Room {
    /// Online the only person, on a shared screen the first.
    fn me(&self) -> &Slot {
        let person = self.slots.iter().find(|s| s.kind == Kind::Human);
        person.unwrap_or(&self.slots[0])
    }
}

pub struct Table {
    rng: Box<dyn RngCore>,
    now: u64,
    room: Option<Room>,
    game: Option<Game>,
    bot_at: Option<u64>,
    /// When the turn of a person ends.
    deadline: Option<u64>,
    last_reaction: Option<u64>,
    /// The player is being asked something: nothing moves.
    held: bool,
    out: Vec<ServerMsg>,
}

impl Table {
    pub fn new(rng: Box<dyn RngCore>) -> Self {
        Self {
            rng,
            now: 0,
            room: None,
            game: None,
            bot_at: None,
            deadline: None,
            last_reaction: None,
            held: false,
            out: Vec::new(),
        }
    }

    /// Takes one client message as JSON. `now` is in milliseconds and must
    /// not go back. The answer is `{"messages": [ServerMsg], "wake": time of
    /// the next tick or null}`.
    pub fn send(&mut self, now: u64, text: &str) -> String {
        self.now = self.now.max(now);
        self.run_due();
        let result = serde_json::from_str(text)
            .map_err(|_| ErrorCode::BadMessage)
            .and_then(|msg| self.on_msg(msg));
        if let Err(code) = result {
            self.out.push(ServerMsg::Error { code });
        }
        self.reply()
    }

    /// Does what is due at `now`: a bot step, the end of a turn and the end of the
    /// blitz clock.
    /// Answers like `send`.
    pub fn tick(&mut self, now: u64) -> String {
        self.now = self.now.max(now);
        self.run_due();
        self.reply()
    }

    /// Stops the clocks and the bots until `wake` or the message `resume`.
    pub fn pause(&mut self, now: u64) {
        self.now = self.now.max(now);
        self.bot_at = None;
        self.deadline = None;
        if let Some(room) = &mut self.room
            && let Clock::Running(end) = room.clock
        {
            room.clock = Clock::Paused(end.saturating_sub(self.now));
        }
    }

    /// Goes on after `pause`. Answers like `send`.
    pub fn wake(&mut self, now: u64) -> String {
        self.now = self.now.max(now);
        let paused = matches!(self.room.as_ref().map(|r| r.clock), Some(Clock::Paused(_)));
        self.schedule(0);
        if paused || self.deadline.is_some() {
            self.push_update(Vec::new()); // the client's clocks ran on
        }
        self.reply()
    }

    fn reply(&mut self) -> String {
        #[derive(Serialize)]
        struct Reply {
            messages: Vec<ServerMsg>,
            wake: Option<u64>,
        }
        let clock_end = match self.room.as_ref().map(|r| r.clock) {
            Some(Clock::Running(end)) => Some(end),
            _ => None,
        };
        let reply = Reply {
            messages: std::mem::take(&mut self.out),
            wake: [self.bot_at, self.deadline, clock_end]
                .into_iter()
                .flatten()
                .min(),
        };
        serde_json::to_string(&reply).unwrap_or_default()
    }

    /// The table as text, or `None` when there is none. It holds the secrets
    /// of the game, like the memory of the page does.
    pub fn save(&self) -> Option<String> {
        let room = self.room.as_ref()?;
        let mut value = serde_json::to_value(room).ok()?;
        if let Clock::Running(end) = room.clock {
            let left = Clock::Paused(end.saturating_sub(self.now));
            value["clock"] = serde_json::to_value(left).ok()?;
        }
        Some(value.to_string())
    }

    /// Takes back a saved table. It waits until the client sends `resume`.
    /// Returns false, and leaves the table empty, if the text is not usable.
    pub fn restore(&mut self, text: &str) -> bool {
        self.close();
        let Some((room, game)) = read(text) else {
            return false;
        };
        self.room = Some(room);
        self.game = game;
        true
    }

    fn close(&mut self) {
        self.room = None;
        self.game = None;
        self.bot_at = None;
        self.deadline = None;
        self.held = false;
    }

    // ---- messages ----

    fn on_msg(&mut self, msg: ClientMsg) -> Result<(), ErrorCode> {
        match msg {
            ClientMsg::Create {
                mode,
                players,
                name,
                names,
                bots,
                options,
                seats,
            } => {
                let names = names.unwrap_or_default();
                let options = options.unwrap_or_default();
                let mut room = new_room(mode, players, &name, &names, &bots, options)?;
                if let Some(seats) = seats {
                    if mode != RoomMode::Local || !chosen_seats_are_fair(&seats, players) {
                        return Err(ErrorCode::BadMessage);
                    }
                    for (slot, seat) in room.slots.iter_mut().zip(seats) {
                        slot.seat = seat;
                    }
                }
                self.close();
                self.room = Some(room);
                if mode == RoomMode::Local {
                    self.new_game();
                }
                self.greet();
                Ok(())
            }
            ClientMsg::Resume { code, key } => {
                if self.room.is_none() || code != CODE {
                    return Err(ErrorCode::RoomNotFound);
                }
                if key != KEY {
                    return Err(ErrorCode::BadKey);
                }
                self.schedule(0);
                self.greet();
                Ok(())
            }
            ClientMsg::Join { .. } => Err(ErrorCode::RoomNotFound),
            ClientMsg::Daily { .. } => Err(ErrorCode::BadMessage),
            ClientMsg::Ping => {
                self.out.push(ServerMsg::Pong);
                Ok(())
            }
            ClientMsg::Leave => {
                self.room()?;
                self.close();
                self.out.push(ServerMsg::Left);
                Ok(())
            }
            ClientMsg::SwapSeats { a, b } => self.swap_seats(a, b),
            ClientMsg::Start => self.start(),
            ClientMsg::Place { seat, cell, trap } => self.act(seat, |seat, _| {
                Act::Place(seat, cell, trap.unwrap_or_default())
            }),
            ClientMsg::Roll { seat } => self.act(seat, |seat, rng| Act::Roll(seat, die(rng))),
            ClientMsg::Move { seat, token } => {
                self.act(seat, |seat, _| Act::Play(seat, Move { token }))
            }
            ClientMsg::React { reaction } => {
                let seat = self.room()?.me().seat;
                if self
                    .last_reaction
                    .is_some_and(|t| self.now < t + REACT_EVERY)
                {
                    return Err(ErrorCode::RateLimited);
                }
                self.last_reaction = Some(self.now);
                self.out.push(ServerMsg::Reaction { seat, reaction });
                Ok(())
            }
            ClientMsg::Chat { text } => self.say(&text),
            ClientMsg::Hold { on } => {
                self.room()?;
                if self.held != on {
                    if on {
                        self.pause(self.now);
                        self.held = true;
                    } else {
                        self.held = false;
                        self.schedule(0);
                    }
                    if self.game.is_some() {
                        self.push_update(Vec::new()); // the turn clock stopped or began again
                    }
                }
                Ok(())
            }
            ClientMsg::Rematch => {
                self.room()?;
                if self.phase() != Some(Phase::Over) {
                    return Err(ErrorCode::WrongPhase);
                }
                self.new_game();
                self.push_room();
                self.push_update(Vec::new());
                Ok(())
            }
        }
    }

    fn swap_seats(&mut self, a: Seat, b: Seat) -> Result<(), ErrorCode> {
        let started = self.game.is_some();
        let room = self.room_mut()?;
        if started {
            return Err(ErrorCode::WrongPhase);
        }
        let find = |seat| room.slots.iter().position(|s| s.seat == seat);
        let (Some(x), Some(y)) = (find(a), find(b)) else {
            return Err(ErrorCode::UnknownSeat);
        };
        if x == y {
            return Err(ErrorCode::BadMessage);
        }
        let before = room.me().seat;
        room.slots.swap(x, y);
        room.slots[x].seat = a;
        room.slots[y].seat = b;
        let seat = room.me().seat;
        // All lines are from the only person here.
        room.chat.iter_mut().for_each(|line| line.seat = seat);
        if seat != before {
            self.greet();
        }
        self.push_room();
        Ok(())
    }

    fn start(&mut self) -> Result<(), ErrorCode> {
        let started = self.game.is_some();
        let room = self.room_mut()?;
        if started {
            return match room.mode {
                RoomMode::Online => Err(ErrorCode::AlreadyStarted),
                _ => Ok(()),
            };
        }
        for i in 0..room.slots.len() {
            if room.slots[i].kind == Kind::Open {
                room.slots[i].name = bot_name(&room.slots, i);
                room.slots[i].kind = Kind::Bot(STAND_IN);
            }
        }
        self.new_game();
        self.push_room();
        self.push_update(Vec::new());
        Ok(())
    }

    fn say(&mut self, text: &str) -> Result<(), ErrorCode> {
        let room = self.room_mut()?;
        if room.mode == RoomMode::Local {
            return Err(ErrorCode::BadMessage);
        }
        let line = ChatLine {
            id: room.next_chat_id,
            seat: room.me().seat,
            name: room.me().name.clone(),
            text: clean_chat(text).ok_or(ErrorCode::BadMessage)?,
        };
        room.next_chat_id += 1;
        if room.chat.len() == CHAT_KEEP {
            room.chat.remove(0);
        }
        room.chat.push(line.clone());
        self.out.push(ServerMsg::Chat { line });
        Ok(())
    }

    // ---- game ----

    fn room(&self) -> Result<&Room, ErrorCode> {
        self.room.as_ref().ok_or(ErrorCode::NotInRoom)
    }

    fn room_mut(&mut self) -> Result<&mut Room, ErrorCode> {
        self.room.as_mut().ok_or(ErrorCode::NotInRoom)
    }

    fn phase(&self) -> Option<Phase> {
        self.game.as_ref().map(Game::phase)
    }

    fn new_game(&mut self) {
        let Some(room) = &mut self.room else { return };
        room.games_played += 1;
        room.acts.clear();
        room.clock = match room.options.length {
            Length::Blitz => Clock::Waiting(BLITZ_CLOCK),
            Length::Normal => Clock::Off,
        };
        self.game = game_of(room);
        self.bot_at = None;
        self.schedule(0);
    }

    /// Runs a human's action. On a shared screen the message names the seat.
    fn act(
        &mut self,
        seat: Option<Seat>,
        action: impl FnOnce(Seat, &mut dyn RngCore) -> Act,
    ) -> Result<(), ErrorCode> {
        let room = self.room()?;
        let seat = match room.mode {
            RoomMode::Local => {
                room.slots
                    .iter()
                    .find(|s| Some(s.seat) == seat && s.kind == Kind::Human)
                    .ok_or(ErrorCode::UnknownSeat)?
                    .seat
            }
            _ => room.me().seat,
        };
        let act = action(seat, &mut *self.rng);
        self.commit(act)
    }

    fn commit(&mut self, act: Act) -> Result<(), ErrorCode> {
        let room = self.room.as_mut().ok_or(ErrorCode::NotInRoom)?;
        let game = self.game.as_mut().ok_or(ErrorCode::WrongPhase)?;
        let events = apply(game, act)?;
        room.acts.push(act);
        if let Clock::Waiting(time) = room.clock
            && events.contains(&Event::PlacementDone)
        {
            room.clock = Clock::Running(self.now + time);
        }
        if game.phase() == Phase::Over
            && let Clock::Running(end) = room.clock
        {
            room.clock = Clock::Stopped(end.saturating_sub(self.now));
        }
        let winners = events.iter().find_map(|e| match e {
            Event::Won { seats, .. } => Some(seats.clone()),
            _ => None,
        });
        // The end of the clock does not change the step under way.
        if !matches!(act, Act::TimeUp) {
            self.schedule(animation_time(&events));
        }
        self.push_update(events);
        if let (Some(winners), Some(room)) = (winners, &mut self.room) {
            for slot in &mut room.slots {
                slot.wins += u32::from(winners.contains(&slot.seat));
            }
            self.push_room();
        }
        Ok(())
    }

    /// Sets the time of the next bot step or the end of the turn, and starts a paused clock again.
    fn schedule(&mut self, animation: u64) {
        if self.held {
            return;
        }
        let (Some(room), Some(game)) = (&mut self.room, &self.game) else {
            return;
        };
        if let Clock::Paused(left) = room.clock {
            room.clock = Clock::Running(self.now + left);
        }
        let percent = match room.options.length {
            Length::Blitz => BLITZ_BOT_PERCENT,
            Length::Normal => 100,
        };
        let is_bot = |s: &Slot| matches!(s.kind, Kind::Bot(_));
        let bot_has_turn = room
            .slots
            .iter()
            .any(|s| s.seat == game.turn() && is_bot(s));
        self.bot_at = match game.phase() {
            Phase::Placing => room
                .slots
                .iter()
                .any(|s| is_bot(s) && !game.has_placed(s.seat))
                .then(|| {
                    self.bot_at
                        .unwrap_or(self.now + BOT_PLACE_DELAY * percent / 100)
                }),
            Phase::Rolling => {
                bot_has_turn.then_some(self.now + animation + BOT_ROLL_DELAY * percent / 100)
            }
            Phase::Moving => {
                bot_has_turn.then_some(self.now + animation + BOT_MOVE_DELAY * percent / 100)
            }
            Phase::Over => None,
        };
        let turn = match room.options.length {
            Length::Blitz => BLITZ_TURN,
            Length::Normal => TURN,
        };
        self.deadline = match game.phase() {
            Phase::Rolling if !bot_has_turn => Some(self.now + turn + animation),
            // A move has what its roll left over.
            Phase::Moving if !bot_has_turn => {
                Some(self.deadline.unwrap_or(self.now + turn) + animation)
            }
            _ => None,
        };
    }

    fn run_due(&mut self) {
        if let Some(room) = &mut self.room
            && let Clock::Running(end) = room.clock
            && end <= self.now
        {
            room.clock = Clock::Stopped(0);
            // Never fails while the clock runs.
            let _ = self.commit(Act::TimeUp);
        }
        // One step at most: a page that slept must not play a whole game.
        if self.bot_at.is_some_and(|at| at <= self.now) {
            self.bot_at = None;
            if self.phase() == Some(Phase::Placing) {
                self.place_for_bots();
            } else {
                self.play_for_bot();
            }
        } else if self.deadline.is_some_and(|at| at <= self.now) {
            // The move follows its roll soon.
            self.deadline = Some(self.now + BOT_MOVE_DELAY);
            if let Some(seat) = self.game.as_ref().map(Game::turn) {
                self.play_for(seat, STAND_IN);
            }
        }
    }

    fn bots(&self) -> Vec<(Seat, Level)> {
        let slots = self.room.iter().flat_map(|r| &r.slots);
        slots
            .filter_map(|s| match s.kind {
                Kind::Bot(level) => Some((s.seat, level)),
                _ => None,
            })
            .collect()
    }

    fn place_for_bots(&mut self) {
        for (seat, level) in self.bots() {
            loop {
                let Some(game) = &self.game else { return };
                if game.has_placed(seat) {
                    break;
                }
                // A bot sees the same as a person in its seat.
                let mut view = game.view(Some(seat));
                view.layout.placeable = game.open_cells(seat);
                let rng = &mut *self.rng;
                let cell = bot::choose_trap_cell(&view, seat, level, rng);
                let kind = bot::choose_trap(&view, seat, level, rng);
                // Bots play by the rules, so this does not fail.
                if self.commit(Act::Place(seat, cell, kind)).is_err() {
                    break;
                }
            }
        }
    }

    fn play_for_bot(&mut self) {
        let Some(game) = &self.game else { return };
        let turn = game.turn();
        if let Some((seat, level)) = self.bots().into_iter().find(|b| b.0 == turn) {
            self.play_for(seat, level);
        }
    }

    /// One step of the seat whose turn it is.
    fn play_for(&mut self, seat: Seat, level: Level) {
        let Some(game) = &self.game else { return };
        let rng = &mut *self.rng;
        let act = match game.phase() {
            Phase::Rolling => Act::Roll(seat, die(rng)),
            Phase::Moving => {
                let view = game.view(Some(seat));
                Act::Play(seat, bot::choose_move(&view, seat, level, rng))
            }
            Phase::Placing | Phase::Over => return,
        };
        let _ = self.commit(act);
    }

    // ---- output ----

    fn info(&self) -> Option<RoomInfo> {
        let room = self.room.as_ref()?;
        let players = room.slots.iter().map(|s| {
            let (kind, level) = match s.kind {
                Kind::Human => (PlayerKind::Human, None),
                Kind::Bot(level) => (PlayerKind::Bot, Some(level)),
                Kind::Open => (PlayerKind::Open, None),
            };
            Player {
                seat: s.seat,
                name: s.name.clone(),
                kind,
                level,
                connected: s.kind != Kind::Open,
                autopilot: false,
                wants_rematch: false,
                wins: s.wins,
            }
        });
        Some(RoomInfo {
            code: CODE.into(),
            mode: room.mode,
            host: room.me().seat,
            started: self.game.is_some(),
            options: room.options,
            daily: None,
            players: players.collect(),
        })
    }

    fn push_room(&mut self) {
        if let Some(room) = self.info() {
            self.out.push(ServerMsg::Room { room });
        }
    }

    fn push_update(&mut self, events: Vec<Event>) {
        if let Some(room) = &mut self.room {
            room.seq += 1;
        }
        self.show(events);
    }

    /// The only place that shows the game. Nobody owns a shared screen, so it
    /// gets no secrets.
    fn show(&mut self, events: Vec<Event>) {
        let (Some(room), Some(game)) = (&self.room, &self.game) else {
            return;
        };
        let viewer = (room.mode != RoomMode::Local).then_some(room.me().seat);
        self.out.push(ServerMsg::Update {
            seq: room.seq,
            events,
            view: game.view(viewer),
            ms_left: self.deadline.map(|end| end.saturating_sub(self.now)),
            clock_ms: match room.clock {
                Clock::Off => None,
                Clock::Running(end) => Some(end.saturating_sub(self.now)),
                Clock::Waiting(left) | Clock::Paused(left) | Clock::Stopped(left) => Some(left),
            },
        });
    }

    /// `joined`, the chat so far, then the current state if a game runs.
    fn greet(&mut self) {
        let (Some(room), Some(info)) = (&self.room, self.info()) else {
            return;
        };
        let online = room.mode == RoomMode::Online;
        self.out.push(ServerMsg::Joined {
            you: online.then_some(room.me().seat),
            room: info,
            key: KEY.into(),
        });
        if online {
            let lines = room.chat.clone();
            self.out.push(ServerMsg::ChatLog { lines });
        }
        self.show(Vec::new());
    }
}

fn new_room(
    mode: RoomMode,
    players: u8,
    name: &str,
    names: &[String],
    bots: &[Level],
    options: Options,
) -> Result<Room, ErrorCode> {
    // Hard needs tables that take too long to compute on a phone.
    if !(2..=4).contains(&players)
        || bots.len() >= usize::from(players)
        || bots.contains(&Level::Hard)
        || mode == RoomMode::Daily
    {
        return Err(ErrorCode::BadMessage);
    }
    if !(MIN_PIECES..=MAX_PIECES).contains(&options.pieces) || (options.teams && players != 4) {
        return Err(ErrorCode::BadOptions);
    }
    let first_bot = usize::from(players) - bots.len();
    let human = |i: usize| match mode {
        RoomMode::Local => names
            .get(i)
            .and_then(|n| clean_name(n))
            .unwrap_or_else(|| format!("Player {}", i + 1)),
        _ => clean_name(name).unwrap_or_else(|| "Player".into()),
    };
    let slots = seats_for(players).iter().enumerate().map(|(i, &seat)| {
        let (name, kind) = if i >= first_bot {
            (BOT_NAMES[i].into(), Kind::Bot(bots[i - first_bot]))
        } else if i == 0 || mode == RoomMode::Local {
            (human(i), Kind::Human)
        } else {
            (String::new(), Kind::Open)
        };
        Slot {
            seat,
            name,
            kind,
            wins: 0,
        }
    });
    Ok(Room {
        version: SAVE_VERSION,
        mode,
        options,
        slots: slots.collect(),
        games_played: 0,
        seq: 0,
        chat: Vec::new(),
        next_chat_id: 1,
        clock: Clock::Off,
        acts: Vec::new(),
    })
}

/// Bots can have changed seats, so the name of this seat may be in use.
fn bot_name(slots: &[Slot], i: usize) -> String {
    let used = |name: &&str| {
        let mut bots = slots.iter().filter(|s| matches!(s.kind, Kind::Bot(_)));
        bots.any(|s| s.name == *name)
    };
    let mut names = BOT_NAMES.iter().copied().cycle().skip(i).take(4);
    names.find(|n| !used(n)).unwrap_or(BOT_NAMES[i]).into()
}

/// The current game of a room, or `None` in the lobby.
fn game_of(room: &Room) -> Option<Game> {
    let seats: Vec<Seat> = room.slots.iter().map(|s| s.seat).collect();
    let first = seats[room.games_played.checked_sub(1)? % seats.len()];
    let mut game = Game::with_options(&seats, first, Layout::standard(), room.options).ok()?;
    for &act in &room.acts {
        apply(&mut game, act).ok()?;
    }
    Some(game)
}

fn read(text: &str) -> Option<(Room, Option<Game>)> {
    let room: Room = serde_json::from_str(text).ok()?;
    let players = u8::try_from(room.slots.len()).ok()?;
    let sound = room.version == SAVE_VERSION
        && (2..=4).contains(&players)
        && room
            .slots
            .iter()
            .map(|s| s.seat)
            .eq(seats_for(players).iter().copied());
    if !sound {
        return None;
    }
    let game = game_of(&room);
    // A game that cannot be replayed is broken, for example by a rule change.
    (game.is_some() || room.games_played == 0).then_some((room, game))
}

fn die(rng: &mut dyn RngCore) -> u8 {
    rng.random_range(1..=6)
}

/// Same as `animation_time` in crates/server/src/room.rs.
fn animation_time(events: &[Event]) -> u64 {
    events
        .iter()
        .map(|e| match e {
            Event::Moved { from, to, .. } => 110 * u64::from(to.abs_diff(*from)),
            Event::Slid { .. } => 780,
            Event::Trapped { .. } => 1600,
            Event::Swapped { .. } => 900,
            Event::Skipped { .. } | Event::Stolen { .. } => 700,
            Event::Captured { .. } => 520,
            Event::ReachedHome { .. } => 620,
            Event::Finished { .. } => 1300,
            Event::NoMove { .. } => 1270,
            _ => 0,
        })
        .sum()
}
