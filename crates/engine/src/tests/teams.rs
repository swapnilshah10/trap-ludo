//! Two against two.

use super::*;

const MIXED_TEAMS: Options = Options {
    traps: Traps::Mixed,
    ..TEAMS
};
const BLITZ_TEAMS: Options = Options {
    length: Length::Blitz,
    ..TEAMS
};

#[test]
fn teams_need_all_four_seats() {
    let new = |players| Game::with_options(seats_for(players), 0, Layout::standard(), TEAMS);
    assert_eq!(new(2).unwrap_err(), RuleError::BadOptions);
    assert_eq!(new(3).unwrap_err(), RuleError::BadOptions);
    assert_eq!(new(4).unwrap().partner(3), Some(1));
}

#[test]
fn a_partner_knows_the_real_marker_and_an_opponent_never_does() {
    let mut g = Game::with_options(&[0, 1, 2, 3], 0, Layout::standard(), MIXED_TEAMS).unwrap();
    for seat in 0..4 {
        g.place_trap(seat, [5, 7, 9], 1, TrapKind::Steal).unwrap();
        for viewer in [None, Some(0), Some(1), Some(2), Some(3), Some(4), Some(6)] {
            for m in g.view(viewer).markers {
                let mate = viewer.is_some_and(|v| v < 4 && v % 2 == m.owner % 2);
                assert_eq!(m.real, mate.then_some(m.cell == 7));
                let kind = (mate && m.cell == 7).then_some(TrapKind::Steal);
                assert_eq!(m.kind, kind);
                assert!(mate || seat == 3, "an opponent's marker during placement");
            }
        }
        // The partner sees them as soon as they are placed.
        let seen = g.view(Some((seat + 2) % 4)).markers;
        assert!(seen.iter().any(|m| m.owner == seat));
    }
}

#[test]
fn partners_do_not_capture_or_trap_each_other() {
    let mut g = game_with(4, 0, TEAMS);
    set_tokens(&mut g, 0, [3, YARD]);
    set_tokens(&mut g, 2, [31, YARD]); // Cell 5.
    set_tokens(&mut g, 1, [44, YARD]); // Cell 5.
    set_markers(&mut g, 2, &[(5, true), (7, false)]);
    set_markers(&mut g, 3, &[(5, false)]);
    let events = turn(&mut g, [2, 3], mv(0, 0));
    assert_eq!(
        events[1..],
        [
            Event::Bluffed {
                seat: 0,
                token: 0,
                cell: 5,
                owner: 3
            },
            Event::MarkersRemoved { ids: vec![9] },
            Event::Captured {
                by: 0,
                seat: 1,
                token: 0,
                cell: 5
            },
            Event::Bonus {
                seat: 0,
                reason: BonusReason::Capture
            }
        ]
    );
    assert_eq!(tokens(&g, 0), [5, YARD]);
    assert_eq!(tokens(&g, 2), [31, YARD]);
    assert_eq!(g.markers.len(), 2);
}

#[test]
fn three_tokens_home_win_for_both_partners() {
    let mut g = game_with(4, 1, TEAMS);
    set_tokens(&mut g, 1, [HOME, 55]);
    set_tokens(&mut g, 3, [HOME, YARD]);
    // The losers have the higher total.
    set_tokens(&mut g, 0, [55, 55]);
    set_tokens(&mut g, 2, [HOME, 55]);
    let events = turn(&mut g, [1, 2], mv(1, 0));
    assert_eq!(
        events[1..],
        [
            Event::ReachedHome { seat: 1, token: 1 },
            Event::Won {
                seat: 1,
                seats: vec![1, 3]
            }
        ]
    );
    let v = g.view(None);
    assert_eq!((v.winners, v.ranking), (vec![1, 3], vec![1, 3, 2, 0]));
}

#[test]
fn a_finished_partner_gets_no_bonus_and_is_skipped() {
    let mut g = game_with(4, 0, TEAMS);
    set_tokens(&mut g, 0, [HOME, 50]);
    let events = turn(&mut g, [6, 2], mv(1, 0));
    assert_eq!(
        events[1..],
        [
            Event::ReachedHome { seat: 0, token: 1 },
            Event::Turn { seat: 1 }
        ]
    );
    let mut order = vec![];
    for _ in 0..4 {
        order.push(g.turn());
        g.roll(g.turn(), [2, 3]).unwrap();
    }
    assert_eq!(order, [1, 2, 3, 1]);
}

#[test]
fn a_finished_owner_cannot_steal_or_swap() {
    for kind in [TrapKind::Steal, TrapKind::Swap] {
        let mut g = game_with(4, 0, MIXED_TEAMS);
        set_tokens(&mut g, 0, [3, YARD]);
        set_tokens(&mut g, 1, [HOME, HOME]);
        set_trap(&mut g, 1, 9, kind);
        let events = turn(&mut g, [6, 2], mv(0, 0));
        let home = Event::Trapped {
            seat: 0,
            token: 0,
            cell: 9,
            owner: 1,
            kind: TrapKind::Home,
        };
        assert_eq!(events[1], home);
        assert_eq!(tokens(&g, 0), [YARD, YARD]);
        assert_eq!(g.turn(), 0);
    }
}

#[test]
fn the_last_blitz_round_ends_with_finished_seats_at_its_edges() {
    for done in 0..4 {
        let mut g = game_with(4, 2, BLITZ_TEAMS);
        set_tokens(&mut g, done, [HOME, HOME]);
        if done == 2 {
            g.pass_turn(&mut vec![]);
        }
        g.time_up().unwrap();
        let mut order = vec![];
        while g.phase() != Phase::Over {
            order.push(g.turn());
            g.roll(g.turn(), [2, 3]).unwrap();
        }
        let expected: Vec<Seat> = [2, 3, 0, 1].into_iter().filter(|&s| s != done).collect();
        assert_eq!(order, expected);
        assert_eq!(g.view(None).winners[0], done);
    }
}

#[test]
fn blitz_counts_the_team_totals() {
    let finish = |positions: [[Progress; 2]; 4], first| {
        let mut g = game_with(4, first, BLITZ_TEAMS);
        for (seat, t) in (0..).zip(positions) {
            set_tokens(&mut g, seat, t);
        }
        g.slot = (first + 3) % 4;
        g.time_up().unwrap();
        g.pass_turn(&mut vec![]);
        let v = g.view(None);
        assert_eq!(v.ranking[..2], v.winners);
        v.ranking
    };
    // Seat 1 is the best player, but the other team has more together.
    let ranking = finish([[20, 20], [40, 20], [30, 20], [5, YARD]], 0);
    assert_eq!(ranking, [2, 0, 1, 3]);
    // Equal totals: more tokens home, then the furthest token.
    let ranking = finish([[30, 30], [HOME, 4], [0, 0], [0, 0]], 0);
    assert_eq!(ranking[..2], [1, 3]);
    let ranking = finish([[30, 30], [20, 20], [0, 0], [10, 10]], 0);
    assert_eq!(ranking[..2], [0, 2]);
    // Equal in everything: the team that moved last.
    for first in 0..4 {
        assert_eq!(finish([[10, 10]; 4], first)[0], (first + 3) % 4);
    }
}
