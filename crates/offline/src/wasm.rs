//! The door to JavaScript, without a binding generator: text goes in and out
//! through the memory of the module. See web/src/offline/engine.ts.

use std::cell::RefCell;

use rand::RngCore;

use crate::Table;

#[link(wasm_import_module = "env")]
unsafe extern "C" {
    /// `crypto.getRandomValues` over `len` bytes at `ptr`.
    fn random(ptr: *mut u8, len: usize);
}

struct Crypto;

impl RngCore for Crypto {
    fn next_u32(&mut self) -> u32 {
        let mut bytes = [0; 4];
        self.fill_bytes(&mut bytes);
        u32::from_le_bytes(bytes)
    }

    fn next_u64(&mut self) -> u64 {
        let mut bytes = [0; 8];
        self.fill_bytes(&mut bytes);
        u64::from_le_bytes(bytes)
    }

    fn fill_bytes(&mut self, bytes: &mut [u8]) {
        // SAFETY: the range is ours and writable for the time of the call.
        unsafe { random(bytes.as_mut_ptr(), bytes.len()) }
    }
}

thread_local! {
    static TABLE: RefCell<Table> = RefCell::new(Table::new(Box::new(Crypto)));
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<String> = const { RefCell::new(String::new()) };
}

/// Makes room for `len` bytes of text. Write them there, then call `send` or
/// `restore`.
#[unsafe(no_mangle)]
extern "C" fn input(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|bytes| {
        bytes.clear();
        bytes.resize(len, 0);
        bytes.as_mut_ptr()
    })
}

fn take_input() -> String {
    String::from_utf8_lossy(&INPUT.take()).into_owned()
}

/// Keeps the text until the next call and returns its length.
fn give(text: String) -> usize {
    let len = text.len();
    OUTPUT.set(text);
    len
}

/// Where the text of the last call is.
#[unsafe(no_mangle)]
extern "C" fn output() -> *const u8 {
    OUTPUT.with_borrow(|text| text.as_ptr())
}

#[unsafe(no_mangle)]
extern "C" fn send(now: f64) -> usize {
    let text = take_input();
    give(TABLE.with_borrow_mut(|t| t.send(now as u64, &text)))
}

#[unsafe(no_mangle)]
extern "C" fn tick(now: f64) -> usize {
    give(TABLE.with_borrow_mut(|t| t.tick(now as u64)))
}

#[unsafe(no_mangle)]
extern "C" fn pause(now: f64) {
    TABLE.with_borrow_mut(|t| t.pause(now as u64));
}

#[unsafe(no_mangle)]
extern "C" fn wake(now: f64) -> usize {
    give(TABLE.with_borrow_mut(|t| t.wake(now as u64)))
}

/// Empty when there is nothing to save.
#[unsafe(no_mangle)]
extern "C" fn save() -> usize {
    give(TABLE.with_borrow(Table::save).unwrap_or_default())
}

#[unsafe(no_mangle)]
extern "C" fn restore() -> u32 {
    let text = take_input();
    u32::from(TABLE.with_borrow_mut(|t| t.restore(&text)))
}
