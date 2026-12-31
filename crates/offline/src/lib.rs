//! The game server in the browser, for one screen without a connection. It
//! speaks the same messages as crates/server, so the client needs no second
//! game screen. Time and random numbers come from the caller.

// The wire types and the cleaning of names are the server's own files.
#[path = "../../server/src/proto.rs"]
#[allow(dead_code)]
mod proto;
#[path = "../../server/src/text.rs"]
mod text;

mod table;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub use table::{CODE, KEY, Table};
