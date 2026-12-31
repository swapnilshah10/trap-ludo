#!/bin/sh
# Builds web/src/offline/trap_ludo.wasm. Run it after a change in crates/engine,
# crates/bot, crates/offline, or in proto.rs and text.rs of crates/server.
set -eu
cd "$(dirname "$0")/../.."
target=wasm32-unknown-unknown
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"

has_target() {
    sysroot=$(rustc --print sysroot 2>/dev/null) && [ -d "$sysroot/lib/rustlib/$target" ]
}
if ! has_target; then
    # Keep the extra compiler target inside this project.
    export RUSTUP_HOME="$CARGO_TARGET_DIR/rustup"
    export RUSTUP_TOOLCHAIN=1.99.1
    has_target || rustup toolchain install "$RUSTUP_TOOLCHAIN" \
        --profile minimal --target "$target" --no-self-update
fi

export CARGO_PROFILE_RELEASE_OPT_LEVEL=s
export CARGO_PROFILE_RELEASE_LTO=fat
export CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1
export CARGO_PROFILE_RELEASE_PANIC=abort
export CARGO_PROFILE_RELEASE_STRIP=symbols
# No local paths in the file.
export RUSTFLAGS="--remap-path-prefix=$PWD=. --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=cargo"
cargo build --release -p offline --lib --target "$target"

out=web/src/offline/trap_ludo.wasm
cp "$CARGO_TARGET_DIR/$target/release/offline.wasm" "$out"
echo "$out: $(wc -c < "$out") bytes, $(gzip -9c "$out" | wc -c) compressed"
