//! The record against each person met in online games.

use serde::Serialize;
use sqlx::{Error, FromRow, PgConnection};

use crate::people::Person;

#[derive(Debug, FromRow, Serialize)]
pub struct Rival {
    /// The one they last played under.
    name: String,
    games: i64,
    /// Games I won, and games they won. In a game of 3 or 4 it can be neither.
    wins: i64,
    losses: i64,
    trapped_them: i64,
    trapped_me: i64,
}

/// $1 is the user, $2 the guest. A deleted person has neither id in their
/// seats, so they are not found. Partners are not rivals.
///
/// `trapped_by` is missing in rows of version 1. A cell with two real traps
/// gives one event for each owner, so counting events is right for a pair.
const RIVALS: &str = "
WITH mine AS (
    SELECT DISTINCT ON (p.game_id) p.*, g.teams, g.events
    FROM game_players p JOIN games g ON g.id = p.game_id
    WHERE (p.user_id = $1 OR p.guest_id = $2) AND g.finished AND g.mode = 'online'
    ORDER BY p.game_id, p.seat
), met AS (
    SELECT o.user_id, o.guest_id, o.name, o.game_id,
           coalesce(m.is_winner, m.place = 1, false) AND NOT m.left_early AS i_won,
           coalesce(o.is_winner, o.place = 1, false) AND NOT o.left_early AS they_won,
           CASE WHEN o.trapped_by IS NOT NULL THEN o.trapped_by[m.seat + 1]
                ELSE (SELECT count(*) FROM jsonb_array_elements(m.events) e
                      WHERE e->1->>'type' = 'trapped' AND (e->1->>'seat')::int = o.seat
                        AND (e->1->>'owner')::int = m.seat) END AS trapped_them,
           CASE WHEN m.trapped_by IS NOT NULL THEN m.trapped_by[o.seat + 1]
                ELSE (SELECT count(*) FROM jsonb_array_elements(m.events) e
                      WHERE e->1->>'type' = 'trapped' AND (e->1->>'seat')::int = m.seat
                        AND (e->1->>'owner')::int = o.seat) END AS trapped_me
    FROM mine m JOIN game_players o ON o.game_id = m.game_id
    WHERE (o.user_id = $1 OR o.guest_id = $2) IS NOT TRUE
      AND o.bot IS NULL AND (o.user_id IS NOT NULL OR o.guest_id IS NOT NULL)
      AND NOT (m.teams AND (m.seat + o.seat) % 2 = 0)
)
SELECT (array_agg(name ORDER BY game_id DESC))[1] AS name,
       count(DISTINCT game_id) AS games,
       count(DISTINCT game_id) FILTER (WHERE i_won) AS wins,
       count(DISTINCT game_id) FILTER (WHERE they_won) AS losses,
       coalesce(sum(trapped_them), 0)::bigint AS trapped_them,
       coalesce(sum(trapped_me), 0)::bigint AS trapped_me
FROM met GROUP BY user_id, guest_id
ORDER BY games DESC, max(game_id) DESC, name LIMIT 20";

pub async fn rivals(conn: &mut PgConnection, person: Person) -> Result<Vec<Rival>, Error> {
    sqlx::query_as(RIVALS)
        .bind(person.user)
        .bind(person.guest)
        .fetch_all(conn)
        .await
}
