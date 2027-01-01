//! The last round of a blitz, and its ranking.

use super::*;

const MIXED_BLITZ: Options = Options {
    traps: Traps::Mixed,
    ..BLITZ
};

/// Passes the turn without a move: every token is in the yard.
fn pass(g: &mut Game) -> Vec<Event> {
    g.roll(g.turn(), 2).unwrap()
}

#[test]
fn time_up_is_refused_where_it_means_nothing() {
    assert_eq!(game(2, 0).time_up(), Err(RuleError::BadOptions));
    let mut g = Game::with_options(&[0, 2], 0, Layout::standard(), BLITZ).unwrap();
    assert_eq!(g.time_up(), Err(RuleError::WrongPhase));
    g.place(0, 5).unwrap();
    g.place(2, 5).unwrap();
    assert_eq!(g.time_up().unwrap(), [Event::TimeUp]);
    assert_eq!(g.time_up().unwrap(), []);
    g.phase = Phase::Over;
    assert_eq!(g.time_up(), Err(RuleError::WrongPhase));
}

#[test]
fn the_round_in_progress_is_finished_for_every_start_seat() {
    for players in 2..=4u8 {
        let seats = seats_for(players);
        for &first in seats {
            for turns_before in 0..2 * seats.len() {
                let mut g = game_with(players, first, BLITZ);
                let mut turns = [0; 4];
                for _ in 0..turns_before {
                    turns[usize::from(g.turn())] += 1;
                    pass(&mut g);
                }
                g.time_up().unwrap();
                while g.phase() != Phase::Over {
                    turns[usize::from(g.turn())] += 1;
                    pass(&mut g);
                }
                let rounds = turns_before / seats.len() + 1;
                assert!(seats.iter().all(|&s| turns[usize::from(s)] == rounds));
                // Nothing separates them but the place in the round.
                let best = g.view(None).ranking[0];
                let at = |seat| seats.iter().position(|&s| s == seat).unwrap();
                assert_eq!((at(best) + 1) % seats.len(), at(first));
            }
        }
    }
}

#[test]
fn the_last_player_keeps_all_rolls_of_the_turn() {
    let mut g = game_with(2, 0, BLITZ);
    set_tokens(&mut g, 2, [3, YARD]);
    pass(&mut g);
    g.roll(2, 6).unwrap();
    g.time_up().unwrap();
    let events = g.play(2, mv(0)).unwrap();
    assert!(matches!(events.last(), Some(Event::Bonus { .. })));
    let events = turn(&mut g, 1, mv(0));
    let won = Event::Won {
        seat: 2,
        seats: vec![2],
    };
    assert_eq!(events.last(), Some(&won));
    assert_eq!(g.view(None).winners, [2]);
}

#[test]
fn who_finishes_before_the_time_is_up_keeps_the_place() {
    for time_up in [false, true] {
        let mut g = game_with(3, 0, BLITZ);
        set_tokens(&mut g, 0, [HOME, 55]);
        set_tokens(&mut g, 1, [HOME, 50]);
        if time_up {
            g.time_up().unwrap();
        }
        let events = turn(&mut g, 1, mv(1));
        assert_eq!(events[2], Event::Finished { seat: 0, place: 1 });
        if !time_up {
            g.time_up().unwrap();
        }
        // The round is played to its end.
        set_tokens(&mut g, 1, [YARD, YARD]);
        assert_eq!(g.turn(), 1);
        pass(&mut g);
        assert_eq!(g.turn(), 2);
        let events = pass(&mut g);
        assert!(matches!(events.last(), Some(Event::Won { seat: 0, .. })));
        assert_eq!(g.view(None).ranking, [0, 2, 1]);
    }
}

/// Ranking of three seats when the time ends, with seat 0 first to move.
fn ranking(positions: [[Progress; 2]; 3]) -> Vec<Seat> {
    let mut g = game_with(3, 0, BLITZ);
    for (seat, t) in (0..).zip(positions) {
        set_tokens(&mut g, seat, t);
    }
    g.slot = 2;
    g.time_up().unwrap();
    g.pass_turn(&mut vec![]);
    g.view(None).ranking
}

#[test]
fn ties_go_to_tokens_home_then_the_furthest_then_the_later_player() {
    // Totals 55, 60 and 57.
    assert_eq!(ranking([[HOME, YARD], [30, 30], [55, 2]]), [1, 2, 0]);
    // All 55: one token home, then 50 before 30.
    assert_eq!(ranking([[HOME, YARD], [30, 25], [50, 5]]), [0, 2, 1]);
    // Equal in everything.
    assert_eq!(ranking([[20, 10], [10, 20], [20, 10]]), [2, 1, 0]);
}

#[test]
fn a_frozen_seat_counts_as_having_had_its_turn() {
    let mut g = game_with(3, 0, MIXED_BLITZ);
    g.players[2].frozen = true;
    pass(&mut g);
    g.time_up().unwrap();
    let events = pass(&mut g);
    assert_eq!(events[2], Event::Skipped { seat: 2 });
    assert!(matches!(events[3], Event::Won { .. }));
}

#[test]
fn a_turn_stolen_from_the_last_seat_is_played_before_the_end() {
    let mut g = game_with(2, 0, MIXED_BLITZ);
    pass(&mut g);
    set_tokens(&mut g, 2, [3, YARD]);
    set_trap(&mut g, 0, 35, TrapKind::Steal);
    g.time_up().unwrap();
    let events = turn(&mut g, 6, mv(0));
    assert_eq!(events.last(), Some(&Event::Turn { seat: 0 }));
    assert!(matches!(pass(&mut g)[2], Event::Won { seat: 2, .. }));
}
