//! The board: where cells are and what a landing cell does.

use crate::{Cell, Layout, Progress, SIDE_LEN, Seat, SlideKind, TRACK_LEN};

/// Last progress on the shared track. After it comes the home column.
const LAST_TRACK: Progress = 50;

/// Per-side offsets from docs/RULES.md. Every side is the same.
const LADDERS: [(Cell, Cell); 2] = [(1, 7), (2, 11)];
const SNAKES: [(Cell, Cell); 2] = [(12, 3), (10, 4)];
const SAFE: [Cell; 2] = [0, 8];
const PLACEABLE: [Cell; 7] = [3, 4, 5, 6, 7, 9, 11];

impl Layout {
    /// The v1 board of docs/RULES.md.
    pub fn standard() -> Self {
        fn every_side<T: Copy, U>(offsets: &[T], at: impl Fn(T, Cell) -> U) -> Vec<U> {
            (0..TRACK_LEN / SIDE_LEN)
                .flat_map(|side| offsets.iter().map(move |&o| (o, side * SIDE_LEN)))
                .map(|(offset, start)| at(offset, start))
                .collect()
        }
        let pair = |(from, to): (Cell, Cell), start| (from + start, to + start);
        let single = |offset: Cell, start| offset + start;
        Layout {
            ladders: every_side(&LADDERS, pair),
            snakes: every_side(&SNAKES, pair),
            safe: every_side(&SAFE, single),
            placeable: every_side(&PLACEABLE, single),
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
