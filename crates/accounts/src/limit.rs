//! Request limits. Behind the tunnel the client address is not reliable, so
//! they count per cookie, plus one total.

use std::{
    collections::HashMap,
    sync::{Mutex, PoisonError},
    time::Instant,
};

use crate::cookies::Hash;

/// Browsers remembered at the same time.
const MAX_KEYS: usize = 5000;

/// Requests per second, and how many may come at once.
#[derive(Clone, Copy)]
struct Rate(f64, f64);

const PER_BROWSER: Rate = Rate(5.0, 30.0);
/// All requests without a cookie together.
const NO_COOKIE: Rate = Rate(5.0, 30.0);
const TOTAL: Rate = Rate(100.0, 200.0);
const SIGN_INS: Rate = Rate(5.0, 20.0);
/// GET /api/me without a session costs almost nothing.
const FREE: Rate = Rate(500.0, 1000.0);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Cost {
    Free,
    Normal,
    SignIn,
}

struct Bucket {
    tokens: f64,
    last: Instant,
}

impl Bucket {
    fn take(&mut self, rate: Rate, now: Instant) -> bool {
        let gained = (now - self.last).as_secs_f64() * rate.0;
        self.tokens = (self.tokens + gained).min(rate.1);
        self.last = now;
        let ok = self.tokens >= 1.0;
        if ok {
            self.tokens -= 1.0;
        }
        ok
    }
}

struct Buckets {
    browsers: HashMap<Hash, Bucket>,
    no_cookie: Bucket,
    total: Bucket,
    sign_ins: Bucket,
    free: Bucket,
}

pub struct Limits(Mutex<Buckets>);

impl Default for Limits {
    fn default() -> Self {
        let now = Instant::now();
        let full = |rate: Rate| Bucket {
            tokens: rate.1,
            last: now,
        };
        Self(Mutex::new(Buckets {
            browsers: HashMap::new(),
            no_cookie: full(NO_COOKIE),
            total: full(TOTAL),
            sign_ins: full(SIGN_INS),
            free: full(FREE),
        }))
    }
}

impl Limits {
    /// The browser's own limit comes first, so that one busy browser cannot
    /// use up the total.
    pub fn allow(&self, browser: Option<Hash>, cost: Cost) -> bool {
        let now = Instant::now();
        let mut all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        if cost == Cost::Free {
            return all.free.take(FREE, now);
        }
        let own = match browser {
            None => all.no_cookie.take(NO_COOKIE, now),
            Some(key) => {
                if all.browsers.len() >= MAX_KEYS && !all.browsers.contains_key(&key) {
                    let refill = PER_BROWSER.1 / PER_BROWSER.0;
                    all.browsers
                        .retain(|_, b| (now - b.last).as_secs_f64() < refill);
                    if all.browsers.len() >= MAX_KEYS {
                        // Invented cookies. The total still holds.
                        all.browsers.clear();
                    }
                }
                all.browsers
                    .entry(key)
                    .or_insert(Bucket {
                        tokens: PER_BROWSER.1,
                        last: now,
                    })
                    .take(PER_BROWSER, now)
            }
        };
        own && (cost != Cost::SignIn || all.sign_ins.take(SIGN_INS, now))
            && all.total.take(TOTAL, now)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_browser_cannot_block_others() {
        let limits = Limits::default();
        let used = (0..500)
            .filter(|_| limits.allow(Some([1; 32]), Cost::Normal))
            .count();
        assert!((30..40).contains(&used), "{used}");
        assert!(limits.allow(Some([2; 32]), Cost::Normal));
        assert!(limits.allow(None, Cost::Normal));
    }

    #[test]
    fn invented_cookies_hit_the_total_and_use_bounded_memory() {
        let limits = Limits::default();
        let mut used = 0;
        for i in 0..20_000u32 {
            let mut key = [0; 32];
            key[..4].copy_from_slice(&i.to_le_bytes());
            used += usize::from(limits.allow(Some(key), Cost::Normal));
        }
        assert!(used < 1000, "{used}");
        assert!(limits.0.lock().unwrap().browsers.len() <= MAX_KEYS);
        // Visitors can still open the site.
        assert!(limits.allow(None, Cost::Free));
    }
}
