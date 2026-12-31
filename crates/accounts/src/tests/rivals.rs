use axum::http::StatusCode;
use engine::{Event, Options, TrapKind};
use serde_json::{Value, json};

use super::site::{Site, bot, events, game, human};
use crate::{GameMode, Identity};

fn trapped(seat: u8, owner: u8) -> Event {
    Event::Trapped {
        seat,
        token: 0,
        cell: 5,
        owner,
        kind: TrapKind::Freeze,
    }
}

fn rival(name: &str, n: [i32; 5]) -> Value {
    json!({"name": name, "games": n[0], "wins": n[1], "losses": n[2],
           "trapped_them": n[3], "trapped_me": n[4]})
}

#[tokio::test]
async fn only_people_met_online() {
    let Some(site) = Site::start().await else {
        return;
    };
    let (mut b, mut ben, mut cat) = (site.browser(), site.browser(), site.browser());
    assert_eq!(b.get("/api/me/rivals").await, json!([]));
    b.sign_in("7", "Asha").await;
    ben.sign_in("8", "Ben Google").await;
    cat.get("/api/me").await;
    let my_id = b.identity(&site.accounts);
    let me = |seat| human(seat, "Asha", my_id.clone());
    let ben_id = ben.identity(&site.accounts);
    let cat_id = cat.identity(&site.accounts);
    let benny = |name| human(2, name, ben_id.clone());
    let kitty = |seat| human(seat, "Cat", cat_id.clone());

    let mut g = game(vec![me(0), benny("Ben")], &[0, 2]);
    g.events = events(&[trapped(2, 0), trapped(2, 0), trapped(0, 2)]);
    site.play(g).await;
    // Cat wins: neither Asha nor Ben gets anything from this between them.
    let mut g = game(vec![me(0), kitty(1), benny("Benny")], &[1, 0, 2]);
    g.events = events(&[trapped(0, 1), trapped(2, 1)]);
    site.play(g).await;
    site.play(game(vec![me(0), benny("Benny")], &[2, 0])).await;
    // None of these count: bots, someone without cookies, a local game, a game
    // that nobody finished.
    let nobody = human(3, "Ghost", Identity::default());
    site.play(game(vec![me(0), bot(2, "easy"), nobody], &[0, 2, 3]))
        .await;
    let mut g = game(vec![me(0), benny("Local")], &[0, 2]);
    g.mode = GameMode::Local;
    site.play(g).await;
    let mut g = game(vec![me(0), benny("Unfinished")], &[0, 2]);
    (g.finished, g.ranking, g.winners) = (false, vec![], vec![]);
    site.play(g).await;

    let both = json!([
        rival("Benny", [3, 1, 1, 2, 1]),
        rival("Cat", [1, 0, 1, 0, 1])
    ]);
    assert_eq!(b.get("/api/me/rivals").await, both);
    // The other side of the same games.
    let list = cat.get("/api/me/rivals").await;
    assert_eq!(list[1]["name"], "Benny");
    assert_eq!(list[0], rival("Asha", [1, 1, 0, 1, 0]));

    // Partners are not rivals.
    let mut g = game(
        vec![me(0), kitty(1), benny("Benny"), bot(3, "hard")],
        &[0, 2, 1, 3],
    );
    g.options = Options {
        teams: true,
        ..Options::default()
    };
    g.winners = vec![0, 2];
    site.play(g).await;
    let list = b.get("/api/me/rivals").await;
    assert_eq!(list[0], both[0]);
    assert_eq!(list[1], rival("Cat", [2, 1, 1, 0, 1]));
    // For Ben, Asha's win in the team game is not a loss against her.
    let list = ben.get("/api/me/rivals").await;
    assert_eq!(list[0], rival("Asha", [3, 1, 1, 1, 2]));

    // Signing in keeps Cat one person. Deleting the account removes the entry.
    cat.sign_in("9", "Cat").await;
    assert_eq!(b.get("/api/me/rivals").await[1]["games"], 2);
    assert_eq!(
        cat.send("DELETE", "/api/me", "").await.0,
        StatusCode::NO_CONTENT
    );
    let list = b.get("/api/me/rivals").await;
    assert_eq!(list, json!([both[0]]));
    // A guest record that is removed for its age takes the name with it.
    let guest = Identity {
        session_hash: None,
        guest_hash: Some([9; 32]),
    };
    site.play(game(vec![me(0), human(2, "Dan", guest)], &[0, 2]))
        .await;
    assert_eq!(b.get("/api/me/rivals").await[1]["name"], "Dan");
    site.run("UPDATE guests SET last_seen_at = now() - interval '200 days'")
        .await;
    let mut conn = site.db.acquire().await.unwrap();
    crate::save::remove_old(&mut conn).await.unwrap();
    drop(conn);
    assert_eq!(b.get("/api/me/rivals").await, json!([both[0]]));
    ben.send("DELETE", "/api/me", "").await;
    assert_eq!(b.get("/api/me/rivals").await, json!([]));
    site.done().await;
}

#[tokio::test]
async fn at_most_twenty_with_the_most_games_first() {
    let Some(site) = Site::start().await else {
        return;
    };
    let mut b = site.browser();
    b.get("/api/me").await;
    let id = b.identity(&site.accounts);
    for i in 0..25u8 {
        let other = Identity {
            session_hash: None,
            guest_hash: Some([i + 1; 32]),
        };
        for _ in 0..=(i / 24) {
            let name = format!("P{i}");
            let players = vec![human(0, "Asha", id.clone()), human(2, &name, other.clone())];
            site.accounts.record(game(players, &[0, 2]));
        }
    }
    site.wait_for("games", 26).await;
    let list = b.get("/api/me/rivals").await;
    let list = list.as_array().unwrap();
    assert_eq!(list.len(), 20);
    assert_eq!(
        (&list[0]["name"], &list[0]["games"]),
        (&json!("P24"), &json!(2))
    );
    assert_eq!(list[1]["name"], "P23");
    site.done().await;
}
