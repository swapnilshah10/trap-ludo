//! The two cookies: a session, and a random id for a browser without one.
//! The server keeps only SHA-256 hashes of them.

use axum::http::{HeaderMap, HeaderValue, header};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::{
    digest::{SHA256, digest},
    rand::{SecureRandom, SystemRandom},
};

pub type Hash = [u8; 32];

const DAY: u32 = 24 * 60 * 60;
/// Longer than a session lasts on the server. A returning browser then shows
/// that its session ended, and gets a new guest id instead of adding games to
/// the account without being signed in.
const SESSION_COOKIE_AGE: u32 = 400 * DAY;
/// Renewed by every GET /api/me.
const GUEST_COOKIE_AGE: u32 = 180 * DAY;

/// 256 random bits.
#[derive(Clone, Copy)]
pub struct Token([u8; 32]);

impl Token {
    pub fn random() -> Self {
        Self(random_bytes())
    }

    pub fn hash(&self) -> Hash {
        let mut hash = [0; 32];
        hash.copy_from_slice(digest(&SHA256, &self.0).as_ref());
        hash
    }

    fn parse(text: &str) -> Option<Self> {
        let bytes = URL_SAFE_NO_PAD.decode(text).ok()?;
        bytes.try_into().ok().map(Self)
    }
}

pub fn random_bytes<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    // Only fails when the operating system has no random source at all.
    SystemRandom::new()
        .fill(&mut bytes)
        .expect("the system has no random numbers");
    bytes
}

/// What the browser sent. Values of a wrong form count as missing.
#[derive(Clone, Copy, Default)]
pub struct Cookies {
    pub session: Option<Token>,
    pub guest: Option<Token>,
}

/// Cookie names and attributes for this site.
#[derive(Clone, Copy)]
pub struct Jar {
    pub secure: bool,
}

impl Jar {
    fn session(self) -> &'static str {
        if self.secure {
            "__Host-trapludo_session"
        } else {
            "trapludo_session"
        }
    }

    fn guest(self) -> &'static str {
        if self.secure {
            "__Host-trapludo_guest"
        } else {
            "trapludo_guest"
        }
    }

    pub fn read(self, headers: &HeaderMap) -> Cookies {
        let mut found = Cookies::default();
        let pairs = headers
            .get_all(header::COOKIE)
            .iter()
            .filter_map(|line| line.to_str().ok())
            .flat_map(|line| line.split(';'))
            .filter_map(|pair| pair.trim().split_once('='));
        for (name, value) in pairs {
            if name == self.session() {
                found.session = found.session.or(Token::parse(value));
            } else if name == self.guest() {
                found.guest = found.guest.or(Token::parse(value));
            }
        }
        found
    }

    pub fn set_session(self, token: &Token) -> HeaderValue {
        self.set(
            self.session(),
            &URL_SAFE_NO_PAD.encode(token.0),
            SESSION_COOKIE_AGE,
        )
    }

    pub fn clear_session(self) -> HeaderValue {
        self.set(self.session(), "", 0)
    }

    pub fn set_guest(self, token: &Token) -> HeaderValue {
        self.set(
            self.guest(),
            &URL_SAFE_NO_PAD.encode(token.0),
            GUEST_COOKIE_AGE,
        )
    }

    fn set(self, name: &str, value: &str, max_age: u32) -> HeaderValue {
        let secure = if self.secure { "; Secure" } else { "" };
        let text =
            format!("{name}={value}; Path=/; Max-Age={max_age}; HttpOnly; SameSite=Lax{secure}");
        HeaderValue::from_str(&text).expect("cookie text is plain ASCII")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(lines: &[&str]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for line in lines {
            map.append(header::COOKIE, line.parse().unwrap());
        }
        map
    }

    #[test]
    fn attributes() {
        let token = Token::random();
        let https = Jar { secure: true }.set_session(&token);
        let https = https.to_str().unwrap();
        assert!(https.starts_with("__Host-trapludo_session="));
        assert!(https.ends_with("; HttpOnly; SameSite=Lax; Secure"));
        assert!(https.contains("; Path=/; ") && !https.contains("Domain"));
        let http = Jar { secure: false }.set_guest(&token);
        let http = http.to_str().unwrap();
        assert!(http.starts_with("trapludo_guest=") && !http.contains("Secure"));
        let cleared = Jar { secure: true }.clear_session();
        assert!(
            cleared
                .to_str()
                .unwrap()
                .contains("session=; Path=/; Max-Age=0;")
        );
    }

    #[test]
    fn reads_only_its_own_well_formed_cookies() {
        let jar = Jar { secure: true };
        let (a, b) = (Token::random(), Token::random());
        let (a_text, b_text) = (URL_SAFE_NO_PAD.encode(a.0), URL_SAFE_NO_PAD.encode(b.0));
        let one = format!("other=1; __Host-trapludo_session={a_text}");
        let two = format!("__Host-trapludo_guest={b_text}");
        let found = jar.read(&headers(&[&one, &two]));
        assert_eq!(found.session.unwrap().hash(), a.hash());
        assert_eq!(found.guest.unwrap().hash(), b.hash());

        // The name without the prefix could be set by another subdomain.
        let plain = format!("trapludo_session={a_text}");
        assert!(jar.read(&headers(&[&plain])).session.is_none());
        for bad in ["", "abc", &a_text[1..], "%%%"] {
            let line = format!("__Host-trapludo_session={bad}");
            assert!(jar.read(&headers(&[&line])).session.is_none(), "{bad}");
        }
    }
}
