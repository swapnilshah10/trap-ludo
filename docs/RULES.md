# Trap Ludo rules (v2: one die, hidden traps)

2-4 players, 1 to 4 tokens each (the room option `pieces`, normally 2; bot games start at 3). "Ludo with snakes and ladders you can see, and traps you can't."

## Board
- 52 track cells, numbered 0-51 clockwise. Seat `s` starts at cell `13*s`.
- Token progress: `-1` yard, `0..=50` track, `51..=55` home column, `56` home.
- Track cell of a token: `(13*seat + progress) % 52`. A seat never visits the cell just before its own start.
- Safe cells: offsets 0 (start) and 8 (star) of each 13-cell side. No captures and no traps there.
- Every side has the same layout, as offsets from that side's start:
  - One ladder: 2 to 9.
  - One snake: 12 to 5.
  - No snake or ladder crosses a side boundary, so progress never goes below 0 or into a home column.
- Trap cells: offsets 5, 7, 9, 11 of each side (16 cells). The snake tail (5) and the ladder top (9) are allowed on purpose. Snake heads, ladder bottoms and safe cells are not.

## Setup
- 2 players use seats 0 and 2. 3 players use 0, 1, 2. 4 players use all.
- Each player starts with token 0 on its start cell (progress 0) and the other tokens in the yard.
- All players hide their trap at the same time, in secret: one trap cell each, or two different cells each when everybody has 1 token (`traps_each`). There are no fakes.
- Players may choose the same cell as another player. Nobody is told.
- With two traps the first one stays marked on its owner's screen until the second is hidden. After that a trap is never shown on any screen during the game, not even to its owner or a partner. It becomes visible at the moment it fires, or when the game is over. Everybody may know how many traps a player still has.
- The lowest seat moves first in the first game. A rematch starts with the next seat.

## Turn
1. Roll one die.
2. Move one token by that number.
3. A token leaves the yard with a 1 or a 6, and lands on progress 0 (it does not also move the pips).
4. Home needs an exact count. A move past 56 is illegal.
5. No legal move: the turn passes.

A player rolls with the Roll button or the die. With Auto roll on, a setting of each device that starts off, the app rolls. The app also moves by itself when there is only one legal move, or when all legal moves are the same (tokens that stand on the same place). The engine knows nothing of this: the client sends the roll and the move.

A roll and its move have 30 seconds together (blitz: 8), and a bonus roll starts again. Then the server rolls and moves for the player. After two turns missed in a row a bot plays on until the player is back, but only where other people wait. This holds for every game except the daily board.

A player who is offline for 5 seconds in a game with other people is played by a bot until they are back. Alone against bots the game waits, also while the question whether to leave is open.

## Landing, in this order
1. Snake head or ladder bottom: the token is carried to the other end. Nothing happens on the first cell.
2. An opponent's trap on the final cell fires and is used up: the token goes to its yard. No capture happens. Your own trap and your partner's never affect you, and nothing tells you that you stand on one.
3. Not trapped and not on a safe cell: every opponent token on that cell goes to its yard.

## Bonus roll
- One bonus roll for any of: moving with a 6, capturing, bringing a token home, being trapped.
- Reasons do not stack. A turn never has more than 3 rolls.

## End
- The first player with all tokens home wins.
- With 2 players the game ends there. With 3 or 4 the others play on for the next places, until only one player still has tokens on the way. That player is last.
- A player who has finished gets no more turns, and no bonus roll for the last token. Their trap stays on the board and can still fire.
- The place of a finished player is kept, also when they leave. If all people leave after the first place is decided, the game counts, and the rest are ranked by total progress.
- The results show every trap that never fired (`unsprung`), with the rival who came closest: `beside` stopped on the cell right before or after it, otherwise the token moved over it by the die. Only a `beside` counts more than a jump, and of equals the last one is kept. A daily run shows nothing, because others still play that board.
- No money, coins or stakes of any kind.

Everything above is the classic game, which is the default. The room options below change only what they name, and they combine freely.

## Mixed traps
- Each player chooses the kind of the real trap when placing. It is as secret as the trap itself, until it fires.
  - `home`: the token goes to its yard, as above, with a bonus roll.
  - `freeze`: the token stays, and its player misses the next turn.
  - `swap`: the token changes places with a track token of the owner. The owner must move forward and the victim back, and both must stay on cells that they can visit. Of the possible tokens, the owner's furthest behind is used. A swap starts no slide, trap or capture.
  - `steal`: the token stays, and the owner plays a full turn at once. Then play goes on after the victim, and the owner keeps their own turn as well.
- No kind lets the token capture. So rivals can share a cell after a freeze, swap or steal.
- Only `home` gives a bonus roll. The other kinds end the turn, even after a 6.
- A swap without a possible token acts as `home`. So does a steal or swap whose owner has all tokens home.
- Several real traps on one cell act as one: the owner who comes first in turn order after the victim decides what happens. All of these traps are used up.
- If the owner of a steal is frozen, the stolen turn is the turn that they miss.
- If a stolen turn is stolen again, play still goes on after the first victim.

## Blitz
- When the time is up, the round in progress is played to its end. A round starts with the seat that moved first in the game. A missed turn counts as a turn, and a stolen turn is extra.
- Who has all tokens home before that has won, or has the next place, and the others play on until the time is up.
- Then the others are ranked by total progress, and the highest wins if nobody has finished. It counts -1 for a token in the yard. Ties: more tokens home, then the furthest token, then who moved later in the round.

## Teams
- Seats 0 and 2 play against 1 and 3. It needs 4 players.
- Partners never capture each other or spring each other's traps. They do not see each other's trap.
- The game ends with the first win. The first team with all but one of its tokens home wins (3 of 4 with 2 pieces, 7 of 8 with 4 pieces, 1 of 2 with 1 piece). A player with all tokens home gets no more turns, and no bonus roll for the last one.
- In blitz the team totals count, with the same ties for the team as a whole.
- Ranking: the winning team first, and inside a team the player with more progress.

## Daily board
- One player with 2 tokens against 2 hidden `home` traps of Milo on different trap cells. A trap that fires is used up.
- The die is a fixed list. Every roll counts and is a turn of its own, so there are no bonus rolls.
- The run ends with all tokens home. The score is the number of rolls.
- The 6 boards take turns, one per day. As offsets from each side's start:

| Day number modulo 6 | Ladder | Snake | Trap cells |
|---|---|---|---|
| 0 (the standard board) | 2 to 9 | 12 to 5 | 5, 7, 9, 11 |
| 1 | 3 to 7 | 10 to 1 | 1, 5, 7, 11 |
| 2 | 1 to 7 | 12 to 5 | 4, 5, 7, 10 |
| 3 | 1 to 9 | 7 to 3 | 3, 5, 9, 11 |
| 4 | 2 to 10 | 12 to 6 | 4, 6, 10, 11 |
| 5 | 1 to 10 | 12 to 7 | 3, 5, 7, 10 |
