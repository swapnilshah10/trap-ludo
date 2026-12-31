mod json_shape;
mod random_play;
mod rules;

use crate::game::Marker;
use crate::*;

/// A game past placement with no markers, seat `first` to roll, and both
/// tokens of every seat in the yard.
fn game(players: u8, first: Seat) -> Game {
    let mut g = Game::new(seats_for(players), first, Layout::standard());
    g.phase = Phase::Rolling;
    for p in &mut g.players {
        p.placed = true;
        p.tokens = [YARD, YARD];
    }
    g
}

fn set_tokens(g: &mut Game, seat: Seat, tokens: [Progress; 2]) {
    let p = g.players.iter_mut().find(|p| p.seat == seat).unwrap();
    p.tokens = tokens;
}

fn tokens(g: &Game, seat: Seat) -> [Progress; 2] {
    g.players.iter().find(|p| p.seat == seat).unwrap().tokens
}

/// Sets one seat's markers as (cell, real), with the ids `place` would give.
fn set_markers(g: &mut Game, owner: Seat, markers: &[(Cell, bool)]) {
    for (rank, &(cell, real)) in (0u8..).zip(markers) {
        g.markers.push(Marker {
            id: owner * 3 + rank,
            owner,
            cell,
            real,
        });
    }
    g.markers.sort_by_key(|m| m.id);
}

fn mv(token: u8, die: u8) -> Move {
    Move { token, die }
}

/// Rolls and plays for the seat to move. Returns the events of the move only.
fn turn(g: &mut Game, dice: [u8; 2], m: Move) -> Vec<Event> {
    let seat = g.turn();
    g.roll(seat, dice).unwrap();
    g.play(seat, m).unwrap()
}
