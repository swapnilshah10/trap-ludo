use engine::{BonusReason, Event, SlideKind, TrapKind};

use super::play::{every_kind_of_game, play};

use crate::counts::count;

#[test]
fn real_games_add_up() {
    let mut seen_trap = 0;
    let mut seen_swap = 0;
    for (seed, options) in every_kind_of_game(40) {
        let played = play(seed, options);
        let seats = [0, 1, 2, 3];
        let log: Vec<Event> = played
            .record
            .events
            .iter()
            .map(|e| e.event.clone())
            .collect();
        let view = played.end.view(None);
        let all: Vec<_> = seats.iter().map(|&s| count(s, log.iter())).collect();
        for (seat, c) in view.seats.iter().zip(&all) {
            let sum: i16 = seat.tokens.iter().map(|&t| i16::from(t)).sum();
            assert_eq!(
                c.progress(),
                sum,
                "seed {seed} {options:?} seat {}",
                seat.seat
            );
        }
        let events = |f: fn(&Event) -> bool| log.iter().filter(|e| f(e)).count() as i32;
        let trapped = events(|e| matches!(e, Event::Trapped { .. }));
        seen_trap += trapped;
        seen_swap += events(|e| matches!(e, Event::Swapped { .. }));
        let by_owner = all.iter().flat_map(|c| c.trapped_by).sum::<i32>();
        assert_eq!(by_owner, trapped);
        assert_eq!(all.iter().map(|c| c.traps_landed).sum::<i32>(), trapped);
        let captured = events(|e| matches!(e, Event::Captured { .. }));
        assert_eq!(all.iter().map(|c| c.captures).sum::<i32>(), captured);
        assert_eq!(all.iter().map(|c| c.times_captured).sum::<i32>(), captured);
        let rolls = events(|e| matches!(e, Event::Rolled { .. }));
        assert_eq!(all.iter().map(|c| c.rolls).sum::<i32>(), rolls);
        let bonus = events(|e| matches!(e, Event::Bonus { .. }));
        assert_eq!(all.iter().map(|c| c.bonus_rolls).sum::<i32>(), bonus);
        let slid = events(|e| matches!(e, Event::Slid { .. }));
        assert_eq!(all.iter().map(|c| c.snakes + c.ladders).sum::<i32>(), slid);
    }
    assert!(seen_trap > 100 && seen_swap > 10, "{seen_trap} {seen_swap}");
}

#[test]
fn one_landing_counts_once() {
    let moved = Event::Moved {
        seat: 0,
        token: 0,
        die: 0,
        from: 0,
        to: 7,
    };
    let fake = |owner| Event::Bluffed {
        seat: 0,
        token: 0,
        cell: 7,
        owner,
    };
    let real = |owner| Event::Trapped {
        seat: 0,
        token: 0,
        cell: 7,
        owner,
        kind: TrapKind::Home,
    };
    let gone = Event::MarkersRemoved { ids: vec![1] };

    // Two fakes on the cell: one bluff called.
    let log = [moved.clone(), fake(1), fake(2), gone.clone()];
    let c = count(0, log.iter());
    assert_eq!((c.fakes, c.times_trapped, c.progress()), (1, 0, 6));

    // A fake and two real traps: trapped once, no bluff called.
    let log = [moved.clone(), fake(1), real(2), real(3), gone.clone()];
    let c = count(0, log.iter());
    assert_eq!((c.fakes, c.times_trapped, c.progress()), (0, 1, -2));
    assert_eq!(count(2, log.iter()).traps_landed, 1);
    assert_eq!(count(3, log.iter()).traps_landed, 1);
    assert_eq!(count(1, log.iter()).traps_landed, 0);

    // Two separate landings.
    let log = [moved.clone(), fake(1), gone.clone(), moved, fake(2), gone];
    assert_eq!(count(0, log.iter()).fakes, 2);
}

#[test]
fn sixes_are_single_dice() {
    let log = [
        Event::Rolled {
            seat: 0,
            dice: [6, 6],
        },
        Event::Rolled {
            seat: 0,
            dice: [6, 1],
        },
        Event::Rolled {
            seat: 1,
            dice: [6, 6],
        },
        Event::Slid {
            seat: 0,
            token: 0,
            kind: SlideKind::Snake,
            from: 12,
            to: 5,
        },
        Event::Slid {
            seat: 0,
            token: 0,
            kind: SlideKind::Ladder,
            from: 2,
            to: 9,
        },
        Event::Bonus {
            seat: 0,
            reason: BonusReason::Six,
        },
    ];
    let c = count(0, log.iter());
    assert_eq!(
        (c.rolls, c.sixes, c.snakes, c.ladders, c.bonus_rolls),
        (2, 3, 1, 1, 1)
    );
}
