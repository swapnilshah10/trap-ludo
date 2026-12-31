# Sprint 2

The wire types are in `web/src/net/protocol.ts` and `web/src/account/api-types.ts`. They are the contract; change both sides together. A classic game must behave exactly as in v1.

## Room options
`create` takes `options`: `length` (`normal` or `blitz`), `teams`, and `traps` (`classic` or `mixed`). They combine freely, except that `teams` needs 4 players. Missing options mean a classic game. Options stay for rematches.

## Blitz
- The game clock is 2 minutes from the end of placement. Turn limits are shorter and bots play faster.
- When it runs out, the current round is finished so that everyone has had the same number of turns. Then the highest total progress wins. Bringing everything home earlier wins at once.
- Ties: more tokens home, then the token that is furthest, then the player who moved later in the round.

## Teams (2v2)
- Seats 0 and 2 play against 1 and 3. Partners do not capture each other, do not trigger each other's flags, and see which of each other's flags is real, during placement too.
- The first team with 3 tokens home wins. A player with both tokens home is skipped. In blitz, the team totals count.
- Both partners win and lose together, in stats too. An empty seat is filled with a bot.
- The first friend who joins becomes the host's partner. In the lobby the host can swap seats, and anyone can move to an open seat.

## Trap types (`mixed`)
Each player chooses the type of the real trap when placing. The type is secret until it fires.
- `home`: the token goes to its yard, as in the classic game. Gives the victim a bonus roll.
- `freeze`: the token stays; its player misses their next turn. No bonus roll.
- `swap`: the token changes places with a track token of the owner. Only a swap that moves the owner forward and the victim back is allowed; choose the one that gains the owner most. If there is none, it acts as `home`. A swap does not trigger slides, flags or captures. No bonus roll.
- `steal`: the token stays, the victim's turn ends and the owner plays a full turn at once. Then play goes on with the seat after the victim. No bonus roll.
Bots choose types sensibly, without giving away the type or the real flag.

## Daily board
- One solo run per person per day, the same for everyone: one of a few hand-checked layouts, 6 flags of Milo (seat 2, no tokens) of which 2 are real, and a fixed list of dice pairs. The day changes at 00:00 IST. Day 1 is 31 December 2026.
- Bring both tokens home in as few rolls as possible. Every roll counts, bonus rolls have no meaning, and a sprung flag removes only the flags on that cell.
- The secret seed stays on the server: future dice and real flags must never reach a client. The browser never decides the result.
- Leaving and coming back continues the same run. The first finished run counts. A second try gets `already_played`.
- After it: rolls, today's comparison, streak, and a spoiler-free share text.
- Without a database it can still be played, but nothing is saved.

## Stats
- `fakes_believed`: a rival could have landed on one of my fakes with a legal move, and chose a move that lands elsewhere. Count at most once per rival move and only while the fake stands.
- Rivals: record against each person met in online games, by name only. No ids or emails.
- Blitz, teams and mixed games count in the normal totals. Daily runs do not.

## Share card
Drawn in the browser as an image after a game or a daily run, with the moment that mattered ("Milo fell in my trap") and a play link. It uses the system share sheet, with download and copy link as the fallback.

## Offline and install (PWA)
- Installable, with real icons, a manifest, shortcuts (daily, play a bot), and a calm install hint after a finished game, never before.
- Without a connection: games against Easy and Medium bots, pass and play, and the tutorial all work. The Rust engine and bots run in the browser as WebAssembly behind the same messages as the server.
- Offline games are not saved in history. Online rooms and the daily board say clearly that they need a connection.
- A new version never interrupts a running game.

## Languages
English by default, chosen by the player, never switched automatically: Hindi, Marathi, Gujarati. Loaded only when used.

## Quality bar
The home screen keeps one clear main action. A new player must never have to understand options: classic is the default, everything else is one level down. The board stays as light as it is.
