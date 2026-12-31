//! A word index of the entries of a commentary, dictionary or book, kept beside the pack and never inside it.

use std::path::Path;

use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;

use crate::markup::plain_text;
use crate::module::Module;
use crate::text::fold;

const SCHEMA: &str = "
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE VIRTUAL TABLE body USING fts5(title, text, content='', tokenize='unicode61 remove_diacritics 2');
";
/// Words shown on each side of the first match.
const AROUND: usize = 18;

fn err(e: rusqlite::Error) -> String {
    e.to_string()
}

pub struct EntryIndex {
    db: Connection,
}

/// An entry that matches, with the words around the first match.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct EntryHit {
    pub id: i64,
    pub key: String,
    pub title: String,
    pub snippet: String,
    /// The first passage the entry is about, for commentaries.
    pub span: Option<String>,
}

impl EntryIndex {
    /// The index at `path`, if it is there and finished.
    pub fn open(path: &Path) -> Option<EntryIndex> {
        let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
        db.query_row("SELECT value FROM meta WHERE key = 'complete'", [], |r| r.get::<_, String>(0)).ok()?;
        Some(EntryIndex { db })
    }

    /// Opens the index at `path`, building it first when it is missing or unfinished.
    pub fn open_or_build(module: &Module, path: &Path) -> Result<EntryIndex, String> {
        if let Some(index) = EntryIndex::open(path) {
            return Ok(index);
        }
        let partial = path.with_extension("building");
        let _ = std::fs::remove_file(&partial);
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        {
            let mut db = Connection::open(&partial).map_err(err)?;
            // The file is written aside and renamed when done, so it needs no journal; a small cache keeps parallel builds light.
            db.execute_batch("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -1024;").map_err(err)?;
            db.execute_batch(SCHEMA).map_err(err)?;
            let tx = db.transaction().map_err(err)?;
            let language = module.manifest.language.clone();
            let mut failed = None;
            {
                let mut insert = tx.prepare("INSERT INTO body (rowid, title, text) VALUES (?1, ?2, ?3)").map_err(err)?;
                module.each_entry(|id, title, body| {
                    if failed.is_none() {
                        if let Err(e) = insert.execute(params![id, fold(title, &language), fold(&plain_text(body), &language)]) {
                            failed = Some(e.to_string());
                        }
                    }
                })?;
            }
            if let Some(e) = failed {
                return Err(e);
            }
            tx.execute("INSERT INTO body (body) VALUES ('optimize')", []).map_err(err)?;
            tx.execute("INSERT INTO meta VALUES ('complete', '1')", []).map_err(err)?;
            tx.commit().map_err(err)?;
        }
        std::fs::rename(&partial, path).map_err(|e| e.to_string())?;
        Ok(EntryIndex { db: Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)? })
    }

    /// The entries matching a folded FTS5 query, titles first, then by entry order.
    pub fn search(&self, module: &Module, fts: &str, terms: &[String], limit: u32, offset: u32) -> Result<(u32, Vec<EntryHit>), String> {
        let total: u32 = self.db.query_row("SELECT COUNT(*) FROM body WHERE body MATCH ?1", params![fts], |r| r.get(0)).map_err(err)?;
        let mut stmt = self
            .db
            .prepare("SELECT rowid FROM body WHERE body MATCH ?1 ORDER BY bm25(body, 8.0, 1.0), rowid LIMIT ?2 OFFSET ?3")
            .map_err(err)?;
        let ids: Vec<i64> = stmt.query_map(params![fts, limit, offset], |r| r.get(0)).map_err(err)?.collect::<Result<_, _>>().map_err(err)?;
        let mut hits = Vec::new();
        for id in ids {
            if let Some(row) = module.entry(id)? {
                hits.push(EntryHit {
                    id,
                    snippet: snippet(&plain_text(&row.body), terms, &module.manifest.language),
                    key: row.key,
                    title: row.title,
                    span: row.spans.into_iter().next(),
                });
            }
        }
        Ok((total, hits))
    }
}

/// Runs `f` on every item on up to two threads, heaviest first, and gives the results back in the items' order.
/// A third thread saves little time and costs about 15 MB.
pub fn in_parallel<T: Sync, R: Send>(items: &[T], weight: impl Fn(&T) -> u64, f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let workers = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1).clamp(1, 2).min(items.len().max(1));
    let mut order: Vec<usize> = (0..items.len()).collect();
    order.sort_by_key(|&i| std::cmp::Reverse(weight(&items[i])));
    let next = std::sync::atomic::AtomicUsize::new(0);
    let mut out: Vec<(usize, R)> = std::thread::scope(|scope| {
        let handles: Vec<_> = (0..workers)
            .map(|_| {
                scope.spawn(|| {
                    let mut done = Vec::new();
                    loop {
                        let at = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some(&i) = order.get(at) else { break };
                        done.push((i, f(&items[i])));
                    }
                    done
                })
            })
            .collect();
        handles.into_iter().flat_map(|h| h.join().unwrap_or_default()).collect()
    });
    out.sort_by_key(|(i, _)| *i);
    out.into_iter().map(|(_, r)| r).collect()
}

/// The words around the first one that begins with a search term.
pub fn snippet(text: &str, terms: &[String], language: &str) -> String {
    let words: Vec<&str> = text.split_whitespace().collect();
    let at = words
        .iter()
        .position(|w| {
            let folded = fold(w, language);
            let bare = folded.trim_matches(|c: char| !c.is_alphanumeric());
            terms.iter().any(|t| !t.is_empty() && bare.starts_with(t.as_str()))
        })
        .unwrap_or(0);
    let start = at.saturating_sub(AROUND);
    let end = (at + AROUND + 1).min(words.len());
    let mut out = words[start..end].join(" ");
    if start > 0 {
        out.insert_str(0, "… ");
    }
    if end < words.len() {
        out.push_str(" …");
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parallel_work_comes_back_in_order() {
        let items: Vec<u32> = (0..100).collect();
        assert_eq!(in_parallel(&items, |n| u64::from(*n % 7), |n| n * 2), (0..100).map(|n| n * 2).collect::<Vec<_>>());
        assert!(in_parallel(&Vec::<u32>::new(), |_| 0, |n| *n).is_empty());
    }

    #[test]
    fn the_words_around_the_first_match() {
        let text = (1..=60).map(|n| format!("w{n}")).collect::<Vec<_>>().join(" ");
        let s = snippet(&text.replace("w30", "Agápē"), &["agape".into()], "en");
        assert!(s.starts_with("… w12 "));
        assert!(s.contains("Agápē"));
        assert!(s.ends_with(" w48 …"));
        assert_eq!(snippet("short text", &["none".into()], "en"), "short text");
    }
}
