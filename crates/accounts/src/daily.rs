//! The daily board: one run per person and day.

use std::{
    sync::{Arc, MutexGuard, PoisonError, atomic::Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use sqlx::{Connection, Error, PgConnection};
use time::OffsetDateTime;

use crate::{
    Identity, Inner, cookies::Hash, db, people::Person, save::find_owner, stats::iso, writer::Job,
};

const RECENT: i32 = 7;
/// From this many players on, a comparison says something.
const COMPARE_FROM: i64 = 5;
const DB_WAIT: Duration = Duration::from_secs(6);
/// How long a request waits for the person's own run in the queue.
const SAVE_WAIT: Duration = Duration::from_secs(4);

/// Number of the board at that time. Board 1 is 31 December 2026 in IST.
pub fn daily_number(at: SystemTime) -> u32 {
    engine::daily_number(unix_seconds(at)).max(1)
}

/// When the board of that time ends: the next midnight in IST.
pub fn daily_resets_at(at: SystemTime) -> SystemTime {
    UNIX_EPOCH + Duration::from_secs(engine::daily_starts_at(daily_number(at) + 1))
}

fn unix_seconds(at: SystemTime) -> u64 {
    at.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// One finished run. `number` is the board it was started on, also when it
/// ended after midnight.
#[derive(Clone, Debug)]
pub struct DailyRun {
    /// A run of nobody is ignored.
    pub identity: Identity,
    pub number: u32,
    /// The score.
    pub rolls: u32,
    pub started_at: SystemTime,
    pub ended_at: SystemTime,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DailyStatus {
    NotPlayed,
    Played {
        rolls: u32,
    },
    /// No database, or it did not answer in time. Let them play: a second run
    /// is never stored.
    Unknown,
}

impl Inner {
    pub fn daily_waiting(&self) -> MutexGuard<'_, Vec<Arc<DailyRun>>> {
        self.daily_waiting
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    fn waiting_run(
        &self,
        session: Option<Hash>,
        guest: Option<Hash>,
        number: Option<u32>,
    ) -> Option<Arc<DailyRun>> {
        let same = |a: Option<Hash>, b: Option<Hash>| a.is_some() && a == b;
        let waiting = self.daily_waiting();
        let mut mine = waiting.iter().filter(|r| {
            number.is_none_or(|n| n == r.number)
                && (same(r.identity.session_hash, session) || same(r.identity.guest_hash, guest))
        });
        mine.next().cloned()
    }
}

pub fn queue(inner: &Inner, run: DailyRun) {
    let Some(jobs) = &inner.jobs else { return };
    if run.identity == Identity::default() {
        return;
    }
    let run = Arc::new(run);
    inner.daily_waiting().push(run.clone());
    inner.waiting.fetch_add(1, Ordering::Relaxed);
    if jobs.try_send(Job::Daily(run.clone())).is_err() {
        inner.waiting.fetch_sub(1, Ordering::Relaxed);
        inner.daily_waiting().retain(|r| !Arc::ptr_eq(r, &run));
        log_dropped(&run, "queue is full");
    }
}

pub fn log_dropped(run: &DailyRun, reason: &str) {
    tracing::error!(reason, number = run.number, "daily run dropped, not saved");
}

pub async fn status(inner: &Inner, who: &Identity, number: u32) -> DailyStatus {
    if let Some(run) = inner.waiting_run(who.session_hash, who.guest_hash, Some(number)) {
        return DailyStatus::Played { rolls: run.rolls };
    }
    let Some(db) = &inner.db else {
        return DailyStatus::Unknown;
    };
    if *who == Identity::default() {
        return DailyStatus::NotPlayed;
    }
    let found = async {
        let mut conn = db.conn(DB_WAIT).await?;
        // The same person as in `find_owner`, without writing anything.
        sqlx::query_scalar::<_, i32>(
            "WITH session AS (
                 SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()
             ), guest AS (
                 SELECT id, user_id FROM guests WHERE id_hash = $2
             )
             SELECT rolls FROM daily_runs
             WHERE number = $3 AND (
                 user_id = coalesce((SELECT user_id FROM session), (SELECT user_id FROM guest))
                 OR (guest_id = (SELECT id FROM guest) AND NOT EXISTS (SELECT FROM session)))
             ORDER BY finished_at LIMIT 1",
        )
        .bind(who.session_hash.as_ref().map(|h| h.as_slice()))
        .bind(who.guest_hash.as_ref().map(|h| h.as_slice()))
        .bind(as_i32(number))
        .fetch_optional(&mut *conn)
        .await
    };
    match found.await {
        Ok(None) => DailyStatus::NotPlayed,
        Ok(Some(rolls)) => DailyStatus::Played {
            rolls: rolls.unsigned_abs(),
        },
        Err(e) => {
            tracing::warn!(reason = db::reason(&e), "daily status is unknown");
            DailyStatus::Unknown
        }
    }
}

/// Repeating it, or a second run, changes nothing.
pub async fn save(conn: &mut PgConnection, run: &DailyRun) -> Result<(), Error> {
    let mut tx = conn.begin().await?;
    let owner = find_owner(&mut tx, &run.identity).await?;
    if owner.user.is_some() || owner.guest.is_some() {
        let seconds = run.ended_at.duration_since(run.started_at);
        sqlx::query(
            "INSERT INTO daily_runs (number, user_id, guest_id, rolls, seconds, finished_at)
             VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING",
        )
        .bind(as_i32(run.number))
        .bind(owner.user)
        .bind(owner.guest)
        .bind(as_i32(run.rolls))
        .bind(seconds.map_or(0, |d| i32::try_from(d.as_secs()).unwrap_or(i32::MAX)))
        .bind(OffsetDateTime::from(run.ended_at))
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}

fn as_i32(n: u32) -> i32 {
    i32::try_from(n).unwrap_or(i32::MAX)
}

/// Moves the runs of all browsers of this account to it. Of two runs of one
/// board, the one finished first stays.
pub async fn move_to_user(conn: &mut PgConnection, user: i64) -> Result<(), Error> {
    sqlx::query(
        "DELETE FROM daily_runs WHERE id IN (
             SELECT id FROM (
                 SELECT id, row_number() OVER (PARTITION BY number ORDER BY finished_at, id) AS n
                 FROM daily_runs
                 WHERE user_id = $1 OR guest_id IN (SELECT id FROM guests WHERE user_id = $1)
             ) runs WHERE n > 1)",
    )
    .bind(user)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "UPDATE daily_runs SET user_id = $1, guest_id = NULL
         WHERE guest_id IN (SELECT id FROM guests WHERE user_id = $1)",
    )
    .bind(user)
    .execute(conn)
    .await?;
    Ok(())
}

#[derive(Debug, Serialize)]
pub struct Recent {
    number: i32,
    rolls: Option<i32>,
}

#[derive(Debug, Serialize)]
pub struct Daily {
    number: i32,
    resets_at: String,
    mine: Option<i32>,
    streak: i32,
    best_streak: i32,
    players: i64,
    better_than: Option<i64>,
    recent: Vec<Recent>,
}

pub fn empty(now: SystemTime) -> Daily {
    summary(now, &[], 0, 0)
}

/// `runs` are (board, rolls), oldest first.
fn summary(now: SystemTime, runs: &[(i32, i32)], players: i64, worse: i64) -> Daily {
    let today = as_i32(daily_number(now));
    let rolls = |number| runs.iter().find(|r| r.0 == number).map(|r| r.1);
    let mut best_streak = 0;
    // Today's board can still be played, so a run up to yesterday counts.
    let mut streak = 0;
    for days in runs.chunk_by(|a, b| a.0 + 1 == b.0) {
        let length = i32::try_from(days.len()).unwrap_or(i32::MAX);
        best_streak = best_streak.max(length);
        if days.last().is_some_and(|d| d.0 >= today - 1) {
            streak = length;
        }
    }
    let mine = rolls(today);
    Daily {
        number: today,
        resets_at: iso(daily_resets_at(now).into()),
        mine,
        streak,
        best_streak,
        players,
        better_than: (mine.is_some() && players >= COMPARE_FROM)
            .then(|| worse * 100 / (players - 1)),
        recent: ((today - RECENT + 1).max(1)..=today)
            .map(|number| Recent {
                number,
                rolls: rolls(number),
            })
            .collect(),
    }
}

/// Waits shortly until this person's finished run is stored, so the page after
/// a run shows it. False when it still is not.
pub async fn saved(inner: &Inner, session: Option<Hash>, guest: Option<Hash>) -> bool {
    let end = tokio::time::Instant::now() + SAVE_WAIT;
    while inner.waiting_run(session, guest, None).is_some() {
        if tokio::time::Instant::now() >= end {
            return false;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    true
}

pub async fn board(
    conn: &mut PgConnection,
    person: Person,
    now: SystemTime,
) -> Result<Daily, Error> {
    let today = as_i32(daily_number(now));
    let runs: Vec<(i32, i32)> = sqlx::query_as(
        "SELECT number, rolls FROM daily_runs
         WHERE (user_id = $1 OR guest_id = $2) AND number <= $3 ORDER BY number",
    )
    .bind(person.user)
    .bind(person.guest)
    .bind(today)
    .fetch_all(&mut *conn)
    .await?;
    let mine = runs.last().filter(|r| r.0 == today).map(|r| r.1);
    let (players, worse): (i64, i64) = sqlx::query_as(
        "SELECT count(*), count(*) FILTER (WHERE rolls > $2) FROM daily_runs WHERE number = $1",
    )
    .bind(today)
    .bind(mine)
    .fetch_one(conn)
    .await?;
    Ok(summary(now, &runs, players, worse))
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: u64 = 24 * 3600;

    /// 31 December 2026, 00:00 IST.
    fn first_day() -> SystemTime {
        UNIX_EPOCH + Duration::from_secs(1_798_655_400)
    }

    #[test]
    fn the_day_changes_at_midnight_in_ist() {
        let at = |seconds: u64| first_day() + Duration::from_secs(seconds);
        assert_eq!(iso(first_day().into()), "2026-12-30T18:30:00Z");
        assert_eq!(daily_number(at(0)), 1);
        assert_eq!(daily_number(at(DAY - 1)), 1);
        assert_eq!(daily_number(at(DAY)), 2);
        assert_eq!(daily_number(at(365 * DAY)), 366);
        assert_eq!(
            daily_number(first_day() - Duration::from_secs(1)),
            1,
            "never 0"
        );
        assert_eq!(daily_resets_at(at(0)), at(DAY));
        assert_eq!(daily_resets_at(at(DAY - 1)), at(DAY));
        assert_eq!(daily_resets_at(at(DAY)), at(2 * DAY));
    }

    #[test]
    fn streaks_and_comparison() {
        let now = first_day() + Duration::from_secs(9 * DAY); // board 10
        let runs = |days: &[i32]| days.iter().map(|&d| (d, 20 + d)).collect::<Vec<_>>();
        let streaks = |days: &[i32]| {
            let s = summary(now, &runs(days), 1, 0);
            (s.streak, s.best_streak)
        };
        assert_eq!(streaks(&[]), (0, 0));
        assert_eq!(streaks(&[10]), (1, 1));
        assert_eq!(streaks(&[8, 9, 10]), (3, 3));
        assert_eq!(streaks(&[8, 9]), (2, 2), "today is still open");
        assert_eq!(streaks(&[7, 8]), (0, 2), "yesterday was missed");
        assert_eq!(streaks(&[1, 2, 3, 4, 9, 10]), (2, 4));

        let s = summary(now, &runs(&[3, 9]), 9, 0);
        assert_eq!((s.mine, s.better_than), (None, None));
        let recent: Vec<_> = s.recent.iter().map(|r| (r.number, r.rolls)).collect();
        assert_eq!(recent[0], (4, None));
        assert_eq!(recent[5..], [(9, Some(29)), (10, None)]);
        assert_eq!(recent.len(), 7);
        assert_eq!(summary(now, &runs(&[10]), 4, 3).better_than, None);
        assert_eq!(summary(now, &runs(&[10]), 5, 4).better_than, Some(100));
        assert_eq!(summary(now, &runs(&[10]), 5, 3).better_than, Some(75));
        assert_eq!(empty(first_day()).recent.len(), 1, "only board 1 exists");
    }
}
