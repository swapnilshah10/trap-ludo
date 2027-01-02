# Trap Ludo balance (v2: one die, hidden traps)

All players in these numbers are programs, not people. The "casual" player is a simulated beginner: a guess at how a new player moves, not a measurement of one. The tool is `crates/bot/src/bin/sim/`. It plays on the real engine with fair dice, rotating seats and the first turn.

Unless noted, each number is the share of 20,000 games that the first side won. The standard error is at most 0.4 points.

## The first games of a new player

Goal: a new player wins 80 to 90% of games against Easy.

| Casual wins against Easy | 2 pieces | 3 pieces | 4 pieces |
|---|---|---|---|
| Two players | 73% | 86% | 85% |
| Three players (2 Easy) | 75% | 86% | 88% |
| Four players (3 Easy) | 73% | 87% | 91% |
| Teams: casual and Easy against two Easy | 71% | 81% | 86% |
| Blitz, two players | 75% | 81% | 82% |
| Blitz, teams | 65% | 67% | 66% |
| Mixed traps, two players | 74% | 86% | 86% |
| Mixed traps, teams | 72% | 81% | 87% |

With three and four players the number is casual's share of all games, so a fair share would be 33% or 25%. Even so, it is far above that. In the three and four player rows the program gives every Easy bot the same rule.

Missed goals:

- **2 pieces** (73%, teams 71%). One die and two pieces leave few choices. Even when Easy takes the worst move every time, casual wins only about 75%.
- **Blitz teams** (about 66%). The time limit ends the game before poor moves add up.

### How Easy plays

- It often takes the move that Medium likes least, but it never misses a move home. Otherwise it takes any move.
- The worst move: 40% of the time with 2 pieces, 15% with 3. With 4 pieces it never does this, and takes the best move 15% of the time, because random moves already lose badly. In blitz: 50%.
- In teams it takes the worst move only while it is ahead of its partner.
- It puts its trap where it hurts least.

## The levels

| Two players | 2 pieces | 3 pieces | 4 pieces |
|---|---|---|---|
| Medium wins against casual | 60% | 68% | 76% |
| Medium wins against Easy | 80% | 92% | 94% |
| Hard wins against casual | 64% | 70% | 78% |
| Hard wins against Easy | 82% | 92% | 95% |
| Hard wins against Medium | 56% | 54% | 57% |

- **Hard against Medium** is a small step. With 2 pieces Hard uses the exact win chances of the board without traps, so there is little left to gain from better moves. One die leaves too few choices for a bigger gap.
- **Four players, 2 pieces** (share of all games, against three of the other level): Medium against casual 58%, Medium against Easy 79%, Hard against Medium 53%.
- **Teams:** a Medium team that knows its partner beats one that plays as if alone 59% of the time (8,000 games).

## One piece

With 1 piece there are no choices except the trap cells. So each player hides two traps there (since January 2027): simulated, some trap fires in 70% of the games of casual against Easy instead of 46%, and a game takes 45 rolls instead of 39. The game is close to 50/50 at every level (casual against Easy: 52%).

## Traps

Medium and Hard put their trap where opponents stop often and have far to lose, mostly late on their way. The choice is random among good cells, so that people cannot learn it. Easy picks cells that cost little. With mixed traps every kind is equally likely.

## Cost of Hard

- Preparation (2 players, 2 pieces): about 3.4 s of one core and 37 MB peak memory, on an Apple Silicon Mac. It keeps a 12 MB table.
- A choice took under 10 ms in 500 games of four players with four pieces on the same Mac.
- The ARM server has not been measured.
