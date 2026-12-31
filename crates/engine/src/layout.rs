//! The board: where cells are and what a landing cell does.

use crate::{Cell, Layout, Progress, SIDE_LEN, Seat, SlideKind, TRACK_LEN};

/// Last progress on the shared track. After it comes the home column.
pub(crate) const LAST_TRACK: Progress = 50;

const SAFE: [Cell; 2] = [0, 8];

/// One side of a board, as offsets from its start. Every side is the same.
struct Side {
    /// (bottom, top)
    ladder: (Cell, Cell),
    /// (head, tail)
    snake: (Cell, Cell),
    placeable: [Cell; 4],
}

const fn side(ladder: (Cell, Cell), snake: (Cell, Cell), placeable: [Cell; 4]) -> Side {
    Side {
        ladder,
        snake,
        placeable,
    }
}

/// The board of docs/RULES.md.
const STANDARD: Side = side((2, 9), (12, 5), [5, 7, 9, 11]);

/// Boards of the daily run. Day n uses entry `n % 6`, so any change here
/// changes the board of runs that are in progress. Each ladder and snake was
/// checked against the curves of web/src/board/links.ts: they do not cross
/// each other or a neighbour, and keep clear of the yards and other cells.
const DAILY: [Side; 6] = [
    STANDARD,
    side((3, 7), (10, 1), [1, 5, 7, 11]),
    side((1, 7), (12, 5), [4, 5, 7, 10]),
    side((1, 9), (7, 3), [3, 5, 9, 11]),
    side((2, 10), (12, 6), [4, 6, 10, 11]),
    side((1, 10), (12, 7), [3, 5, 7, 10]),
];

impl Layout {
    /// The v1 board of docs/RULES.md.
    pub fn standard() -> Self {
        Self::from_side(&STANDARD)
    }

    /// The board of a daily run.
    pub(crate) fn daily(number: u32) -> Self {
        Self::from_side(&DAILY[number as usize % DAILY.len()])
    }

    fn from_side(side: &Side) -> Self {
        fn every_side<T: Copy, U>(offsets: &[T], at: impl Fn(T, Cell) -> U) -> Vec<U> {
            (0..TRACK_LEN / SIDE_LEN)
                .flat_map(|side| offsets.iter().map(move |&o| (o, side * SIDE_LEN)))
                .map(|(offset, start)| at(offset, start))
                .collect()
        }
        let pair = |(from, to): (Cell, Cell), start| (from + start, to + start);
        let single = |offset: Cell, start| offset + start;
        Layout {
            ladders: every_side(&[side.ladder], pair),
            snakes: every_side(&[side.snake], pair),
            safe: every_side(&SAFE, single),
            placeable: every_side(&side.placeable, single),
        }
    }

    pub fn is_safe(&self, cell: Cell) -> bool {
        self.safe.contains(&cell)
    }

    /// The snake or ladder that starts on `cell`, with the cell it leads to.
    pub fn slide_from(&self, cell: Cell) -> Option<(SlideKind, Cell)> {
        let find = |slides: &[(Cell, Cell)]| slides.iter().find(|s| s.0 == cell).map(|s| s.1);
        find(&self.ladders)
            .map(|top| (SlideKind::Ladder, top))
            .or_else(|| find(&self.snakes).map(|tail| (SlideKind::Snake, tail)))
    }

    /// Where a token that stops on `progress` is carried, or `None` if it stays.
    ///
    /// A custom layout could hold a slide that leaves this seat's own track.
    /// Such a slide is ignored for that seat. The standard layout has none.
    pub fn slide(&self, seat: Seat, progress: Progress) -> Option<(SlideKind, Progress)> {
        let cell = cell_of(seat, progress)?;
        let (kind, end) = self.slide_from(cell)?;
        let track = TRACK_LEN as i16;
        let ahead = (end as i16 - cell as i16).rem_euclid(track);
        let steps = match kind {
            SlideKind::Ladder => ahead,
            SlideKind::Snake => ahead - track,
        };
        let to = progress as i16 + steps;
        (0..=LAST_TRACK as i16)
            .contains(&to)
            .then_some((kind, to as Progress))
    }
}

/// Track cell of a token, or `None` in the yard, home column or home.
pub fn cell_of(seat: Seat, progress: Progress) -> Option<Cell> {
    (0..=LAST_TRACK).contains(&progress).then(|| {
        let cell = SIDE_LEN as u16 * seat as u16 + progress as u16;
        (cell % TRACK_LEN as u16) as Cell
    })
}

/// Progress of a seat's token on a track cell, or `None` on the one cell that
/// the seat never visits.
pub fn progress_at(seat: Seat, cell: Cell) -> Option<Progress> {
    let start = SIDE_LEN as i16 * seat as i16;
    let progress = (cell as i16 - start).rem_euclid(TRACK_LEN as i16) as Progress;
    (progress <= LAST_TRACK).then_some(progress)
}
