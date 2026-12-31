//! Text folding for search: case, accents, vowel points and a few spellings.

use unicode_normalization::char::is_combining_mark;
use unicode_normalization::UnicodeNormalization;

/// Folds text so that a query typed without accents or points still matches.
pub fn fold(text: &str, language: &str) -> String {
    let latin = language == "la";
    let mut out = String::with_capacity(text.len());
    let mut decomposed = String::new();
    for first in text.chars() {
        // ASCII needs no decomposition; the rest is decomposed one character at a time, which drops the same marks.
        if first.is_ascii() {
            let lower = first.to_ascii_lowercase();
            out.push(match lower {
                'j' if latin => 'i',
                'v' if latin => 'u',
                other => other,
            });
            continue;
        }
        decomposed.clear();
        decomposed.extend(std::iter::once(first).nfd());
        for ch in decomposed.chars() {
            fold_char(ch, latin, &mut out);
        }
    }
    out
}

fn fold_char(ch: char, latin: bool, out: &mut String) {
    if is_combining_mark(ch) {
        return;
    }
    {
        match ch {
            // Hebrew maqaf and paseq join or separate words.
            '\u{05BE}' | '\u{05C0}' => out.push(' '),
            'ς' => out.push('σ'),
            'æ' | 'Æ' => out.push_str("ae"),
            'œ' | 'Œ' => out.push_str("oe"),
            '\u{2019}' | '\u{2018}' | '\u{02BC}' => out.push('\''),
            _ => {
                for lower in ch.to_lowercase() {
                    let folded = match lower {
                        'j' if latin => 'i',
                        'v' if latin => 'u',
                        other => other,
                    };
                    out.push(folded);
                }
            }
        }
    }
}

/// A folded Greek text for showing: folding makes every sigma the same letter, and the one closing a word is written ς.
pub fn final_sigmas(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    let mut inside = false;
    while let Some(c) = chars.next() {
        let ends = !chars.peek().is_some_and(|n| n.is_alphanumeric());
        out.push(if c == 'σ' && inside && ends { 'ς' } else { c });
        inside = c.is_alphanumeric();
    }
    out
}

/// A printed word without the punctuation around it; vowel points and accents stay.
pub fn bare(word: &str) -> String {
    let keep = |c: char| c.is_alphanumeric() || is_combining_mark(c);
    let start = word.find(keep).unwrap_or(word.len());
    let end = word.rfind(keep).map(|i| i + word[i..].chars().next().map(char::len_utf8).unwrap_or(1)).unwrap_or(start);
    word.get(start..end.max(start)).unwrap_or("").to_string()
}

/// An FTS5 query from what a person typed: words become prefixes, quotes keep phrases.
pub fn fts_query(input: &str, language: &str) -> Option<String> {
    let folded = fold(input, language);
    let mut parts = Vec::new();
    let mut rest = folded.as_str();
    while !rest.is_empty() {
        rest = rest.trim_start();
        if let Some(stripped) = rest.strip_prefix('"') {
            let end = stripped.find('"').unwrap_or(stripped.len());
            let words = tokens(&stripped[..end]);
            if !words.is_empty() {
                parts.push(format!("\"{}\"", words.join(" ")));
            }
            rest = stripped.get(end + 1..).unwrap_or("");
        } else {
            let end = rest.find(|c: char| c.is_whitespace() || c == '"').unwrap_or(rest.len());
            for word in tokens(&rest[..end]) {
                parts.push(format!("\"{word}\"*"));
            }
            rest = &rest[end..];
        }
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join(" "))
    }
}

fn tokens(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_string)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_word_closes_with_its_own_sigma() {
        assert_eq!(final_sigmas("αβυσσοσ"), "αβυσσος");
        assert_eq!(final_sigmas("ιησουσ χριστοσ, σ"), "ιησους χριστος, σ");
    }

    #[test]
    fn folding_a_character_at_a_time_matches_the_whole_text() {
        let whole = |text: &str, latin: bool| {
            let mut out = String::new();
            for ch in text.nfd() {
                fold_char(ch, latin, &mut out);
            }
            out
        };
        for (text, language) in [
            ("Ἐν ἀρχῇ ἦν ὁ λόγος, καὶ ὁ λόγος ἦν πρὸς τὸν θεόν.", "grc"),
            ("בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם", "hbo"),
            ("Jesus Christus vivit, Æternum œconomia", "la"),
            ("Così è: perché l'Uomo’s café naïve Ǆ ﬁ", "it"),
        ] {
            assert_eq!(fold(text, language), whole(text, language == "la"), "{text}");
        }
    }

    #[test]
    fn accents_and_case() {
        assert_eq!(fold("Perché Iddio È", "it"), "perche iddio e");
        assert_eq!(fold("Ἰησοῦς ὁ λόγος", "grc"), "ιησουσ ο λογοσ");
    }

    #[test]
    fn hebrew_points_go() {
        assert_eq!(fold("בְּרֵאשִׁ֖ית בָּרָ֣א", "hbo"), "בראשית ברא");
        assert_eq!(fold("עַל־פְּנֵ֣י", "hbo"), "על פני");
    }

    #[test]
    fn latin_spellings() {
        assert_eq!(fold("Cælum ejus", "la"), fold("caelum eius", "la"));
        assert_eq!(fold("Vivit", "la"), "uiuit");
    }

    #[test]
    fn bare_words() {
        assert_eq!(bare("ἔδωκεν,"), "ἔδωκεν");
        assert_eq!(bare("הָאָֽרֶץ׃"), "הָאָֽרֶץ");
        assert_eq!(bare("(καὶ)"), "καὶ");
        assert_eq!(bare("אָ"), "אָ");
        assert_eq!(bare("..."), "");
    }

    #[test]
    fn queries() {
        assert_eq!(fts_query("luce Dio", "it").unwrap(), "\"luce\"* \"dio\"*");
        assert_eq!(fts_query("\"in principio\" verbum", "la").unwrap(), "\"in principio\" \"uerbum\"*");
        assert!(fts_query("  ,, ", "it").is_none());
    }
}
