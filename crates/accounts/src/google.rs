//! Checks Google ID tokens: RS256 with Google's published keys, and nothing
//! else. The `alg` of a token is only ever compared, never used to choose.

use std::{
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::signature::{RSA_PKCS1_2048_8192_SHA256, RsaPublicKeyComponents};
use serde::Deserialize;
use serde_json::Value;
use tokio::sync::Mutex;
use ureq::tls::{RootCerts, TlsConfig};

const MAX_TOKEN: usize = 4096;
/// Allowed difference between Google's clock and ours.
const CLOCK_SKEW: u64 = 60;
const FETCH_TIME: Duration = Duration::from_secs(5);
/// Shortest time between two fetches, so invented key ids cannot cause many.
const FETCH_EVERY: Duration = Duration::from_secs(30);
/// After a failed fetch. The client repeats a sign-in for about 7 seconds.
const FETCH_AGAIN: Duration = Duration::from_secs(1);
const MAX_KEYS_BODY: u64 = 64 * 1024;

pub struct Key {
    id: String,
    n: Vec<u8>,
    e: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Reject {
    BadToken,
    /// Google's keys could not be loaded.
    Unavailable,
}

#[derive(Debug, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub email: String,
    email_verified: Value,
    pub name: Option<String>,
    pub picture: Option<String>,
    aud: String,
    iss: String,
    exp: u64,
    #[serde(default)]
    iat: u64,
    #[serde(default)]
    nbf: u64,
}

#[derive(Deserialize)]
struct Header {
    alg: String,
    kid: String,
    crit: Option<Value>,
}

fn decode<T: for<'a> Deserialize<'a>>(part: &str) -> Option<T> {
    serde_json::from_slice(&URL_SAFE_NO_PAD.decode(part).ok()?).ok()
}

/// The id of the signing key, if the token has the only accepted form.
fn key_id(token: &str) -> Option<String> {
    if token.len() > MAX_TOKEN {
        return None;
    }
    let header: Header = decode(token.split('.').next()?)?;
    (header.alg == "RS256" && header.crit.is_none()).then_some(header.kid)
}

/// `now` in seconds since 1970.
pub fn verify(token: &str, key: &Key, client_id: &str, now: u64) -> Option<Claims> {
    let (signed, signature) = token.rsplit_once('.')?;
    let (_, payload) = signed.split_once('.')?;
    let signature = URL_SAFE_NO_PAD.decode(signature).ok()?;
    RsaPublicKeyComponents {
        n: &key.n,
        e: &key.e,
    }
    .verify(&RSA_PKCS1_2048_8192_SHA256, signed.as_bytes(), &signature)
    .ok()?;

    let claims: Claims = decode(payload)?;
    let ok = claims.aud == client_id
        && matches!(
            claims.iss.as_str(),
            "https://accounts.google.com" | "accounts.google.com"
        )
        && now < claims.exp.saturating_add(CLOCK_SKEW)
        && claims.iat <= now + CLOCK_SKEW
        && claims.nbf <= now + CLOCK_SKEW
        && (claims.email_verified == Value::Bool(true) || claims.email_verified == "true")
        && (1..=255).contains(&claims.sub.len())
        && claims.sub.bytes().all(|b| b.is_ascii_graphic())
        && (3..=320).contains(&claims.email.len())
        && !claims.email.contains('\0');
    ok.then_some(claims)
}

/// Only pictures that Google hosts.
pub fn clean_picture(url: &str) -> Option<String> {
    let rest = url.strip_prefix("https://")?;
    let (host, _) = rest.split_once('/')?;
    let host = host.to_ascii_lowercase();
    let google = host == "googleusercontent.com" || host.ends_with(".googleusercontent.com");
    let plain_host = host
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'));
    let plain_url = url.len() <= 1024
        && url
            .bytes()
            .all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'\'' | b'<' | b'>' | b'\\'));
    (google && plain_host && plain_url).then(|| url.to_owned())
}

#[derive(Default)]
struct Cache {
    keys: Vec<Key>,
    fresh_until: Option<Instant>,
    next_fetch: Option<Instant>,
}

/// Google's public keys, loaded when first needed.
pub struct Keys {
    url: String,
    cache: Mutex<Cache>,
}

impl Keys {
    pub fn new(url: String) -> Self {
        Self {
            url,
            cache: Mutex::default(),
        }
    }

    pub async fn check(&self, token: &str, client_id: &str) -> Result<Claims, Reject> {
        let id = key_id(token).ok_or(Reject::BadToken)?;
        // Held while loading, so several sign-ins cause one fetch.
        let mut cache = self.cache.lock().await;
        let now = Instant::now();
        let fresh = cache.fresh_until.is_some_and(|t| now < t);
        if !fresh || !cache.keys.iter().any(|k| k.id == id) {
            if cache.next_fetch.is_none_or(|t| now >= t) {
                match self.fetch().await {
                    Ok((keys, age)) => {
                        cache.keys = keys;
                        cache.fresh_until = Some(now + age);
                        cache.next_fetch = Some(now + FETCH_EVERY);
                    }
                    Err(e) => {
                        cache.next_fetch = Some(Instant::now() + FETCH_AGAIN);
                        tracing::warn!(reason = %e, "could not load Google's keys");
                        return Err(Reject::Unavailable);
                    }
                }
            } else if !fresh {
                return Err(Reject::Unavailable);
            }
        }
        let key = cache.keys.iter().find(|k| k.id == id);
        let secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs());
        key.and_then(|key| verify(token, key, client_id, secs))
            .ok_or(Reject::BadToken)
    }

    async fn fetch(&self) -> anyhow::Result<(Vec<Key>, Duration)> {
        let url = self.url.clone();
        let load = move || -> anyhow::Result<_> {
            let tls = TlsConfig::builder()
                .root_certs(RootCerts::WebPki)
                .unversioned_rustls_crypto_provider(Arc::new(crypto()))
                .build();
            let agent: ureq::Agent = ureq::Agent::config_builder()
                .tls_config(tls)
                .timeout_global(Some(FETCH_TIME))
                .https_only(url.starts_with("https://"))
                .max_redirects(0)
                .build()
                .into();
            let mut res = agent.get(&url).call()?;
            let age = res
                .headers()
                .get("cache-control")
                .and_then(|v| v.to_str().ok())
                .map_or(Duration::ZERO, max_age);
            let body = res
                .body_mut()
                .with_config()
                .limit(MAX_KEYS_BODY)
                .read_to_string()?;
            Ok((body, age))
        };
        let (body, age) = tokio::task::spawn_blocking(load).await??;
        let keys = parse_keys(&body)?;
        anyhow::ensure!(!keys.is_empty(), "no usable key");
        Ok((keys, age))
    }
}

/// Deprecated for its missing post-quantum key exchange. That protects secrets
/// against later decryption, and these keys are public.
#[allow(deprecated)]
fn crypto() -> rustls::crypto::CryptoProvider {
    rustls::crypto::ring::default_provider()
}

pub fn max_age(cache_control: &str) -> Duration {
    let secs = cache_control
        .split(',')
        .find_map(|part| part.trim().strip_prefix("max-age=")?.parse().ok())
        .unwrap_or(0);
    Duration::from_secs(secs).clamp(Duration::from_secs(5 * 60), Duration::from_secs(24 * 3600))
}

pub fn parse_keys(body: &str) -> serde_json::Result<Vec<Key>> {
    #[derive(Deserialize)]
    struct Set {
        keys: Vec<Jwk>,
    }
    #[derive(Deserialize)]
    struct Jwk {
        kty: String,
        kid: Option<String>,
        alg: Option<String>,
        #[serde(rename = "use")]
        usage: Option<String>,
        n: Option<String>,
        e: Option<String>,
    }
    let set: Set = serde_json::from_str(body)?;
    Ok(set
        .keys
        .into_iter()
        .filter(|k| {
            k.kty == "RSA"
                && k.alg.as_deref().is_none_or(|a| a == "RS256")
                && k.usage.as_deref().is_none_or(|u| u == "sig")
        })
        .filter_map(|k| {
            Some(Key {
                id: k.kid?,
                n: URL_SAFE_NO_PAD.decode(k.n?).ok()?,
                e: URL_SAFE_NO_PAD.decode(k.e?).ok()?,
            })
        })
        .collect())
}
