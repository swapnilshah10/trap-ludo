#[path = "../../server/tests/common/leak.rs"]
mod leak;

use offline::{CODE, KEY, Table};
use rand::{SeedableRng, rngs::StdRng};
use serde_json::{Value, json};

struct Client {
    table: Table,
    now: u64,
    wake: Option<u64>,
}

impl Client {
    fn new(seed: u64) -> Self {
        Self {
            table: Table::new(Box::new(StdRng::seed_from_u64(seed))),
            now: 1000,
            wake: None,
        }
    }

    fn read(&mut self, reply: &str) -> Vec<Value> {
        let reply: Value = serde_json::from_str(reply).unwrap();
        reply["messages"]
            .as_array()
            .unwrap()
            .iter()
            .for_each(leak::no_trap_in);
        self.wake = reply["wake"].as_u64();
        reply["messages"].as_array().unwrap().clone()
    }

    fn send(&mut self, msg: Value) -> Vec<Value> {
        let reply = self.table.send(self.now, &msg.to_string());
        self.read(&reply)
    }

    /// Waits for the next timer.
    fn wait(&mut self) -> Vec<Value> {
        self.now = self.wake.expect("a timer").max(self.now);
        let reply = self.table.tick(self.now);
        self.read(&reply)
    }

    fn resume(&mut self) -> Vec<Value> {
        self.send(json!({"type": "resume", "code": CODE, "key": KEY}))
    }

    /// Plays on, human seats with the first legal move, until `stop`.
    /// Returns all messages.
    fn play(&mut self, first: Value, stop: impl Fn(&Value) -> bool) -> Vec<Value> {
        let mut all = vec![first];
        for _ in 0..5_000 {
            let update = all.iter().rfind(|m| m["type"] == "update").unwrap();
            if stop(update) {
                return all;
            }
            let view = update["view"].clone();
            let turn = view["turn"].clone();
            let more = match view["phase"].as_str().unwrap() {
                _ if self.wake.is_some_and(|w| w < self.now + 5_000) => self.wait(),
                "placing" => {
                    let waits = |s: &&Value| s["placed"] == false;
                    let seat = view["seats"].as_array().unwrap().iter().find(waits);
                    let seat = seat.unwrap();
                    // The second trap needs a cell of its own.
                    let cell =
                        &view["layout"]["placeable"][seat["traps"].as_u64().unwrap() as usize];
                    let seat = &seat["seat"];
                    self.send(json!({"type": "place", "seat": seat, "cell": cell, "trap": view["options"]["traps"].as_str().filter(|&t| t == "mixed").map(|_| "swap")}))
                }
                "rolling" => self.send(json!({"type": "roll", "seat": turn})),
                _ => {
                    let mv = &view["legal"][0];
                    self.send(json!({"type": "move", "seat": turn, "token": mv["token"]}))
                }
            };
            self.now += 700;
            assert!(more.iter().all(|m| m["type"] != "error"), "{more:?}");
            all.extend(more);
        }
        panic!("the game did not end");
    }
}

fn types(messages: &[Value]) -> Vec<&str> {
    messages
        .iter()
        .map(|m| m["type"].as_str().unwrap())
        .collect()
}

fn create(mode: &str, players: u8, bots: &[&str], options: Value) -> Value {
    json!({"type": "create", "mode": mode, "players": players, "name": " Ann ", "bots": bots, "options": options})
}

fn over(update: &Value) -> bool {
    update["view"]["phase"] == "over"
}

#[test]
fn solo_game_with_rematch() {
    let mut c = Client::new(1);
    let hello = c.send(create("online", 3, &["easy", "medium"], Value::Null));
    assert_eq!(types(&hello), ["joined", "chat_log"]);
    assert_eq!(hello[0]["you"], 0);
    assert_eq!(hello[0]["room"]["players"][0]["name"], "Ann");
    assert_eq!(c.wake, None);
    let start = c.send(json!({"type": "start"}));
    assert_eq!(types(&start), ["room", "update"]);
    assert_eq!(start[1]["ms_left"], Value::Null);
    assert_eq!(start[1]["clock_ms"], Value::Null);
    assert_eq!(c.wake, Some(c.now + 1500));
    let again = c.send(json!({"type": "start"}));
    assert_eq!(again[0]["code"], "already_started");

    let all = c.play(start[1].clone(), over);
    let end = &all[all.len() - 2..];
    assert_eq!(types(end), ["update", "room"]);
    let wins = |room: &Value| -> u64 {
        let players = room["players"].as_array().unwrap();
        players.iter().map(|p| p["wins"].as_u64().unwrap()).sum()
    };
    assert_eq!(wins(&end[1]["room"]), 1);
    assert_eq!(c.wake, None);
    // No gaps, or the client would skip its animations.
    let seqs = all.iter().filter_map(|m| m["seq"].as_u64());
    assert!(
        seqs.clone().skip(1).eq(seqs
            .map(|s| s + 1)
            .take(all.iter().filter(|m| m["type"] == "update").count() - 1))
    );

    let rematch = c.send(json!({"type": "rematch"}));
    assert_eq!(types(&rematch), ["room", "update"]);
    assert_eq!(rematch[1]["view"]["phase"], "placing");
    let next = c.play(rematch[1].clone(), |u| u["view"]["phase"] == "rolling");
    // The first turn moves on.
    assert_eq!(
        next.last().unwrap()["view"]["turn"],
        hello[0]["room"]["players"][1]["seat"]
    );
}

/// A person who does nothing has 30 seconds for a roll and its move together.
#[test]
fn a_late_turn_is_played() {
    for (mode, bots) in [("online", &["easy"][..]), ("local", &[])] {
        let mut c = Client::new(7);
        let mut start = c.send(create(mode, 2, bots, Value::Null));
        if mode == "online" {
            start = c.send(json!({"type": "start"}));
        }
        let all = c.play(start.last().unwrap().clone(), |u| {
            u["view"]["phase"] == "rolling" && u["view"]["turn"] == 0
        });
        let left = |m: &Value| m["ms_left"].as_u64().unwrap();
        assert!(left(all.last().unwrap()) >= 30_000);
        // A pause gives the turn its whole time back.
        c.table.pause(c.now);
        c.now += 500_000;
        let reply = c.table.wake(c.now);
        assert_eq!(left(c.read(&reply).last().unwrap()), 30_000);
        assert_eq!(c.wake, Some(c.now + 30_000));
        let rolled = c.wait();
        assert_eq!(rolled[0]["events"][0]["type"], "rolled", "{mode}");
        // It goes on without anybody, and comes to an end.
        let mut steps = 0;
        while c.wake.is_some() {
            c.wait();
            steps += 1;
            assert!(steps < 20_000, "the game did not end");
        }
    }
}

#[test]
fn a_move_has_what_its_roll_left() {
    let mut c = Client::new(8);
    let start = c.send(create("local", 2, &[], Value::Null));
    let all = c.play(start[1].clone(), |u| u["view"]["phase"] == "rolling");
    let mut view = all.last().unwrap()["view"].clone();
    for _ in 0..200 {
        let end = c.wake.unwrap();
        c.now += 10_000;
        let update = c
            .send(json!({"type": "roll", "seat": view["turn"]}))
            .remove(0);
        view = update["view"].clone();
        if view["phase"] == "moving" {
            let now = c.wake.unwrap();
            assert!(now >= end && now < end + 3_000, "{now} {end}");
            return;
        }
    }
    panic!("no move");
}

#[test]
fn a_shared_screen_sees_no_secrets() {
    let mut c = Client::new(2);
    let options = json!({"length": "normal", "teams": true, "traps": "mixed"});
    let hello = c.send(create("local", 4, &["easy"], options));
    assert_eq!(types(&hello), ["joined", "update"]);
    assert_eq!(hello[0]["you"], Value::Null);
    assert_eq!(hello[0]["room"]["started"], true);
    let bad = c.send(json!({"type": "chat", "text": "hi"}));
    assert_eq!(bad[0]["code"], "bad_message");
    let bad = c.send(json!({"type": "roll", "seat": 3}));
    assert_eq!(bad[0]["code"], "unknown_seat");
    let all = c.play(hello[1].clone(), over);
    let winners = &all.iter().rfind(|m| m["type"] == "update").unwrap()["view"]["winners"];
    assert_eq!(winners.as_array().unwrap().len(), 2);
}

#[test]
fn a_saved_game_goes_on() {
    let mut c = Client::new(3);
    let options = json!({"length": "blitz", "teams": false, "traps": "mixed"});
    c.send(create("online", 2, &["medium"], options));
    c.send(json!({"type": "chat", "text": "hello"}));
    let start = c.send(json!({"type": "start"}));
    let all = c.play(start[1].clone(), |u| u["seq"].as_u64() > Some(20));
    let before = all.last().unwrap()["view"].clone();
    c.table.pause(c.now);
    let text = c.table.save().unwrap();

    let mut d = Client::new(4);
    assert!(d.table.restore(&text));
    let hello = d.resume();
    assert_eq!(types(&hello), ["joined", "chat_log", "update"]);
    assert_eq!(hello[1]["lines"][0]["text"], "hello");
    assert_eq!(hello[2]["view"], before);
    let left = hello[2]["clock_ms"].as_u64().unwrap();
    assert!(left < 120_000 && left > 60_000, "{left}");
    d.play(hello[2].clone(), over);
}

#[test]
fn unusable_saves_are_refused() {
    let mut c = Client::new(5);
    c.send(create("local", 2, &[], Value::Null));
    let good = c.table.save().unwrap();
    assert!(c.table.restore(&good));
    for bad in [
        String::new(),
        "{}".into(),
        good.replace("\"version\":3", "\"version\":1"),
        good.replace("\"acts\":[]", "\"acts\":[{\"Roll\":[0,1]}]"),
        good.replace("\"seat\":2", "\"seat\":1"),
    ] {
        assert!(!c.table.restore(&bad), "{bad}");
        assert_eq!(c.table.save(), None);
        assert_eq!(c.resume()[0]["code"], "room_not_found");
    }
}

#[test]
fn blitz_ends_after_the_clock_and_waits_in_a_pause() {
    let mut c = Client::new(6);
    let options = json!({"length": "blitz", "teams": false, "traps": "classic", "pieces": 4});
    let hello = c.send(create("local", 2, &["easy"], options));
    assert_eq!(hello[1]["clock_ms"], 120_000);
    assert_eq!(c.wake, Some(c.now + 750));
    let all = c.play(hello[1].clone(), |u| u["view"]["phase"] == "rolling");
    let clock = |m: &Value| m["clock_ms"].as_u64().unwrap();
    assert_eq!(clock(all.last().unwrap()), 120_000);

    c.table.pause(c.now);
    c.now += 500_000;
    let reply = c.table.wake(c.now);
    let back = c.read(&reply);
    assert_eq!(types(&back), ["update"]);
    assert!(clock(&back[0]) > 119_000);

    let all = c.play(back[0].clone(), over);
    let time_up = |m: &&Value| m["events"] == json!([{"type": "time_up"}]);
    let last_round = all.iter().find(time_up).expect("time_up");
    assert_eq!(clock(last_round), 0);
}

#[test]
fn what_needs_a_server_is_refused() {
    let mut c = Client::new(7);
    let mut code = |msg: Value| c.send(msg)[0]["code"].clone();
    assert_eq!(code(json!({"type": "roll"})), "not_in_room");
    assert_eq!(code(json!({"type": "nonsense"})), "bad_message");
    assert_eq!(code(json!({"type": "daily", "name": "A"})), "bad_message");
    assert_eq!(
        code(json!({"type": "join", "code": "ABCDE", "name": "A"})),
        "room_not_found"
    );
    assert_eq!(
        code(create("online", 2, &["hard"], Value::Null)),
        "bad_message"
    );
    let teams = json!({"length": "normal", "teams": true, "traps": "classic"});
    assert_eq!(code(create("online", 3, &[], teams)), "bad_options");
    assert_eq!(types(&c.send(json!({"type": "ping"}))), ["pong"]);
}

#[test]
fn seats_can_be_swapped_in_the_lobby() {
    let mut c = Client::new(8);
    let teams = json!({"length": "normal", "teams": true, "traps": "classic"});
    c.send(create("online", 4, &["easy"], teams));
    let swap = |a: u8, b: u8| json!({"type": "swap_seats", "a": a, "b": b});
    let moved = c.send(swap(0, 3));
    assert_eq!(types(&moved), ["joined", "chat_log", "room"]);
    assert_eq!(moved[0]["you"], 3);
    assert_eq!(moved[2]["room"]["host"], 3);
    assert_eq!(types(&c.send(swap(0, 1))), ["room"]);
    assert_eq!(c.send(swap(1, 1))[0]["code"], "bad_message");
    assert_eq!(c.send(swap(1, 9))[0]["code"], "unknown_seat");

    let start = c.send(json!({"type": "start"}));
    let players = start[0]["room"]["players"].as_array().unwrap();
    let names: std::collections::HashSet<_> = players.iter().map(|p| p["name"].as_str()).collect();
    assert_eq!(names.len(), 4, "{players:?}");
    assert_eq!(c.send(swap(0, 1))[0]["code"], "wrong_phase");
    c.play(start[1].clone(), over);
}

#[test]
fn any_number_of_pieces_but_no_other() {
    let mut c = Client::new(9);
    for pieces in [0, 5] {
        let options =
            json!({"length": "normal", "teams": false, "traps": "classic", "pieces": pieces});
        let reply = c.send(create("local", 2, &[], options));
        assert_eq!(reply[0]["code"], "bad_options");
    }
    for pieces in 1..=4 {
        let options =
            json!({"length": "normal", "teams": false, "traps": "mixed", "pieces": pieces});
        let hello = c.send(create("local", 2, &[], options));
        c.play(hello[1].clone(), over);
    }
}

/// The leave question stops the bots, and answering it starts them again.
#[test]
fn a_held_table_waits() {
    let mut c = Client::new(9);
    c.send(create("online", 2, &["easy"], Value::Null));
    let start = c.send(json!({"type": "start"}));
    // Until the bot is about to act.
    c.play(start[1].clone(), |u| {
        u["view"]["phase"] == "rolling" && u["view"]["turn"] != 0
    });
    assert!(c.wake.is_some());
    let held = c.send(json!({"type": "hold", "on": true}));
    assert_eq!(held[0]["ms_left"], Value::Null);
    assert_eq!(c.wake, None);
    // Hiding and showing the page does not start it.
    c.table.pause(c.now);
    let reply = c.table.wake(c.now + 60_000);
    c.read(&reply);
    assert_eq!(c.wake, None);
    c.now += 60_000;
    c.send(json!({"type": "hold", "on": false}));
    assert!(c.wake.is_some());
    assert_eq!(c.wait()[0]["events"][0]["type"], "rolled");
}

#[test]
fn a_shared_screen_picks_its_animals() {
    let mut c = Client::new(10);
    let with = |players: u8, seats: Value| json!({"type": "create", "mode": "local", "players": players, "name": "Ann", "names": ["Ann", "Bob"], "bots": [], "seats": seats});
    let hello = c.send(with(2, json!([3, 1])));
    let players = &hello[0]["room"]["players"];
    assert_eq!([&players[0]["seat"], &players[1]["seat"]], [3, 1]);
    assert_eq!(players[0]["name"], "Ann");
    assert_eq!(hello[1]["view"]["turn"], 3);
    // Neighbours, one seat twice, too few, no such seat.
    for bad in [json!([0, 1]), json!([2, 2]), json!([0]), json!([2, 6])] {
        assert_eq!(c.send(with(2, bad))[0]["code"], "bad_message");
    }
}
