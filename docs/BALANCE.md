# Trap Ludo balance

All players in these numbers are programs, not people. The tool is `crates/bot/src/bin/sim/`, and it plays on the real engine with fair dice. Game length assumes 6 seconds per roll, which is a guess that we should replace with a measured value after real play.

## The standard layout

Each side of the board has one ladder (2 to 9), one snake (12 to 5) and four marker cells (5, 7, 9 and 11). The first version had two ladders (1 to 7, 2 to 11), two snakes (12 to 3, 10 to 4) and seven marker cells per side. We replaced it because the board looked too crowded to understand quickly. The game plays almost the same on the lighter board.

Each column is 20,000 games between Medium bots. The standard error of every percentage is at most 0.4 points.

| | Standard 2p | Standard 3p | Standard 4p | First version 2p | First version 3p | First version 4p |
|---|---|---|---|---|---|---|
| Turns, median (10th to 90th percentile) | 35 (26-48) | 58 (42-80) | 83 (58-115) | 33 (23-47) | 56 (39-80) | 81 (55-116) |
| Minutes, median (10th to 90th percentile) | 5.0 (3.8-6.9) | 8.7 (6.4-11.9) | 12.7 (9.0-17.5) | 4.8 (3.5-6.8) | 8.5 (5.9-12.0) | 12.7 (8.6-18.1) |
| Wins of the first mover | 52.3% | 35.0% | 26.1% | 52.4% | 35.4% | 26.2% |
| Lowest and highest seat win rate | 49.7-50.3% | 30.8-35.2% | 24.8-25.3% | 49.7-50.3% | 31.8-34.4% | 24.5-25.3% |
| Games with a trap fired | 49.3% | 89.8% | 99.5% | 45.1% | 89.9% | 99.5% |
| Traps fired per game | 0.59 | 1.66 | 3.09 | 0.53 | 1.67 | 3.15 |
| Bluffs called per game | 1.06 | 2.52 | 3.85 | 0.98 | 2.49 | 3.85 |
| Snakes per game | 0.6 | 1.4 | 2.4 | 1.7 | 3.6 | 5.9 |
| Ladders per game | 9.1 | 13.0 | 17.1 | 12.3 | 19.5 | 27.2 |
| Captures per game | 1.5 | 4.8 | 9.7 | 1.6 | 5.7 | 11.6 |
| Tokens sent home per player | 1.0 | 2.2 | 3.2 | 1.1 | 2.5 | 3.7 |
| Lead changes per game | 4.3 | 7.0 | 9.4 | 4.4 | 7.1 | 9.8 |

- **Length** meets the goals: 4 to 8 minutes with two players, and under 15 minutes with four. One four-player game in ten takes more than 17.5 minutes.
- **Fairness** is good with two and four players. The first mover wins 1 to 2.5 points more than a fair share, and a rematch starts with the next seat. With three players, the second seat wins 30.8% and the third 35.2%, where 33.3% is fair.
- **Traps** fire in most games with three and four players. With two Medium bots a trap fires in about half of the games. With an Easy bot and a simulated beginner it is 69.4%, because both take less care.

## The first games of a new player

A new player should win 80 to 90% of games against the Easy bot. We have no games of real beginners yet, so the simulator has two stand-ins. **These are simulated beginners, not real people.**

- **Casual** takes a home move, a capture or a yard exit when it can. Otherwise it usually moves the front token with the bigger die. It overlooks snakes and ladders in one turn out of five, and it rarely minds markers.
- **Random** plays any legal move. We use it as a lower limit.

Each row is 20,000 games (10,000 for the Hard bot), with seats and first turn rotated. The standard error is at most 0.4 points.

| Game | The beginner wins | Fair share | Minutes, median | Trap fired |
|---|---|---|---|---|
| Casual against Easy | **88.6%** | 50% | 5.7 | 69.4% |
| Casual against 2 Easy bots | 78.8% | 33% | 9.4 | 95.7% |
| Casual against 3 Easy bots | 71.5% | 25% | 13.7 | 99.6% |
| Random against Easy | 36.6% | 50% | 7.4 | 81.2% |
| Casual against Medium | 24.0% | 50% | 5.1 | 60.4% |
| Casual against Hard | 16.9% | 50% | 5.3 | 68.2% |

Easy reaches this only through its own choices. The dice and the rules are the same for everybody. It mostly plays random moves with a light preference for progress. While it is in the lead, one move in five is clumsy: a short step, a missed capture or ladder, or a walk onto a snake or a marker. So it eases off when it is ahead, which also helps weak players to catch up. A clumsy move never skips a home move.

Check this goal again with real games. If new players win less than 80%, raise `EASY_CLUMSY` in `crates/bot/src/lib.rs`. At 0.4, Casual wins 91.2% and Random 43.9%.

## Bot strength

Medium is now exactly the bot that used to be Hard, and Hard is new. "Old Medium" is the first Medium, kept in the simulator as a baseline. Seats and first turn rotate. The standard error is at most 0.4 points.

| Pairing | Games | Result |
|---|---|---|
| Medium against old Medium, 2 players | 20,000 | Medium wins 64.6% |
| Hard against Medium (the old Hard), 2 players | 20,000 | Hard wins 62.2% |
| Medium against Easy, 2 players | 20,000 | Medium wins 96.5% |
| 2 Medium and 2 old Medium, 4 players | 20,000 | 32.8% per Medium seat, 17.2% per old Medium seat |
| 2 Hard and 2 Medium, 4 players | 10,000 | 28.5% per Hard seat, 21.5% per Medium seat |

- **What makes Hard stronger.** It looks up the exact win chance of a two-player race with captures, and searches a short way ahead over the dice. It also puts its markers where they hurt most, usually at the top of a ladder late in the opponent's lap. On the first layout, the exact chances and the search gave about 7 points in two-player games, and the markers gave about 6 more.
- **The real trap stays secret.** Every level draws it with equal chance from its three markers, so the cells never show which one is real.
- **Limits.** Dice luck decides many games, and Hard gains less with four players.

## Run it again

```
cargo run --release -p bot --bin sim -- --layout standard,first --players 2,3,4 --games 20000
cargo run --release -p bot --bin sim -- --players 2 --levels casual,easy --games 20000
cargo run --release -p bot --bin sim -- --players 2 --levels hard,medium --games 20000
```

All runs here use seed 1. The same seed gives the same table for any number of threads. `--help` lists the other options.
