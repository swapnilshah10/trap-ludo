//! Writes finished games and tracking rows, and removes old data.

use std::{collections::HashMap, time::SystemTime};

use engine::{Length, Traps};
use sqlx::{Connection, Error, PgConnection, types::Json};
use time::{Date, OffsetDateTime};

use crate::{
    GameMode, GameRecord, Identity, TimedEvent, cookies::Hash, counts::count,
    fakes::fakes_believed, people::NAME_WHEN_DELETED,
};

/// Tracking rows and unused guest records are kept this long.
const KEEP_DAYS: i32 = 180;
const MAX_NAME_CHARS: usize = 32;

/// A game in the queue. The key makes saving it twice harmless.
pub struct Queued {
    pub key: [u8; 16],
    pub game: GameRecord,
}

pub struct Track {
    pub guest: Option<Hash>,
    pub day: Date,
    pub name: &'static str,
    pub value: Option<String>,
    pub device: &'static str,
}

/// Whose seat it was, at the time of saving.
#[derive(Clone, Copy, Default)]
pub struct Owner {
    pub user: Option<i64>,
    pub guest: Option<i64>,
    /// The account was deleted while the game was running.
    forgotten: bool,
}

pub async fn save_game(conn: &mut PgConnection, item: &Queued) -> Result<(), Error> {
    let game = &item.game;
    let mut tx = conn.begin().await?;
    let seconds = game
        .ended_at
        .duration_since(game.started_at)
        .map_or(0, |d| d.as_secs());
    let markers: Vec<_> = game
        .markers
        .iter()
        .map(|(seat, cells, real, kind)| {
            serde_json::json!({"seat": seat, "cells": cells, "real": real, "kind": kind})
        })
        .collect();
    let events: Vec<_> = game
        .events
        .iter()
        .map(|TimedEvent { ms, event }| (ms, event))
        .collect();
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO games (save_key, mode, game_no, started_at, ended_at, seconds, finished,
                            winner_seat, player_count, markers, events,
                            length, teams, traps)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (save_key) DO NOTHING RETURNING id",
    )
    .bind(item.key.as_slice())
    .bind(mode_text(game.mode))
    .bind(i32::try_from(game.game_no).unwrap_or(i32::MAX))
    .bind(OffsetDateTime::from(game.started_at))
    .bind(OffsetDateTime::from(game.ended_at))
    .bind(i32::try_from(seconds).unwrap_or(i32::MAX))
    .bind(game.finished)
    .bind(winner(game).map(i16::from))
    .bind(i16::try_from(game.players.len()).unwrap_or(i16::MAX))
    .bind(Json(markers))
    .bind(Json(events))
    .bind(match game.options.length {
        Length::Normal => "normal",
        Length::Blitz => "blitz",
    })
    .bind(game.options.teams)
    .bind(match game.options.traps {
        Traps::Classic => "classic",
        Traps::Mixed => "mixed",
    })
    .fetch_optional(&mut *tx)
    .await?;
    // An earlier try was saved, but its answer got lost.
    let Some(id) = id else { return Ok(()) };

    let believed = fakes_believed(game);
    for player in &game.players {
        let online_human = game.mode == GameMode::Online && player.bot.is_none();
        let owner = match &player.identity {
            Some(identity) if online_human => find_owner(&mut tx, identity).await?,
            _ => Owner::default(),
        };
        // Names in a local game belong to people we cannot identify later, so
        // they could never be deleted on request.
        let local_human = game.mode == GameMode::Local && player.bot.is_none();
        let name: String = if owner.forgotten || local_human {
            NAME_WHEN_DELETED.into()
        } else {
            let plain = player.name.chars().filter(|&c| c != '\0');
            plain.take(MAX_NAME_CHARS).collect()
        };
        let place = (game.finished)
            .then(|| game.ranking.iter().position(|&s| s == player.seat))
            .flatten()
            .and_then(|i| i16::try_from(i + 1).ok());
        let c = count(player.seat, game.events.iter().map(|e| &e.event));
        sqlx::query(
            "INSERT INTO game_players (game_id, seat, name, bot, user_id, guest_id, place,
                 final_progress, rolls, sixes, traps_landed, times_trapped, fakes, captures,
                 times_captured, snakes, ladders, bonus_rolls, autopilot_turns, left_early,
                 fakes_believed, is_winner, trapped_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
                     $17, $18, $19, $20, $21, $22, $23)",
        )
        .bind(id)
        .bind(i16::from(player.seat))
        .bind(name)
        .bind(&player.bot)
        .bind(owner.user)
        .bind(owner.guest)
        .bind(place)
        .bind(c.progress())
        .bind(c.rolls)
        .bind(c.sixes)
        .bind(c.traps_landed)
        .bind(c.times_trapped)
        .bind(c.fakes)
        .bind(c.captures)
        .bind(c.times_captured)
        .bind(c.snakes)
        .bind(c.ladders)
        .bind(c.bonus_rolls)
        .bind(i32::try_from(player.autopilot_turns).unwrap_or(i32::MAX))
        .bind(player.left_early)
        .bind(believed.get(usize::from(player.seat)).copied().unwrap_or(0))
        .bind(game.finished && game.winners.contains(&player.seat))
        .bind(c.trapped_by.as_slice())
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}

pub fn mode_text(mode: GameMode) -> &'static str {
    match mode {
        GameMode::Online => "online",
        GameMode::Local => "local",
    }
}

fn winner(game: &GameRecord) -> Option<engine::Seat> {
    game.ranking.first().copied().filter(|_| game.finished)
}

/// The session's account first, then the browser. The row locks make a
/// sign-in or a deletion at the same moment wait, so no game is missed.
pub async fn find_owner(tx: &mut PgConnection, identity: &Identity) -> Result<Owner, Error> {
    if let Some(hash) = identity.session_hash {
        let user: Option<i64> = sqlx::query_scalar(
            "SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()
             FOR KEY SHARE",
        )
        .bind(hash.as_slice())
        .fetch_optional(&mut *tx)
        .await?;
        if user.is_some() {
            return Ok(Owner {
                user,
                ..Owner::default()
            });
        }
    }
    let Some(hash) = identity.guest_hash else {
        return Ok(Owner::default());
    };
    let (id, user, forgotten) = touch_guest(tx, &hash).await?;
    Ok(Owner {
        user,
        guest: (user.is_none() && !forgotten).then_some(id),
        forgotten,
    })
}

/// Creates the guest record or renews it. Returns id, account and `forgotten`.
async fn touch_guest(
    conn: &mut PgConnection,
    hash: &Hash,
) -> Result<(i64, Option<i64>, bool), Error> {
    sqlx::query_as(
        "INSERT INTO guests (id_hash) VALUES ($1)
         ON CONFLICT (id_hash) DO UPDATE SET last_seen_at = now()
         RETURNING id, user_id, forgotten",
    )
    .bind(hash.as_slice())
    .fetch_one(conn)
    .await
}

pub async fn save_tracks(conn: &mut PgConnection, rows: &[Track]) -> Result<(), Error> {
    let mut tx = conn.begin().await?;
    // In a fixed order, so that two transactions cannot wait for each other.
    let mut hashes: Vec<Hash> = rows.iter().filter_map(|r| r.guest).collect();
    hashes.sort_unstable();
    hashes.dedup();
    let mut guests = HashMap::new();
    for hash in hashes {
        let (id, _, forgotten) = touch_guest(&mut tx, &hash).await?;
        guests.insert(hash, (!forgotten).then_some(id));
    }
    // A row of a deleted account is not stored at all.
    let kept: Vec<(Option<i64>, &Track)> = rows
        .iter()
        .filter_map(|row| match row.guest {
            None => Some((None, row)),
            Some(hash) => guests
                .get(&hash)
                .copied()
                .flatten()
                .map(|id| (Some(id), row)),
        })
        .collect();
    sqlx::query(
        "INSERT INTO track_events (guest_id, day, name, value, device)
         SELECT * FROM unnest($1::bigint[], $2::date[], $3::text[], $4::text[], $5::text[])",
    )
    .bind(kept.iter().map(|(id, _)| *id).collect::<Vec<_>>())
    .bind(kept.iter().map(|(_, r)| r.day).collect::<Vec<_>>())
    .bind(kept.iter().map(|(_, r)| r.name).collect::<Vec<_>>())
    .bind(
        kept.iter()
            .map(|(_, r)| r.value.clone())
            .collect::<Vec<_>>(),
    )
    .bind(kept.iter().map(|(_, r)| r.device).collect::<Vec<_>>())
    .execute(&mut *tx)
    .await?;
    tx.commit().await
}

pub fn today() -> Date {
    OffsetDateTime::from(SystemTime::now()).date()
}

/// Old tracking rows, unused guest records with the names they played under,
/// and ended sessions.
pub async fn remove_old(conn: &mut PgConnection) -> Result<(), Error> {
    let mut tx = conn.begin().await?;
    sqlx::query("DELETE FROM track_events WHERE day < current_date - $1::int")
        .bind(KEEP_DAYS)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM sessions WHERE expires_at < now()")
        .execute(&mut *tx)
        .await?;
    let old: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM guests WHERE last_seen_at < now() - make_interval(days => $1)
         ORDER BY id FOR UPDATE SKIP LOCKED",
    )
    .bind(KEEP_DAYS)
    .fetch_all(&mut *tx)
    .await?;
    sqlx::query("UPDATE game_players SET name = $2, guest_id = NULL WHERE guest_id = ANY($1)")
        .bind(&old)
        .bind(NAME_WHEN_DELETED)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM guests WHERE id = ANY($1)")
        .bind(&old)
        .execute(&mut *tx)
        .await?;
    tx.commit().await
}
