//! MACULA's syntax, as `scripts/build-syntax.py` writes it, laid on the words of SBLGNT
//! and OSHB: the two editions differ in a few readings, so each verse is aligned word by word.

use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use grtb::canon::book_by_osis;
use grtb::module::BookContent;
use grtb::text::fold;

pub struct Word {
    number: u32,
    key: String,
    role: String,
    head: u32,
}

pub type Verses = HashMap<(u8, u16, u16), Vec<Word>>;

fn key(text: &str, language: &str) -> String {
    fold(text, language).chars().filter(|c| c.is_alphanumeric()).collect()
}

pub fn read(path: &Path, language: &str) -> Result<Verses, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut out: Verses = HashMap::new();
    for (n, line) in text.lines().enumerate() {
        let f: Vec<&str> = line.split('\t').collect();
        let bad = || format!("{}:{}: expected book, chapter, verse, word, text, role, head", path.display(), n + 1);
        if f.len() != 7 {
            return Err(bad());
        }
        let book = book_by_osis(f[0]).ok_or_else(bad)?.index;
        let number = |s: &str| s.parse::<u32>().map_err(|_| bad());
        out.entry((book, number(f[1])? as u16, number(f[2])? as u16)).or_default().push(Word {
            number: number(f[3])?,
            key: key(f[4], language),
            role: f[5].to_string(),
            head: number(f[6])?,
        });
    }
    Ok(out)
}

/// Pairs of indexes into `a` and `b` whose keys are equal, in order, as many as possible.
fn align(a: &[String], b: &[String]) -> Vec<(usize, usize)> {
    let mut table = vec![vec![0u16; b.len() + 1]; a.len() + 1];
    for i in (0..a.len()).rev() {
        for j in (0..b.len()).rev() {
            table[i][j] = if a[i] == b[j] { table[i + 1][j + 1] + 1 } else { table[i + 1][j].max(table[i][j + 1]) };
        }
    }
    let (mut i, mut j, mut out) = (0, 0, Vec::new());
    while i < a.len() && j < b.len() {
        if a[i] == b[j] {
            out.push((i, j));
            i += 1;
            j += 1;
        } else if table[i + 1][j] >= table[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    out
}

/// Gives each word its role and head; returns how many words got one and how many there are.
pub fn attach(books: &mut BTreeMap<u8, BookContent>, syntax: &Verses, language: &str) -> (usize, usize) {
    let (mut matched, mut total) = (0, 0);
    for (&book, content) in books.iter_mut() {
        let mut start = 0;
        while start < content.words.len() {
            let (chapter, verse) = (content.words[start].chapter, content.words[start].verse);
            let end = start + content.words[start..].iter().take_while(|w| (w.chapter, w.verse) == (chapter, verse)).count();
            total += end - start;
            if let Some(theirs) = syntax.get(&(book, chapter, verse)) {
                let ours: Vec<String> = content.words[start..end].iter().map(|w| key(&w.text, language)).collect();
                let keys: Vec<String> = theirs.iter().map(|w| w.key.clone()).collect();
                let pairs = align(&ours, &keys);
                let position: HashMap<u32, u32> = pairs.iter().map(|&(o, t)| (theirs[t].number, o as u32 + 1)).collect();
                for (o, t) in pairs {
                    let w = &mut content.words[start + o];
                    w.role = theirs[t].role.clone();
                    w.head = position.get(&theirs[t].head).copied().unwrap_or(0);
                    matched += usize::from(!w.role.is_empty());
                }
            }
            start = end;
        }
    }
    (matched, total)
}

#[cfg(test)]
mod tests {
    use super::*;
    use grtb::module::WordRow;

    #[test]
    fn a_reading_the_other_edition_lacks_shifts_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("syntax.tsv");
        std::fs::write(&path, "John\t1\t1\t1\tἘν\tadv\t3\nJohn\t1\t1\t2\tἀρχῇ\tadv\t3\nJohn\t1\t1\t3\tἦν\tv\t0\nJohn\t1\t1\t4\tὁ\ts\t3\nJohn\t1\t1\t5\tλόγος\ts\t3\n").unwrap();
        let john = book_by_osis("John").unwrap().index;
        let word = |text: &str| WordRow { chapter: 1, verse: 1, text: text.into(), ..Default::default() };
        // This edition has no article and an extra word the trees do not know.
        let mut books = BTreeMap::from([(john, BookContent { words: vec![word("Ἐν"), word("ἀρχῇ"), word("ἦν"), word("δέ"), word("λόγος,")], ..Default::default() })]);
        let (matched, total) = attach(&mut books, &read(&path, "grc").unwrap(), "grc");
        assert_eq!((matched, total), (4, 5));
        let got: Vec<(&str, u32)> = books[&john].words.iter().map(|w| (w.role.as_str(), w.head)).collect();
        assert_eq!(got, [("adv", 3), ("adv", 3), ("v", 0), ("", 0), ("s", 3)]);
    }
}
