# Trap Ludo rules (v1)

2-4 players, 2 tokens each. "Ludo with snakes you can see and traps you can't."

## Board
- 52 track cells, numbered 0-51 clockwise. Seat `s` starts at cell `13*s`.
- Token progress: `-1` yard, `0..=50` track, `51..=55` home column, `56` home.
- Track cell of a token: `(13*seat + progress) % 52`. A seat never visits the cell just before its own start.
- Safe cells: offsets 0 (start) and 8 (star) of each 13-cell side. No captures and no markers there.
- Every side has the same layout, as offsets from that side's start:
  - Ladders: 1 to 7, 2 to 11.
  - Snakes: 12 to 3, 10 to 4.
  - No snake or ladder crosses a side boundary, so progress never goes below 0 or into a home column.
- Marker cells: offsets 3, 4, 5, 6, 7, 9, 11 of each side (28 cells). Snake tails and ladder tops are allowed on purpose. Snake heads, ladder bottoms and safe cells are not.

## Setup
- 2 players use seats 0 and 2. 3 players use 0, 1, 2. 4 players use all.
- Each player starts with token 0 on its start cell (progress 0) and token 1 in the yard.
- All players place markers at the same time, in secret: 3 different marker cells, exactly 1 real trap and 2 fakes.
- Players may choose the same cell as another player. Markers then share the cell.
- When everyone has placed, all marker cells and owners become public. Which one is real stays secret to its owner.
- The lowest seat moves first in the first game. A rematch starts with the next seat.

## Turn
1. Roll two dice.
2. Pick one die and one token. The other die is discarded.
3. A token leaves the yard with a 1 or a 6, and lands on progress 0 (it does not also move the pips).
4. Home needs an exact count. A move past 56 is illegal.
5. No legal move: the turn passes.

## Landing, in this order
1. Snake head or ladder bottom: the token is carried to the other end. Nothing happens on the first cell.
2. Opponent markers on the final cell: all of them are revealed and removed.
   - Any real one: the token goes to its yard. No capture happens. All remaining markers of that trap's owner are removed too, because they can no longer bluff.
   - Only fakes: the bluff is called and the token stays.
   - Your own markers never affect you.
3. Not trapped and not on a safe cell: every opponent token on that cell goes to its yard.

## Bonus roll
- One bonus roll for any of: moving with a 6, capturing, bringing a token home, being trapped.
- Reasons do not stack. A turn never has more than 3 rolls.

## End
- First player with both tokens home wins and the game ends.
- Others are ranked by total progress.
- No money, coins or stakes of any kind.
