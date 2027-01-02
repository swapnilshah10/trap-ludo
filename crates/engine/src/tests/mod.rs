mod blitz;
mod daily;
mod json_shape;
mod random_play;
mod rules;
mod teams;
mod traps;

use crate::game::Trap;
use crate::*;

/// A game past placement with no traps, seat `first` to roll, and both
/// tokens of every seat in the yard.
fn game(players: u8, first: Seat) -> Game {
    let mut g = Game::new(seats_for(players), first, Layout::standard());
    g.phase = Phase::Rolling;
    for p in &mut g.players {
        p.placed = true;
        p.tokens = vec![YARD; 2];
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
    pieces: 2,
};
const BLITZ: Options = Options {
    length: Length::Blitz,
    teams: false,
    traps: Traps::Classic,
    pieces: 2,
};
const TEAMS: Options = Options {
    length: Length::Normal,
    teams: true,
    traps: Traps::Classic,
    pieces: 2,
};

fn set_tokens(g: &mut Game, seat: Seat, tokens: [Progress; 2]) {
    let p = g.players.iter_mut().find(|p| p.seat == seat).unwrap();
    p.tokens = tokens.to_vec();
}

fn tokens(g: &Game, seat: Seat) -> [Progress; 2] {
    let player = g.players.iter().find(|p| p.seat == seat).unwrap();
    player.tokens[..].try_into().unwrap()
}

/// Hides the trap of `owner`, as `place` would.
fn set_trap(g: &mut Game, owner: Seat, cell: Cell, kind: TrapKind) {
    g.traps.push(Trap {
        owner,
        cell,
        kind,
        near: None,
    });
    g.traps.sort_by_key(|t| (t.owner, t.cell));
}

fn mv(token: u8) -> Move {
    Move { token }
}

/// Rolls and plays for the seat to move. Returns the events of the move only.
fn turn(g: &mut Game, die: u8, m: Move) -> Vec<Event> {
    let seat = g.turn();
    g.roll(seat, die).unwrap();
    g.play(seat, m).unwrap()
}
