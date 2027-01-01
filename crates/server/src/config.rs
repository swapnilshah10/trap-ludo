//! Settings from environment variables. Every duration is a field, so tests can
//! run whole games in milliseconds.

use std::{net::IpAddr, path::PathBuf, str::FromStr, time::Duration};

use anyhow::{Context, Result, ensure};

/// Whoever knows the seed knows all daily boards, so it never shows itself.
#[derive(Clone, PartialEq, Eq)]
pub struct Seed(pub Vec<u8>);

impl std::fmt::Debug for Seed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Seed(..)")
    }
}

/// `openssl rand -hex 32` gives 64 characters. Less than this is a mistake.
const MIN_SEED_CHARS: usize = 32;

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: IpAddr,
    pub port: u16,
    pub web_dir: PathBuf,
    /// `None` allows localhost and the same host only.
    pub allowed_origins: Option<Vec<String>>,

    /// Time for one step (a roll or a move) of a human.
    /// For a roll and its move together.
    pub turn: Duration,
    pub place: Duration,
    pub bot_roll_delay: Duration,
    pub bot_move_delay: Duration,
    pub bot_place_delay: Duration,
    /// Scales the time allowed for client animations. 0 turns it off.
    pub anim_percent: u32,
    /// Blitz: the game clock, and the limits and delays in place of those above.
    pub blitz_clock: Duration,
    pub blitz_turn: Duration,
    pub blitz_place: Duration,
    /// Bot delays in blitz, in percent of the normal ones.
    pub blitz_bot_percent: u32,
    /// How long a player may be offline in a running game before a bot plays
    /// for them. It stops as soon as they are back.
    pub offline_bot: Duration,
    /// How long a player may be disconnected before they count as gone: someone
    /// else becomes host, and a bot hides their trap.
    pub disconnect_grace: Duration,
    /// A room without connected humans is closed after this time.
    pub idle_room: Duration,
    pub finished_room: Duration,

    /// `None` turns the daily board off.
    pub daily_seed: Option<Seed>,
    /// Runs kept in memory, and how many of them may be in a room.
    pub max_daily_runs: usize,
    pub max_daily_rooms: usize,
    /// The room of a run is closed this long after its player has gone. The
    /// run itself stays.
    pub daily_idle: Duration,
    /// Longest wait for the database before a new run.
    pub daily_ask: Duration,

    pub max_rooms: usize,
    pub max_conns: usize,
    pub max_message_bytes: usize,
    pub msgs_per_sec: u32,
    pub msg_burst: u32,
    pub react_every: Duration,
    /// Chat messages per seat.
    pub chat_per_sec: u32,
    pub chat_burst: u32,
    /// Outgoing messages a slow client may have pending.
    pub send_queue: usize,
    pub ping_every: Duration,
    /// A socket that sends nothing (not even a pong) for this time is dropped.
    pub silent_after: Duration,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            bind: IpAddr::from([127, 0, 0, 1]),
            port: 5090,
            web_dir: PathBuf::from("web/dist"),
            allowed_origins: None,
            turn: Duration::from_secs(30),
            place: Duration::from_secs(45),
            bot_roll_delay: Duration::from_millis(900),
            bot_move_delay: Duration::from_millis(1100),
            bot_place_delay: Duration::from_millis(1500),
            anim_percent: 100,
            blitz_clock: Duration::from_secs(120),
            blitz_turn: Duration::from_secs(8),
            blitz_place: Duration::from_secs(25),
            blitz_bot_percent: 50,
            offline_bot: Duration::from_secs(5),
            disconnect_grace: Duration::from_secs(45),
            idle_room: Duration::from_secs(600),
            finished_room: Duration::from_secs(900),
            daily_seed: None,
            max_daily_runs: 20_000,
            max_daily_rooms: 2000,
            daily_idle: Duration::from_secs(60),
            daily_ask: Duration::from_secs(2),
            max_rooms: 1000,
            max_conns: 4000,
            max_message_bytes: 2048,
            msgs_per_sec: 10,
            msg_burst: 20,
            react_every: Duration::from_secs(1),
            chat_per_sec: 1,
            chat_burst: 5,
            send_queue: 64,
            ping_every: Duration::from_secs(20),
            silent_after: Duration::from_secs(60),
        }
    }
}

impl Config {
    pub fn from_env() -> Result<Self> {
        Self::from_lookup(|name| std::env::var(name).ok())
    }

    pub fn from_lookup(get: impl Fn(&str) -> Option<String>) -> Result<Self> {
        fn set<T: FromStr>(
            get: &impl Fn(&str) -> Option<String>,
            name: &str,
            target: &mut T,
        ) -> Result<()>
        where
            T::Err: std::error::Error + Send + Sync + 'static,
        {
            if let Some(raw) = get(name).filter(|v| !v.trim().is_empty()) {
                *target = raw
                    .trim()
                    .parse()
                    .with_context(|| format!("bad value for {name}"))?;
            }
            Ok(())
        }
        let secs = |name: &str, target: &mut Duration| -> Result<()> {
            let mut value = target.as_secs();
            set(&get, name, &mut value)?;
            *target = Duration::from_secs(value);
            Ok(())
        };
        let millis = |name: &str, target: &mut Duration| -> Result<()> {
            let mut value = target.as_millis() as u64;
            set(&get, name, &mut value)?;
            *target = Duration::from_millis(value);
            Ok(())
        };

        let mut c = Self::default();
        set(&get, "BIND", &mut c.bind)?;
        set(&get, "PORT", &mut c.port)?;
        set(&get, "WEB_DIR", &mut c.web_dir)?;
        if let Some(list) = get("ALLOWED_ORIGINS").filter(|v| !v.trim().is_empty()) {
            c.allowed_origins = Some(
                list.split(',')
                    .map(|o| o.trim().trim_end_matches('/').to_ascii_lowercase())
                    .filter(|o| !o.is_empty())
                    .collect(),
            );
        }
        secs("TURN_SECS", &mut c.turn)?;
        secs("PLACE_SECS", &mut c.place)?;
        millis("BOT_DELAY_MS", &mut c.bot_roll_delay)?;
        millis("BOT_MOVE_DELAY_MS", &mut c.bot_move_delay)?;
        millis("BOT_PLACE_DELAY_MS", &mut c.bot_place_delay)?;
        set(&get, "ANIM_PERCENT", &mut c.anim_percent)?;
        secs("OFFLINE_BOT_SECS", &mut c.offline_bot)?;
        secs("DISCONNECT_SECS", &mut c.disconnect_grace)?;
        secs("IDLE_ROOM_SECS", &mut c.idle_room)?;
        secs("FINISHED_ROOM_SECS", &mut c.finished_room)?;
        set(&get, "MAX_ROOMS", &mut c.max_rooms)?;
        set(&get, "MAX_CONNS", &mut c.max_conns)?;
        set(&get, "MSGS_PER_SEC", &mut c.msgs_per_sec)?;
        set(&get, "MSG_BURST", &mut c.msg_burst)?;
        secs("BLITZ_CLOCK_SECS", &mut c.blitz_clock)?;
        secs("BLITZ_TURN_SECS", &mut c.blitz_turn)?;
        secs("BLITZ_PLACE_SECS", &mut c.blitz_place)?;
        set(&get, "BLITZ_BOT_PERCENT", &mut c.blitz_bot_percent)?;
        set(&get, "MAX_DAILY_RUNS", &mut c.max_daily_runs)?;
        set(&get, "MAX_DAILY_ROOMS", &mut c.max_daily_rooms)?;
        // Never a default seed: everybody could read it here.
        let seed = get("DAILY_SEED").unwrap_or_default();
        match seed.trim() {
            "" => tracing::warn!("DAILY_SEED is not set: the daily board is off"),
            seed if seed.chars().count() < MIN_SEED_CHARS => {
                tracing::error!("DAILY_SEED is too short: the daily board is off");
            }
            seed => c.daily_seed = Some(Seed(seed.as_bytes().to_vec())),
        }
        for (name, limit) in [
            ("BLITZ_CLOCK_SECS", c.blitz_clock),
            ("BLITZ_TURN_SECS", c.blitz_turn),
            ("BLITZ_PLACE_SECS", c.blitz_place),
        ] {
            ensure!(!limit.is_zero(), "{name} must be at least 1");
        }
        ensure!(!c.turn.is_zero(), "TURN_SECS must be at least 1");
        ensure!(!c.place.is_zero(), "PLACE_SECS must be at least 1");
        ensure!(c.msg_burst > 0, "MSG_BURST must be at least 1");
        Ok(c)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_values_and_rejects_bad_ones() {
        let c = Config::from_lookup(|name| match name {
            "PORT" => Some("7000".into()),
            "TURN_SECS" => Some("5".into()),
            "BOT_DELAY_MS" => Some("10".into()),
            "ALLOWED_ORIGINS" => Some("https://A.example/, https://b.example".into()),
            _ => None,
        })
        .unwrap();
        assert_eq!(c.port, 7000);
        assert_eq!(c.turn, Duration::from_secs(5));
        assert_eq!(c.bot_roll_delay, Duration::from_millis(10));
        assert_eq!(c.place, Duration::from_secs(45));
        assert_eq!(
            c.allowed_origins.unwrap(),
            ["https://a.example", "https://b.example"]
        );
        assert_eq!(c.daily_seed, None);
        let seed = |value: &str| {
            let value = value.to_owned();
            Config::from_lookup(move |n| (n == "DAILY_SEED").then(|| value.clone())).unwrap()
        };
        assert_eq!(seed("short").daily_seed, None);
        let c = seed(&"k".repeat(32));
        assert_eq!(c.daily_seed, Some(Seed(vec![b'k'; 32])));
        assert!(!format!("{c:?}").contains("107"));
        assert!(Config::from_lookup(|n| (n == "PORT").then(|| "x".into())).is_err());
        assert!(Config::from_lookup(|n| (n == "TURN_SECS").then(|| "0".into())).is_err());
    }
}
