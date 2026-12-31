//! How often rivals believed the fake flags of each seat.

use engine::{Cell, Event, Game, Layout, Move, Progress, Seat, YARD, cell_of};

use crate::GameRecord;

/// Per seat: moves of a rival who could have landed on a standing fake of this
/// seat, but moved to a cell without one. A move counts at most once per owner.
///
/// The game is played again from its events, so the legal moves are exactly
/// those the players had. A record that does not fit the rules gives zeros.
pub fn fakes_believed(record: &GameRecord) -> [i32; 4] {
    replay(record).unwrap_or_default()
}

fn replay(record: &GameRecord) -> Option<[i32; 4]> {
    let seats: Vec<Seat> = record.players.iter().map(|p| p.seat).collect();
    if seats.is_empty() || seats.iter().any(|&s| s > 3) {
        return None;
    }
    let mut events = record.events.iter().map(|e| &e.event);
    let first = events.clone().find_map(|e| match e {
        Event::Turn { seat } => Some(*seat),
        _ => None,
    });
    let first = first.filter(|s| seats.contains(s))?;
    let layout = Layout::standard();
    let mut game = Game::with_options(&seats, first, layout.clone(), record.options).ok()?;
    let mut fakes: Vec<(Seat, Cell)> = Vec::new();
    for &(seat, cells, real, kind) in &record.markers {
        game.place_trap(seat, cells, real, kind).ok()?;
        let others = (0..).zip(cells).filter(|(i, _)| *i != real);
        fakes.extend(others.map(|(_, cell)| (seat, cell)));
    }

    let mut believed = [0; 4];
    events.try_for_each(|event| {
        match *event {
            Event::Rolled { seat, dice } => {
                game.roll(seat, dice).ok()?;
            }
            Event::Moved {
                seat, token, die, ..
            } => {
                let chosen = Move { token, die };
                for owner in avoided(&game, &layout, &fakes, seat, chosen)? {
                    believed[usize::from(owner)] += 1;
                }
                game.play(seat, chosen).ok()?;
            }
            Event::TimeUp => {
                game.time_up().ok()?;
            }
            _ => {}
        }
        Some(())
    })?;
    Some(believed)
}

/// The owners whose fakes `seat` could have landed on, but did not.
fn avoided(
    game: &Game,
    layout: &Layout,
    fakes: &[(Seat, Cell)],
    seat: Seat,
    chosen: Move,
) -> Option<Vec<Seat>> {
    let view = game.view(None);
    let dice = view.dice?;
    let tokens = view.seats.iter().find(|s| s.seat == seat)?.tokens;
    let landing = |mv: Move| {
        let from = *tokens.get(usize::from(mv.token))?;
        let pips = *dice.get(usize::from(mv.die))?;
        let to = if from == YARD {
            0
        } else {
            from + pips as Progress
        };
        let to = layout.slide(seat, to).map_or(to, |(_, end)| end);
        cell_of(seat, to)
    };
    let has_fake = |owner: Seat, cell: Option<Cell>| {
        cell.is_some_and(|cell| {
            fakes.contains(&(owner, cell))
                && view
                    .markers
                    .iter()
                    .any(|m| (m.owner, m.cell) == (owner, cell))
        })
    };
    let rivals = view.seats.iter().map(|s| s.seat);
    Some(
        rivals
            .filter(|&owner| owner != seat && game.partner(seat) != Some(owner))
            .filter(|&owner| {
                !has_fake(owner, landing(chosen))
                    && view.legal.iter().any(|&mv| has_fake(owner, landing(mv)))
            })
            .collect(),
    )
}
