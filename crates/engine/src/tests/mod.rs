mod blitz;
mod daily;
mod json_shape;
mod random_play;
mod rules;
mod teams;
mod traps;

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

/// Like [`game`], with options.
fn game_with(players: u8, first: Seat, options: Options) -> Game {
    let mut g = game(players, first);
    g.options = options;
    g
}

const MIXED: Options = Options {
    length: Length::Normal,
    teams: false,
    traps: Traps::Mixed,
};
const BLITZ: Options = Options {
    length: Length::Blitz,
    teams: false,
    traps: Traps::Classic,
};
const TEAMS: Options = Options {
    length: Length::Normal,
    teams: true,
    traps: Traps::Classic,
};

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
            kind: TrapKind::Home,
        });
    }
    g.markers.sort_by_key(|m| m.id);
}

/// One real marker of the given kind, as the first marker of its owner.
fn set_trap(g: &mut Game, owner: Seat, cell: Cell, kind: TrapKind) {
    set_markers(g, owner, &[(cell, true)]);
    let m = g.markers.iter_mut().find(|m| m.owner == owner).unwrap();
    m.kind = kind;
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
