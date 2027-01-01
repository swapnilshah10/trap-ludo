//! The connection pool and the schema.
//!
//! The database stops when nobody uses it, and starts again on a connection.
//! So there are no idle connections, no regular queries, and every wait has
//! its own limit.

use std::time::Duration;

use sqlx::{
    ConnectOptions, Connection, Error, Executor, PgConnection, PgPool, Postgres,
    pool::PoolConnection,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use tokio::{sync::OnceCell, time::Instant};

/// In order. Never change one that has been deployed: add the next.
pub const MIGRATIONS: &[&str] = &[
    include_str!("schema.sql"),
    include_str!("schema2.sql"),
    include_str!("schema3.sql"),
];
/// Any fixed number: only one process migrates at a time.
const MIGRATION_LOCK: i64 = 0x7472_6170_6c75_646f;

pub struct Db {
    pool: PgPool,
    migrated: OnceCell<()>,
}

impl Db {
    /// Does not connect yet.
    pub fn new(options: PgConnectOptions) -> Self {
        let options = options
            .application_name("trap-ludo")
            .options([
                ("statement_timeout", "5s"),
                ("lock_timeout", "4s"),
                ("idle_in_transaction_session_timeout", "10s"),
                ("client_min_messages", "warning"),
            ])
            .disable_statement_logging();
        let pool = PgPoolOptions::new()
            .min_connections(0)
            .max_connections(4)
            .acquire_timeout(Duration::from_secs(15))
            // The pool looks once per this time, so a connection is closed
            // after 30 to 60 idle seconds.
            .idle_timeout(Duration::from_secs(30))
            .max_lifetime(Duration::from_secs(30 * 60))
            .connect_lazy_with(options);
        Self {
            pool,
            migrated: OnceCell::new(),
        }
    }

    /// A tested connection to a database with the current schema. Tries again
    /// until `wait` is over, because the database may be starting.
    pub async fn conn(&self, wait: Duration) -> Result<PoolConnection<Postgres>, Error> {
        let end = Instant::now() + wait;
        let mut pause = Duration::from_millis(100);
        loop {
            let error = match tokio::time::timeout_at(end, self.ready_conn()).await {
                Ok(Ok(conn)) => return Ok(conn),
                Ok(Err(e)) => e,
                Err(_) => return Err(Error::PoolTimedOut),
            };
            if Instant::now() + pause >= end {
                return Err(error);
            }
            tokio::time::sleep(pause).await;
            pause = (pause * 2).min(Duration::from_secs(1));
        }
    }

    async fn ready_conn(&self) -> Result<PoolConnection<Postgres>, Error> {
        let mut conn = self.pool.acquire().await?;
        self.migrated.get_or_try_init(|| migrate(&mut conn)).await?;
        Ok(conn)
    }

    pub async fn close(&self) {
        self.pool.close().await;
    }
}

async fn migrate(conn: &mut PgConnection) -> Result<(), Error> {
    let mut tx = conn.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock($1)")
        .bind(MIGRATION_LOCK)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS schema_version (
            version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    )
    .execute(&mut *tx)
    .await?;
    let done: i32 = sqlx::query_scalar("SELECT coalesce(max(version), 0) FROM schema_version")
        .fetch_one(&mut *tx)
        .await?;
    for (version, sql) in (1..).zip(MIGRATIONS) {
        if version > done {
            // Several statements. `raw_sql(..).execute(..)` is not `Send` here.
            tx.execute(sqlx::raw_sql(sql)).await?;
            sqlx::query("INSERT INTO schema_version (version) VALUES ($1)")
                .bind(version)
                .execute(&mut *tx)
                .await?;
            tracing::info!(version, "database schema updated");
        }
    }
    tx.commit().await
}

/// Text for logs. Database messages can hold stored values and connection
/// errors can hold settings, so only the kind or the SQLSTATE is shown.
pub fn reason(e: &Error) -> String {
    match e {
        Error::Database(e) => format!("SQLSTATE {}", e.code().unwrap_or_default()),
        Error::Io(e) => format!("connection: {}", e.kind()),
        Error::PoolTimedOut => "no connection in time".into(),
        Error::Protocol(_) => "protocol".into(),
        _ => "other".into(),
    }
}

/// The same statement may work later: lost connection, restart, conflict,
/// missing resources or a timeout.
pub fn is_temporary(e: &Error) -> bool {
    match e {
        Error::Database(e) => e.code().is_some_and(|code| {
            ["08", "40", "53", "55", "57", "58"]
                .iter()
                .any(|class| code.starts_with(class))
        }),
        Error::Io(_) | Error::Protocol(_) => true,
        Error::PoolTimedOut | Error::PoolClosed | Error::WorkerCrashed => true,
        _ => false,
    }
}
