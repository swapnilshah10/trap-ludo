# Trap Ludo rules (v1)

2-4 players, 2 tokens each. "Ludo with snakes you can see and traps you can't."

## Board
- 52 track cells, numbered 0-51 clockwise. Seat `s` starts at cell `13*s`.
- Token progress: `-1` yard, `0..=50` track, `51..=55` home column, `56` home.
- Track cell of a token: `(13*seat + progress) % 52`. A seat never visits the cell just before its own start.
- Safe cells: offsets 0 (start) and 8 (star) of each 13-cell side. No captures and no markers there.
- Every side has the same layout, as offsets from that side's start:
  - One ladder: 2 to 9.
  - One snake: 12 to 5.
  - No snake or ladder crosses a side boundary, so progress never goes below 0 or into a home column.
- Marker cells: offsets 5, 7, 9, 11 of each side (16 cells). The snake tail (5) and the ladder top (9) are allowed on purpose. Snake heads, ladder bottoms and safe cells are not.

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

Everything above is the classic game, which is the default. The room options below change only what they name, and they combine freely.

## Mixed traps
- Each player chooses the kind of the real trap when placing. It is as secret as the trap itself, until it fires.
  - `home`: the token goes to its yard, as above, with a bonus roll.
  - `freeze`: the token stays, and its player misses the next turn.
  - `swap`: the token changes places with a track token of the owner. The owner must move forward and the victim back, and both must stay on cells that they can visit. Of the possible tokens, the owner's furthest behind is used. A swap starts no slide, trap or capture.
  - `steal`: the token stays, and the owner plays a full turn at once. Then play goes on after the victim, and the owner keeps their own turn as well.
- Every kind removes the owner's other markers, and no kind lets the token capture. So rivals can share a cell after a freeze, swap or steal.
- Only `home` gives a bonus roll. The other kinds end the turn, even after a 6.
- A swap without a possible token acts as `home`. So does a steal or swap whose owner has both tokens home.
- Several real traps on one cell act as one: the owner who comes first in turn order after the victim decides what happens. All of their owners lose their other markers.
- If the owner of a steal is frozen, the stolen turn is the turn that they miss.
- If a stolen turn is stolen again, play still goes on after the first victim.

## Blitz
- When the time is up, the round in progress is played to its end. A round starts with the seat that moved first in the game. A missed turn counts as a turn, and a stolen turn is extra.
- Then the highest total progress wins, with -1 for a token in the yard. Ties: more tokens home, then the furthest token, then who moved later in the round.
- Both tokens home still wins at once.

## Teams
- Seats 0 and 2 play against 1 and 3. It needs 4 players.
- Partners never capture each other or spring each other's markers. They see each other's real trap and its kind, during placement too.
- The first team with 3 tokens home wins. A player with both tokens home gets no more turns, and no bonus roll for the last one.
- In blitz the team totals count, with the same ties for the team as a whole.
- Ranking: the winning team first, and inside a team the player with more progress.

## Daily board
- One player with both tokens against 6 flags on different marker cells, of which 2 are real `home` traps. A sprung flag removes only itself.
- The dice are a fixed list. Every roll counts and is a turn of its own, so there are no bonus rolls.
- The run ends with both tokens home. The score is the number of rolls.
- The 6 boards take turns, one per day. As offsets from each side's start:

| Day number modulo 6 | Ladder | Snake | Marker cells |
|---|---|---|---|
| 0 (the standard board) | 2 to 9 | 12 to 5 | 5, 7, 9, 11 |
| 1 | 3 to 7 | 10 to 1 | 1, 5, 7, 11 |
| 2 | 1 to 7 | 12 to 5 | 4, 5, 7, 10 |
| 3 | 1 to 9 | 7 to 3 | 3, 5, 9, 11 |
| 4 | 2 to 10 | 12 to 6 | 4, 6, 10, 11 |
| 5 | 1 to 10 | 12 to 7 | 3, 5, 7, 10 |
