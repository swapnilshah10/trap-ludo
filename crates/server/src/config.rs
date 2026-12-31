//! Settings from environment variables. Every duration is a field, so tests can
//! run whole games in milliseconds.

use std::{net::IpAddr, path::PathBuf, str::FromStr, time::Duration};

use anyhow::{Context, Result, ensure};

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: IpAddr,
    pub port: u16,
    pub web_dir: PathBuf,
    /// `None` allows localhost and the same host only.
    pub allowed_origins: Option<Vec<String>>,

    /// Time for one step (a roll or a move) of a human.
    pub turn: Duration,
    pub place: Duration,
    pub bot_roll_delay: Duration,
    pub bot_move_delay: Duration,
    pub bot_place_delay: Duration,
    /// Scales the time allowed for client animations. 0 turns it off.
    pub anim_percent: u32,
    /// How long a player may be disconnected before a bot plays for them.
    pub disconnect_grace: Duration,
    /// A room without connected humans is closed after this time.
    pub idle_room: Duration,
    pub finished_room: Duration,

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
            turn: Duration::from_secs(20),
            place: Duration::from_secs(45),
            bot_roll_delay: Duration::from_millis(900),
            bot_move_delay: Duration::from_millis(1100),
            bot_place_delay: Duration::from_millis(1500),
            anim_percent: 100,
            disconnect_grace: Duration::from_secs(45),
            idle_room: Duration::from_secs(600),
            finished_room: Duration::from_secs(900),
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
        secs("DISCONNECT_SECS", &mut c.disconnect_grace)?;
        secs("IDLE_ROOM_SECS", &mut c.idle_room)?;
        secs("FINISHED_ROOM_SECS", &mut c.finished_room)?;
        set(&get, "MAX_ROOMS", &mut c.max_rooms)?;
        set(&get, "MAX_CONNS", &mut c.max_conns)?;
        set(&get, "MSGS_PER_SEC", &mut c.msgs_per_sec)?;
        set(&get, "MSG_BURST", &mut c.msg_burst)?;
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
        assert!(Config::from_lookup(|n| (n == "PORT").then(|| "x".into())).is_err());
        assert!(Config::from_lookup(|n| (n == "TURN_SECS").then(|| "0".into())).is_err());
    }
}
