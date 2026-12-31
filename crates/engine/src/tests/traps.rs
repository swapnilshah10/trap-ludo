//! Mixed traps: every kind, and what happens when kinds meet.

use super::*;
use TrapKind::{Freeze, Home, Steal, Swap};

fn trapped(owner: Seat, kind: TrapKind) -> Event {
    Event::Trapped {
        seat: 0,
        token: 0,
        cell: 9,
        owner,
        kind,
    }
}

/// Seat 0 moves from progress 3 on to a trap of `kind` on cell 9 with a six,
/// which would give a bonus roll anywhere else.
fn step_on(g: &mut Game, owner: Seat, kind: TrapKind) -> Vec<Event> {
    set_tokens(g, 0, [3, YARD]);
    set_trap(g, owner, 9, kind);
    turn(g, [6, 2], mv(0, 0))
}

#[test]
fn a_kind_can_be_chosen_only_with_mixed_traps() {
    let mut classic = Game::new(&[0, 2], 0, Layout::standard());
    for kind in [Freeze, Swap, Steal] {
        let result = classic.place_trap(0, [5, 7, 9], 0, kind);
        assert_eq!(result, Err(RuleError::BadMarkers));
    }
    classic.place_trap(0, [5, 7, 9], 0, Home).unwrap();

    let mut g = Game::with_options(&[0, 2], 0, Layout::standard(), MIXED).unwrap();
    g.place_trap(0, [9, 7, 5], 0, Swap).unwrap();
    g.place(2, [5, 7, 9], 0).unwrap();
    let kinds = |viewer| -> Vec<_> { g.view(viewer).markers.iter().map(|m| m.kind).collect() };
    assert_eq!(kinds(None), [None; 6]);
    assert_eq!(kinds(Some(0)), [None, None, Some(Swap), None, None, None]);
    assert_eq!(kinds(Some(2)), [None, None, None, Some(Home), None, None]);
}

#[test]
fn others_see_the_same_thing_whatever_the_kind_is() {
    let run = |real, kind| {
        let mut g = Game::with_options(&[0, 2], 0, Layout::standard(), MIXED).unwrap();
        let events = g.place_trap(0, [5, 7, 9], real, kind).unwrap();
        let early = (g.view(None), g.view(Some(2)));
        g.place(2, [5, 7, 9], 0).unwrap();
        (events, early, g.view(None), g.view(Some(2)))
    };
    let base = run(0, Home);
    for real in 0..3 {
        for kind in [Home, Freeze, Swap, Steal] {
            assert_eq!(run(real, kind), base);
        }
    }
}

#[test]
fn home_works_as_in_a_classic_game() {
    let events = step_on(&mut game_with(2, 0, MIXED), 2, Home);
    assert_eq!(events, step_on(&mut game(2, 0), 2, Home));
    assert_eq!(
        events[3..],
        [Event::Bonus {
            seat: 0,
            reason: BonusReason::Trapped
        }]
    );
}

#[test]
fn freeze_keeps_the_token_and_skips_one_turn() {
    let mut g = game_with(2, 0, MIXED);
    let events = step_on(&mut g, 2, Freeze);
    assert_eq!(
        events[1..],
        [
            trapped(2, Freeze),
            Event::MarkersRemoved { ids: vec![6] },
            Event::Turn { seat: 2 }
        ]
    );
    assert_eq!(tokens(&g, 0), [9, YARD]);
    assert_eq!(g.view(None).frozen, [0]);
    // Seat 2 has no move. Seat 0 misses its turn, and only that one.
    assert_eq!(
        g.roll(2, [2, 3]).unwrap()[1..],
        [
            Event::NoMove { seat: 2 },
            Event::Skipped { seat: 0 },
            Event::Turn { seat: 2 }
        ]
    );
    assert!(g.view(None).frozen.is_empty());
    assert_eq!(g.roll(2, [2, 3]).unwrap()[2..], [Event::Turn { seat: 0 }]);
}

#[test]
fn a_frozen_seat_waits_through_the_bonus_rolls_of_others() {
    let mut g = game_with(2, 0, MIXED);
    step_on(&mut g, 2, Freeze);
    set_tokens(&mut g, 2, [33, YARD]);
    for _ in 0..2 {
        let events = turn(&mut g, [6, 6], mv(0, 0));
        assert!(matches!(events.last(), Some(Event::Bonus { seat: 2, .. })));
        assert_eq!(g.view(None).frozen, [0]);
    }
    let events = turn(&mut g, [6, 6], mv(0, 0));
    assert_eq!(
        events[1..],
        [Event::Skipped { seat: 0 }, Event::Turn { seat: 2 }]
    );
}

#[test]
fn a_trap_on_a_bonus_roll_ends_the_whole_turn() {
    for kind in [Freeze, Steal] {
        let mut g = game_with(3, 0, MIXED);
        set_tokens(&mut g, 0, [3, YARD]);
        set_trap(&mut g, 2, 9, kind);
        // Leaves the yard with a six, and is trapped on the bonus roll.
        let events = turn(&mut g, [6, 2], mv(1, 0));
        assert!(matches!(events.last(), Some(Event::Bonus { .. })));
        turn(&mut g, [6, 2], mv(0, 0));
        let next = if kind == Freeze { 1 } else { 2 };
        assert_eq!((g.turn(), g.view(None).rolls_used), (next, 0));
    }
}

#[test]
fn everyone_frozen_still_moves_on() {
    let mut g = game_with(3, 0, MIXED);
    g.players[1].frozen = true;
    g.players[2].frozen = true;
    let events = step_on(&mut g, 2, Freeze);
    assert_eq!(
        events[3..],
        [
            Event::Skipped { seat: 1 },
            Event::Skipped { seat: 2 },
            Event::Skipped { seat: 0 },
            Event::Turn { seat: 1 }
        ]
    );
}

#[test]
fn no_trap_kind_captures_the_token_on_its_cell() {
    for kind in [Home, Freeze, Swap, Steal] {
        let mut g = game_with(3, 0, MIXED);
        set_tokens(&mut g, 1, [48, YARD]); // Cell 9.
        set_tokens(&mut g, 2, [30, YARD]); // Cell 4.
        let events = step_on(&mut g, 2, kind);
        assert_eq!(events[1], trapped(2, kind));
        assert!(!events.iter().any(|e| matches!(e, Event::Captured { .. })));
        assert_eq!(tokens(&g, 1), [48, YARD]);
    }
}

#[test]
fn swap_exchanges_the_two_tokens() {
    let mut g = game_with(3, 0, MIXED);
    set_tokens(&mut g, 2, [30, 32]); // Cells 4 and 6. The trap is at 35.
    set_markers(&mut g, 1, &[(4, true)]);
    let events = step_on(&mut g, 2, Swap);
    assert_eq!(
        events[1..],
        [
            trapped(2, Swap),
            Event::MarkersRemoved { ids: vec![6] },
            Event::Swapped {
                seat: 0,
                token: 0,
                from: 9,
                to: 4,
                owner: 2,
                owner_token: 0,
                owner_from: 30,
                owner_to: 35
            },
            Event::Turn { seat: 1 }
        ]
    );
    assert_eq!(tokens(&g, 0), [4, YARD]);
    assert_eq!(tokens(&g, 2), [35, 32]);
    // The swap put the victim on a marker of seat 1. It does not fire.
    assert_eq!(g.markers.len(), 1);
}

#[test]
fn a_swap_does_not_capture_a_third_token() {
    let mut g = game_with(3, 0, MIXED);
    set_tokens(&mut g, 2, [30, YARD]); // Cell 4.
    set_tokens(&mut g, 1, [43, YARD]); // Cell 4 as well.
    step_on(&mut g, 2, Swap);
    assert_eq!(tokens(&g, 0), [4, YARD]);
    assert_eq!(tokens(&g, 1), [43, YARD]);
    assert_eq!(tokens(&g, 2), [35, YARD]);
}

#[test]
fn an_impossible_swap_acts_as_home() {
    // The trap on cell 9 is progress 35 of seat 2 and 9 of seat 0.
    let impossible = [
        [YARD, YARD],
        [HOME, 53],
        // Both ahead of the trap.
        [36, 50],
        // On the trap cell itself.
        [35, YARD],
        // Cell 36 would move the victim forward.
        [10, YARD],
        // Cell 51 is the one that seat 0 never visits.
        [25, YARD],
    ];
    for owner in impossible {
        let mut g = game_with(3, 0, MIXED);
        set_tokens(&mut g, 2, owner);
        let events = step_on(&mut g, 2, Swap);
        assert_eq!(events[1], trapped(2, Home), "{owner:?}");
        assert_eq!(
            events[3..],
            [Event::Bonus {
                seat: 0,
                reason: BonusReason::Trapped
            }]
        );
        assert_eq!(tokens(&g, 0), [YARD, YARD]);
        assert_eq!(tokens(&g, 2), owner);
    }
}

#[test]
fn a_swap_never_moves_the_owner_to_the_cell_it_never_visits() {
    // Seat 1 never visits cell 12. No board allows a marker there today, so
    // the snake is taken away to test the rule on its own.
    let mut g = game_with(3, 0, MIXED);
    g.layout.snakes.clear();
    set_tokens(&mut g, 0, [10, YARD]);
    set_tokens(&mut g, 1, [45, YARD]); // Cell 6, behind the victim.
    set_trap(&mut g, 1, 12, Swap);
    let events = turn(&mut g, [2, 3], mv(0, 0));
    assert!(matches!(events[1], Event::Trapped { kind: Home, .. }));
    assert_eq!(tokens(&g, 1), [45, YARD]);
}

#[test]
fn a_swap_uses_the_possible_token_that_gains_most() {
    // Token 0 would gain more, but would move the victim forward.
    let mut g = game_with(3, 0, MIXED);
    set_tokens(&mut g, 2, [10, 31]);
    step_on(&mut g, 2, Swap);
    assert_eq!(tokens(&g, 2), [10, 35]);
    assert_eq!(tokens(&g, 0), [5, YARD]);
}

#[test]
fn steal_gives_the_owner_a_turn_and_then_goes_on_after_the_victim() {
    let mut g = game_with(4, 0, MIXED);
    set_tokens(&mut g, 2, [18, YARD]);
    let events = step_on(&mut g, 2, Steal);
    assert_eq!(
        events[1..],
        [
            trapped(2, Steal),
            Event::MarkersRemoved { ids: vec![6] },
            Event::Stolen { seat: 0, by: 2 },
            Event::Turn { seat: 2 }
        ]
    );
    assert_eq!(tokens(&g, 0), [9, YARD]);
    // A full turn: the six gives a bonus roll.
    let events = turn(&mut g, [6, 1], mv(0, 0));
    assert!(matches!(events.last(), Some(Event::Bonus { seat: 2, .. })));
    let events = turn(&mut g, [2, 1], mv(0, 0));
    assert_eq!(events.last(), Some(&Event::Turn { seat: 1 }));
    // Seat 2 also keeps its own turn.
    let events = g.roll(1, [2, 2]).unwrap();
    assert_eq!(events.last(), Some(&Event::Turn { seat: 2 }));
}

#[test]
fn a_stolen_turn_can_be_stolen_again() {
    let mut g = game_with(4, 0, MIXED);
    set_tokens(&mut g, 2, [20, YARD]); // Cell 46.
    set_trap(&mut g, 3, 48, Steal);
    step_on(&mut g, 2, Steal);
    let events = turn(&mut g, [2, 1], mv(0, 0));
    assert_eq!(
        events[events.len() - 2..],
        [Event::Stolen { seat: 2, by: 3 }, Event::Turn { seat: 3 }]
    );
    // The place in the round is still that of seat 0.
    let events = g.roll(3, [2, 2]).unwrap();
    assert_eq!(events.last(), Some(&Event::Turn { seat: 1 }));
}

#[test]
fn a_frozen_owner_uses_up_the_missed_turn_with_a_steal() {
    let mut g = game_with(3, 0, MIXED);
    g.players[2].frozen = true;
    let events = step_on(&mut g, 2, Steal);
    assert_eq!(
        events[3..],
        [
            Event::Stolen { seat: 0, by: 2 },
            Event::Skipped { seat: 2 },
            Event::Turn { seat: 1 }
        ]
    );
    assert!(g.view(None).frozen.is_empty());
}

#[test]
fn frozen_in_a_stolen_turn_misses_the_own_turn() {
    let mut g = game_with(4, 0, MIXED);
    set_tokens(&mut g, 2, [20, YARD]);
    set_trap(&mut g, 3, 48, Freeze);
    step_on(&mut g, 2, Steal);
    turn(&mut g, [2, 1], mv(0, 0));
    assert_eq!((g.turn(), g.view(None).frozen), (1, vec![2]));
    let events = g.roll(1, [2, 2]).unwrap();
    assert_eq!(
        events[2..],
        [Event::Skipped { seat: 2 }, Event::Turn { seat: 3 }]
    );
}

#[test]
fn traps_on_one_cell_act_as_the_first_owner_in_turn_order() {
    let mut g = game_with(4, 2, MIXED);
    set_tokens(&mut g, 2, [29, YARD]); // Moves to cell 9.
    set_markers(&mut g, 0, &[(9, true), (11, false)]);
    set_trap(&mut g, 1, 9, Steal);
    set_trap(&mut g, 3, 9, Freeze);
    let events = turn(&mut g, [6, 2], mv(0, 0));
    let trapped = |owner| Event::Trapped {
        seat: 2,
        token: 0,
        cell: 9,
        owner,
        kind: Freeze,
    };
    assert_eq!(
        events[1..],
        [
            trapped(0),
            trapped(1),
            trapped(3),
            Event::MarkersRemoved {
                ids: vec![0, 1, 3, 9]
            },
            Event::Turn { seat: 3 }
        ]
    );
    assert_eq!(g.view(None).frozen, [2]);
}

#[test]
fn a_slide_can_end_on_every_kind() {
    for kind in [Freeze, Steal, Swap] {
        let mut g = game_with(3, 0, MIXED);
        set_tokens(&mut g, 0, [0, YARD]);
        set_tokens(&mut g, 2, [30, YARD]);
        set_trap(&mut g, 2, 9, kind);
        let events = turn(&mut g, [2, 3], mv(0, 0));
        assert!(matches!(events[1], Event::Slid { to: 9, .. }));
        assert_eq!(events[2], trapped(2, kind));
        let stays = if kind == Swap { 4 } else { 9 };
        assert_eq!(tokens(&g, 0), [stays, YARD]);
    }
}
