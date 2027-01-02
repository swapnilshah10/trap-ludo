//! Nothing that is sent may tell where a trap is. Every field of an update is
//! listed here, so a new one cannot carry a secret unnoticed. The offline
//! tests use this file too.

use serde_json::Value;

fn check_keys(value: &Value, allowed: &str) {
    let mut keys: Vec<&str> = value
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort_unstable();
    let mut allowed: Vec<&str> = allowed.split(' ').collect();
    allowed.sort_unstable();
    assert_eq!(keys, allowed, "{value}");
}

/// A cell of a trap may only be in the `trapped` event that fires it, and in
/// `unsprung` when the game is over.
pub fn no_trap_in(message: &Value) {
    if message["type"] != "update" {
        return no_trap_field(message);
    }
    check_keys(message, "type seq events view ms_left clock_ms");
    let view = &message["view"];
    check_keys(
        view,
        "phase layout seats turn die legal rolls_used ranking options winners frozen rolls_total traps_each unsprung",
    );
    // The layout is the board, the same whatever was hidden.
    check_keys(&view["layout"], "ladders snakes safe placeable");
    assert_eq!(view["layout"]["placeable"].as_array().unwrap().len(), 16);
    check_keys(&view["options"], "length teams traps pieces");
    for seat in view["seats"].as_array().unwrap() {
        check_keys(seat, "seat placed armed traps tokens");
    }
    let unsprung = view["unsprung"].as_array().unwrap();
    assert!(view["phase"] == "over" || unsprung.is_empty(), "{message}");
    for trap in unsprung {
        check_keys(trap, "owner cell kind near");
    }
    for mv in view["legal"].as_array().unwrap() {
        check_keys(mv, "token");
    }
    for event in message["events"].as_array().unwrap() {
        let fields = match event["type"].as_str().unwrap() {
            "placement_done" | "time_up" => "type",
            "placed" | "turn" | "no_move" | "skipped" => "type seat",
            "rolled" => "type seat die",
            "moved" => "type seat token from to",
            "slid" => "type seat token kind from to",
            "trapped" => "type seat token cell owner kind",
            "swapped" => "type seat token from to owner owner_token owner_from owner_to",
            "stolen" => "type seat by",
            "captured" => "type by seat token cell",
            "reached_home" => "type seat token",
            "bonus" => "type seat reason",
            "finished" => "type seat place",
            "won" => "type seat seats",
            other => panic!("unknown event {other}"),
        };
        check_keys(event, fields);
    }
}

/// Other messages have no field that could hold a cell.
fn no_trap_field(value: &Value) {
    match value {
        Value::Object(map) => {
            for (key, inner) in map {
                let bad = ["markers", "cell", "cells", "trap", "real"];
                assert!(!bad.contains(&key.as_str()), "{key} in {value}");
                no_trap_field(inner);
            }
        }
        Value::Array(list) => list.iter().for_each(no_trap_field),
        _ => {}
    }
}
