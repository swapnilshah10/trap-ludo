use engine::{BonusReason, Event, Game, Layout, Phase, SlideKind};

use crate::counts::count;

/// Small and repeatable, good enough to play games.
struct Dice(u64);

impl Dice {
    fn next(&mut self, below: u64) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        ((self.0 >> 33) % below) as usize
    }
}

fn layout() -> Layout {
    let sides = |cells: &[u8]| -> Vec<u8> {
        (0..4u8)
            .flat_map(|s| cells.iter().map(move |c| s * 13 + c))
            .collect()
    };
    let pairs = |list: &[(u8, u8)]| -> Vec<(u8, u8)> {
        (0..4u8)
            .flat_map(|s| list.iter().map(move |(a, b)| (s * 13 + a, s * 13 + b)))
            .collect()
    };
    Layout {
        ladders: pairs(&[(1, 7), (2, 11)]),
        snakes: pairs(&[(12, 3), (10, 4)]),
        safe: sides(&[0, 8]),
        placeable: sides(&[3, 4, 5, 6, 7, 9, 11]),
    }
}

#[test]
fn real_games_add_up() {
    let mut seen_trap = 0;
    for seed in 0..60 {
        let mut dice = Dice(seed);
        let seats = [0, 1, 2, 3];
        let layout = layout();
        let mut game = Game::new(&seats, 0, layout.clone());
        let mut log = Vec::new();
        for seat in seats {
            let first = dice.next(9) * 3;
            let cells = [0, 1, 2].map(|i| layout.placeable[first + i]);
            log.extend(game.place(seat, cells, dice.next(3) as u8).unwrap());
        }
        while game.phase() != Phase::Over {
            let seat = game.turn();
            log.extend(match game.phase() {
                Phase::Rolling => {
                    let roll = [dice.next(6) as u8 + 1, dice.next(6) as u8 + 1];
                    game.roll(seat, roll).unwrap()
                }
                _ => {
                    let moves = game.legal_moves();
                    game.play(seat, moves[dice.next(moves.len() as u64)])
                        .unwrap()
                }
            });
        }
        let view = game.view(None);
        let all: Vec<_> = seats.iter().map(|&s| count(s, log.iter())).collect();
        for (seat, c) in view.seats.iter().zip(&all) {
            let sum: i16 = seat.tokens.iter().map(|&t| i16::from(t)).sum();
            assert_eq!(c.progress(), sum, "seed {seed} seat {}", seat.seat);
        }
        let events = |f: fn(&Event) -> bool| log.iter().filter(|e| f(e)).count() as i32;
        let trapped = events(|e| matches!(e, Event::Trapped { .. }));
        seen_trap += trapped;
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
        assert_eq!(all[usize::from(game.view(None).ranking[0])].progress(), 112);
    }
    assert!(seen_trap > 20);
}

#[test]
fn one_landing_counts_once() {
    let moved = Event::Moved {
        seat: 0,
        token: 0,
        die: 0,
        from: 0,
        to: 4,
    };
    let fake = |owner| Event::Bluffed {
        seat: 0,
        token: 0,
        cell: 4,
        owner,
    };
    let real = |owner| Event::Trapped {
        seat: 0,
        token: 0,
        cell: 4,
        owner,
    };
    let gone = Event::MarkersRemoved { ids: vec![1] };

    // Two fakes on the cell: one bluff called.
    let log = [moved.clone(), fake(1), fake(2), gone.clone()];
    let c = count(0, log.iter());
    assert_eq!((c.fakes, c.times_trapped, c.progress()), (1, 0, 3));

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
            to: 3,
        },
        Event::Slid {
            seat: 0,
            token: 0,
            kind: SlideKind::Ladder,
            from: 1,
            to: 7,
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
