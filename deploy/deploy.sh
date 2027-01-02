#!/usr/bin/env bash
# Builds the client and a static Linux binary on the Mac, then runs them as a
# locked-down container on joracle, behind a small gateway. Running games end, because rooms live in memory.
# Undo: on joracle, unpack the newest ~/trap-ludo.pre_*.tgz and run
# `docker compose up -d --build --remove-orphans` in ~/trap-ludo.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST="${1:-joracle}"
TARGET=aarch64-unknown-linux-musl
# cargo-zigbuild compiles the few C parts (TLS). It finds zig through the ziglang package in ~/zigenv.
export PATH="$HOME/zigenv/bin:$HOME/.cargo/bin:$PATH"
export CARGO_TARGET_DIR="$PWD/target-deploy"

cargo zigbuild --release --locked -p server --target "$TARGET" &
rust=$!
(cd web && npm run build) &
web=$!
wait "$rust"
wait "$web"

ssh "$HOST" 'mkdir -p ~/trap-ludo && cd ~ && if [ -f trap-ludo/server ]; then tar czf "trap-ludo.pre_$(date +%Y_%m_%d_%H%M).tgz" trap-ludo; fi'
rsync -az deploy/Dockerfile deploy/gateway.Dockerfile deploy/gateway.conf deploy/docker-compose.yml "$CARGO_TARGET_DIR/$TARGET/release/server" "$HOST:trap-ludo/"
# Pages that are still open load parts of their own version later, so the files with
# a hash in their name stay for 30 days.
rsync -az --delete --exclude=/assets/ web/dist/ "$HOST:trap-ludo/web/"
rsync -az web/dist/assets/ "$HOST:trap-ludo/web/assets/"
ssh "$HOST" 'find ~/trap-ludo/web/assets -type f -mtime +30 -delete'
ssh "$HOST" 'cd ~/trap-ludo && docker compose up -d --build 2>&1 | tail -3 && for i in $(seq 20); do curl -fsS http://127.0.0.1:5092/healthz && exit 0; sleep 0.5; done; docker compose logs --tail 30; exit 1'
echo
# The new build is up: drop the old pages from Cloudflare's edge.
deploy/purge-cache.sh || { echo "DEPLOYED, BUT THE CACHE PURGE FAILED. Run deploy/purge-cache.sh now." >&2; exit 1; }
