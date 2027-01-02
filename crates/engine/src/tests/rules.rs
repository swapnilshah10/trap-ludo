//! One focused test per rule of docs/RULES.md, in the order of that file.

use super::*;

// Board

#[test]
fn standard_layout_matches_the_rules() {
    let l = Layout::standard();
    assert_eq!(l.ladders, [(2, 9), (15, 22), (28, 35), (41, 48)]);
    assert_eq!(l.snakes, [(12, 5), (25, 18), (38, 31), (51, 44)]);
    assert_eq!(l.safe, [0, 8, 13, 21, 26, 34, 39, 47]);
    assert_eq!(
        l.placeable,
        [5, 7, 9, 11, 18, 20, 22, 24, 31, 33, 35, 37, 44, 46, 48, 50]
    );
    let starts = l.ladders.iter().chain(&l.snakes).map(|s| s.0);
    for forbidden in starts.chain(l.safe.iter().copied()) {
        assert!(!l.placeable.contains(&forbidden));
    }
}

#[test]
fn cell_of_follows_the_track() {
    for seat in 0..4 {
        assert_eq!(cell_of(seat, 0), Some(13 * seat));
        assert_eq!(cell_of(seat, 50), Some((13 * seat + 50) % 52));
        assert!(
            [YARD, 51, 55, HOME]
                .iter()
                .all(|&p| cell_of(seat, p).is_none())
        );
        let before_start = (13 * seat + 51) % 52;
        assert!((0..=50).all(|p| cell_of(seat, p) != Some(before_start)));
    }
}

#[test]
fn slides_stay_on_the_track_for_every_seat() {
    let l = Layout::standard();
    for seat in 0..4 {
        for p in 0..=50 {
            let direct = l.slide_from(cell_of(seat, p).unwrap());
            let slid = l.slide(seat, p);
            assert_eq!(direct.is_some(), slid.is_some());
            if let (Some((kind, cell)), Some((_, to))) = (direct, slid) {
                assert_eq!(cell_of(seat, to), Some(cell));
                assert_eq!(kind == SlideKind::Ladder, to > p);
                assert!(l.slide(seat, to).is_none(), "slides do not chain");
            }
        }
    }
}

// Setup

#[test]
fn seats_and_starting_position() {
    for (players, seats) in [(2, vec![0, 2]), (3, vec![0, 1, 2]), (4, vec![0, 1, 2, 3])] {
        let v = Game::new(seats_for(players), 0, Layout::standard()).view(None);
        assert_eq!(v.phase, Phase::Placing);
        assert_eq!(v.seats.iter().map(|s| s.seat).collect::<Vec<_>>(), seats);
        assert!(v.seats.iter().all(|s| s.tokens == [0, YARD] && !s.placed));
    }
}

#[test]
fn placing_in_any_order_then_the_first_seat_rolls() {
    let mut g = Game::new(&[0, 1, 2], 1, Layout::standard());
    assert_eq!(g.place(2, 5).unwrap(), [Event::Placed { seat: 2 }]);
    assert!(g.has_placed(2) && !g.has_placed(0) && !g.has_placed(3));
    assert_eq!(g.place(0, 5).unwrap(), [Event::Placed { seat: 0 }]);
    assert_eq!(g.phase(), Phase::Placing);
    assert_eq!(
        g.place(1, 9).unwrap(),
        [
            Event::Placed { seat: 1 },
            Event::PlacementDone,
            Event::Turn { seat: 1 }
        ]
    );
    assert_eq!((g.phase(), g.turn()), (Phase::Rolling, 1));
    // A cell may be shared.
    assert_eq!(g.traps_of(0), [(5, TrapKind::Home)]);
    assert_eq!(g.traps_of(2), [(5, TrapKind::Home)]);
    assert!(g.view(None).seats.iter().all(|s| s.armed));
}

#[test]
fn bad_placements_are_rejected() {
    let mut g = Game::new(&[0, 2], 0, Layout::standard());
    let before = g.clone();
    // Safe, snake head, ladder bottom, off the board, plain cell.
    for cell in [8, 12, 2, 52, 3] {
        assert_eq!(g.place(0, cell), Err(RuleError::BadTrap));
    }
    assert_eq!(g.place(1, 5), Err(RuleError::UnknownSeat));
    assert_eq!(g, before);
    g.place(0, 5).unwrap();
    assert_eq!(g.place(0, 7), Err(RuleError::AlreadyPlaced));
    assert_eq!(g.roll(0, 1), Err(RuleError::WrongPhase));
    g.place(2, 5).unwrap();
    assert_eq!(g.place(2, 5), Err(RuleError::WrongPhase));
}

#[test]
fn with_one_piece_everybody_hides_two_traps() {
    let options = Options {
        pieces: 1,
        ..Options::default()
    };
    let mut g = Game::with_options(&[0, 2], 0, Layout::standard(), options).unwrap();
    assert_eq!(g.view(None).traps_each, 2);
    assert_eq!(g.place(0, 9).unwrap(), [Event::Placed { seat: 0 }]);
    assert!(!g.has_placed(0) && !g.open_cells(0).contains(&9) && g.open_cells(2).contains(&9));
    // Not twice on one cell.
    assert_eq!(g.place(0, 9), Err(RuleError::BadTrap));
    g.place(0, 5).unwrap();
    assert!(g.has_placed(0));
    assert_eq!(g.place(0, 7), Err(RuleError::AlreadyPlaced));
    g.place(2, 48).unwrap();
    assert_eq!(g.phase(), Phase::Placing);
    g.place(2, 5).unwrap();
    assert_eq!(g.phase(), Phase::Rolling);
    assert_eq!(g.traps_of(0), [(5, TrapKind::Home), (9, TrapKind::Home)]);

    // The first one fires, and the other one stays.
    turn(&mut g, 5, mv(0));
    let left: Vec<_> = g.view(None).seats.iter().map(|s| s.traps).collect();
    assert_eq!(left, [2, 1]);
    assert!(g.view(None).seats.iter().all(|s| s.armed));
}

/// What the results say about a trap that never fired.
#[test]
fn unsprung_traps_are_shown_at_the_end_with_who_came_near() {
    let near = |start: Progress, die: u8, cell: Cell| {
        let mut g = game(2, 0);
        set_trap(&mut g, 2, cell, TrapKind::Home);
        set_tokens(&mut g, 0, [start, YARD]);
        turn(&mut g, die, mv(0));
        assert!(g.view(None).unsprung.is_empty(), "the game is not over");
        set_tokens(&mut g, 2, [HOME, 55]);
        g.phase = Phase::Rolling;
        g.turn = 2;
        turn(&mut g, 1, mv(1));
        let v = g.view(None);
        assert_eq!(v.phase, Phase::Over);
        assert_eq!((v.unsprung.len(), v.unsprung[0].owner), (1, 2));
        assert_eq!(v.unsprung[0].cell, cell);
        v.unsprung[0].near
    };
    let beside = Some(Near {
        seat: 0,
        beside: true,
    });
    let over = Some(Near {
        seat: 0,
        beside: false,
    });
    assert_eq!(near(3, 1, 5), beside);
    assert_eq!(near(3, 3, 5), beside);
    assert_eq!(near(3, 5, 5), over);
    assert_eq!(near(3, 1, 9), None);
    // Out of the yard, next to nothing.
    assert_eq!(near(YARD, 6, 5), None);
    // The snake at 12 carries the token over 7, which is no jump. Cell 11 was.
    assert_eq!(near(10, 2, 7), None);
    assert_eq!(near(10, 2, 11), over);
    // Into the home column, one step after the last trap cell.
    assert_eq!(near(49, 2, 50), beside);
}

#[test]
fn a_jump_does_not_replace_a_stop_right_beside() {
    let mut g = game(2, 0);
    set_trap(&mut g, 2, 7, TrapKind::Home);
    set_tokens(&mut g, 0, [5, 4]);
    turn(&mut g, 1, mv(0));
    g.phase = Phase::Rolling;
    g.turn = 0;
    turn(&mut g, 6, mv(1));
    assert!(g.traps[0].near.is_some_and(|n| n.beside));
}

#[test]
fn no_view_tells_where_a_trap_is() {
    let run = |cell| {
        let mut g = Game::new(&[0, 2], 0, Layout::standard());
        let mut seen = vec![g.place(0, cell).unwrap()];
        let early = (g.view(None), g.view(Some(0)), g.view(Some(2)));
        seen.push(g.place(2, 9).unwrap());
        (seen, early, g.view(None), g.view(Some(0)), g.view(Some(2)))
    };
    let base = run(5);
    for cell in Layout::standard().placeable {
        assert_eq!(run(cell), base);
    }
}

#[test]
fn pieces_must_be_one_to_four() {
    for pieces in 0..=6 {
        let options = Options {
            pieces,
            ..Options::default()
        };
        let game = Game::with_options(&[0, 2], 0, Layout::standard(), options);
        let Ok(game) = game else {
            assert!(!(1..=4).contains(&pieces));
            continue;
        };
        let mut start = vec![YARD; usize::from(pieces)];
        start[0] = 0;
        assert!(game.view(None).seats.iter().all(|s| s.tokens == start));
    }
}

#[test]
fn the_last_of_any_number_of_pieces_wins() {
    for pieces in 1..=4 {
        let options = Options {
            pieces,
            ..Options::default()
        };
        let mut g = game_with(2, 0, options);
        let mut t = vec![HOME; usize::from(pieces)];
        t[0] = 55;
        g.players[0].tokens = t;
        let events = turn(&mut g, 1, mv(0));
        assert!(matches!(events.last(), Some(Event::Won { seat: 0, .. })));
    }
}

// Turn

#[test]
fn one_die_moves_one_token_and_the_turn_passes() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, 20]);
    assert_eq!(g.roll(0, 2).unwrap(), [Event::Rolled { seat: 0, die: 2 }]);
    assert_eq!(g.legal_moves(), [mv(0), mv(1)]);
    assert_eq!(g.view(None).die, Some(2));
    assert_eq!(
        g.play(0, mv(0)).unwrap(),
        [
            Event::Moved {
                seat: 0,
                token: 0,
                from: 3,
                to: 5
            },
            Event::Turn { seat: 2 }
        ]
    );
    assert_eq!(tokens(&g, 0), [5, 20]);
    assert_eq!((g.phase(), g.turn()), (Phase::Rolling, 2));
    let v = g.view(None);
    assert_eq!((v.die, v.rolls_used, v.legal.len()), (None, 0, 0));
}

#[test]
fn turn_order_goes_round_the_seats() {
    let mut g = game(3, 1);
    let mut order = vec![];
    for _ in 0..4 {
        order.push(g.turn());
        g.roll(g.turn(), 2).unwrap();
    }
    assert_eq!(order, [1, 2, 0, 1]);
}

#[test]
fn leaving_the_yard_needs_a_one_or_a_six() {
    for pips in 1..=6 {
        let mut g = game(2, 0);
        set_tokens(&mut g, 0, [HOME, YARD]);
        g.roll(0, pips).unwrap();
        if pips == 1 || pips == 6 {
            g.play(0, mv(1)).unwrap();
            assert_eq!(tokens(&g, 0), [HOME, 0]);
        } else {
            assert_eq!(g.turn(), 2);
        }
    }
}

#[test]
fn home_needs_an_exact_count() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [53, 55]);
    g.roll(0, 3).unwrap();
    assert_eq!(g.legal_moves(), [mv(0)]);
    assert_eq!(g.play(0, mv(1)), Err(RuleError::IllegalMove));
    g.play(0, mv(0)).unwrap();
    assert_eq!(tokens(&g, 0), [HOME, 55]);
}

#[test]
fn no_legal_move_passes_the_turn() {
    let mut g = game(2, 0);
    assert_eq!(
        g.roll(0, 2).unwrap(),
        [
            Event::Rolled { seat: 0, die: 2 },
            Event::NoMove { seat: 0 },
            Event::Turn { seat: 2 }
        ]
    );
}

#[test]
fn no_legal_move_on_a_bonus_roll_also_passes_the_turn() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [50, YARD]);
    let events = turn(&mut g, 6, mv(0));
    assert_eq!(events[1], Event::ReachedHome { seat: 0, token: 0 });
    let events = g.roll(0, 2).unwrap();
    assert_eq!(
        events[1..],
        [Event::NoMove { seat: 0 }, Event::Turn { seat: 2 }]
    );
    assert_eq!(g.view(None).rolls_used, 0);
}

#[test]
fn wrong_calls_are_rejected_and_change_nothing() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    let before = g.clone();
    assert_eq!(g.roll(1, 1), Err(RuleError::UnknownSeat));
    assert_eq!(g.roll(2, 1), Err(RuleError::NotYourTurn));
    assert_eq!(g.roll(0, 0), Err(RuleError::BadDice));
    assert_eq!(g.roll(0, 7), Err(RuleError::BadDice));
    assert_eq!(g.play(0, mv(0)), Err(RuleError::WrongPhase));
    assert_eq!(g, before);
    g.roll(0, 2).unwrap();
    let before = g.clone();
    assert_eq!(g.roll(0, 2), Err(RuleError::WrongPhase));
    assert_eq!(g.play(2, mv(0)), Err(RuleError::NotYourTurn));
    for bad in [mv(1), mv(2), mv(255)] {
        assert_eq!(g.play(0, bad), Err(RuleError::IllegalMove));
    }
    assert_eq!(g, before);
}

// Landing

#[test]
fn ladder_carries_the_token_up() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [0, YARD]);
    let events = turn(&mut g, 2, mv(0));
    assert_eq!(
        events[..2],
        [
            Event::Moved {
                seat: 0,
                token: 0,
                from: 0,
                to: 2
            },
            Event::Slid {
                seat: 0,
                token: 0,
                kind: SlideKind::Ladder,
                from: 2,
                to: 9
            }
        ]
    );
    assert_eq!(tokens(&g, 0), [9, YARD]);
}

#[test]
fn snake_carries_the_token_down() {
    // Seat 2 stands on cell 47 and lands on the head at cell 51.
    let mut g = game(2, 2);
    set_tokens(&mut g, 2, [21, YARD]);
    let events = turn(&mut g, 4, mv(0));
    assert_eq!(
        events[1],
        Event::Slid {
            seat: 2,
            token: 0,
            kind: SlideKind::Snake,
            from: 25,
            to: 18
        }
    );
    assert_eq!(cell_of(2, tokens(&g, 2)[0]), Some(44));
}

#[test]
fn traps_and_captures_apply_after_the_slide() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [0, YARD]);
    set_tokens(&mut g, 1, [48, YARD]); // Cell 9, the ladder top.
    set_trap(&mut g, 2, 11, TrapKind::Home);
    let events = turn(&mut g, 2, mv(0));
    assert_eq!(
        events[1..],
        [
            Event::Slid {
                seat: 0,
                token: 0,
                kind: SlideKind::Ladder,
                from: 2,
                to: 9
            },
            Event::Captured {
                by: 0,
                seat: 1,
                token: 0,
                cell: 9
            },
            Event::Bonus {
                seat: 0,
                reason: BonusReason::Capture
            }
        ]
    );
}

#[test]
fn a_snake_can_carry_a_token_onto_a_trap() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [8, YARD]);
    set_tokens(&mut g, 1, [44, YARD]); // Cell 5, the snake tail.
    set_trap(&mut g, 2, 5, TrapKind::Home);
    let events = turn(&mut g, 4, mv(0));
    assert_eq!(
        events[1..],
        [
            Event::Slid {
                seat: 0,
                token: 0,
                kind: SlideKind::Snake,
                from: 12,
                to: 5
            },
            Event::Trapped {
                seat: 0,
                token: 0,
                cell: 5,
                owner: 2,
                kind: TrapKind::Home
            },
            Event::Bonus {
                seat: 0,
                reason: BonusReason::Trapped
            }
        ]
    );
    assert_eq!(tokens(&g, 0), [YARD, YARD]);
    assert_eq!(tokens(&g, 1), [44, YARD]);
}

#[test]
fn a_token_takes_one_slide_per_move() {
    // The standard board has no such pair, so this ladder is made to end on
    // the snake head.
    let mut g = game(2, 0);
    g.layout.ladders[0] = (2, 12);
    set_tokens(&mut g, 0, [0, YARD]);
    let events = turn(&mut g, 2, mv(0));
    assert_eq!(
        events[1..],
        [
            Event::Slid {
                seat: 0,
                token: 0,
                kind: SlideKind::Ladder,
                from: 2,
                to: 12
            },
            Event::Turn { seat: 2 }
        ]
    );
    assert_eq!(tokens(&g, 0), [12, YARD]);
}

#[test]
fn a_trap_sends_the_token_to_the_yard_without_a_capture() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_tokens(&mut g, 1, [44, YARD]); // Cell 5.
    set_trap(&mut g, 1, 5, TrapKind::Home);
    set_trap(&mut g, 2, 7, TrapKind::Home);
    let events = turn(&mut g, 2, mv(0));
    assert_eq!(
        events[1..],
        [
            Event::Trapped {
                seat: 0,
                token: 0,
                cell: 5,
                owner: 1,
                kind: TrapKind::Home
            },
            Event::Bonus {
                seat: 0,
                reason: BonusReason::Trapped
            }
        ]
    );
    assert_eq!(tokens(&g, 0), [YARD, YARD]);
    assert_eq!(tokens(&g, 1), [44, YARD]);
    // The sprung trap is used up, the other one stays.
    let armed: Vec<_> = g.view(None).seats.iter().map(|s| s.armed).collect();
    assert_eq!(armed, [false, false, true]);
}

#[test]
fn two_traps_on_one_cell_are_both_used_up() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_trap(&mut g, 1, 5, TrapKind::Home);
    set_trap(&mut g, 2, 5, TrapKind::Home);
    let events = turn(&mut g, 2, mv(0));
    let trapped = |owner| Event::Trapped {
        seat: 0,
        token: 0,
        cell: 5,
        owner,
        kind: TrapKind::Home,
    };
    assert_eq!(events[1..3], [trapped(1), trapped(2)]);
    assert!(g.traps.is_empty());
}

#[test]
fn own_trap_and_passing_over_a_trap_do_nothing() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [5, YARD]);
    set_trap(&mut g, 0, 9, TrapKind::Home);
    set_trap(&mut g, 2, 7, TrapKind::Home);
    let events = turn(&mut g, 4, mv(0));
    assert_eq!(events.len(), 2);
    assert_eq!(events[1], Event::Turn { seat: 2 });
    assert_eq!(tokens(&g, 0), [9, YARD]);
    assert_eq!(g.traps.len(), 2);
}

#[test]
fn capture_takes_every_opponent_token_but_not_your_own() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, 5]);
    set_tokens(&mut g, 2, [31, 31]); // Both on cell 5.
    let events = turn(&mut g, 2, mv(0));
    assert_eq!(
        events[1..],
        [
            Event::Captured {
                by: 0,
                seat: 2,
                token: 0,
                cell: 5
            },
            Event::Captured {
                by: 0,
                seat: 2,
                token: 1,
                cell: 5
            },
            Event::Bonus {
                seat: 0,
                reason: BonusReason::Capture
            }
        ]
    );
    assert_eq!(tokens(&g, 0), [5, 5]);
    assert_eq!(tokens(&g, 2), [YARD, YARD]);
}

#[test]
fn no_capture_on_safe_cells() {
    // Star at cell 8.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [5, YARD]);
    set_tokens(&mut g, 2, [34, YARD]);
    assert_eq!(turn(&mut g, 3, mv(0))[1..], [Event::Turn { seat: 2 }]);
    assert_eq!(tokens(&g, 2), [34, YARD]);
    // Leaving the yard on to an occupied start cell.
    let mut g = game(2, 0);
    set_tokens(&mut g, 2, [26, YARD]);
    assert_eq!(turn(&mut g, 1, mv(0))[1..], [Event::Turn { seat: 2 }]);
    assert_eq!(tokens(&g, 2), [26, YARD]);
}

#[test]
fn tokens_in_the_home_column_are_never_captured() {
    // Seat 0 at 51 is in its home column. Cell 51 belongs to the track.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [50, 30]);
    set_tokens(&mut g, 2, [25, YARD]);
    assert_eq!(turn(&mut g, 1, mv(0))[1..], [Event::Turn { seat: 2 }]);
    assert_eq!(tokens(&g, 2), [25, YARD]);
}

// Bonus roll

#[test]
fn moving_with_a_six_gives_a_bonus() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, 20]);
    let events = turn(&mut g, 6, mv(1));
    assert_eq!(
        events[1..],
        [Event::Bonus {
            seat: 0,
            reason: BonusReason::Six
        }]
    );
    assert_eq!((g.phase(), g.turn()), (Phase::Rolling, 0));
    assert_eq!(g.view(None).rolls_used, 1);
    let events = turn(&mut g, 2, mv(0));
    assert_eq!(events[1..], [Event::Turn { seat: 2 }]);
}

#[test]
fn leaving_the_yard_with_a_six_gives_a_bonus() {
    let mut g = game(2, 0);
    let events = turn(&mut g, 6, mv(0));
    assert_eq!(
        events[1..],
        [Event::Bonus {
            seat: 0,
            reason: BonusReason::Six
        }]
    );
}

#[test]
fn reasons_do_not_stack() {
    let bonus = |events: &[Event]| {
        let found: Vec<_> = events
            .iter()
            .filter_map(|e| match e {
                Event::Bonus { reason, .. } => Some(*reason),
                _ => None,
            })
            .collect();
        assert_eq!(found.len(), 1);
        found[0]
    };
    // Six and home.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [50, 3]);
    assert_eq!(bonus(&turn(&mut g, 6, mv(0))), BonusReason::Home);
    // Six and capture.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_tokens(&mut g, 2, [35, YARD]); // Cell 9.
    assert_eq!(bonus(&turn(&mut g, 6, mv(0))), BonusReason::Capture);
    // Six and trapped.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_trap(&mut g, 2, 9, TrapKind::Home);
    assert_eq!(bonus(&turn(&mut g, 6, mv(0))), BonusReason::Trapped);
}

#[test]
fn a_turn_never_has_more_than_three_rolls() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [33, YARD]); // 33, 39, 45, 51: no slide on the way.
    for used in 1..=2 {
        let events = turn(&mut g, 6, mv(0));
        assert_eq!(
            events[1..],
            [Event::Bonus {
                seat: 0,
                reason: BonusReason::Six
            }]
        );
        assert_eq!(g.view(None).rolls_used, used);
    }
    g.roll(0, 6).unwrap();
    assert_eq!(g.view(None).rolls_used, 3);
    let events = g.play(0, mv(0)).unwrap();
    assert_eq!(events[1..], [Event::Turn { seat: 2 }]);
    assert_eq!(g.view(None).rolls_used, 0);
}

// End

#[test]
fn two_players_end_with_the_first_win() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [HOME, 50]);
    set_tokens(&mut g, 2, [20, 20]);
    let events = turn(&mut g, 6, mv(1));
    assert_eq!(
        events[1..],
        [
            Event::ReachedHome { seat: 0, token: 1 },
            Event::Won {
                seat: 0,
                seats: vec![0]
            }
        ]
    );
    let v = g.view(None);
    assert_eq!(v.phase, Phase::Over);
    assert_eq!(v.ranking, [0, 2]);
    assert_eq!((v.die, v.legal.len(), v.turn), (None, 0, 0));
    assert_eq!(g.roll(0, 1), Err(RuleError::WrongPhase));
    assert_eq!(g.play(0, mv(0)), Err(RuleError::WrongPhase));
}

#[test]
fn four_players_play_on_for_every_place() {
    let mut g = game(4, 0);
    set_tokens(&mut g, 0, [HOME, 50]);
    set_tokens(&mut g, 1, [5, YARD]);
    set_tokens(&mut g, 2, [HOME, 55]);
    set_tokens(&mut g, 3, [HOME, 54]);
    // A six and a token home, but no bonus roll: nothing is left to move.
    let events = turn(&mut g, 6, mv(1));
    assert_eq!(
        events[1..],
        [
            Event::ReachedHome { seat: 0, token: 1 },
            Event::Finished { seat: 0, place: 1 },
            Event::Turn { seat: 1 },
        ]
    );
    let v = g.view(None);
    assert_eq!((v.phase, v.ranking), (Phase::Rolling, vec![0]));
    assert!(v.winners.is_empty());
    assert!(g.has_finished(0) && !g.has_finished(2));
    // Seat 1 has the least progress of the others.
    assert_eq!(g.standings(), [0, 2, 3, 1]);

    g.roll(1, 2).unwrap();
    g.play(1, mv(0)).unwrap();
    let events = turn(&mut g, 1, mv(1));
    assert_eq!(events[2], Event::Finished { seat: 2, place: 2 });
    // Seat 3 cannot use a six, and the finished seat 0 is skipped.
    let events = g.roll(3, 6).unwrap();
    assert_eq!(events.last(), Some(&Event::Turn { seat: 1 }));
    g.roll(1, 2).unwrap();
    g.play(1, mv(0)).unwrap();
    let events = turn(&mut g, 2, mv(1));
    let won = Event::Won {
        seat: 0,
        seats: vec![0],
    };
    assert_eq!(events[2..], [won]);
    let v = g.view(None);
    assert_eq!((v.phase, v.ranking), (Phase::Over, vec![0, 2, 3, 1]));
    assert_eq!(v.winners, [0]);
}

#[test]
fn the_trap_of_a_finished_player_still_fires() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [HOME, 55]);
    set_tokens(&mut g, 1, [3, YARD]);
    set_trap(&mut g, 0, 18, TrapKind::Steal);
    turn(&mut g, 1, mv(1));
    let events = turn(&mut g, 2, mv(0));
    // There is nobody to play the stolen turn, so the token goes to its yard.
    assert!(matches!(
        events[1],
        Event::Trapped {
            owner: 0,
            kind: TrapKind::Home,
            ..
        }
    ));
    assert_eq!(tokens(&g, 1), [YARD, YARD]);
    assert_eq!(g.turn(), 1);
}

#[test]
fn equal_progress_ranks_in_seat_order() {
    let mut g = game(3, 2);
    set_tokens(&mut g, 2, [HOME, 55]);
    set_tokens(&mut g, 0, [10, 5]);
    set_tokens(&mut g, 1, [15, 0]);
    turn(&mut g, 1, mv(1));
    assert_eq!(g.standings(), [2, 0, 1]);
}
