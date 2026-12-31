//! Display names of accounts. At least as strict as the server's `clean_name`,
//! so an account name can always be used as the name in a game.

use unicode_normalization::char::is_combining_mark;
use unicode_segmentation::UnicodeSegmentation;

const MAX_CHARS: usize = 16;
/// Marks on one letter.
const MAX_MARKS: usize = 4;

/// One line without control or direction characters. A longer name is cut
/// between whole characters, never inside an emoji or a letter with marks.
/// `None` if nothing visible is left.
pub fn clean_name(raw: &str) -> Option<String> {
    let mut out = String::new();
    let mut marks = 0;
    for c in raw.chars() {
        if c.is_whitespace() {
            if !out.is_empty() && !out.ends_with(' ') {
                out.push(' ');
            }
            continue;
        }
        if is_hidden(c) {
            continue;
        }
        if is_combining_mark(c) {
            marks += 1;
            if marks > MAX_MARKS {
                continue;
            }
        } else if !is_joiner(c) {
            marks = 0;
        }
        out.push(c);
    }
    let mut used = 0;
    let short: String = out
        .graphemes(true)
        .take_while(|g| {
            used += g.chars().count();
            used <= MAX_CHARS
        })
        .collect();
    let short = short.trim_end();
    let visible = |c: char| {
        !(c.is_whitespace() || is_joiner(c) || is_combining_mark(c) || is_blank_letter(c))
    };
    short.chars().any(visible).then(|| short.to_owned())
}

fn is_hidden(c: char) -> bool {
    c.is_control()
        || matches!(
            c,
            '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{feff}'
        )
        || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{fff9}'..='\u{fffb}')
        || matches!(c, '\u{e0000}'..='\u{e007f}')
}

/// Needed by emoji and by Indic and Persian text.
fn is_joiner(c: char) -> bool {
    matches!(c, '\u{200c}' | '\u{200d}')
}

/// Letters that are drawn as nothing.
fn is_blank_letter(c: char) -> bool {
    matches!(
        c,
        '\u{115f}' | '\u{1160}' | '\u{2800}' | '\u{3164}' | '\u{ffa0}'
    )
}

#[cfg(test)]
mod tests {
    use super::clean_name;

    #[test]
    fn names() {
        assert_eq!(clean_name("  Asha \n  Rao ").as_deref(), Some("Asha Rao"));
        assert_eq!(clean_name("a\u{202e}b\0c").as_deref(), Some("abc"));
        assert_eq!(clean_name("स्वप्निल").as_deref(), Some("स्वप्निल"));
        assert_eq!(clean_name(&"x".repeat(50)).unwrap().len(), 16);
        // The family emoji has 7 code points and does not fit any more.
        let long = format!("{}👨‍👩‍👧‍👦", "x".repeat(12));
        assert_eq!(clean_name(&long).unwrap(), "x".repeat(12));
        let accent = format!("{}e\u{301}z", "x".repeat(15));
        assert_eq!(clean_name(&accent).unwrap(), "x".repeat(15));
        for empty in ["", " \t", "\u{200b}", "\u{3164}", "\u{200d}\u{301}"] {
            assert_eq!(clean_name(empty), None, "{empty:?}");
        }
    }
}
