//! Pins the JSON to web/src/net/protocol.ts.

use super::*;
use serde_json::{Value, json};
use std::collections::BTreeSet;

fn samples() -> Vec<(Event, Value)> {
    let bonus = |reason| Event::Bonus { seat: 0, reason };
    let slid = |kind| Event::Slid {
        seat: 0,
        token: 1,
        kind,
        from: 12,
        to: 3,
    };
    vec![
        (
            Event::Placed { seat: 2 },
            json!({"type": "placed", "seat": 2}),
        ),
        (Event::PlacementDone, json!({"type": "placement_done"})),
        (Event::Turn { seat: 1 }, json!({"type": "turn", "seat": 1})),
        (
            Event::Rolled {
                seat: 0,
                dice: [3, 6],
            },
            json!({"type": "rolled", "seat": 0, "dice": [3, 6]}),
        ),
        (
            Event::NoMove { seat: 0 },
            json!({"type": "no_move", "seat": 0}),
        ),
        (
            Event::Moved {
                seat: 0,
                token: 1,
                die: 0,
                from: -1,
                to: 0,
            },
            json!({"type": "moved", "seat": 0, "token": 1, "die": 0, "from": -1, "to": 0}),
        ),
        (
            slid(SlideKind::Snake),
            json!({"type": "slid", "seat": 0, "token": 1, "kind": "snake", "from": 12, "to": 3}),
        ),
        (
            slid(SlideKind::Ladder),
            json!({"type": "slid", "seat": 0, "token": 1, "kind": "ladder", "from": 12, "to": 3}),
        ),
        (
            Event::Bluffed {
                seat: 0,
                token: 1,
                cell: 5,
                owner: 2,
            },
            json!({"type": "bluffed", "seat": 0, "token": 1, "cell": 5, "owner": 2}),
        ),
        (
            Event::Trapped {
                seat: 0,
                token: 1,
                cell: 5,
                owner: 2,
                kind: TrapKind::Freeze,
            },
            json!({
                "type": "trapped", "seat": 0, "token": 1, "cell": 5, "owner": 2, "kind": "freeze"
            }),
        ),
        (
            Event::Swapped {
                seat: 0,
                token: 1,
                from: 20,
                to: 6,
                owner: 2,
                owner_token: 0,
                owner_from: 32,
                owner_to: 46,
            },
            json!({
                "type": "swapped", "seat": 0, "token": 1, "from": 20, "to": 6,
                "owner": 2, "owner_token": 0, "owner_from": 32, "owner_to": 46
            }),
        ),
        (
            Event::Skipped { seat: 1 },
            json!({"type": "skipped", "seat": 1}),
        ),
        (
            Event::Stolen { seat: 1, by: 3 },
            json!({"type": "stolen", "seat": 1, "by": 3}),
        ),
        (Event::TimeUp, json!({"type": "time_up"})),
        (
            Event::MarkersRemoved { ids: vec![6, 7] },
            json!({"type": "markers_removed", "ids": [6, 7]}),
        ),
        (
            Event::Captured {
                by: 0,
                seat: 2,
                token: 1,
                cell: 5,
            },
            json!({"type": "captured", "by": 0, "seat": 2, "token": 1, "cell": 5}),
        ),
        (
            Event::ReachedHome { seat: 0, token: 1 },
            json!({"type": "reached_home", "seat": 0, "token": 1}),
        ),
        (
            bonus(BonusReason::Six),
            json!({"type": "bonus", "seat": 0, "reason": "six"}),
        ),
        (
            bonus(BonusReason::Capture),
            json!({"type": "bonus", "seat": 0, "reason": "capture"}),
        ),
        (
            bonus(BonusReason::Home),
            json!({"type": "bonus", "seat": 0, "reason": "home"}),
        ),
        (
            bonus(BonusReason::Trapped),
            json!({"type": "bonus", "seat": 0, "reason": "trapped"}),
        ),
        (
            Event::Won {
                seat: 3,
                seats: vec![3, 1],
            },
            json!({"type": "won", "seat": 3, "seats": [3, 1]}),
        ),
    ]
}

fn protocol() -> String {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../web/src/net/protocol.ts");
    std::fs::read_to_string(path).unwrap()
}

fn keys(value: &Value) -> BTreeSet<String> {
    value.as_object().unwrap().keys().cloned().collect()
}

/// Field names in the text between the braces of a one-line or block type.
fn ts_fields(body: &str) -> BTreeSet<String> {
    body.split([';', '\n'])
        .map(|part| part.split("//").next().unwrap())
        .filter_map(|part| part.split_once(':'))
        .map(|(name, _)| name.trim().to_string())
        .collect()
}

fn ts_interface(source: &str, name: &str) -> BTreeSet<String> {
    let start = format!("export interface {name} {{");
    let body = source.split_once(&start).unwrap().1;
    ts_fields(body.split_once('}').unwrap().0)
}

#[test]
fn every_event_has_its_exact_json() {
    for (event, expected) in samples() {
        assert_eq!(serde_json::to_value(&event).unwrap(), expected);
        assert_eq!(serde_json::from_value::<Event>(expected).unwrap(), event);
    }
}

#[test]
fn events_match_protocol_ts() {
    let source = protocol();
    let block = source.split_once("export type GameEvent =").unwrap().1;
    let block = block.split_once("\n\n").unwrap().0;
    let in_ts: BTreeSet<(String, BTreeSet<String>)> = block
        .lines()
        .filter_map(|line| line.split_once('{'))
        .map(|(_, rest)| rest.split_once('}').unwrap().0)
        .map(|body| {
            (
                body.split('\'').nth(1).unwrap().to_string(),
                ts_fields(body),
            )
        })
        .collect();
    let in_rust: BTreeSet<_> = samples()
        .iter()
        .map(|(_, v)| (v["type"].as_str().unwrap().to_string(), keys(v)))
        .collect();
    assert_eq!(in_rust.len(), 18);
    assert_eq!(in_rust, in_ts);
}

#[test]
fn view_has_its_exact_json() {
    let mut g = Game::new(&[0, 2], 0, Layout::standard());
    g.place(0, [11, 5, 7], 0).unwrap();
    g.place(2, [5, 7, 9], 0).unwrap();
    g.roll(0, [2, 6]).unwrap();
    let view = g.view(Some(0));
    let value = serde_json::to_value(&view).unwrap();
    let expected = json!({
        "phase": "moving",
        "layout": {
            "ladders": [[2,9],[15,22],[28,35],[41,48]],
            "snakes": [[12,5],[25,18],[38,31],[51,44]],
            "safe": [0,8,13,21,26,34,39,47],
            "placeable": [5,7,9,11, 18,20,22,24, 31,33,35,37, 44,46,48,50]
        },
        "seats": [
            {"seat": 0, "placed": true, "tokens": [0, -1]},
            {"seat": 2, "placed": true, "tokens": [0, -1]}
        ],
        "markers": [
            {"id": 0, "owner": 0, "cell": 5, "real": false, "kind": null},
            {"id": 1, "owner": 0, "cell": 7, "real": false, "kind": null},
            {"id": 2, "owner": 0, "cell": 11, "real": true, "kind": "home"},
            {"id": 6, "owner": 2, "cell": 5, "real": null, "kind": null},
            {"id": 7, "owner": 2, "cell": 7, "real": null, "kind": null},
            {"id": 8, "owner": 2, "cell": 9, "real": null, "kind": null}
        ],
        "turn": 0,
        "dice": [2, 6],
        "legal": [{"token": 0, "die": 0}, {"token": 0, "die": 1}, {"token": 1, "die": 1}],
        "rolls_used": 1,
        "ranking": [],
        "options": {"length": "normal", "teams": false, "traps": "classic"},
        "winners": [],
        "frozen": [],
        "rolls_total": 1
    });
    assert_eq!(value, expected);
    assert_eq!(serde_json::from_value::<GameView>(expected).unwrap(), view);

    let source = protocol();
    for (name, part) in [
        ("GameView", &value),
        ("Layout", &value["layout"]),
        ("SeatView", &value["seats"][0]),
        ("MarkerView", &value["markers"][0]),
        ("Move", &value["legal"][0]),
        ("Options", &value["options"]),
    ] {
        assert_eq!(keys(part), ts_interface(&source, name), "{name}");
    }
}

#[test]
fn dice_are_null_outside_moving_and_names_are_snake_case() {
    let g = Game::new(&[0, 2], 0, Layout::standard());
    let value = serde_json::to_value(g.view(None)).unwrap();
    assert_eq!(value["dice"], Value::Null);
    assert_eq!(value["phase"], "placing");
    assert_eq!(
        json!([Phase::Rolling, Phase::Over]),
        json!(["rolling", "over"])
    );
    use RuleError::*;
    let errors = [
        WrongPhase,
        NotYourTurn,
        AlreadyPlaced,
        BadMarkers,
        BadDice,
        IllegalMove,
        UnknownSeat,
        BadOptions,
    ];
    let source = protocol();
    for error in errors {
        let code = serde_json::to_value(error).unwrap();
        assert!(source.contains(&format!("'{}'", code.as_str().unwrap())));
    }
}

#[test]
fn option_and_trap_names_match_protocol_ts() {
    let options = Options {
        length: Length::Blitz,
        teams: true,
        traps: Traps::Mixed,
    };
    assert_eq!(
        json!(options),
        json!({"length": "blitz", "teams": true, "traps": "mixed"})
    );
    let kinds = json!([
        TrapKind::Home,
        TrapKind::Freeze,
        TrapKind::Swap,
        TrapKind::Steal
    ]);
    assert_eq!(kinds, json!(["home", "freeze", "swap", "steal"]));
    let source = protocol();
    assert!(source.contains("type TrapKind = 'home' | 'freeze' | 'swap' | 'steal';"));
    assert!(source.contains("length: 'normal' | 'blitz'"));
    assert!(source.contains("traps: 'classic' | 'mixed'"));
}
