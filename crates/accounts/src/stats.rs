//! Stats and history of one person. Shapes: web/src/account/api-types.ts.
//!
//! A game counts when it was finished. Leaving early counts as a game without
//! a win. If a person held several seats in one game, only the lowest counts.

use serde::Serialize;
use sqlx::{Error, FromRow, PgConnection};
use time::{OffsetDateTime, format_description::well_known::Rfc3339};

use crate::people::Person;

#[derive(Debug, Default, Serialize)]
pub struct Tally {
    games: i64,
    wins: i64,
}

#[derive(Debug, Default, Serialize)]
pub struct ByLevel {
    easy: Tally,
    medium: Tally,
    hard: Tally,
}

#[derive(Debug, Default, Serialize)]
pub struct Stats {
    total: Tally,
    vs_people: Tally,
    vs_bots: ByLevel,
    current_streak: i64,
    best_streak: i64,
    traps_landed: i64,
    bluffs_called: i64,
    times_trapped: i64,
    captures: i64,
    times_captured: i64,
    snakes: i64,
    ladders: i64,
    fakes_believed: i64,
    play_seconds: i64,
    fastest_win_seconds: Option<i32>,
}

#[derive(FromRow)]
struct Totals {
    games: i64,
    wins: i64,
    people_games: i64,
    people_wins: i64,
    easy_games: i64,
    easy_wins: i64,
    medium_games: i64,
    medium_wins: i64,
    hard_games: i64,
    hard_wins: i64,
    current_streak: i64,
    best_streak: i64,
    traps_landed: i64,
    fakes: i64,
    times_trapped: i64,
    captures: i64,
    times_captured: i64,
    snakes: i64,
    ladders: i64,
    fakes_believed: i64,
    play_seconds: i64,
    fastest_win: Option<i32>,
}

/// $1 is the user, $2 the guest; one of them is NULL and matches nothing.
/// `is_winner` is NULL in rows of version 1. The partner in a team is not a rival, so
/// the level of a partner bot does not matter.
/// `losses_after` numbers the runs of wins: all wins between two losses have
/// the same number, and the newest run has 0.
const TOTALS: &str = "
WITH mine AS (
    SELECT DISTINCT ON (p.game_id) p.*, g.ended_at, g.seconds, g.teams,
           coalesce(p.is_winner, p.place = 1, false) AND NOT p.left_early AS victory
    FROM game_players p JOIN games g ON g.id = p.game_id
    WHERE (p.user_id = $1 OR p.guest_id = $2) AND g.finished
    ORDER BY p.game_id, p.seat
), others AS (
    SELECT o.game_id, bool_or(o.bot IS NULL) AS people,
           CASE WHEN count(*) = count(o.bot) AND min(o.bot) FILTER (WHERE rival)
                     = max(o.bot) FILTER (WHERE rival) THEN min(o.bot) FILTER (WHERE rival) END AS level
    FROM mine m JOIN game_players o ON o.game_id = m.game_id,
         LATERAL (SELECT NOT (m.teams AND (m.seat + o.seat) % 2 = 0) AS rival) r
    WHERE (o.user_id = $1 OR o.guest_id = $2) IS NOT TRUE
    GROUP BY o.game_id
), runs AS (
    SELECT losses_after, count(*) FILTER (WHERE victory) AS wins
    FROM (SELECT victory, count(*) FILTER (WHERE NOT victory)
                      OVER (ORDER BY ended_at DESC, game_id DESC) AS losses_after
          FROM mine) r
    GROUP BY losses_after
)
SELECT count(*) AS games,
       count(*) FILTER (WHERE victory) AS wins,
       count(*) FILTER (WHERE people) AS people_games,
       count(*) FILTER (WHERE people AND victory) AS people_wins,
       count(*) FILTER (WHERE level = 'easy') AS easy_games,
       count(*) FILTER (WHERE level = 'easy' AND victory) AS easy_wins,
       count(*) FILTER (WHERE level = 'medium') AS medium_games,
       count(*) FILTER (WHERE level = 'medium' AND victory) AS medium_wins,
       count(*) FILTER (WHERE level = 'hard') AS hard_games,
       count(*) FILTER (WHERE level = 'hard' AND victory) AS hard_wins,
       coalesce((SELECT wins FROM runs WHERE losses_after = 0), 0) AS current_streak,
       coalesce((SELECT max(wins) FROM runs), 0) AS best_streak,
       coalesce(sum(traps_landed), 0) AS traps_landed,
       coalesce(sum(fakes), 0) AS fakes,
       coalesce(sum(times_trapped), 0) AS times_trapped,
       coalesce(sum(captures), 0) AS captures,
       coalesce(sum(times_captured), 0) AS times_captured,
       coalesce(sum(snakes), 0) AS snakes,
       coalesce(sum(ladders), 0) AS ladders,
       coalesce(sum(fakes_believed), 0) AS fakes_believed,
       coalesce(sum(seconds), 0) AS play_seconds,
       min(seconds) FILTER (WHERE victory) AS fastest_win
FROM mine LEFT JOIN others USING (game_id)";

pub async fn stats(conn: &mut PgConnection, person: Person) -> Result<Stats, Error> {
    let t: Totals = sqlx::query_as(TOTALS)
        .bind(person.user)
        .bind(person.guest)
        .fetch_one(conn)
        .await?;
    let tally = |games, wins| Tally { games, wins };
    Ok(Stats {
        total: tally(t.games, t.wins),
        vs_people: tally(t.people_games, t.people_wins),
        vs_bots: ByLevel {
            easy: tally(t.easy_games, t.easy_wins),
            medium: tally(t.medium_games, t.medium_wins),
            hard: tally(t.hard_games, t.hard_wins),
        },
        current_streak: t.current_streak,
        best_streak: t.best_streak,
        traps_landed: t.traps_landed,
        bluffs_called: t.fakes,
        times_trapped: t.times_trapped,
        captures: t.captures,
        times_captured: t.times_captured,
        snakes: t.snakes,
        ladders: t.ladders,
        fakes_believed: t.fakes_believed,
        play_seconds: t.play_seconds,
        fastest_win_seconds: t.fastest_win,
    })
}

#[derive(Debug, Serialize)]
pub struct HistoryPlayer {
    seat: i16,
    name: String,
    bot: Option<String>,
    place: Option<i16>,
    you: bool,
}

#[derive(Debug, Serialize)]
pub struct HistoryGame {
    id: String,
    ended_at: String,
    seconds: i32,
    finished: bool,
    won: bool,
    players: Vec<HistoryPlayer>,
    traps_landed: i32,
    times_trapped: i32,
    captures: i32,
}

#[derive(Debug, Default, Serialize)]
pub struct HistoryPage {
    games: Vec<HistoryGame>,
    next: Option<String>,
}

#[derive(FromRow)]
struct SeatRow {
    game_id: i64,
    ended_at: OffsetDateTime,
    seconds: i32,
    finished: bool,
    seat: i16,
    name: String,
    bot: Option<String>,
    place: Option<i16>,
    won: bool,
    traps_landed: i32,
    times_trapped: i32,
    captures: i32,
    you: bool,
}

/// Newest first, only games older than `before`.
pub async fn history(
    conn: &mut PgConnection,
    person: Person,
    before: Option<i64>,
    limit: usize,
) -> Result<HistoryPage, Error> {
    let rows: Vec<SeatRow> = sqlx::query_as(
        "WITH page AS (
             SELECT DISTINCT game_id FROM game_players
             WHERE (user_id = $1 OR guest_id = $2) AND ($3::bigint IS NULL OR game_id < $3)
             ORDER BY game_id DESC LIMIT $4
         )
         SELECT p.game_id, g.ended_at, g.seconds, g.finished, p.seat, p.name, p.bot, p.place,
                coalesce(p.is_winner, p.place = 1, false) AND NOT p.left_early AS won,
                p.traps_landed, p.times_trapped, p.captures,
                (p.user_id = $1 OR p.guest_id = $2) IS TRUE AS you
         FROM page JOIN games g ON g.id = page.game_id JOIN game_players p ON p.game_id = g.id
         ORDER BY p.game_id DESC, p.seat",
    )
    .bind(person.user)
    .bind(person.guest)
    .bind(before)
    // One more than asked shows whether there is a next page.
    .bind(i64::try_from(limit + 1).unwrap_or(i64::MAX))
    .fetch_all(conn)
    .await?;

    let mut games: Vec<HistoryGame> = Vec::new();
    let mut next = None;
    for seats in rows.chunk_by(|a, b| a.game_id == b.game_id) {
        if games.len() == limit {
            next = games.last().map(|g| g.id.clone());
            break;
        }
        // Every game of the page has a seat of this person.
        let me = seats.iter().find(|s| s.you).unwrap_or(&seats[0]);
        games.push(HistoryGame {
            id: me.game_id.to_string(),
            ended_at: iso(me.ended_at),
            seconds: me.seconds,
            finished: me.finished,
            won: me.finished && me.won,
            traps_landed: me.traps_landed,
            times_trapped: me.times_trapped,
            captures: me.captures,
            players: seats
                .iter()
                .map(|s| HistoryPlayer {
                    seat: s.seat,
                    name: s.name.clone(),
                    bot: s.bot.clone(),
                    place: s.place,
                    you: s.you,
                })
                .collect(),
        });
    }
    Ok(HistoryPage { games, next })
}

pub fn iso(time: OffsetDateTime) -> String {
    let time = time.replace_nanosecond(0).unwrap_or(time);
    time.format(&Rfc3339).unwrap_or_default()
}
