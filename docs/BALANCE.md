# Trap Ludo balance

These numbers come from bot games, not from people. The tool is `crates/bot/src/bin/sim.rs`, and it plays on the real engine. Game length assumes 6 seconds per roll, which is a guess that we should replace with a measured value after real play.

## Result

The standard layout meets every goal with three and four players. With two players it meets the goals for length and fairness, but too few games have a trap that fires when the bots avoid markers.

We recommend one change, for two-player games only: allow markers on offsets 4, 7 and 11 of each side instead of all seven offsets. Keep two snakes and two ladders per side, and keep two dice.

## Layouts compared

Each column is 20,000 games between Medium bots. The standard error of every percentage is at most 0.4 points. "Light" keeps one ladder (2 to 11) and one snake (12 to 3) per side. "None" has traps only. All three use the same marker cells.

| | Standard 2p | Standard 3p | Standard 4p | Light 2p | Light 3p | Light 4p | None 2p | None 3p | None 4p |
|---|---|---|---|---|---|---|---|---|---|
| Turns, median | 34 | 58 | 86 | 34 | 57 | 83 | 39 | 65 | 95 |
| Turns, 10th to 90th percentile | 24-48 | 39-84 | 56-127 | 25-46 | 40-79 | 57-120 | 32-50 | 50-86 | 71-129 |
| Minutes, median | 4.7 | 8.5 | 13.0 | 4.7 | 8.2 | 12.3 | 5.5 | 9.3 | 13.8 |
| Minutes, 10th to 90th percentile | 3.5-6.7 | 5.8-12.2 | 8.5-19.1 | 3.6-6.4 | 5.8-11.5 | 8.4-17.8 | 4.7-6.8 | 7.4-12.3 | 10.4-18.7 |
| Wins of the first mover | 52.4% | 35.0% | 26.4% | 52.1% | 34.7% | 26.0% | 52.4% | 34.5% | 26.3% |
| Lowest and highest seat win rate | 49.3-50.7% | 32.3-34.4% | 24.8-25.1% | 49.9-50.1% | 32.6-34.5% | 24.7-25.2% | 49.5-50.5% | 31.3-37.1% | 24.5-25.5% |
| Games with a trap fired | 26.6% | 71.4% | 93.6% | 23.1% | 65.3% | 90.8% | 10.0% | 45.6% | 80.1% |
| Traps fired per game | 0.29 | 1.05 | 2.12 | 0.25 | 0.92 | 1.87 | 0.10 | 0.57 | 1.39 |
| Bluffs called per game | 0.53 | 1.73 | 3.09 | 0.48 | 1.58 | 2.89 | 0.20 | 1.04 | 2.30 |
| Snakes per game | 2.0 | 3.9 | 6.0 | 0.5 | 1.2 | 2.0 | 0 | 0 | 0 |
| Ladders per game | 12.0 | 20.9 | 31.9 | 8.1 | 13.8 | 21.0 | 0 | 0 | 0 |
| Captures per game | 1.8 | 7.0 | 14.7 | 1.5 | 5.9 | 12.5 | 0.5 | 3.8 | 8.7 |
| Tokens sent home per player | 1.1 | 2.7 | 4.2 | 0.9 | 2.3 | 3.6 | 0.3 | 1.5 | 2.5 |
| Lead changes per game | 4.5 | 7.3 | 10.3 | 4.4 | 7.0 | 9.9 | 5.2 | 7.7 | 10.1 |

A few points follow from this table.

- **Length.** The median meets the goal for every layout. A four-player game is long at the slow end: one standard game in ten takes more than 19 minutes.
- **Fairness.** The first mover wins 1 to 2.5 points more than a fair share. A rematch starts with the next seat, which evens this out. Without snakes and ladders, the third seat of a three-player game wins 37.1% instead of 33.3%, so that layout is less fair.
- **Snakes and ladders help the traps.** They lead tokens onto marker cells. Without them, traps fire much less often between Medium or Hard bots. This is a good reason to keep the standard layout over the light one.
- **Ladders are used five to six times as often as snakes.** Players can choose between two dice and two tokens, so they usually avoid a snake.

## The two-player trap problem

How often a trap fires depends mostly on how carefully the players avoid markers. Easy bots ignore markers, Medium bots fear every marker the same, and Hard bots weigh the chance that a marker is real. We expect people to fall somewhere in this range, but we have not measured it.

The next table shows two-player games only. We tested two smaller sets of marker cells, and a rule with one die instead of a choice between two. Medium columns are 20,000 games, and Easy and Hard columns are 10,000 games. The standard error is at most 0.5 points.

| Two-player variant | Trap fired, Easy | Trap fired, Medium | Trap fired, Hard | Median minutes, Medium |
|---|---|---|---|---|
| Standard (offsets 3, 4, 5, 6, 7, 9, 11) | 73.1% | 26.6% | 45.0% | 4.7 |
| Markers on 4, 7, 11 (recommended) | 85.9% | 36.9% | 53.9% | 4.9 |
| Markers on 7, 11 | 91.0% | 44.3% | 62.1% | 5.1 |
| One die, standard markers | 78.5% | 57.4% | 66.8% | 7.0 |

The recommended change brings Hard games above half and adds about 0.2 minutes. Medium games stay below half, so it improves the problem but does not fully solve it. First-mover wins stay at 51.8%.

- **Markers on 7 and 11 only** fire more often, but leave 8 cells for 3 markers. Placement would then offer little choice.
- **One die** is the only variant that brings Medium games above half. It also removes the main decision of each turn, and a four-player game grows to a median of 16.8 minutes, which misses the goal.

Three-player and four-player games do not need the change. With markers on 4, 7 and 11, a four-player game grows from 13.0 to 13.5 minutes.

A second real trap per player in two-player games may work better. The engine does not support it, so we did not test it. We suggest that you first watch how often traps fire between real people.

## Bot strength

Each pairing is 10,000 two-player games, with seats and first turn rotated. The standard error is at most 0.5 points.

- Hard beats Medium in 67.6% of games.
- Hard beats Easy in 95.2% of games.
- Medium beats Easy in 90.5% of games.

In 12,000 three-player games with one bot of each level, Hard won 63.9%, Medium 33.8% and Easy 2.4%. The step from Easy to Medium is much larger than the step from Medium to Hard.

## Run it again

```
cargo run --release -p bot --bin sim -- --layout standard,light,none --players 2,3,4 --games 20000
cargo run --release -p bot --bin sim -- --players 2 --markers 4,7,11 --games 20000
cargo run --release -p bot --bin sim -- --players 2 --levels hard,medium --games 10000
```

All runs here use seed 1. The same seed gives the same table for any number of threads. `--help` lists the other options.
