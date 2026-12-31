use engine::{Event, Move, Options, TrapKind};

use super::{
    play::{every_kind_of_game, fakes_hit, play},
    site::{bot, events, game},
};
use crate::{GameRecord, fakes::fakes_believed};

/// The engine itself says which fakes each legal move would have hit.
#[test]
fn agrees_with_trying_every_move() {
    let mut total = 0;
    for (seed, options) in every_kind_of_game(40) {
        let played = play(seed, options);
        let mut expected = [0; 4];
        for (before, chosen) in &played.moves {
            let hit = fakes_hit(before, *chosen);
            let legal = before.legal_moves();
            let could: Vec<u8> = legal.iter().flat_map(|&mv| fakes_hit(before, mv)).collect();
            for owner in 0..4u8 {
                if could.contains(&owner) && !hit.contains(&owner) {
                    expected[usize::from(owner)] += 1;
                }
            }
        }
        assert_eq!(
            fakes_believed(&played.record),
            expected,
            "seed {seed} {options:?}"
        );
        total += expected.iter().sum::<i32>();
    }
    assert!(total > 1000, "{total}");
}

/// Seat 0 against seat 2, whose flags are on cells 5 (fake), 7 (real), 9 (fake).
fn record(log: &[Event]) -> GameRecord {
    let mut g = game(vec![bot(0, "easy"), bot(2, "easy")], &[0, 2]);
    g.markers = vec![
        (0, [31, 33, 35], 0, TrapKind::Home),
        (2, [5, 7, 9], 1, TrapKind::Home),
    ];
    let mut all = vec![Event::PlacementDone, Event::Turn { seat: 0 }];
    all.extend_from_slice(log);
    g.events = events(&all);
    g
}

fn rolled(seat: u8, dice: [u8; 2]) -> Event {
    Event::Rolled { seat, dice }
}

fn moved(seat: u8, die: u8, from: i8, to: i8) -> Event {
    Event::Moved {
        seat,
        token: 0,
        die,
        from,
        to,
    }
}

#[test]
fn what_counts() {
    let believed = |log: &[Event]| fakes_believed(&record(log))[2];
    // Could land on the fake at 5, went to 3.
    assert_eq!(believed(&[rolled(0, [5, 3]), moved(0, 1, 0, 3)]), 1);
    // Landed on it.
    assert_eq!(believed(&[rolled(0, [5, 3]), moved(0, 0, 0, 5)]), 0);
    // No legal move reaches a flag.
    assert_eq!(believed(&[rolled(0, [4, 3]), moved(0, 1, 0, 3)]), 0);
    // There was no choice.
    assert_eq!(believed(&[rolled(0, [5, 5]), moved(0, 0, 0, 5)]), 0);
    // The ladder from 2 leads to the fake at 9.
    assert_eq!(believed(&[rolled(0, [2, 3]), moved(0, 1, 0, 3)]), 1);
    // Both dice reach a fake: one of them was not believed.
    assert_eq!(believed(&[rolled(0, [5, 2]), moved(0, 0, 0, 5)]), 0);
    // The fake at 5 is gone after it was stepped on: from 5, only 7 and 9 are left.
    let log = [
        rolled(0, [5, 3]),
        moved(0, 0, 0, 5),
        rolled(2, [1, 3]),
        moved(2, 1, 0, 3),
        rolled(0, [4, 3]),
        moved(0, 1, 5, 8),
    ];
    assert_eq!(believed(&log), 1, "the one at 9 still stands");
    // The owner's own moves never count, nor the real flag alone.
    assert_eq!(fakes_believed(&record(&log))[0], 0);
    let log = [
        rolled(0, [4, 3]),
        moved(0, 0, 0, 4),
        rolled(2, [1, 3]),
        moved(2, 1, 0, 3),
        rolled(0, [3, 2]),
        moved(0, 1, 4, 6),
    ];
    assert_eq!(believed(&log), 0);
}

#[test]
fn strange_records_give_zeros() {
    let zeros = [0; 4];
    let good = [rolled(0, [5, 3]), moved(0, 1, 0, 3)];
    assert_ne!(fakes_believed(&record(&good)), zeros);
    let impossible = [rolled(0, [5, 3]), moved(0, 1, 0, 3), moved(0, 1, 3, 9)];
    assert_eq!(fakes_believed(&record(&impossible)), zeros);
    let mut r = record(&good);
    r.markers.pop();
    assert_eq!(fakes_believed(&r), zeros);
    let mut r = record(&good);
    r.options = Options {
        teams: true,
        ..Options::default()
    };
    assert_eq!(fakes_believed(&r), zeros);
    let mut r = record(&good);
    r.players[1].seat = 200;
    assert_eq!(fakes_believed(&r), zeros);
    let mut r = record(&good);
    r.events.clear();
    assert_eq!(fakes_believed(&r), zeros);
    // Unused, but shows that a bad token does not panic.
    assert!(
        engine::Game::new(&[0, 2], 0, engine::Layout::standard())
            .play(0, Move { token: 9, die: 9 })
            .is_err()
    );
}
