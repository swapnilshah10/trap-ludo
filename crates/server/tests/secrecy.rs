//! Traps stay hidden. Every frame that any client of these tests gets goes
//! through `common::leak::no_trap_in`, and here whole games are played in
//! every mode with a server behind them. The offline mode is tested in
//! crates/offline.

mod common;

use common::*;
use engine::{Options, Phase, Traps};
use server::proto::ServerMsg;

fn mixed(pieces: u8) -> Options {
    Options {
        traps: Traps::Mixed,
        pieces,
        ..Options::default()
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn online_and_teams_games_tell_no_trap() {
    let s = start(fast()).await;
    for (players, pieces, teams) in [(2, 1, false), (2, 4, false), (4, 2, true), (4, 4, true)] {
        let mut host = s.client().await;
        let options = Options {
            teams,
            ..mixed(pieces)
        };
        host.create_with("online", players, &[], options).await;
        let code = host.code();
        let mut all = vec![host];
        for _ in 1..players {
            let mut c = s.client().await;
            c.join(&code).await;
            all.push(c);
        }
        all[0].send(serde_json::json!({"type": "start"})).await;
        let (_, views) = play_all(all).await;
        assert_eq!(views[0].phase, Phase::Over);
        assert_eq!(views[0].seats[0].tokens.len(), usize::from(pieces));
    }
}

#[tokio::test]
async fn local_games_tell_no_trap() {
    let s = start(fast()).await;
    for (pieces, teams) in [(1, false), (3, true)] {
        let mut c = s.client().await;
        let options = Options {
            teams,
            ..mixed(pieces)
        };
        c.create_with("local", 4, &[], options).await;
        loop {
            if let ServerMsg::Update { view, .. } = c.recv().await {
                if view.phase == Phase::Over {
                    break;
                }
                c.react_to(&view).await;
            }
        }
    }
}
