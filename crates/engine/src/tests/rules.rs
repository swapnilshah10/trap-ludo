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
    assert_eq!(
        g.place(2, [5, 7, 9], 0).unwrap(),
        [Event::Placed { seat: 2 }]
    );
    assert!(g.has_placed(2) && !g.has_placed(0) && !g.has_placed(3));
    assert_eq!(
        g.place(0, [5, 7, 9], 1).unwrap(),
        [Event::Placed { seat: 0 }]
    );
    assert_eq!(g.phase(), Phase::Placing);
    assert_eq!(
        g.place(1, [9, 5, 11], 2).unwrap(),
        [
            Event::Placed { seat: 1 },
            Event::PlacementDone,
            Event::Turn { seat: 1 }
        ]
    );
    assert_eq!((g.phase(), g.turn()), (Phase::Rolling, 1));
    // Shared cells are allowed, so all nine markers are on the board.
    assert_eq!(g.view(None).markers.len(), 9);
}

#[test]
fn bad_placements_are_rejected() {
    let mut g = Game::new(&[0, 2], 0, Layout::standard());
    let before = g.clone();
    // Repeated, safe, snake head, ladder bottom, off the board, plain cell.
    for cells in [
        [5, 5, 7],
        [7, 5, 7],
        [5, 7, 8],
        [5, 7, 12],
        [5, 7, 2],
        [5, 7, 52],
        [5, 7, 3],
    ] {
        assert_eq!(g.place(0, cells, 0), Err(RuleError::BadMarkers));
    }
    assert_eq!(g.place(0, [5, 7, 9], 3), Err(RuleError::BadMarkers));
    assert_eq!(g.place(1, [5, 7, 9], 0), Err(RuleError::UnknownSeat));
    assert_eq!(g, before);
    g.place(0, [5, 7, 9], 0).unwrap();
    assert_eq!(g.place(0, [5, 7, 9], 0), Err(RuleError::AlreadyPlaced));
    assert_eq!(g.roll(0, [1, 2]), Err(RuleError::WrongPhase));
    g.place(2, [5, 7, 9], 0).unwrap();
    assert_eq!(g.place(2, [5, 7, 9], 0), Err(RuleError::WrongPhase));
}

#[test]
fn only_the_owner_knows_the_real_marker() {
    let mut g = Game::new(&[0, 2], 0, Layout::standard());
    g.place(0, [11, 5, 7], 0).unwrap();
    assert!(g.view(None).markers.is_empty());
    assert!(g.view(Some(2)).markers.is_empty());
    let own = g.view(Some(0)).markers;
    assert_eq!(own.iter().map(|m| m.cell).collect::<Vec<_>>(), [5, 7, 11]);
    assert_eq!(
        own.iter().map(|m| m.real).collect::<Vec<_>>(),
        [Some(false), Some(false), Some(true)]
    );
    g.place(2, [9, 7, 5], 1).unwrap();
    assert!(g.view(None).markers.iter().all(|m| m.real.is_none()));
    for (viewer, other) in [(0, 2), (2, 0)] {
        for m in g.view(Some(viewer)).markers {
            assert_eq!(m.real.is_some(), m.owner == viewer);
            assert!(m.owner == viewer || m.owner == other);
        }
    }
    // Ids do not change when the markers become public.
    assert_eq!(g.view(Some(0)).markers[..3], own);
}

#[test]
fn others_see_the_same_thing_whichever_marker_is_real() {
    let run = |cells, real| {
        let mut g = Game::new(&[0, 2], 0, Layout::standard());
        let mut seen = vec![g.place(0, cells, real).unwrap()];
        let early = (g.view(None), g.view(Some(2)));
        seen.push(g.place(2, [5, 7, 9], 0).unwrap());
        (seen, early, g.view(None), g.view(Some(2)))
    };
    let base = run([5, 7, 11], 0);
    for cells in [[5, 7, 11], [11, 7, 5], [7, 11, 5]] {
        for real in 0..3 {
            assert_eq!(run(cells, real), base);
        }
    }
}

// Turn

#[test]
fn one_die_moves_one_token_and_the_turn_passes() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, 20]);
    assert_eq!(
        g.roll(0, [2, 3]).unwrap(),
        [Event::Rolled {
            seat: 0,
            dice: [2, 3]
        }]
    );
    assert_eq!(g.legal_moves(), [mv(0, 0), mv(0, 1), mv(1, 0), mv(1, 1)]);
    assert_eq!(g.view(None).dice, Some([2, 3]));
    assert_eq!(
        g.play(0, mv(0, 0)).unwrap(),
        [
            Event::Moved {
                seat: 0,
                token: 0,
                die: 0,
                from: 3,
                to: 5
            },
            Event::Turn { seat: 2 }
        ]
    );
    assert_eq!(tokens(&g, 0), [5, 20]);
    assert_eq!((g.phase(), g.turn()), (Phase::Rolling, 2));
    let v = g.view(None);
    assert_eq!((v.dice, v.rolls_used, v.legal.len()), (None, 0, 0));
}

#[test]
fn turn_order_goes_round_the_seats() {
    let mut g = game(3, 1);
    let mut order = vec![];
    for _ in 0..4 {
        order.push(g.turn());
        g.roll(g.turn(), [2, 3]).unwrap();
    }
    assert_eq!(order, [1, 2, 0, 1]);
}

#[test]
fn equal_dice_list_only_die_zero() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, 20]);
    g.roll(0, [2, 2]).unwrap();
    assert_eq!(g.legal_moves(), [mv(0, 0), mv(1, 0)]);
    assert_eq!(g.play(0, mv(0, 1)), Err(RuleError::IllegalMove));
}

#[test]
fn leaving_the_yard_needs_a_one_or_a_six() {
    for pips in 1..=6 {
        let mut g = game(2, 0);
        set_tokens(&mut g, 0, [HOME, YARD]);
        g.roll(0, [pips, pips]).unwrap();
        if pips == 1 || pips == 6 {
            g.play(0, mv(1, 0)).unwrap();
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
    g.roll(0, [3, 4]).unwrap();
    assert_eq!(g.legal_moves(), [mv(0, 0)]);
    assert_eq!(g.play(0, mv(0, 1)), Err(RuleError::IllegalMove));
    g.play(0, mv(0, 0)).unwrap();
    assert_eq!(tokens(&g, 0), [HOME, 55]);
}

#[test]
fn no_legal_move_passes_the_turn() {
    let mut g = game(2, 0);
    assert_eq!(
        g.roll(0, [2, 5]).unwrap(),
        [
            Event::Rolled {
                seat: 0,
                dice: [2, 5]
            },
            Event::NoMove { seat: 0 },
            Event::Turn { seat: 2 }
        ]
    );
}

#[test]
fn no_legal_move_on_a_bonus_roll_also_passes_the_turn() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [50, YARD]);
    let events = turn(&mut g, [6, 6], mv(0, 0));
    assert_eq!(events[1], Event::ReachedHome { seat: 0, token: 0 });
    let events = g.roll(0, [2, 3]).unwrap();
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
    assert_eq!(g.roll(1, [1, 2]), Err(RuleError::UnknownSeat));
    assert_eq!(g.roll(2, [1, 2]), Err(RuleError::NotYourTurn));
    assert_eq!(g.roll(0, [0, 2]), Err(RuleError::BadDice));
    assert_eq!(g.roll(0, [1, 7]), Err(RuleError::BadDice));
    assert_eq!(g.play(0, mv(0, 0)), Err(RuleError::WrongPhase));
    assert_eq!(g, before);
    g.roll(0, [2, 3]).unwrap();
    let before = g.clone();
    assert_eq!(g.roll(0, [2, 3]), Err(RuleError::WrongPhase));
    assert_eq!(g.play(2, mv(0, 0)), Err(RuleError::NotYourTurn));
    for bad in [mv(1, 0), mv(2, 0), mv(0, 2), mv(255, 255)] {
        assert_eq!(g.play(0, bad), Err(RuleError::IllegalMove));
    }
    assert_eq!(g, before);
}

// Landing

#[test]
fn ladder_carries_the_token_up() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [0, YARD]);
    let events = turn(&mut g, [2, 3], mv(0, 0));
    assert_eq!(
        events[..2],
        [
            Event::Moved {
                seat: 0,
                token: 0,
                die: 0,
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
    let events = turn(&mut g, [4, 3], mv(0, 0));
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
fn markers_and_captures_apply_after_the_slide() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [0, YARD]);
    set_tokens(&mut g, 1, [48, YARD]); // Cell 9, the ladder top.
    set_markers(&mut g, 2, &[(9, false)]);
    let events = turn(&mut g, [2, 3], mv(0, 0));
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
            Event::Bluffed {
                seat: 0,
                token: 0,
                cell: 9,
                owner: 2
            },
            Event::MarkersRemoved { ids: vec![6] },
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
fn a_snake_can_carry_a_token_onto_a_real_trap() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [8, YARD]);
    set_tokens(&mut g, 1, [44, YARD]); // Cell 5, the snake tail.
    set_markers(&mut g, 2, &[(5, true), (7, false)]);
    let events = turn(&mut g, [4, 3], mv(0, 0));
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
            Event::MarkersRemoved { ids: vec![6, 7] },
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
    let events = turn(&mut g, [2, 3], mv(0, 0));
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
fn real_trap_sends_the_token_to_the_yard_without_a_capture() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_tokens(&mut g, 1, [44, YARD]); // Cell 5.
    set_markers(&mut g, 1, &[(5, true), (9, false), (11, false)]);
    set_markers(&mut g, 2, &[(5, false), (7, true), (9, false)]);
    let events = turn(&mut g, [2, 3], mv(0, 0));
    assert_eq!(
        events[1..],
        [
            Event::Bluffed {
                seat: 0,
                token: 0,
                cell: 5,
                owner: 2
            },
            Event::Trapped {
                seat: 0,
                token: 0,
                cell: 5,
                owner: 1,
                kind: TrapKind::Home
            },
            Event::MarkersRemoved {
                ids: vec![3, 4, 5, 6]
            },
            Event::Bonus {
                seat: 0,
                reason: BonusReason::Trapped
            }
        ]
    );
    assert_eq!(tokens(&g, 0), [YARD, YARD]);
    assert_eq!(tokens(&g, 1), [44, YARD]);
    let left: Vec<_> = g
        .view(None)
        .markers
        .iter()
        .map(|m| (m.owner, m.cell))
        .collect();
    assert_eq!(left, [(2, 7), (2, 9)]);
}

#[test]
fn two_real_traps_on_one_cell_clear_both_owners() {
    let mut g = game(3, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_markers(&mut g, 1, &[(5, true), (9, false), (11, false)]);
    set_markers(&mut g, 2, &[(5, true), (7, false), (9, false)]);
    let events = turn(&mut g, [2, 3], mv(0, 0));
    assert_eq!(
        events[1],
        Event::Trapped {
            seat: 0,
            token: 0,
            cell: 5,
            owner: 1,
            kind: TrapKind::Home
        }
    );
    assert_eq!(
        events[2],
        Event::Trapped {
            seat: 0,
            token: 0,
            cell: 5,
            owner: 2,
            kind: TrapKind::Home
        }
    );
    assert_eq!(
        events[3],
        Event::MarkersRemoved {
            ids: vec![3, 4, 5, 6, 7, 8]
        }
    );
    assert!(g.markers.is_empty());
}

#[test]
fn fake_is_removed_and_the_token_stays() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_markers(&mut g, 2, &[(5, false), (7, true), (9, false)]);
    let events = turn(&mut g, [2, 3], mv(0, 0));
    assert_eq!(
        events[1..],
        [
            Event::Bluffed {
                seat: 0,
                token: 0,
                cell: 5,
                owner: 2
            },
            Event::MarkersRemoved { ids: vec![6] },
            Event::Turn { seat: 2 }
        ]
    );
    assert_eq!(tokens(&g, 0), [5, YARD]);
    assert_eq!(g.markers.len(), 2);
}

#[test]
fn own_markers_and_passing_over_a_trap_do_nothing() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [5, YARD]);
    set_markers(&mut g, 0, &[(9, true)]);
    set_markers(&mut g, 2, &[(7, true)]);
    let events = turn(&mut g, [4, 3], mv(0, 0));
    assert_eq!(events[1..], [Event::Turn { seat: 2 }]);
    assert_eq!(tokens(&g, 0), [9, YARD]);
    assert_eq!(g.markers.len(), 2);
}

#[test]
fn capture_takes_every_opponent_token_but_not_your_own() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, 5]);
    set_tokens(&mut g, 2, [31, 31]); // Both on cell 5.
    let events = turn(&mut g, [2, 3], mv(0, 0));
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
    assert_eq!(
        turn(&mut g, [3, 2], mv(0, 0))[1..],
        [Event::Turn { seat: 2 }]
    );
    assert_eq!(tokens(&g, 2), [34, YARD]);
    // Leaving the yard on to an occupied start cell.
    let mut g = game(2, 0);
    set_tokens(&mut g, 2, [26, YARD]);
    assert_eq!(
        turn(&mut g, [1, 2], mv(0, 0))[1..],
        [Event::Turn { seat: 2 }]
    );
    assert_eq!(tokens(&g, 2), [26, YARD]);
}

#[test]
fn tokens_in_the_home_column_are_never_captured() {
    // Seat 0 at 51 is in its home column. Cell 51 belongs to the track.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [50, 30]);
    set_tokens(&mut g, 2, [25, YARD]);
    assert_eq!(
        turn(&mut g, [1, 2], mv(0, 0))[1..],
        [Event::Turn { seat: 2 }]
    );
    assert_eq!(tokens(&g, 2), [25, YARD]);
}

// Bonus roll

#[test]
fn moving_with_a_six_gives_a_bonus_and_discarding_it_does_not() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, 20]);
    let events = turn(&mut g, [2, 6], mv(1, 1));
    assert_eq!(
        events[1..],
        [Event::Bonus {
            seat: 0,
            reason: BonusReason::Six
        }]
    );
    assert_eq!((g.phase(), g.turn()), (Phase::Rolling, 0));
    assert_eq!(g.view(None).rolls_used, 1);
    let events = turn(&mut g, [2, 6], mv(0, 0));
    assert_eq!(events[1..], [Event::Turn { seat: 2 }]);
}

#[test]
fn leaving_the_yard_with_a_six_gives_a_bonus() {
    let mut g = game(2, 0);
    let events = turn(&mut g, [6, 1], mv(0, 0));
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
    assert_eq!(bonus(&turn(&mut g, [6, 1], mv(0, 0))), BonusReason::Home);
    // Six and capture.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_tokens(&mut g, 2, [35, YARD]); // Cell 9.
    assert_eq!(bonus(&turn(&mut g, [6, 1], mv(0, 0))), BonusReason::Capture);
    // Six and trapped.
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [3, YARD]);
    set_markers(&mut g, 2, &[(9, true)]);
    assert_eq!(bonus(&turn(&mut g, [6, 1], mv(0, 0))), BonusReason::Trapped);
}

#[test]
fn a_turn_never_has_more_than_three_rolls() {
    let mut g = game(2, 0);
    set_tokens(&mut g, 0, [33, YARD]); // 33, 39, 45, 51: no slide on the way.
    for used in 1..=2 {
        let events = turn(&mut g, [6, 6], mv(0, 0));
        assert_eq!(
            events[1..],
            [Event::Bonus {
                seat: 0,
                reason: BonusReason::Six
            }]
        );
        assert_eq!(g.view(None).rolls_used, used);
    }
    g.roll(0, [6, 6]).unwrap();
    assert_eq!(g.view(None).rolls_used, 3);
    let events = g.play(0, mv(0, 0)).unwrap();
    assert_eq!(events[1..], [Event::Turn { seat: 2 }]);
    assert_eq!(g.view(None).rolls_used, 0);
}

// End

#[test]
fn both_tokens_home_wins_and_ranks_by_progress() {
    let mut g = game(4, 0);
    set_tokens(&mut g, 0, [HOME, 50]);
    set_tokens(&mut g, 1, [5, YARD]);
    set_tokens(&mut g, 2, [20, 20]);
    set_tokens(&mut g, 3, [30, YARD]);
    let events = turn(&mut g, [6, 2], mv(1, 0));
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
    assert_eq!(v.ranking, [0, 2, 3, 1]);
    assert_eq!((v.dice, v.legal.len(), v.turn), (None, 0, 0));
    assert_eq!(g.roll(0, [1, 1]), Err(RuleError::WrongPhase));
    assert_eq!(g.play(0, mv(0, 0)), Err(RuleError::WrongPhase));
}

#[test]
fn equal_progress_ranks_in_seat_order() {
    let mut g = game(3, 2);
    set_tokens(&mut g, 2, [HOME, 55]);
    set_tokens(&mut g, 0, [10, 5]);
    set_tokens(&mut g, 1, [15, 0]);
    turn(&mut g, [1, 2], mv(1, 0));
    assert_eq!(g.view(None).ranking, [2, 0, 1]);
}
