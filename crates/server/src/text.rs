//! Cleaning of text that players write: names and chat.

use unicode_normalization::char::is_combining_mark;

use crate::proto::CHAT_MAX;

const MAX_NAME_CHARS: usize = 16;
/// Marks on one letter. Real scripts need up to about four; more only serves
/// to draw over other lines.
const MAX_MARKS: usize = 4;
const BLACK_FLAG: char = '\u{1f3f4}';

/// `None` if nothing visible is left.
pub fn clean_name(raw: &str) -> Option<String> {
    let short: String = clean(raw).chars().take(MAX_NAME_CHARS).collect();
    let short = short.trim_end();
    is_visible(short).then(|| short.to_owned())
}

/// `None` if the text is empty or too long. It is never cut.
pub fn clean_chat(raw: &str) -> Option<String> {
    let text = clean(raw);
    (is_visible(&text) && text.chars().count() <= CHAT_MAX).then_some(text)
}

/// One line without control or direction characters, single spaces, and few
/// marks per letter. All parts of an emoji stay: joiners, variation selectors,
/// skin tones, regional letters, and the tags of flags such as Scotland's.
fn clean(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut marks = 0;
    let mut in_flag = false;
    let mut space = false;
    for c in raw.chars() {
        if c.is_whitespace() {
            space = true;
            continue;
        }
        let is_tag = matches!(c, '\u{e0020}'..='\u{e007f}');
        if is_hidden(c) || (is_tag && !in_flag) {
            continue;
        }
        in_flag = c == BLACK_FLAG || is_tag;
        if is_combining_mark(c) {
            marks += 1;
            if marks > MAX_MARKS {
                continue;
            }
        } else if !is_joiner(c) {
            // A joiner does not start a new letter, so it must not reset the count.
            marks = 0;
        }
        if space && !out.is_empty() {
            out.push(' ');
        }
        space = false;
        out.push(c);
    }
    out
}

fn is_hidden(c: char) -> bool {
    c.is_control()
        || matches!(
            c,
            '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{feff}'
        )
        || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{fff9}'..='\u{fffb}')
}

/// Needed by emoji and by Indic and Persian text.
fn is_joiner(c: char) -> bool {
    matches!(c, '\u{200c}' | '\u{200d}')
}

fn is_visible(text: &str) -> bool {
    let blank = |c: char| {
        c.is_whitespace()
            || is_joiner(c)
            || is_combining_mark(c)
            // Letters that are drawn as nothing.
            || matches!(c, '\u{115f}' | '\u{1160}' | '\u{2800}' | '\u{3164}' | '\u{ffa0}')
    };
    !text.chars().all(blank)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert_eq!(clean_name("  Asha\n\t ").as_deref(), Some("Asha"));
        assert_eq!(clean_name("\u{202e}evil\u{0}").as_deref(), Some("evil"));
        assert_eq!(
            clean_name("अआइईउऊऋएऐओऔकखगघङचछ").unwrap().chars().count(),
            16
        );
        assert_eq!(clean_name(" \u{200d} \u{7}"), None);
        assert_eq!(clean_name("\u{3164}"), None);
        assert_eq!(clean_name(""), None);
    }

    #[test]
    fn chat_keeps_emoji_and_scripts_whole() {
        let same = [
            "👨‍👩‍👧‍👦 👍🏽 🏳️‍🌈 🇮🇳 ❤️‍🔥 1️⃣",
            "🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}!",
            "नमस्ते दोस्तों क्ष्म्य",
            "می\u{200c}خواهم",
            "สวัสดีครับ ที่นี่",
            "Tie\u{302}\u{301}ng Vie\u{323}\u{302}t",
            "<b>&amp;\"\\",
        ];
        for text in same {
            assert_eq!(clean_chat(text).as_deref(), Some(text));
        }
    }

    #[test]
    fn chat_is_cleaned() {
        let is = |raw: &str, clean: &str| assert_eq!(clean_chat(raw).as_deref(), Some(clean));
        is("  hi\r\n\r\nyou\u{2028}there\t ", "hi you there");
        is("a\u{202e}b\u{2066}c\u{2069}\u{200f}\u{0}\u{1b}d", "abcd");
        is(
            &format!("a{}b", "\u{301}".repeat(90)),
            "a\u{301}\u{301}\u{301}\u{301}b",
        );
        // Joiners do not get around the limit on marks.
        let zalgo = clean_chat(&format!("a{}", "\u{301}\u{200d}".repeat(50))).unwrap();
        assert_eq!(zalgo.matches('\u{301}').count(), 4);
        // Tags outside a flag could hide text.
        is("a\u{e0068}\u{e0069}", "a");
        for empty in [
            "",
            " \n ",
            "\u{200b}",
            "\u{200d}\u{fe0f}",
            "\u{2800}",
            "\u{e0041}",
        ] {
            assert_eq!(clean_chat(empty), None, "{empty:?}");
        }
    }

    #[test]
    fn chat_length_is_in_code_points_after_cleaning() {
        let full = "😀".repeat(CHAT_MAX);
        assert_eq!(clean_chat(&format!("  {full}\u{0} ")), Some(full.clone()));
        assert_eq!(clean_chat(&format!("{full}!")), None);
    }
}
