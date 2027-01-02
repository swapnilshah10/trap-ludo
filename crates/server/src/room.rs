//! One task per room. It owns the `Game`, so all rules, timers and secrets of a
//! room are handled in one place, one command at a time. It never waits for a
//! client.

use std::{collections::VecDeque, future::pending, sync::Arc, time::Duration};

use accounts::{GameMode, Identity, PlayerRecord};
use bot::Level;
use engine::{
    Daily, Event, Game, Layout, Length, MAX_PIECES, MIN_PIECES, Move, Options, Phase, RuleError,
    Seat, TrapKind, Traps, seats_for, traps_each,
};
use rand::Rng;
use subtle::ConstantTimeEq;
use tokio::{
    sync::{mpsc, oneshot},
    time::{Instant, sleep_until},
};

use crate::{
    config::Config,
    history::History,
    hub::{CLOSE_REPLACED, Conn, Hub, Out, random_key},
    limit::Bucket,
    proto::{
        CHAT_KEEP, ChatLine, ClientMsg, ErrorCode, Player, PlayerKind, RoomInfo, RoomMode,
        ServerMsg, chosen_seats_are_fair,
    },
    runs::{Opening, Progress, RunId},
    text::{clean_chat, clean_name},
};

const ALL_TRAPS: [TrapKind; 4] = [
    TrapKind::Home,
    TrapKind::Freeze,
    TrapKind::Swap,
    TrapKind::Steal,
];
const TIMEOUTS_BEFORE_AUTOPILOT: u8 = 2;
/// Plays for absent humans and fills open seats.
const STAND_IN: Level = Level::Medium;
const BOT_NAMES: [&str; 4] = ["Rocky", "Coco", "Ziggy", "Momo"];

pub type Reply = oneshot::Sender<Result<(), ErrorCode>>;

pub enum Cmd {
    Join {
        conn: Conn,
        name: String,
        reply: Reply,
    },
    Resume {
        conn: Conn,
        key: String,
        reply: Reply,
    },
    Msg {
        conn_id: u64,
        msg: ClientMsg,
    },
    /// Leaves without a `left` message: the connection moved to another room.
    Quit {
        conn_id: u64,
    },
    Disconnected {
        conn_id: u64,
    },
}

/// A checked `create` message.
pub struct NewRoom {
    mode: RoomMode,
    seats: Vec<Seat>,
    humans: Vec<String>,
    bots: Vec<Level>,
    options: Options,
    daily: Option<(Daily, Opening)>,
}

impl NewRoom {
    pub fn parse(
        mode: RoomMode,
        players: u8,
        name: &str,
        names: &[String],
        bots: Vec<Level>,
        options: Options,
    ) -> Result<Self, ErrorCode> {
        if !(2..=4).contains(&players) || bots.len() >= usize::from(players) {
            return Err(ErrorCode::BadMessage);
        }
        if !(MIN_PIECES..=MAX_PIECES).contains(&options.pieces) || (options.teams && players != 4) {
            return Err(ErrorCode::BadOptions);
        }
        let humans = match mode {
            // That has its own message.
            RoomMode::Daily => return Err(ErrorCode::BadMessage),
            RoomMode::Online => vec![clean_name(name).unwrap_or_else(|| "Player".into())],
            RoomMode::Local => (0..usize::from(players) - bots.len())
                .map(|i| {
                    names
                        .get(i)
                        .and_then(|n| clean_name(n))
                        .or_else(|| (i == 0).then(|| clean_name(name)).flatten())
                        .unwrap_or_else(|| format!("Player {}", i + 1))
                })
                .collect(),
        };
        Ok(Self {
            mode,
            seats: seats_for(players).to_vec(),
            humans,
            bots,
            options,
            daily: None,
        })
    }

    /// The seats that the players of a local room picked.
    pub fn with_seats(mut self, seats: Option<Vec<Seat>>) -> Result<Self, ErrorCode> {
        let Some(seats) = seats else { return Ok(self) };
        if self.mode != RoomMode::Local || !chosen_seats_are_fair(&seats, self.seats.len() as u8) {
            return Err(ErrorCode::BadMessage);
        }
        self.seats = seats;
        Ok(self)
    }

    pub fn daily(board: Daily, run: Opening) -> Self {
        Self {
            mode: RoomMode::Daily,
            seats: vec![0],
            humans: vec![run.name.clone()],
            bots: Vec::new(),
            options: Options::default(),
            daily: Some((board, run)),
        }
    }

    pub fn is_daily(&self) -> bool {
        self.daily.is_some()
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Human,
    Bot(Level),
    Open,
}

struct Slot {
    seat: Seat,
    /// Another number for everybody who takes a seat.
    person: u64,
    name: String,
    kind: Kind,
    /// The seat's secret. In local mode only the first slot has one, and that
    /// slot's connection plays every human seat.
    key: Option<String>,
    conn: Option<Conn>,
    /// Who plays here, for the game history. Never log it.
    identity: Arc<Identity>,
    gone_since: Option<Instant>,
    /// Disconnected for longer than the grace time.
    absent: bool,
    autopilot: bool,
    timeouts: u8,
    /// The server finishes this roll and move after a timeout.
    covered: bool,
    wants_rematch: bool,
    last_reaction: Option<Instant>,
    /// Created by the first message.
    chat_limit: Option<Bucket>,
    wins: u32,
}

impl Slot {
    fn new(seat: Seat, name: String, kind: Kind) -> Self {
        Self {
            seat,
            person: 0,
            name,
            kind,
            key: None,
            conn: None,
            identity: Arc::default(),
            gone_since: None,
            absent: false,
            autopilot: false,
            timeouts: 0,
            covered: false,
            wants_rematch: false,
            last_reaction: None,
            chat_limit: None,
            wins: 0,
        }
    }

    fn is_bot(&self) -> bool {
        matches!(self.kind, Kind::Bot(_))
    }

    fn is_human(&self) -> bool {
        self.kind == Kind::Human
    }

    /// Level of the bot that plays this seat now, if any.
    fn played_by(&self) -> Option<Level> {
        match self.kind {
            Kind::Bot(level) => Some(level),
            Kind::Human if self.autopilot || self.covered => Some(STAND_IN),
            _ => None,
        }
    }
}

/// The game clock of blitz.
#[derive(Clone, Copy)]
enum Clock {
    Off,
    /// Starts when all traps are hidden.
    Waiting(Duration),
    Running(Instant),
    /// The game waits for its only player.
    Paused(Duration),
    /// Zero in the last round, or what was left at the end of the game.
    Stopped(Duration),
}

/// The run that a daily room plays.
struct DailyGame {
    id: RunId,
    board: Daily,
    progress: Progress,
}

pub struct Room {
    hub: Arc<Hub>,
    code: String,
    rx: mpsc::Receiver<Cmd>,
    mode: RoomMode,
    options: Options,
    daily: Option<DailyGame>,
    host: Seat,
    slots: Vec<Slot>,
    game: Option<Game>,
    /// Of the running game. Taken when the record is handed over.
    history: Option<History>,
    games_played: usize,
    seq: u64,
    /// The last `CHAT_KEEP` lines, oldest first, with the `person` who wrote each.
    chat: VecDeque<(u64, ChatLine)>,
    next_person: u64,
    next_chat_id: u64,
    clock: Clock,
    /// When the next bot action is due.
    bot_at: Option<Instant>,
    /// When the server acts for a human who did not.
    deadline: Option<Instant>,
    /// The only person here is being asked something: nothing moves.
    held: bool,
    empty_since: Option<Instant>,
    finished_at: Option<Instant>,
    closing: bool,
}

impl Room {
    pub fn new(
        hub: Arc<Hub>,
        code: String,
        rx: mpsc::Receiver<Cmd>,
        conn: Conn,
        new: NewRoom,
    ) -> Self {
        let first_bot = new.seats.len() - new.bots.len();
        let mut slots: Vec<Slot> = new
            .seats
            .iter()
            .enumerate()
            .map(|(i, &seat)| {
                if i >= first_bot {
                    Slot::new(
                        seat,
                        BOT_NAMES[i].into(),
                        Kind::Bot(new.bots[i - first_bot]),
                    )
                } else if let Some(name) = new.humans.get(i) {
                    Slot::new(seat, name.clone(), Kind::Human)
                } else {
                    Slot::new(seat, String::new(), Kind::Open)
                }
            })
            .collect();
        let (daily, key) = match new.daily {
            None => (None, random_key()),
            Some((board, run)) => {
                let game = DailyGame {
                    id: run.id,
                    board,
                    progress: run.progress,
                };
                (Some(game), run.key)
            }
        };
        slots[0].key = Some(key);
        slots[0].identity = conn.identity.clone();
        slots[0].conn = Some(conn);
        Self {
            hub,
            code,
            rx,
            mode: new.mode,
            options: new.options,
            daily,
            host: slots[0].seat,
            slots,
            game: None,
            history: None,
            games_played: 0,
            seq: 0,
            chat: VecDeque::new(),
            next_person: 1,
            next_chat_id: 1,
            clock: Clock::Off,
            bot_at: None,
            deadline: None,
            held: false,
            empty_since: None,
            finished_at: None,
            closing: false,
        }
    }

    pub async fn run(mut self) {
        tracing::info!(room = %self.code, mode = ?self.mode, "room opened");
        // Nobody else can join other rooms, so there is no lobby to wait in.
        if self.mode != RoomMode::Online {
            self.new_game();
        }
        self.greet(0);
        while !self.closing {
            let wake = self.next_wake();
            let timer = async {
                match wake {
                    Some(at) => sleep_until(at).await,
                    None => pending().await,
                }
            };
            tokio::select! {
                cmd = self.rx.recv() => match cmd {
                    Some(cmd) => self.on_cmd(cmd),
                    None => break,
                },
                () = timer => self.on_timer(Instant::now()),
            }
        }
        // Still there only if everybody left before the end of the game.
        self.save_history();
    }

    fn cfg(&self) -> &Config {
        &self.hub.cfg
    }

    fn phase(&self) -> Option<Phase> {
        self.game.as_ref().map(Game::phase)
    }

    fn slot_of_conn(&self, conn_id: u64) -> Option<usize> {
        self.slots
            .iter()
            .position(|s| s.conn.as_ref().is_some_and(|c| c.id == conn_id))
    }

    fn slot_of_seat(&self, seat: Seat) -> Option<usize> {
        self.slots.iter().position(|s| s.seat == seat)
    }

    /// The only human of an online room, if everybody else is a bot. Nobody
    /// waits for this player, so the game stops while they are offline, and
    /// there is no autopilot. A human who is only disconnected still counts.
    fn solo_human(&self) -> Option<usize> {
        let mut humans = (0..self.slots.len()).filter(|&i| self.slots[i].is_human());
        let only = humans.next().filter(|_| humans.next().is_none());
        only.filter(|_| self.mode == RoomMode::Online)
    }

    /// The player for whom the whole game waits: the only human online, or the
    /// one connection of a local or daily room.
    fn owner(&self) -> Option<usize> {
        match self.mode {
            RoomMode::Online => self.solo_human(),
            RoomMode::Local | RoomMode::Daily => Some(0),
        }
    }

    // ---- commands ----

    fn on_cmd(&mut self, cmd: Cmd) {
        match cmd {
            Cmd::Join { conn, name, reply } => {
                let result = self.join(conn, &name);
                let _ = reply.send(result);
            }
            Cmd::Resume { conn, key, reply } => {
                let result = self.resume(conn, &key);
                let _ = reply.send(result);
            }
            Cmd::Msg { conn_id, msg } => {
                let Some(i) = self.slot_of_conn(conn_id) else {
                    return;
                };
                if let Err(code) = self.on_msg(i, msg)
                    && let Some(conn) = &self.slots[i].conn
                {
                    conn.error(code);
                }
            }
            Cmd::Quit { conn_id } => {
                if let Some(i) = self.slot_of_conn(conn_id) {
                    self.leave(i);
                }
            }
            Cmd::Disconnected { conn_id } => {
                if let Some(i) = self.slot_of_conn(conn_id) {
                    self.detach(i);
                    self.broadcast_room(None);
                    if self.owner().is_some() {
                        self.schedule(Duration::ZERO); // pauses the game
                    }
                }
            }
        }
    }

    fn on_msg(&mut self, i: usize, msg: ClientMsg) -> Result<(), ErrorCode> {
        match msg {
            ClientMsg::Leave => {
                if let Some(conn) = &self.slots[i].conn {
                    conn.send(&ServerMsg::Left);
                }
                self.leave(i);
                Ok(())
            }
            ClientMsg::SwapSeats { a, b } => self.swap_seats(i, a, b),
            ClientMsg::Start => self.start(i),
            ClientMsg::Place { seat, cell, trap } => self.act(i, seat, |game, seat| {
                game.place_trap(seat, cell, trap.unwrap_or_default())
            }),
            ClientMsg::Roll { seat } => {
                let die = self.next_die();
                self.act(i, seat, |game, seat| game.roll(seat, die))
            }
            ClientMsg::Move { seat, token } => {
                self.act(i, seat, |game, seat| game.play(seat, Move { token }))
            }
            ClientMsg::React { reaction } => {
                let now = Instant::now();
                let every = self.cfg().react_every;
                let slot = &mut self.slots[i];
                if slot.last_reaction.is_some_and(|t| now < t + every) {
                    return Err(ErrorCode::RateLimited);
                }
                slot.last_reaction = Some(now);
                let seat = slot.seat;
                self.broadcast(&ServerMsg::Reaction { seat, reaction }, None);
                Ok(())
            }
            ClientMsg::Chat { text } => self.say(i, &text),
            ClientMsg::Hold { on } => {
                if self.mode != RoomMode::Daily && self.owner().is_some() && self.held != on {
                    self.held = on;
                    self.schedule(Duration::ZERO);
                    self.broadcast_update(Vec::new()); // the turn clock stopped or began again
                }
                Ok(())
            }
            ClientMsg::Rematch if self.mode == RoomMode::Daily => Err(ErrorCode::AlreadyPlayed),
            ClientMsg::Rematch => {
                if self.phase() != Some(Phase::Over) {
                    return Err(ErrorCode::WrongPhase);
                }
                self.slots[i].wants_rematch = true;
                if !self.rematch_if_agreed() {
                    self.broadcast_room(None);
                }
                Ok(())
            }
            // The connection handles these itself.
            ClientMsg::Create { .. }
            | ClientMsg::Daily { .. }
            | ClientMsg::Join { .. }
            | ClientMsg::Resume { .. }
            | ClientMsg::Ping => Ok(()),
        }
    }

    fn say(&mut self, i: usize, text: &str) -> Result<(), ErrorCode> {
        if self.mode != RoomMode::Online {
            return Err(ErrorCode::BadMessage);
        }
        let text = clean_chat(text).ok_or(ErrorCode::BadMessage)?;
        let (per_sec, burst) = (self.cfg().chat_per_sec, self.cfg().chat_burst);
        let slot = &mut self.slots[i];
        let limit = slot
            .chat_limit
            .get_or_insert_with(|| Bucket::new(per_sec, burst));
        if !limit.take(Instant::now()) {
            return Err(ErrorCode::RateLimited);
        }
        let person = slot.person;
        let line = ChatLine {
            id: self.next_chat_id,
            seat: slot.seat,
            name: slot.name.clone(),
            text,
        };
        self.next_chat_id += 1;
        if self.chat.len() == CHAT_KEEP {
            self.chat.pop_front();
        }
        self.chat.push_back((person, line.clone()));
        self.broadcast(&ServerMsg::Chat { line }, None);
        Ok(())
    }

    fn join(&mut self, conn: Conn, name: &str) -> Result<(), ErrorCode> {
        // Joining a room twice from one socket must not take a second seat.
        if let Some(i) = self.slot_of_conn(conn.id) {
            self.greet(i);
            return Ok(());
        }
        if self.game.is_some() {
            return Err(ErrorCode::AlreadyStarted);
        }
        let open = |s: &Slot| s.kind == Kind::Open;
        // In teams, the host plays with the first friend who comes.
        let partner = self
            .slot_of_seat((self.host + 2) % 4)
            .filter(|&i| self.options.teams && open(&self.slots[i]));
        let i = partner
            .or_else(|| self.slots.iter().position(open))
            .ok_or(ErrorCode::RoomFull)?;
        let name = clean_name(name).unwrap_or_else(|| "Player".into());
        let mut slot = Slot::new(self.slots[i].seat, name, Kind::Human);
        slot.person = self.next_person;
        self.next_person += 1;
        slot.key = Some(random_key());
        slot.identity = conn.identity.clone();
        self.slots[i] = slot;
        self.attach(i, conn);
        Ok(())
    }

    fn resume(&mut self, conn: Conn, key: &str) -> Result<(), ErrorCode> {
        let i = self
            .slots
            .iter()
            .position(|s| {
                s.key
                    .as_ref()
                    .is_some_and(|k| bool::from(k.as_bytes().ct_eq(key.as_bytes())))
            })
            .ok_or(ErrorCode::BadKey)?;
        match self.slot_of_conn(conn.id) {
            Some(held) if held == i => {}
            Some(held) => self.detach(held),
            None => {}
        }
        if let Some(old) = self.slots[i].conn.take().filter(|old| old.id != conn.id) {
            // With this error the web client stops instead of reconnecting, which
            // would make two tabs replace each other forever.
            old.error(ErrorCode::NotInRoom);
            old.push(Out::Close(CLOSE_REPLACED, "replaced"));
        }
        // Cookies may be missing on a reconnect. That does not sign anyone out.
        if *conn.identity != Identity::default() {
            self.slots[i].identity = conn.identity.clone();
            if let Some(history) = &mut self.history {
                history.identified(i, &conn.identity);
            }
            if let Some(daily) = &self.daily {
                self.hub.runs.identify(daily.id, &conn.identity);
            }
        }
        let was_autopilot = std::mem::take(&mut self.slots[i].autopilot);
        if was_autopilot {
            self.slots[i].timeouts = 0;
            self.hand_back(i);
        }
        self.attach(i, conn);
        Ok(())
    }

    fn attach(&mut self, i: usize, conn: Conn) {
        let id = conn.id;
        let slot = &mut self.slots[i];
        slot.conn = Some(conn);
        slot.gone_since = None;
        slot.absent = false;
        self.held = false; // a new page asks nothing
        self.empty_since = None;
        if self.owner().is_some() {
            self.schedule(Duration::ZERO); // goes on after a pause
        }
        self.greet(i);
        self.broadcast_room(Some(id));
    }

    fn detach(&mut self, i: usize) {
        let now = Instant::now();
        self.slots[i].conn = None;
        self.slots[i].gone_since = Some(now);
        if self.slots.iter().all(|s| s.conn.is_none()) {
            self.empty_since = Some(now);
        }
    }

    fn leave(&mut self, i: usize) {
        self.detach(i);
        let seat = self.slots[i].seat;
        // Who has a place already can go without losing it.
        let finished = self.game.as_ref().is_some_and(|g| g.has_finished(seat));
        if let Some(history) = self.history.as_mut().filter(|_| !finished) {
            history.left(i);
        }
        self.slots[i] = if self.game.is_some() {
            Slot::new(seat, self.bot_name(i), Kind::Bot(STAND_IN))
        } else {
            Slot::new(seat, String::new(), Kind::Open)
        };
        if self.mode != RoomMode::Online || !self.slots.iter().any(Slot::is_human) {
            self.closing = true;
            return;
        }
        self.pick_host();
        if self.rematch_if_agreed() {
            return;
        }
        let playing = self.phase().is_some_and(|p| p != Phase::Over);
        if let Some(only) = self.solo_human().filter(|_| playing) {
            let slot = &mut self.slots[only];
            slot.autopilot = false;
            slot.covered = false;
            slot.timeouts = 0;
            self.broadcast_room(None);
            self.schedule(Duration::ZERO);
            self.broadcast_update(Vec::new());
        } else {
            self.broadcast_room(None);
            self.hand_back(i);
        }
    }

    /// Keeps the host if possible, else prefers a connected human.
    fn pick_host(&mut self) {
        let fine = |s: &Slot| s.is_human() && !s.absent;
        if self.slots.iter().any(|s| s.seat == self.host && fine(s)) {
            return;
        }
        let next = self
            .slots
            .iter()
            .find(|s| s.is_human() && s.conn.is_some())
            .or_else(|| {
                let host = self.host;
                self.slots.iter().find(|s| s.is_human() && s.seat == host)
            })
            .or_else(|| self.slots.iter().find(|s| s.is_human()));
        if let Some(slot) = next {
            self.host = slot.seat;
        }
    }

    // ---- game flow ----

    /// Everything of the two seats changes places, except the seat number.
    fn swap_seats(&mut self, i: usize, a: Seat, b: Seat) -> Result<(), ErrorCode> {
        // Not `already_started`: that tells a client that it cannot come in.
        if self.game.is_some() {
            return Err(ErrorCode::WrongPhase);
        }
        let (Some(x), Some(y)) = (self.slot_of_seat(a), self.slot_of_seat(b)) else {
            return Err(ErrorCode::UnknownSeat);
        };
        if x == y {
            return Err(ErrorCode::BadMessage);
        }
        let to_open = |own: usize, other: usize| own == i && self.slots[other].kind == Kind::Open;
        if self.slots[i].seat != self.host && !to_open(x, y) && !to_open(y, x) {
            return Err(ErrorCode::NotHost);
        }
        let host = self.slot_of_seat(self.host).map(|h| self.slots[h].person);
        self.slots.swap(x, y);
        self.slots[x].seat = a;
        self.slots[y].seat = b;
        let mut moved_lines = false;
        for slot in [&self.slots[x], &self.slots[y]] {
            if !slot.is_human() {
                continue;
            }
            if Some(slot.person) == host {
                self.host = slot.seat;
            }
            for (_, line) in self.chat.iter_mut().filter(|(p, _)| *p == slot.person) {
                line.seat = slot.seat;
                moved_lines = true;
            }
        }
        for (i, slot) in self.slots.iter().enumerate() {
            if i == x || i == y {
                self.greet(i);
            } else if let Some(conn) = slot.conn.as_ref().filter(|_| moved_lines) {
                conn.send(&self.chat_log());
            }
        }
        self.broadcast_room(None);
        Ok(())
    }

    fn chat_log(&self) -> ServerMsg {
        let lines = self.chat.iter().map(|(_, line)| line.clone()).collect();
        ServerMsg::ChatLog { lines }
    }

    /// Bots can have changed seats, so the name of this seat may be in use.
    fn bot_name(&self, i: usize) -> String {
        let used = |name: &&str| self.slots.iter().any(|s| s.is_bot() && s.name == *name);
        let mut names = BOT_NAMES
            .iter()
            .copied()
            .cycle()
            .skip(i)
            .take(BOT_NAMES.len());
        names.find(|n| !used(n)).unwrap_or(BOT_NAMES[i]).into()
    }

    fn start(&mut self, i: usize) -> Result<(), ErrorCode> {
        if self.game.is_some() {
            // These games start by themselves, so this is not worth an error.
            return match self.mode {
                RoomMode::Local | RoomMode::Daily => Ok(()),
                RoomMode::Online => Err(ErrorCode::AlreadyStarted),
            };
        }
        if self.slots[i].seat != self.host {
            return Err(ErrorCode::NotHost);
        }
        for i in 0..self.slots.len() {
            if self.slots[i].kind == Kind::Open {
                let name = self.bot_name(i);
                self.slots[i] = Slot::new(self.slots[i].seat, name, Kind::Bot(STAND_IN));
            }
        }
        self.new_game();
        self.broadcast_room(None);
        self.broadcast_update(Vec::new());
        Ok(())
    }

    fn new_game(&mut self) {
        let seats: Vec<Seat> = self.slots.iter().map(|s| s.seat).collect();
        let first = seats[self.games_played % seats.len()];
        self.games_played += 1;
        let game = match &self.daily {
            Some(daily) => replay(daily),
            None => Game::with_options(&seats, first, Layout::standard(), self.options),
        };
        match game {
            Ok(game) => self.game = Some(game),
            Err(e) => {
                tracing::error!(room = %self.code, error = ?e, "could not start, closing room");
                self.closing = true;
                return;
            }
        }
        self.clock = match self.options.length {
            Length::Blitz => Clock::Waiting(self.cfg().blitz_clock),
            Length::Normal => Clock::Off,
        };
        let timed = self.mode == RoomMode::Online && self.solo_human().is_none();
        for slot in &mut self.slots {
            slot.autopilot = slot.absent && timed;
            slot.timeouts = 0;
            slot.covered = false;
            slot.wants_rematch = false;
        }
        self.history = (self.mode != RoomMode::Daily).then(|| self.new_history());
        self.finished_at = None;
        self.bot_at = None;
        self.deadline = timed.then(|| Instant::now() + self.place_time());
        self.schedule(Duration::ZERO);
        tracing::info!(room = %self.code, game = self.games_played, "game started");
    }

    fn new_history(&self) -> History {
        let mode = match self.mode {
            RoomMode::Online => GameMode::Online,
            RoomMode::Local | RoomMode::Daily => GameMode::Local,
        };
        let players = self
            .slots
            .iter()
            .map(|s| PlayerRecord {
                seat: s.seat,
                name: s.name.clone(),
                bot: match s.kind {
                    Kind::Bot(Level::Easy) => Some("easy".into()),
                    Kind::Bot(Level::Medium) => Some("medium".into()),
                    Kind::Bot(Level::Hard) => Some("hard".into()),
                    Kind::Human | Kind::Open => None,
                },
                identity: (s.is_human() && self.mode == RoomMode::Online)
                    .then(|| Identity::clone(&s.identity)),
                autopilot_turns: 0,
                left_early: false,
            })
            .collect();
        History::new(mode, self.games_played, players)
    }

    /// Hands over the record of the game, once.
    fn save_history(&mut self) {
        if let (Some(history), Some(game)) = (self.history.take(), &self.game) {
            self.hub.services.save(history.finish(game));
        }
    }

    fn rematch_if_agreed(&mut self) -> bool {
        let mut connected = self.slots.iter().filter(|s| s.conn.is_some()).peekable();
        let agreed = self.phase() == Some(Phase::Over)
            && connected.peek().is_some()
            && connected.all(|s| s.wants_rematch);
        if agreed {
            self.new_game();
            self.broadcast_room(None);
            self.broadcast_update(Vec::new());
        }
        agreed
    }

    /// Runs a human's action.
    fn act(
        &mut self,
        i: usize,
        seat: Option<Seat>,
        action: impl FnOnce(&mut Game, Seat) -> Result<Vec<Event>, RuleError>,
    ) -> Result<(), ErrorCode> {
        let i = match self.mode {
            RoomMode::Online | RoomMode::Daily => i,
            RoomMode::Local => seat
                .and_then(|seat| self.slot_of_seat(seat))
                .filter(|&i| self.slots[i].is_human())
                .ok_or(ErrorCode::UnknownSeat)?,
        };
        let game = self.game.as_mut().ok_or(ErrorCode::WrongPhase)?;
        let result = action(game, self.slots[i].seat);
        // Any attempt shows that the player is back.
        let was_autopilot = std::mem::take(&mut self.slots[i].autopilot);
        if was_autopilot {
            self.slots[i].timeouts = 0;
            self.broadcast_room(None);
        }
        match result {
            Ok(events) => {
                self.slots[i].timeouts = 0;
                self.slots[i].covered = false;
                self.commit(events);
                Ok(())
            }
            Err(e) => {
                if was_autopilot {
                    self.hand_back(i);
                }
                Err(e.into())
            }
        }
    }

    /// After a seat changed between human and bot: restart the current step if
    /// it belongs to that seat, and tell the clients the new time.
    fn hand_back(&mut self, i: usize) {
        match self.game.as_ref() {
            Some(g) if g.phase() == Phase::Placing => self.schedule(Duration::ZERO),
            Some(g) if g.phase() != Phase::Over && g.turn() == self.slots[i].seat => {
                self.schedule(Duration::ZERO);
                self.broadcast_update(Vec::new());
            }
            _ => {}
        }
    }

    fn commit(&mut self, events: Vec<Event>) {
        if let (Some(history), Some(game)) = (&mut self.history, &self.game) {
            history.add(game, &events);
        }
        if let Some(daily) = &mut self.daily {
            daily
                .progress
                .moves
                .extend(events.iter().filter_map(|e| match *e {
                    Event::Moved { token, .. } => Some(Move { token }),
                    _ => None,
                }));
            daily.progress.rolls = self.game.as_ref().map_or(0, Game::rolls_total);
        }
        if let Clock::Waiting(time) = self.clock
            && events.contains(&Event::PlacementDone)
        {
            self.clock = Clock::Running(Instant::now() + time);
        }
        if self.phase() == Some(Phase::Over)
            && let Some(left) = self.clock_left()
        {
            self.clock = Clock::Stopped(left);
        }
        let anim = animation_time(&events) * self.cfg().anim_percent / 100;
        self.schedule(anim);
        let winners = events.iter().find_map(|e| match e {
            Event::Won { seats, .. } => Some(seats.clone()),
            _ => None,
        });
        self.broadcast_update(events);
        if let Some(winners) = winners {
            for slot in &mut self.slots {
                slot.wins += u32::from(winners.contains(&slot.seat));
            }
            self.finish_daily();
            self.finished_at = Some(Instant::now());
            tracing::info!(room = %self.code, updates = self.seq, "game finished");
            self.broadcast_room(None);
            self.save_history();
        }
    }

    fn finish_daily(&self) {
        if let (Some(daily), Some(game)) = (&self.daily, &self.game) {
            self.hub
                .finish_run(daily.id, daily.board.number(), game.rolls_total());
        }
    }

    /// Blitz: the last round begins. The step under way keeps its time.
    fn time_up(&mut self) {
        self.clock = Clock::Stopped(Duration::ZERO);
        let Some(game) = &mut self.game else { return };
        let events = game.time_up().unwrap_or_default();
        if events.is_empty() {
            return;
        }
        if let (Some(history), Some(game)) = (&mut self.history, &self.game) {
            history.add(game, &events);
        }
        self.broadcast_update(events);
    }

    fn clock_left(&self) -> Option<Duration> {
        match self.clock {
            Clock::Off => None,
            Clock::Running(end) => Some(end.saturating_duration_since(Instant::now())),
            Clock::Waiting(left) | Clock::Paused(left) | Clock::Stopped(left) => Some(left),
        }
    }

    fn is_blitz(&self) -> bool {
        self.options.length == Length::Blitz
    }

    fn place_time(&self) -> Duration {
        if self.is_blitz() {
            self.cfg().blitz_place
        } else {
            self.cfg().place
        }
    }

    fn turn_time(&self) -> Duration {
        if self.is_blitz() {
            self.cfg().blitz_turn
        } else {
            self.cfg().turn
        }
    }

    fn bot_delay(&self, normal: Duration) -> Duration {
        if self.is_blitz() {
            normal * self.cfg().blitz_bot_percent / 100
        } else {
            normal
        }
    }

    fn next_die(&self) -> u8 {
        match (&self.daily, &self.game) {
            (Some(daily), Some(game)) => daily.board.die(game.rolls_total()),
            _ => random_die(),
        }
    }

    /// Sets the timers for the step that begins now.
    fn schedule(&mut self, anim: Duration) {
        let solo = self.solo_human();
        let paused = self
            .owner()
            .is_some_and(|i| self.held || self.slots[i].conn.is_none());
        let timed = self.mode == RoomMode::Online && solo.is_none();
        // The daily board has one try and nobody who waits.
        let turn_timed = self.mode != RoomMode::Daily && !paused;
        let Some(game) = &self.game else { return };
        let now = Instant::now();
        self.clock = match self.clock {
            Clock::Running(end) if paused => Clock::Paused(end.saturating_duration_since(now)),
            Clock::Paused(left) if !paused => Clock::Running(now + left),
            clock => clock,
        };
        let phase = game.phase();
        if phase != Phase::Moving {
            for slot in &mut self.slots {
                slot.covered = false;
            }
        }
        let (bot_at, deadline) = match phase {
            Phase::Placing => {
                let waiting = self
                    .slots
                    .iter()
                    .any(|s| s.played_by().is_some() && !game.has_placed(s.seat));
                let at = self
                    .bot_at
                    .unwrap_or(now + self.bot_delay(self.cfg().bot_place_delay));
                // The placement deadline is set once, when the game starts.
                (waiting.then_some(at), self.deadline.filter(|_| timed))
            }
            Phase::Rolling | Phase::Moving => {
                let turn = game.turn();
                let by_bot = self
                    .slots
                    .iter()
                    .any(|s| s.seat == turn && s.played_by().is_some());
                let delay = if phase == Phase::Rolling {
                    self.cfg().bot_roll_delay
                } else {
                    self.cfg().bot_move_delay
                };
                // A move has what its roll left over.
                let end = match self.deadline {
                    Some(end) if phase == Phase::Moving => end,
                    _ => now + self.turn_time(),
                };
                (
                    by_bot.then_some(now + anim + self.bot_delay(delay)),
                    (turn_timed && !by_bot).then_some(end + anim),
                )
            }
            Phase::Over => (None, None),
        };
        self.bot_at = bot_at.filter(|_| !paused);
        self.deadline = deadline;
    }

    // ---- timers ----

    fn next_wake(&self) -> Option<Instant> {
        let cfg = self.cfg();
        let grace = self
            .slots
            .iter()
            .filter(|s| s.is_human() && !s.absent && self.mode == RoomMode::Online)
            .filter_map(|s| Some(s.gone_since? + cfg.disconnect_grace))
            .min();
        let offline = (0..self.slots.len())
            .filter_map(|i| self.bot_takes_over_at(i))
            .min();
        [
            self.bot_at,
            self.deadline,
            grace,
            offline,
            self.empty_since.map(|t| t + self.idle_time()),
            match self.clock {
                Clock::Running(end) => Some(end),
                _ => None,
            },
            self.finished_at.map(|t| t + cfg.finished_room),
        ]
        .into_iter()
        .flatten()
        .min()
    }

    fn idle_time(&self) -> Duration {
        match self.mode {
            RoomMode::Daily => self.cfg().daily_idle,
            _ => self.cfg().idle_room,
        }
    }

    fn on_timer(&mut self, now: Instant) {
        let due = |t: Option<Instant>| t.is_some_and(|t| t <= now);
        let (idle, finished) = (self.idle_time(), self.cfg().finished_room);
        if due(self.empty_since.map(|t| t + idle)) || due(self.finished_at.map(|t| t + finished)) {
            self.closing = true;
            return;
        }
        if let Clock::Running(end) = self.clock
            && end <= now
        {
            self.time_up();
        }
        self.mark_absent(now);
        self.play_for_offline(now);
        if due(self.bot_at) {
            self.bot_at = None;
            self.play_for_bots();
        } else if due(self.deadline) {
            self.deadline = None;
            self.play_for_late_humans();
        }
    }

    fn mark_absent(&mut self, now: Instant) {
        if self.mode != RoomMode::Online {
            return;
        }
        let grace = self.cfg().disconnect_grace;
        let solo = self.solo_human().is_some();
        for i in 0..self.slots.len() {
            let slot = &mut self.slots[i];
            let gone = slot.gone_since.is_some_and(|t| t + grace <= now);
            if !slot.is_human() || slot.absent || !gone {
                continue;
            }
            slot.absent = true;
            slot.autopilot = self.game.is_some() && !solo;
            self.pick_host();
            if !self.rematch_if_agreed() {
                self.broadcast_room(None);
                self.hand_back(i);
            }
        }
    }

    /// When a bot begins to play for a human who is offline in a running game.
    fn bot_takes_over_at(&self, i: usize) -> Option<Instant> {
        let slot = &self.slots[i];
        let playing = matches!(self.phase(), Some(Phase::Rolling | Phase::Moving));
        let waiting = slot.is_human() && !slot.autopilot && self.has_autopilot();
        let gone = slot.gone_since.filter(|_| playing && waiting)?;
        Some(gone + self.cfg().offline_bot)
    }

    fn play_for_offline(&mut self, now: Instant) {
        for i in 0..self.slots.len() {
            if self.bot_takes_over_at(i).is_some_and(|at| at <= now) {
                self.slots[i].autopilot = true;
                self.broadcast_room(None);
                self.hand_back(i);
            }
        }
    }

    /// Only where other people wait.
    fn has_autopilot(&self) -> bool {
        self.mode == RoomMode::Online && self.solo_human().is_none()
    }

    fn play_for_bots(&mut self) {
        match self.phase() {
            Some(Phase::Placing) => {
                for i in 0..self.slots.len() {
                    if let Some(level) = self.slots[i].played_by() {
                        self.place_for(i, Some(level));
                    }
                }
            }
            Some(Phase::Rolling | Phase::Moving) => self.step_for_turn(),
            _ => {}
        }
    }

    fn play_for_late_humans(&mut self) {
        let Some(game) = &self.game else { return };
        let placing = game.phase() == Phase::Placing;
        let late: Vec<usize> = (0..self.slots.len())
            .filter(|&i| {
                let seat = self.slots[i].seat;
                if placing {
                    !game.has_placed(seat)
                } else {
                    game.turn() == seat
                }
            })
            .collect();
        let mut autopilot_changed = false;
        let has_autopilot = self.has_autopilot();
        for &i in &late {
            let slot = &mut self.slots[i];
            slot.timeouts = slot.timeouts.saturating_add(1);
            slot.covered = !placing;
            if has_autopilot
                && slot.is_human()
                && !slot.autopilot
                && slot.timeouts >= TIMEOUTS_BEFORE_AUTOPILOT
            {
                slot.autopilot = true;
                autopilot_changed = true;
            }
        }
        if autopilot_changed {
            self.broadcast_room(None);
        }
        if placing {
            for i in late {
                self.place_for(i, None);
            }
        } else {
            self.step_for_turn();
        }
    }

    /// Hides the traps that a seat still has to hide: a bot's choice, or random
    /// ones.
    fn place_for(&mut self, i: usize, level: Option<Level>) {
        for _ in 0..traps_each(self.options.pieces) {
            self.place_one_for(i, level);
        }
    }

    fn place_one_for(&mut self, i: usize, level: Option<Level>) {
        let seat = self.slots[i].seat;
        let Some(game) = &mut self.game else { return };
        if game.phase() != Phase::Placing || game.has_placed(seat) {
            return;
        }
        let mut rng = rand::rng();
        let mut view = game.view(Some(seat));
        view.layout.placeable = game.open_cells(seat);
        let result = level
            .map(|level| {
                let cell = bot::choose_trap_cell(&view, seat, level, &mut rng);
                (cell, bot::choose_trap(&view, seat, level, &mut rng))
            })
            .and_then(|(cell, kind)| game.place_trap(seat, cell, kind).ok())
            .map_or_else(
                || {
                    let cells = &view.layout.placeable;
                    let cell = cells[rng.random_range(0..cells.len())];
                    let kind = match view.options.traps {
                        Traps::Classic => TrapKind::Home,
                        Traps::Mixed => ALL_TRAPS[rng.random_range(0..ALL_TRAPS.len())],
                    };
                    game.place_trap(seat, cell, kind)
                },
                Ok,
            );
        self.commit_server_action(result);
    }

    /// Rolls or moves for the seat to move.
    fn step_for_turn(&mut self) {
        let Some(game) = &mut self.game else { return };
        let seat = game.turn();
        if let Some(i) = self.slots.iter().position(|s| s.seat == seat)
            && self.slots[i].is_human()
            && let Some(history) = &mut self.history
        {
            history.autopilot(i);
        }
        let result = if game.phase() == Phase::Rolling {
            game.roll(seat, random_die())
        } else {
            let level = self
                .slots
                .iter()
                .find(|s| s.seat == seat)
                .and_then(Slot::played_by)
                .unwrap_or(STAND_IN);
            let view = game.view(Some(seat));
            match view.legal.first() {
                None => Err(RuleError::IllegalMove),
                Some(&first) => {
                    let mv = bot::choose_move(&view, seat, level, &mut rand::rng());
                    game.play(seat, mv).or_else(|_| game.play(seat, first))
                }
            }
        };
        self.commit_server_action(result);
    }

    fn commit_server_action(&mut self, result: Result<Vec<Event>, RuleError>) {
        match result {
            Ok(events) => self.commit(events),
            Err(e) => {
                // The game cannot go on, and trying again would loop forever.
                tracing::error!(room = %self.code, error = ?e, "server action rejected, closing room");
                self.closing = true;
            }
        }
    }

    // ---- output ----

    fn info(&self) -> RoomInfo {
        let local_connected = self.slots[0].conn.is_some();
        let players = self
            .slots
            .iter()
            .map(|s| {
                let (kind, level) = match s.kind {
                    Kind::Human => (PlayerKind::Human, None),
                    Kind::Bot(level) => (PlayerKind::Bot, Some(level)),
                    Kind::Open => (PlayerKind::Open, None),
                };
                let connected = match (s.kind, self.mode) {
                    (Kind::Open, _) => false,
                    (Kind::Bot(_), _) => true,
                    (Kind::Human, RoomMode::Local) => local_connected,
                    (Kind::Human, _) => s.conn.is_some(),
                };
                Player {
                    seat: s.seat,
                    name: s.name.clone(),
                    kind,
                    level,
                    connected,
                    autopilot: s.autopilot,
                    wants_rematch: s.wants_rematch,
                    wins: s.wins,
                }
            })
            .collect();
        RoomInfo {
            code: self.code.clone(),
            mode: self.mode,
            host: self.host,
            started: self.game.is_some(),
            options: self.options,
            daily: self.daily.as_ref().map(|d| d.board.number()),
            players,
        }
    }

    /// The only place that builds an `update`, so the only place where a secret
    /// could leak. A viewer is the slot's own seat, or nobody on a shared screen.
    fn update_for(&self, i: usize, events: Vec<Event>) -> Option<ServerMsg> {
        let viewer = match self.mode {
            RoomMode::Online | RoomMode::Daily => Some(self.slots[i].seat),
            RoomMode::Local => None,
        };
        let ms_left = self
            .deadline
            .map(|t| t.saturating_duration_since(Instant::now()).as_millis() as u64);
        Some(ServerMsg::Update {
            seq: self.seq,
            events,
            view: self.game.as_ref()?.view(viewer),
            ms_left,
            clock_ms: self.clock_left().map(|t| t.as_millis() as u64),
        })
    }

    /// `joined`, the chat so far, then the current state if a game runs.
    fn greet(&self, i: usize) {
        let slot = &self.slots[i];
        let Some(conn) = &slot.conn else { return };
        conn.send(&ServerMsg::Joined {
            room: self.info(),
            you: (self.mode != RoomMode::Local).then_some(slot.seat),
            key: slot.key.clone().unwrap_or_default(),
        });
        if self.mode == RoomMode::Online {
            conn.send(&self.chat_log());
        }
        if let Some(update) = self.update_for(i, Vec::new()) {
            conn.send(&update);
        }
    }

    fn broadcast(&self, msg: &ServerMsg, except: Option<u64>) {
        for conn in self.slots.iter().filter_map(|s| s.conn.as_ref()) {
            if Some(conn.id) != except {
                conn.send(msg);
            }
        }
    }

    fn broadcast_room(&self, except: Option<u64>) {
        self.broadcast(&ServerMsg::Room { room: self.info() }, except);
    }

    fn broadcast_update(&mut self, events: Vec<Event>) {
        self.seq += 1;
        for (i, slot) in self.slots.iter().enumerate() {
            if let Some(conn) = &slot.conn
                && let Some(update) = self.update_for(i, events.clone())
            {
                conn.send(&update);
            }
        }
    }
}

/// Also runs if the room task panics, so a broken room never stays listed.
impl Drop for Room {
    fn drop(&mut self) {
        self.hub.remove(&self.code);
        if let Some(daily) = &mut self.daily {
            // Only after the room is gone, because this allows the next one.
            self.hub
                .runs
                .park(daily.id, std::mem::take(&mut daily.progress));
        }
        self.broadcast(&ServerMsg::Left, None);
        tracing::info!(room = %self.code, "room closed");
    }
}

/// The daily game as its player left it. The dice are the same again.
fn replay(daily: &DailyGame) -> Result<Game, RuleError> {
    let mut game = daily.board.game();
    let roll = |game: &mut Game| game.roll(0, daily.board.die(game.rolls_total()));
    for mv in &daily.progress.moves {
        while game.phase() == Phase::Rolling {
            roll(&mut game)?;
        }
        game.play(0, *mv)?;
    }
    while game.phase() == Phase::Rolling && game.rolls_total() < daily.progress.rolls {
        roll(&mut game)?;
    }
    Ok(game)
}

fn random_die() -> u8 {
    rand::rng().random_range(1..=6)
}

/// About how long the web client animates these events (see plan.ts there).
/// The bot delays already cover the dice.
fn animation_time(events: &[Event]) -> Duration {
    let ms = events
        .iter()
        .map(|e| match e {
            Event::Moved { from, to, .. } => 110 * u64::from(to.abs_diff(*from)),
            Event::Slid { .. } => 780,
            Event::Trapped { .. } => 1600,
            Event::Swapped { .. } => 900,
            Event::Skipped { .. } | Event::Stolen { .. } => 700,
            Event::TimeUp => 0,
            Event::Captured { .. } => 520,
            Event::ReachedHome { .. } => 620,
            Event::Finished { .. } => 1300,
            Event::NoMove { .. } => 1270,
            _ => 0,
        })
        .sum();
    Duration::from_millis(ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_is_checked() {
        let parse = |players, bots| {
            NewRoom::parse(RoomMode::Local, players, "", &[], bots, Options::default())
        };
        assert!(parse(1, vec![]).is_err());
        assert!(parse(5, vec![]).is_err());
        assert!(parse(2, vec![Level::Easy; 2]).is_err());
        assert_eq!(
            parse(4, vec![Level::Easy]).unwrap().humans,
            ["Player 1", "Player 2", "Player 3"]
        );
    }
}
