//! One task per room. It owns the `Game`, so all rules, timers and secrets of a
//! room are handled in one place, one command at a time. It never waits for a
//! client.

use std::{collections::VecDeque, future::pending, sync::Arc, time::Duration};

use accounts::{GameMode, Identity, PlayerRecord};
use bot::Level;
use engine::{Event, Game, Layout, Move, Phase, RuleError, Seat, seats_for};
use rand::{Rng, seq::IndexedRandom};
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
        ServerMsg,
    },
    text::{clean_chat, clean_name},
};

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
    seats: &'static [Seat],
    humans: Vec<String>,
    bots: Vec<Level>,
}

impl NewRoom {
    pub fn parse(
        mode: RoomMode,
        players: u8,
        name: &str,
        names: &[String],
        bots: Vec<Level>,
    ) -> Result<Self, ErrorCode> {
        if !(2..=4).contains(&players) || bots.len() >= usize::from(players) {
            return Err(ErrorCode::BadMessage);
        }
        let humans = match mode {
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
            seats: seats_for(players),
            humans,
            bots,
        })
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

pub struct Room {
    hub: Arc<Hub>,
    code: String,
    rx: mpsc::Receiver<Cmd>,
    mode: RoomMode,
    host: Seat,
    slots: Vec<Slot>,
    game: Option<Game>,
    /// Of the running game. Taken when the record is handed over.
    history: Option<History>,
    games_played: usize,
    seq: u64,
    /// The last `CHAT_KEEP` lines, oldest first.
    chat: VecDeque<ChatLine>,
    next_chat_id: u64,
    /// When the next bot action is due.
    bot_at: Option<Instant>,
    /// When the server acts for a human who did not.
    deadline: Option<Instant>,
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
        slots[0].key = Some(random_key());
        slots[0].identity = conn.identity.clone();
        slots[0].conn = Some(conn);
        Self {
            hub,
            code,
            rx,
            mode: new.mode,
            host: slots[0].seat,
            slots,
            game: None,
            history: None,
            games_played: 0,
            seq: 0,
            chat: VecDeque::new(),
            next_chat_id: 1,
            bot_at: None,
            deadline: None,
            empty_since: None,
            finished_at: None,
            closing: false,
        }
    }

    pub async fn run(mut self) {
        tracing::info!(room = %self.code, mode = ?self.mode, "room opened");
        // Nobody else can join a local room, so there is no lobby to wait in.
        if self.mode == RoomMode::Local {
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
    /// waits for this player, so there are no timers and no autopilot. A human
    /// who is only disconnected still counts.
    fn solo_human(&self) -> Option<usize> {
        let mut humans = (0..self.slots.len()).filter(|&i| self.slots[i].is_human());
        let only = humans.next().filter(|_| humans.next().is_none());
        only.filter(|_| self.mode == RoomMode::Online)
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
                    if self.solo_human().is_some() {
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
            ClientMsg::Start => self.start(i),
            ClientMsg::Place { seat, cells, real } => {
                self.act(i, seat, |game, seat| game.place(seat, cells, real))
            }
            ClientMsg::Roll { seat } => {
                self.act(i, seat, |game, seat| game.roll(seat, random_dice()))
            }
            ClientMsg::Move { seat, token, die } => {
                self.act(i, seat, |game, seat| game.play(seat, Move { token, die }))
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
            | ClientMsg::Join { .. }
            | ClientMsg::Resume { .. }
            | ClientMsg::Ping => Ok(()),
        }
    }

    fn say(&mut self, i: usize, text: &str) -> Result<(), ErrorCode> {
        if self.mode == RoomMode::Local {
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
        self.chat.push_back(line.clone());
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
        let i = self
            .slots
            .iter()
            .position(|s| s.kind == Kind::Open)
            .ok_or(ErrorCode::RoomFull)?;
        let name = clean_name(name).unwrap_or_else(|| "Player".into());
        let mut slot = Slot::new(self.slots[i].seat, name, Kind::Human);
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
        }
        let was_autopilot = std::mem::take(&mut self.slots[i].autopilot);
        if was_autopilot {
            self.slots[i].timeouts = 0;
            self.hand_back(i);
        }
        self.attach(i, conn);
        if self.solo_human().is_some() {
            self.schedule(Duration::ZERO); // goes on after a pause
        }
        Ok(())
    }

    fn attach(&mut self, i: usize, conn: Conn) {
        let id = conn.id;
        let slot = &mut self.slots[i];
        slot.conn = Some(conn);
        slot.gone_since = None;
        slot.absent = false;
        self.empty_since = None;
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
        if let Some(history) = &mut self.history {
            history.left(i);
        }
        let seat = self.slots[i].seat;
        self.slots[i] = if self.game.is_some() {
            Slot::new(seat, BOT_NAMES[i].into(), Kind::Bot(STAND_IN))
        } else {
            Slot::new(seat, String::new(), Kind::Open)
        };
        if self.mode == RoomMode::Local || !self.slots.iter().any(Slot::is_human) {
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

    fn start(&mut self, i: usize) -> Result<(), ErrorCode> {
        if self.game.is_some() {
            // A local game starts by itself, so this is not worth an error.
            return match self.mode {
                RoomMode::Local => Ok(()),
                RoomMode::Online => Err(ErrorCode::AlreadyStarted),
            };
        }
        if self.slots[i].seat != self.host {
            return Err(ErrorCode::NotHost);
        }
        for (i, slot) in self.slots.iter_mut().enumerate() {
            if slot.kind == Kind::Open {
                *slot = Slot::new(slot.seat, BOT_NAMES[i].into(), Kind::Bot(STAND_IN));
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
        self.game = Some(Game::new(&seats, first, Layout::standard()));
        let timed = self.mode == RoomMode::Online && self.solo_human().is_none();
        for slot in &mut self.slots {
            slot.autopilot = slot.absent && timed;
            slot.timeouts = 0;
            slot.covered = false;
            slot.wants_rematch = false;
        }
        self.history = Some(self.new_history());
        self.finished_at = None;
        self.bot_at = None;
        self.deadline = timed.then(|| Instant::now() + self.cfg().place);
        self.schedule(Duration::ZERO);
        tracing::info!(room = %self.code, game = self.games_played, "game started");
    }

    fn new_history(&self) -> History {
        let mode = match self.mode {
            RoomMode::Online => GameMode::Online,
            RoomMode::Local => GameMode::Local,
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
            RoomMode::Online => i,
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
        let anim = animation_time(&events) * self.cfg().anim_percent / 100;
        self.schedule(anim);
        let winner = events.iter().find_map(|e| match e {
            Event::Won { seat } => self.slot_of_seat(*seat),
            _ => None,
        });
        self.broadcast_update(events);
        if let Some(i) = winner {
            self.slots[i].wins += 1;
            self.finished_at = Some(Instant::now());
            tracing::info!(room = %self.code, updates = self.seq, "game finished");
            self.broadcast_room(None);
            self.save_history();
        }
    }

    /// Sets the timers for the step that begins now.
    fn schedule(&mut self, anim: Duration) {
        let solo = self.solo_human();
        let paused = solo.is_some_and(|i| self.slots[i].conn.is_none());
        let timed = self.mode == RoomMode::Online && solo.is_none();
        let Some(game) = &self.game else { return };
        let now = Instant::now();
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
                let at = self.bot_at.unwrap_or(now + self.cfg().bot_place_delay);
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
                (
                    by_bot.then_some(now + anim + delay),
                    (timed && !by_bot).then_some(now + anim + self.cfg().turn),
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
        [
            self.bot_at,
            self.deadline,
            grace,
            self.empty_since.map(|t| t + cfg.idle_room),
            self.finished_at.map(|t| t + cfg.finished_room),
        ]
        .into_iter()
        .flatten()
        .min()
    }

    fn on_timer(&mut self, now: Instant) {
        let due = |t: Option<Instant>| t.is_some_and(|t| t <= now);
        let (idle, finished) = (self.cfg().idle_room, self.cfg().finished_room);
        if due(self.empty_since.map(|t| t + idle)) || due(self.finished_at.map(|t| t + finished)) {
            self.closing = true;
            return;
        }
        self.mark_absent(now);
        if due(self.bot_at) {
            self.bot_at = None;
            self.play_for_bots();
        } else if due(self.deadline) {
            self.deadline = None;
            self.play_for_late_humans();
        }
    }

    fn mark_absent(&mut self, now: Instant) {
        if self.mode == RoomMode::Local {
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
        for &i in &late {
            let slot = &mut self.slots[i];
            slot.timeouts = slot.timeouts.saturating_add(1);
            slot.covered = !placing;
            if slot.is_human() && !slot.autopilot && slot.timeouts >= TIMEOUTS_BEFORE_AUTOPILOT {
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

    /// Places markers for a seat that has none: a bot's choice, or random ones.
    fn place_for(&mut self, i: usize, level: Option<Level>) {
        let seat = self.slots[i].seat;
        let Some(game) = &mut self.game else { return };
        if game.phase() != Phase::Placing || game.has_placed(seat) {
            return;
        }
        let mut rng = rand::rng();
        let view = game.view(Some(seat));
        let result = level
            .map(|level| bot::choose_markers(&view, seat, level, &mut rng))
            .and_then(|(cells, real)| game.place(seat, cells, real).ok())
            .map_or_else(
                || {
                    let mut cells = [0; 3];
                    let picked = view.layout.placeable.choose_multiple(&mut rng, 3);
                    for (to, from) in cells.iter_mut().zip(picked) {
                        *to = *from;
                    }
                    game.place(seat, cells, rng.random_range(0..3))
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
            game.roll(seat, random_dice())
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
                    (Kind::Human, RoomMode::Online) => s.conn.is_some(),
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
            players,
        }
    }

    /// The only place that builds an `update`, so the only place where a secret
    /// could leak. A viewer is the slot's own seat, or nobody on a shared screen.
    fn update_for(&self, i: usize, events: Vec<Event>) -> Option<ServerMsg> {
        let viewer = match self.mode {
            RoomMode::Online => Some(self.slots[i].seat),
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
        })
    }

    /// `joined`, the chat so far, then the current state if a game runs.
    fn greet(&self, i: usize) {
        let slot = &self.slots[i];
        let Some(conn) = &slot.conn else { return };
        conn.send(&ServerMsg::Joined {
            room: self.info(),
            you: (self.mode == RoomMode::Online).then_some(slot.seat),
            key: slot.key.clone().unwrap_or_default(),
        });
        if self.mode == RoomMode::Online {
            let lines = self.chat.iter().cloned().collect();
            conn.send(&ServerMsg::ChatLog { lines });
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
        self.broadcast(&ServerMsg::Left, None);
        tracing::info!(room = %self.code, "room closed");
    }
}

fn random_dice() -> [u8; 2] {
    let mut rng = rand::rng();
    [rng.random_range(1..=6), rng.random_range(1..=6)]
}

/// About how long the web client animates these events (see plan.ts there).
/// The bot delays already cover the dice.
fn animation_time(events: &[Event]) -> Duration {
    let ms = events
        .iter()
        .map(|e| match e {
            Event::Moved { from, to, .. } => 110 * u64::from(to.abs_diff(*from)),
            Event::Slid { .. } => 780,
            Event::Bluffed { .. } => 820,
            Event::Trapped { .. } => 1600,
            Event::MarkersRemoved { .. } => 220,
            Event::Captured { .. } => 520,
            Event::ReachedHome { .. } => 620,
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
        let parse = |players, bots| NewRoom::parse(RoomMode::Local, players, "", &[], bots);
        assert!(parse(1, vec![]).is_err());
        assert!(parse(5, vec![]).is_err());
        assert!(parse(2, vec![Level::Easy; 2]).is_err());
        assert_eq!(
            parse(4, vec![Level::Easy]).unwrap().humans,
            ["Player 1", "Player 2", "Player 3"]
        );
    }
}
