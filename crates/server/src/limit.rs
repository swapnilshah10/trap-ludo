//! Token bucket.

use tokio::time::Instant;

pub struct Bucket {
    per_sec: f64,
    burst: f64,
    tokens: f64,
    last: Instant,
}

impl Bucket {
    pub fn new(per_sec: u32, burst: u32) -> Self {
        Self {
            per_sec: per_sec.into(),
            burst: burst.into(),
            tokens: burst.into(),
            last: Instant::now(),
        }
    }

    pub fn take(&mut self, now: Instant) -> bool {
        let gained = (now - self.last).as_secs_f64() * self.per_sec;
        self.tokens = (self.tokens + gained).min(self.burst);
        self.last = now;
        let ok = self.tokens >= 1.0;
        if ok {
            self.tokens -= 1.0;
        }
        ok
    }
}
