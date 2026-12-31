//! Settings from environment variables.

use std::str::FromStr;

use anyhow::{Result, anyhow, bail};
use sqlx::postgres::PgConnectOptions;

const GOOGLE_KEYS_URL: &str = "https://www.googleapis.com/oauth2/v3/certs";

#[derive(Clone)]
pub struct Config {
    pub database: Option<PgConnectOptions>,
    pub google_client_id: Option<String>,
    pub google_keys_url: String,
    pub origin: Origin,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            database: None,
            google_client_id: None,
            google_keys_url: GOOGLE_KEYS_URL.into(),
            origin: Origin("http://localhost:5090".into()),
        }
    }
}

impl Config {
    pub fn from_env() -> Result<Self> {
        Self::from_lookup(|name| std::env::var(name).ok())
    }

    /// An empty value counts as not set. Errors never repeat the value.
    pub fn from_lookup(get: impl Fn(&str) -> Option<String>) -> Result<Self> {
        let get = |name| {
            get(name)
                .map(|v| v.trim().to_owned())
                .filter(|v| !v.is_empty())
        };
        let mut cfg = Self::default();
        if let Some(url) = get("DATABASE_URL") {
            cfg.database = Some(parse_database_url(&url)?);
        }
        cfg.google_client_id = get("GOOGLE_CLIENT_ID");
        if let Some(origin) = get("PUBLIC_ORIGIN") {
            cfg.origin = Origin::parse(&origin)?;
        }
        Ok(cfg)
    }
}

/// Also accepts the form without a host, `postgresql://user:pw@/db?host=/dir`.
/// libpq allows it, but the URL parser in sqlx does not.
pub fn parse_database_url(url: &str) -> Result<PgConnectOptions> {
    let url = url.replacen("@/", "@localhost/", 1);
    if !url.starts_with("postgres://") && !url.starts_with("postgresql://") {
        bail!("DATABASE_URL is not a Postgres URL");
    }
    // The source error is left out on purpose: it could show the password.
    PgConnectOptions::from_str(&url)
        .map_err(|_| anyhow!("DATABASE_URL is not a valid Postgres URL"))
}

/// Scheme, host and port of the site.
#[derive(Clone, Debug)]
pub struct Origin(String);

impl Origin {
    fn parse(raw: &str) -> Result<Self> {
        let origin = raw.trim_end_matches('/').to_ascii_lowercase();
        let host = origin
            .strip_prefix("https://")
            .or_else(|| origin.strip_prefix("http://"));
        match host {
            Some(host) if !host.is_empty() && !host.contains('/') => Ok(Self(origin)),
            _ => bail!("PUBLIC_ORIGIN must look like https://example.org"),
        }
    }

    pub fn is_https(&self) -> bool {
        self.0.starts_with("https://")
    }

    /// In development the Vite server has its own port, so a local site
    /// accepts every local origin.
    pub fn allows(&self, origin: &str) -> bool {
        origin.eq_ignore_ascii_case(&self.0) || (is_local(&self.0) && is_local(origin))
    }
}

fn is_local(origin: &str) -> bool {
    let Some(rest) = origin.strip_prefix("http://") else {
        return false;
    };
    let host = rest.rsplit_once(':').map_or(rest, |(host, _)| host);
    matches!(host, "localhost" | "127.0.0.1" | "[::1]")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn with(name: &'static str, value: &'static str) -> Result<Config> {
        Config::from_lookup(|n| (n == name).then(|| value.into()))
    }

    #[test]
    fn socket_url_of_production_works() {
        let url = "postgresql://trapludo:s3cret@/trapludo?host=/run/atom-pg";
        let db = with("DATABASE_URL", url).unwrap().database.unwrap();
        assert_eq!(db.get_socket().unwrap().to_str(), Some("/run/atom-pg"));
        assert_eq!(db.get_username(), "trapludo");
        assert_eq!(db.get_database(), Some("trapludo"));
    }

    #[test]
    fn bad_values_fail_without_showing_them() {
        for url in ["mysql://u:s3cret@h/d", "postgres://u:s3cret@h:port/d"] {
            let e = with("DATABASE_URL", url).err().unwrap();
            assert!(!format!("{e:?}").contains("s3cret"));
        }
        assert!(with("PUBLIC_ORIGIN", "ludo.example").is_err());
        assert!(with("PUBLIC_ORIGIN", "https://ludo.example/path").is_err());
        assert!(with("DATABASE_URL", " ").unwrap().database.is_none());
        assert!(
            with("GOOGLE_CLIENT_ID", "")
                .unwrap()
                .google_client_id
                .is_none()
        );
    }

    #[test]
    fn origins() {
        let site = Origin::parse("https://Ludo.example/").unwrap();
        assert!(site.is_https());
        assert!(site.allows("https://ludo.example"));
        for bad in [
            "http://ludo.example",
            "https://ludo.example.evil.org",
            "https://ludo.example:444",
            "http://localhost:5090",
            "null",
        ] {
            assert!(!site.allows(bad), "{bad}");
        }
        let local = Config::default().origin;
        assert!(local.allows("http://localhost:5173"));
        assert!(!local.allows("http://localhost.evil.org"));
    }
}
