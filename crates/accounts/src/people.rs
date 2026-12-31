//! Accounts, sessions and guests.

use sqlx::{Connection, Error, FromRow, PgConnection};
use time::OffsetDateTime;

use crate::cookies::{Hash, Token};

/// Shown in place of the name of a person whose data was removed.
pub const NAME_WHEN_DELETED: &str = "Player";
const SESSION_DAYS: i32 = 30;

#[derive(FromRow)]
pub struct User {
    pub id: i64,
    pub name: String,
    pub picture: Option<String>,
    pub created_at: OffsetDateTime,
}

/// Whose games a request is about. At most one is set.
#[derive(Clone, Copy, Default)]
pub struct Person {
    pub user: Option<i64>,
    pub guest: Option<i64>,
}

pub struct NewSignIn<'a> {
    pub sub: &'a str,
    pub email: &'a str,
    /// Used only when the account is new.
    pub name: &'a str,
    pub picture: Option<&'a str>,
    pub session: &'a Token,
    pub old_session: Option<Hash>,
    pub guest: Option<Hash>,
    /// Takes over when `guest` is missing or belongs to someone else.
    pub new_guest: &'a Token,
}

pub async fn user_of_session(conn: &mut PgConnection, hash: &Hash) -> Result<Option<User>, Error> {
    let user: Option<User> = sqlx::query_as(
        "SELECT u.id, u.name, u.picture, u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()",
    )
    .bind(hash.as_slice())
    .fetch_optional(&mut *conn)
    .await?;
    if let Some(user) = &user {
        sqlx::query(
            "UPDATE users SET last_seen_at = now()
             WHERE id = $1 AND last_seen_at < now() - interval '1 hour'",
        )
        .bind(user.id)
        .execute(conn)
        .await?;
    }
    Ok(user)
}

/// The account, or else this browser's own guest record.
pub async fn find_person(
    conn: &mut PgConnection,
    session: Option<Hash>,
    guest: Option<Hash>,
) -> Result<Person, Error> {
    if let Some(hash) = session
        && let Some(user) = user_of_session(conn, &hash).await?
    {
        return Ok(Person {
            user: Some(user.id),
            guest: None,
        });
    }
    let Some(hash) = guest else {
        return Ok(Person::default());
    };
    let guest: Option<i64> = sqlx::query_scalar(
        "SELECT id FROM guests WHERE id_hash = $1 AND user_id IS NULL AND NOT forgotten",
    )
    .bind(hash.as_slice())
    .fetch_optional(&mut *conn)
    .await?;
    if let Some(id) = guest {
        sqlx::query(
            "UPDATE guests SET last_seen_at = now()
             WHERE id = $1 AND last_seen_at < now() - interval '1 day'",
        )
        .bind(id)
        .execute(conn)
        .await?;
    }
    Ok(Person { user: None, guest })
}

/// Returns the user, and whether the browser must switch to `new_guest`.
/// Safe to repeat: a lost answer leaves only an unused session behind.
pub async fn sign_in(conn: &mut PgConnection, new: NewSignIn<'_>) -> Result<(User, bool), Error> {
    let mut tx = conn.begin().await?;
    if let Some(old) = new.old_session {
        end_session(&mut tx, &old).await?;
    }
    let user: User = sqlx::query_as(
        "INSERT INTO users (google_sub, email, name, picture) VALUES ($1, $2, $3, $4)
         ON CONFLICT (google_sub) DO UPDATE
             SET email = excluded.email, picture = excluded.picture, last_seen_at = now()
         RETURNING id, name, picture, created_at",
    )
    .bind(new.sub)
    .bind(new.email)
    .bind(new.name)
    .bind(new.picture)
    .fetch_one(&mut *tx)
    .await?;

    let mut linked = false;
    if let Some(hash) = new.guest
        && let Some(guest) = link_guest(&mut tx, &hash, user.id).await?
    {
        linked = true;
        sqlx::query("UPDATE game_players SET user_id = $2, guest_id = NULL WHERE guest_id = $1")
            .bind(guest)
            .bind(user.id)
            .execute(&mut *tx)
            .await?;
    }
    if !linked {
        link_guest(&mut tx, &new.new_guest.hash(), user.id).await?;
    }
    crate::daily::move_to_user(&mut tx, user.id).await?;
    sqlx::query(
        "INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3))",
    )
    .bind(new.session.hash().as_slice())
    .bind(user.id)
    .bind(SESSION_DAYS)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((user, !linked))
}

/// `None` when the browser id belongs to another or a deleted account.
async fn link_guest(conn: &mut PgConnection, hash: &Hash, user: i64) -> Result<Option<i64>, Error> {
    sqlx::query_scalar(
        "INSERT INTO guests (id_hash, user_id) VALUES ($1, $2)
         ON CONFLICT (id_hash) DO UPDATE SET user_id = $2, last_seen_at = now()
             WHERE NOT guests.forgotten AND (guests.user_id IS NULL OR guests.user_id = $2)
         RETURNING id",
    )
    .bind(hash.as_slice())
    .bind(user)
    .fetch_optional(conn)
    .await
}

pub async fn end_session(conn: &mut PgConnection, hash: &Hash) -> Result<(), Error> {
    sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
        .bind(hash.as_slice())
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn rename(conn: &mut PgConnection, user: i64, name: &str) -> Result<(), Error> {
    sqlx::query("UPDATE users SET name = $2 WHERE id = $1")
        .bind(user)
        .bind(name)
        .execute(conn)
        .await?;
    Ok(())
}

/// Sessions and guests come first: that waits for a game being saved for this
/// person, so the later steps also see that game.
pub async fn delete_user(conn: &mut PgConnection, user: i64) -> Result<(), Error> {
    let mut tx = conn.begin().await?;
    for sql in [
        "DELETE FROM sessions WHERE user_id = $1",
        "UPDATE guests SET forgotten = true WHERE user_id = $1",
        // Normally already moved to the account at sign-in.
        "DELETE FROM daily_runs d USING guests g WHERE g.id = d.guest_id AND g.user_id = $1",
        "DELETE FROM track_events t USING guests g WHERE g.id = t.guest_id AND g.user_id = $1",
    ] {
        sqlx::query(sql).bind(user).execute(&mut *tx).await?;
    }
    sqlx::query("UPDATE game_players SET name = $2, user_id = NULL WHERE user_id = $1")
        .bind(user)
        .bind(NAME_WHEN_DELETED)
        .execute(&mut *tx)
        .await?;
    // Also deletes the daily runs and sets guests.user_id to NULL.
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(user)
        .execute(&mut *tx)
        .await?;
    tx.commit().await
}
