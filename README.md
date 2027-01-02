# Trap Ludo

Ludo with snakes and ladders you can see, and traps you can't. Live at https://ludo.silentkillerop.me

2-4 players: online by link, pass and play on one phone, or against bots.

- `crates/engine`: the rules. No randomness, clock or IO. See `docs/RULES.md`.
- `crates/bot`: bots and the balance simulator. See `docs/BALANCE.md`.
- `crates/server`: rooms, timers, chat and the WebSocket. Also serves the web client.
- `crates/accounts`: Google sign-in, game history and stats in Postgres.
- `web`: the React client. Its look is described in `docs/DESIGN.md`.

The server decides everything. A player never receives another player's real trap.

## Run

    cd web && npm install && npm run build && cd ..
    cargo run --release -p server     # http://localhost:5090

Without `DATABASE_URL` the game runs for guests and saves nothing.

## Test

    cargo test --workspace
    cd web && npm test

The Postgres tests are skipped unless `TEST_DATABASE_URL` points to a throwaway database.

## Deploy

`deploy/deploy.sh` builds on the Mac and restarts the container on joracle. Running games end.
