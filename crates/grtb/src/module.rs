//! The `.grtb` module: one read-only SQLite file per translation, commentary,
//! dictionary, set of cross-references or book.
//!
//! A Bible keeps its verses in its own numbering, named by `versification`.
//! Every other kind keeps its references in the internal scheme, already
//! mapped from the numbering of its source.

use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::canon::{book, books};
use crate::integrity::Report;
use crate::markup::strong_number;
use crate::refs::Ref;
use crate::text::{final_sigmas, fold};

pub const SCHEMA_VERSION: u32 = 5;
pub const EXTENSION: &str = "grtb";
const APPLICATION_ID: i64 = 0x4752_5442;

const SCHEMA: &str = "
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE books (
    id          INTEGER PRIMARY KEY,
    osis        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    abbrev      TEXT NOT NULL,
    testament   TEXT NOT NULL CHECK (testament IN ('OT','NT')),
    deutero     INTEGER NOT NULL DEFAULT 0,
    position    INTEGER NOT NULL,
    chapters    INTEGER NOT NULL
);
CREATE TABLE verses (
    book_id     INTEGER NOT NULL,
    chapter     INTEGER NOT NULL,
    verse       INTEGER NOT NULL,
    text        TEXT NOT NULL,
    paragraph   INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (book_id, chapter, verse)
);
CREATE TABLE notes (
    book_id     INTEGER NOT NULL,
    chapter     INTEGER NOT NULL,
    verse       INTEGER NOT NULL,
    marker      TEXT,
    text        TEXT NOT NULL
);
CREATE TABLE titles (
    book_id     INTEGER NOT NULL,
    chapter     INTEGER NOT NULL,
    verse       INTEGER NOT NULL,
    kind        TEXT NOT NULL DEFAULT 'section',
    text        TEXT NOT NULL
);
CREATE INDEX notes_place ON notes (book_id, chapter, verse);
CREATE INDEX titles_place ON titles (book_id, chapter, verse);
CREATE VIRTUAL TABLE verses_fts USING fts5(text, content='', tokenize='unicode61 remove_diacritics 2');
CREATE TABLE tagged (
    book_id     INTEGER NOT NULL,
    chapter     INTEGER NOT NULL,
    verse       INTEGER NOT NULL,
    markup      TEXT NOT NULL,
    PRIMARY KEY (book_id, chapter, verse)
);
CREATE TABLE lemmas (
    id          INTEGER PRIMARY KEY,
    lemma       TEXT NOT NULL,
    key         TEXT NOT NULL,
    strong      TEXT NOT NULL,
    gloss       TEXT NOT NULL,
    xlit        TEXT NOT NULL
);
CREATE TABLE morphs (
    id          INTEGER PRIMARY KEY,
    code        TEXT NOT NULL,
    features    TEXT NOT NULL
);
CREATE TABLE words (
    book_id     INTEGER NOT NULL,
    chapter     INTEGER NOT NULL,
    verse       INTEGER NOT NULL,
    position    INTEGER NOT NULL,
    text        TEXT NOT NULL,
    lemma       INTEGER,
    morph       INTEGER,
    PRIMARY KEY (book_id, chapter, verse, position)
) WITHOUT ROWID;
CREATE INDEX lemmas_key ON lemmas (key);
CREATE INDEX lemmas_strong ON lemmas (strong);
CREATE INDEX words_lemma ON words (lemma);
CREATE INDEX words_morph ON words (morph);
";

const RESOURCE_SCHEMA: &str = "
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE entries (
    id          INTEGER PRIMARY KEY,
    parent      INTEGER,
    key         TEXT NOT NULL,
    fold        TEXT NOT NULL,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL
);
CREATE TABLE spans (
    entry       INTEGER NOT NULL,
    first       INTEGER NOT NULL,
    last        INTEGER NOT NULL
);
CREATE TABLE links (
    first       INTEGER NOT NULL,
    last        INTEGER NOT NULL,
    position    INTEGER NOT NULL,
    label       TEXT NOT NULL,
    targets     TEXT NOT NULL
);
CREATE INDEX entries_fold ON entries (fold);
CREATE INDEX entries_parent ON entries (parent, id);
CREATE INDEX spans_first ON spans (first, last);
CREATE INDEX links_first ON links (first, last);
CREATE TABLE aliases (
    entry       INTEGER NOT NULL,
    alias       TEXT NOT NULL
);
CREATE INDEX aliases_alias ON aliases (alias);
";

const ATLAS_SCHEMA: &str = "
CREATE TABLE places (
    entry       INTEGER PRIMARY KEY,
    lat         INTEGER NOT NULL,
    lon         INTEGER NOT NULL
);
CREATE TABLE events (
    entry       INTEGER PRIMARY KEY,
    first       INTEGER NOT NULL,
    last        INTEGER NOT NULL
);
CREATE TABLE shapes (
    id          INTEGER PRIMARY KEY,
    kind        TEXT NOT NULL,
    path        TEXT NOT NULL
);
CREATE INDEX events_first ON events (first);
";

const PEOPLE_SCHEMA: &str = "
CREATE TABLE people (
    entry       INTEGER PRIMARY KEY,
    gender      TEXT NOT NULL,
    born        INTEGER,
    died        INTEGER
);
CREATE TABLE relations (
    person      INTEGER NOT NULL,
    relation    TEXT NOT NULL,
    other       INTEGER NOT NULL
);
CREATE INDEX relations_person ON relations (person);
CREATE INDEX relations_other ON relations (other);
";

const RED_SCHEMA: &str = "
CREATE TABLE red (
    book_id     INTEGER NOT NULL,
    chapter     INTEGER NOT NULL,
    verse       INTEGER NOT NULL,
    start       INTEGER NOT NULL,
    end         INTEGER NOT NULL,
    PRIMARY KEY (book_id, chapter, verse, start)
) WITHOUT ROWID;
";

const SYNTAX_SCHEMA: &str = "
CREATE TABLE syntax (
    book_id     INTEGER NOT NULL,
    chapter     INTEGER NOT NULL,
    verse       INTEGER NOT NULL,
    position    INTEGER NOT NULL,
    head        INTEGER NOT NULL,
    role        TEXT NOT NULL,
    PRIMARY KEY (book_id, chapter, verse, position)
) WITHOUT ROWID;
";

/// How one person is kin to another, as a people module stores it.
pub const RELATIONS: [&str; 5] = ["father", "mother", "partner", "child", "sibling"];

/// What a module holds.
pub const KINDS: [&str; 9] = ["bible", "commentary", "dictionary", "crossrefs", "book", "apparatus", "harmony", "atlas", "people"];

/// A reference as one sortable number: book, chapter and verse in fixed places.
pub fn pack(r: Ref) -> i64 {
    r.book as i64 * 1_000_000 + r.chapter as i64 * 1_000 + r.verse as i64
}

pub fn unpack(n: i64) -> Ref {
    Ref::new((n / 1_000_000) as u8, (n / 1_000 % 1_000) as u16, (n % 1_000) as u16)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Manifest {
    /// One of `KINDS`; modules written before schema 2 are Bibles.
    #[serde(default = "bible")]
    pub kind: String,
    pub id: String,
    pub abbreviation: String,
    pub title: String,
    pub language: String,
    pub direction: String,
    pub year: Option<i32>,
    pub canon: String,
    pub versification: String,
    pub license: String,
    pub source: String,
    pub books_present: u32,
    pub source_notes: bool,
    pub schema_version: u32,
    pub generated_at: String,
    pub source_hash: String,
    #[serde(default)]
    pub missing_books: Vec<String>,
    /// SWORD features worth keeping, such as `GreekDef` for a Strong's lexicon.
    #[serde(default)]
    pub features: Vec<String>,
}

fn bible() -> String {
    "bible".into()
}

impl Manifest {
    fn pairs(&self) -> Vec<(&'static str, String)> {
        vec![
            ("kind", self.kind.clone()),
            ("id", self.id.clone()),
            ("abbreviation", self.abbreviation.clone()),
            ("title", self.title.clone()),
            ("language", self.language.clone()),
            ("direction", self.direction.clone()),
            ("year", self.year.map(|y| y.to_string()).unwrap_or_default()),
            ("canon", self.canon.clone()),
            ("versification", self.versification.clone()),
            ("license", self.license.clone()),
            ("source", self.source.clone()),
            ("books_present", self.books_present.to_string()),
            ("source_notes", self.source_notes.to_string()),
            ("schema_version", self.schema_version.to_string()),
            ("generated_at", self.generated_at.clone()),
            ("source_hash", self.source_hash.clone()),
            ("missing_books", serde_json::to_string(&self.missing_books).unwrap()),
            ("features", serde_json::to_string(&self.features).unwrap()),
        ]
    }

    fn from_pairs(map: &BTreeMap<String, String>) -> Result<Manifest, String> {
        let get = |k: &str| map.get(k).cloned().ok_or_else(|| format!("module has no '{k}' in meta"));
        let kind = map.get("kind").cloned().unwrap_or_else(bible);
        if !KINDS.contains(&kind.as_str()) {
            return Err(format!("module kind '{kind}' is not one this version reads"));
        }
        Ok(Manifest {
            kind,
            id: get("id")?,
            abbreviation: get("abbreviation")?,
            title: get("title")?,
            language: get("language")?,
            direction: map.get("direction").cloned().unwrap_or_else(|| "ltr".into()),
            year: map.get("year").and_then(|y| y.parse().ok()),
            canon: get("canon")?,
            versification: get("versification")?,
            license: get("license")?,
            source: map.get("source").cloned().unwrap_or_default(),
            books_present: get("books_present")?.parse().map_err(|_| "bad books_present")?,
            source_notes: get("source_notes")? == "true",
            schema_version: get("schema_version")?.parse().map_err(|_| "bad schema_version")?,
            generated_at: map.get("generated_at").cloned().unwrap_or_default(),
            source_hash: map.get("source_hash").cloned().unwrap_or_default(),
            missing_books: map.get("missing_books").and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default(),
            features: map.get("features").and_then(|s| serde_json::from_str(s).ok()).unwrap_or_default(),
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VerseRow {
    pub chapter: u16,
    pub verse: u16,
    pub text: String,
    pub paragraph: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TitleRow {
    pub chapter: u16,
    pub verse: u16,
    /// `section`, `major`, `psalm` or `summary`.
    pub kind: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NoteRow {
    pub chapter: u16,
    pub verse: u16,
    pub marker: String,
    pub text: String,
}

/// Words of Jesus within a verse, in characters of its text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RedRow {
    pub chapter: u16,
    pub verse: u16,
    pub start: u32,
    pub end: u32,
}

/// A verse with its words tagged, kept for the study of the original languages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TaggedRow {
    pub chapter: u16,
    pub verse: u16,
    /// The verse with `<w lemma=".." morph="..">word</w>` around tagged words.
    pub markup: String,
}

/// One word of a verse with its lemma, Strong's number and morphology, where the source gives them.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct WordRow {
    pub chapter: u16,
    pub verse: u16,
    /// The word as printed, punctuation included.
    pub text: String,
    pub lemma: String,
    /// `G26` or `H7225`.
    pub strong: String,
    pub gloss: String,
    /// The lemma in Latin letters, when the source gives it.
    pub xlit: String,
    /// `scheme:code`, as `morph::features` reads it.
    pub morph: String,
    /// Which morpheme of a Hebrew word carries its lemma.
    pub main: u8,
    /// Position in the verse of the word this one depends on, 0 for none.
    pub head: u32,
    /// What the word does in its clause, empty where the source gives no syntax.
    pub role: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct BookContent {
    pub verses: Vec<VerseRow>,
    pub titles: Vec<TitleRow>,
    pub notes: Vec<NoteRow>,
    pub tagged: Vec<TaggedRow>,
    /// In reading order within each verse.
    pub words: Vec<WordRow>,
    pub red: Vec<RedRow>,
}

impl BookContent {
    pub fn chapters(&self) -> u16 {
        self.verses.iter().map(|v| v.chapter).max().unwrap_or(0)
    }

    /// Orders rows and drops a repeated verse number, keeping the first.
    pub fn tidy(&mut self) {
        self.verses.sort_by_key(|v| (v.chapter, v.verse));
        self.verses.dedup_by_key(|v| (v.chapter, v.verse));
        self.titles.sort_by_key(|t| (t.chapter, t.verse));
        self.notes.sort_by_key(|n| (n.chapter, n.verse));
        self.tagged.sort_by_key(|t| (t.chapter, t.verse));
        self.tagged.dedup_by_key(|t| (t.chapter, t.verse));
        self.words.sort_by_key(|w| (w.chapter, w.verse));
        self.red.sort_by_key(|r| (r.chapter, r.verse, r.start));
    }
}

/// One article of a commentary, dictionary or book.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct EntryContent {
    /// Position of the parent entry in the list, for the sections of a book.
    pub parent: Option<u32>,
    /// Headword of a dictionary, empty elsewhere.
    pub key: String,
    pub title: String,
    /// Markup in the subset described in `markup.rs`.
    pub body: String,
    /// Internal ranges a commentary entry speaks about.
    pub spans: Vec<(Ref, Ref)>,
    /// Other names an entry is found by: `G26`, `H7225`, a lemma.
    pub aliases: Vec<String>,
    /// Latitude and longitude of a place, in hundred-thousandths of a degree.
    pub point: Option<(i32, i32)>,
    /// First and last year of an event, negative before Christ.
    pub years: Option<(i32, i32)>,
    /// What a people module knows of a person besides the verses.
    pub person: Option<Person>,
}

/// A person of the Bible.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Person {
    /// `male`, `female` or empty.
    pub gender: String,
    /// Years of birth and death, negative before Christ.
    pub born: Option<i32>,
    pub died: Option<i32>,
}

/// Kinship between two entries, by their positions in the list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Relation {
    pub person: u32,
    /// One of `RELATIONS`.
    pub relation: String,
    pub other: u32,
}

/// The references one verse sends the reader to, under one heading.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LinkGroup {
    pub first: Ref,
    pub last: Ref,
    pub label: String,
    pub targets: Vec<(Ref, Ref)>,
}

/// Writes a range the way `refs::parse_range` reads it back.
pub fn range_osis(a: Ref, b: Ref) -> String {
    if a == b {
        a.osis()
    } else {
        format!("{}-{}", a.osis(), b.osis())
    }
}

/// Everything needed to write a module, books keyed by canon index.
#[derive(Debug, Clone)]
pub struct ModuleContent {
    pub manifest: Manifest,
    pub books: BTreeMap<u8, BookContent>,
    pub integrity: Option<Report>,
    pub entries: Vec<EntryContent>,
    pub links: Vec<LinkGroup>,
    /// Outlines of a map: kind (`land`, `lake`, `river`) and SVG path data in map units.
    pub shapes: Vec<(String, String)>,
    pub relations: Vec<Relation>,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Writes a module. The same content always gives the same bytes.
pub fn write(path: &Path, content: &ModuleContent) -> Result<(), String> {
    let staging = path.with_extension("grtb-building");
    let _ = std::fs::remove_file(&staging);
    let _ = std::fs::remove_file(path);
    {
        let db = Connection::open(&staging).map_err(err)?;
        db.execute_batch("PRAGMA page_size = 4096; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;").map_err(err)?;
        let bible = content.manifest.kind == "bible";
        db.execute_batch(if bible { SCHEMA } else { RESOURCE_SCHEMA }).map_err(err)?;
        db.pragma_update(None, "user_version", SCHEMA_VERSION).map_err(err)?;
        db.pragma_update(None, "application_id", APPLICATION_ID).map_err(err)?;
        let tx = db.unchecked_transaction().map_err(err)?;

        // A module declares the oldest schema that reads it, so 0.2 still opens what needs nothing newer.
        let mut manifest = content.manifest.clone();
        let needs_words = content.books.values().any(|b| !b.words.is_empty()) || content.entries.iter().any(|e| !e.aliases.is_empty());
        let atlas = content.entries.iter().any(|e| e.point.is_some() || e.years.is_some()) || !content.shapes.is_empty();
        let people = content.entries.iter().any(|e| e.person.is_some()) || !content.relations.is_empty();
        let syntax = content.books.values().any(|b| b.words.iter().any(|w| !w.role.is_empty()));
        manifest.schema_version = manifest.schema_version.min(if people || syntax || manifest.kind == "people" {
            5
        } else if atlas || KINDS[5..].contains(&manifest.kind.as_str()) {
            4
        } else if needs_words {
            3
        } else {
            2
        });
        if atlas {
            db.execute_batch(ATLAS_SCHEMA).map_err(err)?;
        }
        if people {
            db.execute_batch(PEOPLE_SCHEMA).map_err(err)?;
        }
        if syntax {
            db.execute_batch(SYNTAX_SCHEMA).map_err(err)?;
        }
        // Older readers pass the table by, and show the words of Jesus in black.
        if content.books.values().any(|b| !b.red.is_empty()) {
            db.execute_batch(RED_SCHEMA).map_err(err)?;
        }
        let mut meta: Vec<(String, String)> = manifest.pairs().into_iter().map(|(k, v)| (k.to_string(), v)).collect();
        if let Some(report) = &content.integrity {
            meta.push(("integrity".into(), serde_json::to_string(report).map_err(err)?));
        }
        meta.sort();
        for (k, v) in &meta {
            tx.execute("INSERT INTO meta (key, value) VALUES (?1, ?2)", params![k, v]).map_err(err)?;
        }

        if !bible {
            write_resources(&tx, content)?;
        }
        let language = content.manifest.language.as_str();
        let mut lemma_ids: HashMap<LemmaKey, i64> = HashMap::new();
        let mut morph_ids: HashMap<(String, u8), i64> = HashMap::new();
        for (index, body) in content.books.iter().filter(|_| bible) {
            let b = book(*index).ok_or_else(|| format!("no canon book {index}"))?;
            let (name, abbrev) = b.name_in(language);
            tx.execute(
                "INSERT INTO books (id, osis, name, abbrev, testament, deutero, position, chapters)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![b.index, b.osis, name, abbrev, b.testament, b.deutero as i32, b.index, body.chapters()],
            )
            .map_err(err)?;
            for v in &body.verses {
                tx.execute(
                    "INSERT INTO verses (book_id, chapter, verse, text, paragraph) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![b.index, v.chapter, v.verse, v.text, v.paragraph as i32],
                )
                .map_err(err)?;
                let rowid = tx.last_insert_rowid();
                tx.execute(
                    "INSERT INTO verses_fts (rowid, text) VALUES (?1, ?2)",
                    params![rowid, fold(&v.text, language)],
                )
                .map_err(err)?;
            }
            for t in &body.titles {
                tx.execute(
                    "INSERT INTO titles (book_id, chapter, verse, kind, text) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![b.index, t.chapter, t.verse, t.kind, t.text],
                )
                .map_err(err)?;
            }
            for n in &body.notes {
                tx.execute(
                    "INSERT INTO notes (book_id, chapter, verse, marker, text) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![b.index, n.chapter, n.verse, n.marker, n.text],
                )
                .map_err(err)?;
            }
            for r in &body.red {
                tx.execute(
                    "INSERT OR IGNORE INTO red (book_id, chapter, verse, start, end) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![b.index, r.chapter, r.verse, r.start, r.end],
                )
                .map_err(err)?;
            }
            for t in &body.tagged {
                tx.execute(
                    "INSERT INTO tagged (book_id, chapter, verse, markup) VALUES (?1, ?2, ?3, ?4)",
                    params![b.index, t.chapter, t.verse, t.markup],
                )
                .map_err(err)?;
            }
            write_words(&tx, b.index, &body.words, language, &mut lemma_ids, &mut morph_ids)?;
        }
        if bible {
            tx.execute("INSERT INTO verses_fts (verses_fts) VALUES ('optimize')", []).map_err(err)?;
        }
        tx.commit().map_err(err)?;
        let target = path.to_str().ok_or("module path is not valid UTF-8")?;
        db.execute("VACUUM INTO ?1", params![target]).map_err(err)?;
    }
    std::fs::remove_file(&staging).map_err(err)?;
    Ok(())
}

type LemmaKey = (String, String, String, String);

fn write_words(
    tx: &rusqlite::Transaction,
    book: u8,
    words: &[WordRow],
    language: &str,
    lemma_ids: &mut HashMap<LemmaKey, i64>,
    morph_ids: &mut HashMap<(String, u8), i64>,
) -> Result<(), String> {
    let mut position = 0u32;
    let mut at = (0u16, 0u16);
    for w in words {
        if (w.chapter, w.verse) != at {
            at = (w.chapter, w.verse);
            position = 0;
        }
        position += 1;
        let lemma = if w.lemma.is_empty() && w.strong.is_empty() {
            None
        } else {
            let key = (w.lemma.clone(), w.strong.clone(), w.gloss.clone(), w.xlit.clone());
            let next = lemma_ids.len() as i64 + 1;
            let id = *lemma_ids.entry(key).or_insert(next);
            if id == next {
                tx.execute(
                    "INSERT INTO lemmas (id, lemma, key, strong, gloss, xlit) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![id, w.lemma, fold(&w.lemma, language), w.strong, w.gloss, w.xlit],
                )
                .map_err(err)?;
            }
            Some(id)
        };
        let morph = if w.morph.is_empty() {
            None
        } else {
            let next = morph_ids.len() as i64 + 1;
            let id = *morph_ids.entry((w.morph.clone(), w.main)).or_insert(next);
            if id == next {
                let features = crate::morph::features(&w.morph, w.main as usize).unwrap_or_default();
                tx.execute("INSERT INTO morphs (id, code, features) VALUES (?1, ?2, ?3)", params![id, w.morph, features])
                    .map_err(err)?;
            }
            Some(id)
        };
        tx.execute(
            "INSERT INTO words (book_id, chapter, verse, position, text, lemma, morph) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![book, w.chapter, w.verse, position, w.text, lemma, morph],
        )
        .map_err(err)?;
        if !w.role.is_empty() {
            tx.execute(
                "INSERT INTO syntax (book_id, chapter, verse, position, head, role) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![book, w.chapter, w.verse, position, w.head, w.role],
            )
            .map_err(err)?;
        }
    }
    Ok(())
}

fn write_resources(tx: &rusqlite::Transaction, content: &ModuleContent) -> Result<(), String> {
    let language = content.manifest.language.as_str();
    for (i, e) in content.entries.iter().enumerate() {
        let id = i as i64 + 1;
        let parent = e.parent.map(|p| p as i64 + 1);
        tx.execute(
            "INSERT INTO entries (id, parent, key, fold, title, body) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, parent, e.key, fold(e.key.trim(), language), e.title, e.body],
        )
        .map_err(err)?;
        for (a, b) in &e.spans {
            tx.execute("INSERT INTO spans (entry, first, last) VALUES (?1, ?2, ?3)", params![id, pack(*a), pack(*b)])
                .map_err(err)?;
        }
        for alias in &e.aliases {
            tx.execute("INSERT INTO aliases (entry, alias) VALUES (?1, ?2)", params![id, fold(alias.trim(), language)])
                .map_err(err)?;
        }
        if let Some((lat, lon)) = e.point {
            tx.execute("INSERT INTO places (entry, lat, lon) VALUES (?1, ?2, ?3)", params![id, lat, lon]).map_err(err)?;
        }
        if let Some((first, last)) = e.years {
            tx.execute("INSERT INTO events (entry, first, last) VALUES (?1, ?2, ?3)", params![id, first, last]).map_err(err)?;
        }
        if let Some(p) = &e.person {
            tx.execute("INSERT INTO people (entry, gender, born, died) VALUES (?1, ?2, ?3, ?4)", params![id, p.gender, p.born, p.died])
                .map_err(err)?;
        }
    }
    let count = content.entries.len() as u32;
    for r in &content.relations {
        if r.person >= count || r.other >= count || !RELATIONS.contains(&r.relation.as_str()) {
            return Err(format!("bad relation {} {} {}", r.person, r.relation, r.other));
        }
        tx.execute(
            "INSERT INTO relations (person, relation, other) VALUES (?1, ?2, ?3)",
            params![r.person as i64 + 1, r.relation, r.other as i64 + 1],
        )
        .map_err(err)?;
    }
    for (i, (kind, path)) in content.shapes.iter().enumerate() {
        tx.execute("INSERT INTO shapes (id, kind, path) VALUES (?1, ?2, ?3)", params![i as i64 + 1, kind, path]).map_err(err)?;
    }
    for (i, l) in content.links.iter().enumerate() {
        let targets = l.targets.iter().map(|(a, b)| range_osis(*a, *b)).collect::<Vec<_>>().join(" ");
        tx.execute(
            "INSERT INTO links (first, last, position, label, targets) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![pack(l.first), pack(l.last), i as i64, l.label, targets],
        )
        .map_err(err)?;
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BookInfo {
    pub index: u8,
    pub osis: String,
    pub name: String,
    pub abbrev: String,
    pub chapters: u16,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Chapter {
    pub verses: Vec<VerseRow>,
    pub titles: Vec<TitleRow>,
    pub notes: Vec<NoteRow>,
    pub red: Vec<RedRow>,
}

/// An entry as the interface reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EntryRow {
    pub id: i64,
    pub parent: Option<i64>,
    pub key: String,
    pub title: String,
    pub body: String,
    /// Internal ranges, as `Gen.1.1` or `Gen.1.1-Gen.1.3`; verse 0 is a chapter introduction.
    pub spans: Vec<String>,
}

/// A line in a list of keys or sections.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Heading {
    pub id: i64,
    pub key: String,
    pub title: String,
    pub children: u32,
}

/// A word as the interface reads it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WordView {
    pub verse: u16,
    pub position: u32,
    pub text: String,
    pub lemma: String,
    pub strong: String,
    pub gloss: String,
    pub morph: String,
    pub features: String,
    pub xlit: String,
    /// Position of the word this one depends on, 0 for none or where the module has no syntax.
    pub head: u32,
    pub role: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Occurrence {
    pub book: u8,
    pub chapter: u16,
    pub verse: u16,
    pub position: u32,
    pub text: String,
    pub features: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LemmaRow {
    pub id: i64,
    pub lemma: String,
    pub strong: String,
    pub gloss: String,
    pub xlit: String,
}

/// Book, chapter and verse, with the positions of the words that matched there.
pub type WordMatch = (u8, u16, u16, Vec<u32>);

/// What a word must be to match: some lemmas, a features pattern, a printed form.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WordFilter {
    pub lemma_ids: Vec<i64>,
    pub features: Option<String>,
    pub text: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Hit {
    pub book: u8,
    pub chapter: u16,
    pub verse: u16,
    pub text: String,
}

/// A place on the map.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlaceView {
    pub id: i64,
    pub key: String,
    pub title: String,
    pub lat: f64,
    pub lon: f64,
    /// Verses citing it, in the range asked or in the whole Bible.
    pub count: u32,
}

/// A person in a list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PersonView {
    pub id: i64,
    pub title: String,
    pub gender: String,
    pub born: Option<i32>,
    pub died: Option<i32>,
    /// Verses naming them, in the range asked or in the whole Bible.
    pub count: u32,
}

/// A section of a book that cites a verse, with the titles of the sections above it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Cited {
    pub id: i64,
    pub key: String,
    pub title: String,
    /// Outermost first.
    pub path: Vec<String>,
}

/// A person with their family.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PersonPage {
    pub person: PersonView,
    /// Relation and the relative, in the order of `RELATIONS`, then of the list.
    pub family: Vec<(String, PersonView)>,
}

/// An event on the timeline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EventView {
    pub id: i64,
    pub title: String,
    pub first: i32,
    pub last: i32,
    /// The verses that tell it, from first to last.
    pub span: String,
}

/// The SHA-256 of a module's schema, meta and rows, the signature left out, in a fixed order.
pub fn content_digest(db: &Connection) -> Result<[u8; 32], String> {
    use sha2::{Digest, Sha256};
    let mut hash = Sha256::new();
    let mut put = |tag: u8, bytes: &[u8]| {
        hash.update([tag]);
        hash.update((bytes.len() as u64).to_le_bytes());
        hash.update(bytes);
    };
    let mut stmt = db.prepare("SELECT type, name, COALESCE(sql, '') FROM sqlite_master ORDER BY name").map_err(err)?;
    let objects: Vec<(String, String, String)> =
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(err)?.collect::<Result<_, _>>().map_err(err)?;
    drop(stmt);
    for (kind, name, sql) in &objects {
        put(1, name.as_bytes());
        put(2, sql.as_bytes());
        // The search index is built from the verses, and its shadow tables hold nothing of their own.
        if kind != "table" || name.starts_with("sqlite_") || name.starts_with("verses_fts") || sql.contains("VIRTUAL") {
            continue;
        }
        let columns: Vec<String> = {
            let mut info = db.prepare(&format!("SELECT name FROM pragma_table_info('{}')", name.replace('\'', "''"))).map_err(err)?;
            let found = info.query_map([], |r| r.get(0)).map_err(err)?.collect::<Result<_, _>>().map_err(err)?;
            found
        };
        let order = columns.iter().map(|c| format!("\"{}\"", c.replace('"', "\"\""))).collect::<Vec<_>>().join(", ");
        let filter = if name == "meta" { " WHERE key <> 'signature'" } else { "" };
        let mut rows = db.prepare(&format!("SELECT {order} FROM \"{name}\"{filter} ORDER BY {order}")).map_err(err)?;
        let mut cursor = rows.query([]).map_err(err)?;
        while let Some(row) = cursor.next().map_err(err)? {
            for i in 0..columns.len() {
                match row.get_ref(i).map_err(err)? {
                    rusqlite::types::ValueRef::Null => put(3, &[]),
                    rusqlite::types::ValueRef::Integer(n) => put(4, &n.to_le_bytes()),
                    rusqlite::types::ValueRef::Real(f) => put(5, &f.to_le_bytes()),
                    rusqlite::types::ValueRef::Text(t) => put(6, t),
                    rusqlite::types::ValueRef::Blob(b) => put(7, b),
                }
            }
            put(8, &[]);
        }
    }
    Ok(hash.finalize().into())
}

/// An open module.
pub struct Module {
    db: Connection,
    pub manifest: Manifest,
    pub integrity: Option<Report>,
    /// The passages of each entry, read in one pass the first time one is asked for: `spans` has no index by entry.
    spans: std::cell::OnceCell<std::collections::HashMap<i64, Vec<(i64, i64)>>>,
}

impl Module {
    pub fn open(path: &Path) -> Result<Module, String> {
        let uri = format!("file:{}?immutable=1", path.to_str().ok_or("module path is not valid UTF-8")?);
        let db = Connection::open_with_flags(
            uri,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_URI | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|e| format!("cannot open {}: {e}", path.display()))?;
        // A module is a file from elsewhere: nothing in its schema may run functions.
        db.execute_batch("PRAGMA trusted_schema = OFF;").map_err(err)?;
        let id: i64 = db
            .query_row("PRAGMA application_id", [], |r| r.get(0))
            .map_err(|_| format!("{} is not a GRT Bible module", path.display()))?;
        if id != APPLICATION_ID {
            return Err(format!("{} is not a GRT Bible module", path.display()));
        }
        let mut stmt = db.prepare("SELECT key, value FROM meta").map_err(err)?;
        let map: BTreeMap<String, String> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        drop(stmt);
        let manifest = Manifest::from_pairs(&map)?;
        if manifest.schema_version > SCHEMA_VERSION {
            return Err(format!("{} needs a newer GRT Bible (schema {})", path.display(), manifest.schema_version));
        }
        let integrity = map.get("integrity").and_then(|s| serde_json::from_str(s).ok());
        let module = Module { db, manifest, integrity, spans: std::cell::OnceCell::new() };
        module.check_tables()?;
        Ok(module)
    }

    /// Refuses a file whose tables do not match its kind, before anything is read from it.
    fn check_tables(&self) -> Result<(), String> {
        let needed: &[&str] = if self.manifest.kind == "bible" {
            &["books", "verses", "notes", "titles", "verses_fts"]
        } else {
            &["entries", "spans", "links"]
        };
        // Views and triggers have no place in a module, and a view named like a table could do anything.
        let foreign: Option<String> = self
            .db
            .query_row("SELECT name FROM sqlite_master WHERE type IN ('view', 'trigger') LIMIT 1", [], |r| r.get(0))
            .optional()
            .map_err(err)?;
        if let Some(name) = foreign {
            return Err(format!("the module holds a view or trigger ('{name}'), which no module needs"));
        }
        for table in needed {
            let found = self
                .db
                .query_row("SELECT 1 FROM sqlite_master WHERE name = ?1 AND type = 'table'", params![table], |_| Ok(()))
                .optional()
                .map_err(err)?;
            if found.is_none() {
                return Err(format!("the module has no '{table}' table"));
            }
        }
        Ok(())
    }

    pub fn kind(&self) -> &str {
        &self.manifest.kind
    }

    /// Whether SQLite finds the file sound.
    pub fn quick_check(&self) -> Result<(), String> {
        let answer: String = self.db.query_row("PRAGMA quick_check", [], |r| r.get(0)).map_err(err)?;
        if answer == "ok" {
            Ok(())
        } else {
            Err(format!("the module file is damaged: {answer}"))
        }
    }

    /// The tagged form of a verse, for modules that keep one.
    pub fn tagged(&self, book: u8, chapter: u16, verse: u16) -> Result<Option<String>, String> {
        let has = self
            .db
            .query_row("SELECT 1 FROM sqlite_master WHERE name = 'tagged'", [], |_| Ok(()))
            .optional()
            .map_err(err)?;
        if has.is_none() {
            return Ok(None);
        }
        self.db
            .query_row(
                "SELECT markup FROM tagged WHERE book_id = ?1 AND chapter = ?2 AND verse = ?3",
                params![book, chapter, verse],
                |r| r.get(0),
            )
            .optional()
            .map_err(err)
    }

    pub fn entry_count(&self) -> Result<u32, String> {
        if self.kind() == "bible" {
            return Ok(0);
        }
        let table = if self.kind() == "crossrefs" { "links" } else { "entries" };
        self.db.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0)).map_err(err)
    }

    fn spans_of(&self, id: i64) -> Result<Vec<String>, String> {
        if self.spans.get().is_none() {
            let mut all: std::collections::HashMap<i64, Vec<(i64, i64)>> = std::collections::HashMap::new();
            let mut stmt = self.db.prepare("SELECT entry, first, last FROM spans ORDER BY entry, first, rowid").map_err(err)?;
            let mut rows = stmt.query([]).map_err(err)?;
            while let Some(row) = rows.next().map_err(err)? {
                all.entry(row.get(0).map_err(err)?).or_default().push((row.get(1).map_err(err)?, row.get(2).map_err(err)?));
            }
            let _ = self.spans.set(all);
        }
        let found = self.spans.get().and_then(|all| all.get(&id));
        Ok(found.map(|list| list.iter().map(|&(a, b)| range_osis(unpack(a), unpack(b))).collect()).unwrap_or_default())
    }

    fn entry_rows(&self, sql: &str, args: impl rusqlite::Params) -> Result<Vec<EntryRow>, String> {
        let mut stmt = self.db.prepare_cached(sql).map_err(err)?;
        let rows: Vec<(i64, Option<i64>, String, String, String)> = stmt
            .query_map(args, |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        rows.into_iter()
            .map(|(id, parent, key, title, body)| Ok(EntryRow { id, parent, key, title: self.label(id, title)?, body, spans: self.spans_of(id)? }))
            .collect()
    }

    /// A title that is only a SWORD number, as `00025`, shown by its Strong's number and word instead.
    fn label(&self, id: i64, title: String) -> Result<String, String> {
        if title.is_empty() || !title.bytes().all(|b| b.is_ascii_digit()) || !self.has_table("aliases")? {
            return Ok(title);
        }
        if title.bytes().all(|b| b == b'0') {
            return Ok("Introduction".into());
        }
        let mut stmt = self.db.prepare_cached("SELECT alias FROM aliases WHERE entry = ?1 ORDER BY rowid").map_err(err)?;
        let aliases: Vec<String> = stmt.query_map(params![id], |r| r.get(0)).map_err(err)?.collect::<Result<_, _>>().map_err(err)?;
        let number = aliases.iter().find(|a| strong_number(a).as_deref() == Some(&a.to_uppercase()));
        let word = aliases.iter().find(|a| !a.is_ascii());
        Ok(match (number, word) {
            (Some(n), Some(w)) => format!("{} {}", n.to_uppercase(), final_sigmas(w)),
            (Some(n), None) => n.to_uppercase(),
            _ => title,
        })
    }

    /// Calls `f` with the id, title and body of every entry, in id order.
    pub fn each_entry(&self, mut f: impl FnMut(i64, &str, &str)) -> Result<(), String> {
        let mut stmt = self.db.prepare("SELECT id, title, body FROM entries ORDER BY id").map_err(err)?;
        let mut rows = stmt.query([]).map_err(err)?;
        while let Some(row) = rows.next().map_err(err)? {
            let (id, title, body): (i64, String, String) = (row.get(0).map_err(err)?, row.get(1).map_err(err)?, row.get(2).map_err(err)?);
            f(id, &title, &body);
        }
        Ok(())
    }

    pub fn entry(&self, id: i64) -> Result<Option<EntryRow>, String> {
        Ok(self.entry_rows("SELECT id, parent, key, title, body FROM entries WHERE id = ?1", params![id])?.pop())
    }

    /// Commentary entries about a verse, with the introductions of its chapter and book.
    pub fn entries_at(&self, r: Ref) -> Result<Vec<EntryRow>, String> {
        let v = pack(r);
        let chapter = pack(Ref::new(r.book, r.chapter, 0));
        let whole = pack(Ref::new(r.book, 0, 0));
        self.entry_rows(
            "SELECT id, parent, key, title, body FROM entries WHERE id IN (
                 SELECT entry FROM spans WHERE (first BETWEEN ?1 AND ?2 AND last >= ?2) OR first = ?3 OR first = ?4)
             ORDER BY id",
            params![whole, v, chapter, whole],
        )
    }

    /// Entries with a span that overlaps a passage of one book, in the order of the passage.
    pub fn entries_over(&self, first: Ref, last: Ref) -> Result<Vec<EntryRow>, String> {
        let (low, a, b) = (pack(Ref::new(first.book, 0, 0)), pack(first), pack(last));
        self.entry_rows(
            "SELECT e.id, e.parent, e.key, e.title, e.body FROM entries e JOIN (
                 SELECT entry, MIN(first) AS start FROM spans WHERE first BETWEEN ?1 AND ?3 AND last >= ?2 GROUP BY entry) s ON s.entry = e.id
             ORDER BY s.start, e.id",
            params![low, a, b],
        )
    }

    /// How many sections cite a verse, and the first of them in the book's order, without their text.
    pub fn citing(&self, r: Ref, limit: u32) -> Result<(u32, Vec<Cited>), String> {
        let (low, v) = (pack(Ref::new(r.book, 0, 0)), pack(r));
        const CITING: &str = "SELECT DISTINCT entry FROM spans WHERE first BETWEEN ?1 AND ?2 AND last >= ?2";
        let total: u32 = self.db.query_row(&format!("SELECT COUNT(*) FROM ({CITING})"), params![low, v], |row| row.get(0)).map_err(err)?;
        let mut stmt = self
            .db
            .prepare_cached(&format!("SELECT id, key, title, parent FROM entries WHERE id IN ({CITING}) ORDER BY id LIMIT ?3"))
            .map_err(err)?;
        let rows: Vec<(i64, String, String, Option<i64>)> = stmt
            .query_map(params![low, v, limit], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)))
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        let mut up = self.db.prepare_cached("SELECT parent, title FROM entries WHERE id = ?1").map_err(err)?;
        let mut out = Vec::new();
        for (id, key, title, mut parent) in rows {
            let mut path = Vec::new();
            while let Some(p) = parent {
                let (next, t): (Option<i64>, String) = up.query_row(params![p], |row| Ok((row.get(0)?, row.get(1)?))).map_err(err)?;
                path.push(t);
                parent = next;
                if path.len() > 8 {
                    break;
                }
            }
            path.reverse();
            out.push(Cited { id, key, title, path });
        }
        Ok((total, out))
    }

    /// Dictionary entries that cite a verse, in the order of the dictionary.
    pub fn entries_citing(&self, r: Ref, limit: u32) -> Result<Vec<Heading>, String> {
        let v = pack(r);
        let whole = pack(Ref::new(r.book, 0, 0));
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT id, key, title FROM entries WHERE id IN (
                     SELECT entry FROM spans WHERE first BETWEEN ?1 AND ?2 AND last >= ?2)
                 ORDER BY fold, id LIMIT ?3",
            )
            .map_err(err)?;
        let rows: Vec<(i64, String, String)> = stmt
            .query_map(params![whole, v, limit], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        rows.into_iter().map(|(id, key, title)| Ok(Heading { id, key, title: self.label(id, title)?, children: 0 })).collect()
    }

    /// The first entry about a verse at or after the given one, to step through a commentary.
    pub fn next_span(&self, after: Ref, forward: bool) -> Result<Option<String>, String> {
        let sql = if forward {
            "SELECT first FROM spans WHERE first > ?1 AND first % 1000 > 0 ORDER BY first LIMIT 1"
        } else {
            "SELECT first FROM spans WHERE first < ?1 AND first % 1000 > 0 ORDER BY first DESC LIMIT 1"
        };
        let found: Option<i64> = self.db.query_row(sql, params![pack(after)], |r| r.get(0)).optional().map_err(err)?;
        Ok(found.map(|n| unpack(n).osis()))
    }

    /// Headwords or aliases starting with the folded text, in the order of the module; a bare number finds G and H numbers.
    pub fn lookup(&self, text: &str, limit: u32) -> Result<Vec<Heading>, String> {
        let folded = fold(text.trim(), &self.manifest.language);
        let rows: Vec<(i64, String, String)> = if folded.is_empty() || !self.has_table("aliases")? {
            let mut stmt = self
                .db
                .prepare_cached(
                    "SELECT id, key, title FROM entries WHERE fold >= ?1 AND fold < ?1 || char(1114111) ORDER BY fold, id LIMIT ?2",
                )
                .map_err(err)?;
            let found = stmt.query_map(params![folded, limit], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(err)?;
            found.collect::<Result<_, _>>().map_err(err)?
        } else {
            let number = folded.trim_start_matches('0');
            let (greek, hebrew) = if folded.bytes().all(|b| b.is_ascii_digit()) && !number.is_empty() {
                (format!("g{number}"), format!("h{number}"))
            } else {
                (folded.clone(), folded.clone())
            };
            let mut stmt = self
                .db
                .prepare_cached(
                    "SELECT id, key, title FROM entries WHERE id IN (
                         SELECT id FROM entries WHERE fold >= ?1 AND fold < ?1 || char(1114111)
                         UNION SELECT entry FROM aliases WHERE alias >= ?2 AND alias < ?2 || char(1114111)
                         UNION SELECT entry FROM aliases WHERE alias >= ?3 AND alias < ?3 || char(1114111))
                     ORDER BY fold, id LIMIT ?4",
                )
                .map_err(err)?;
            let found = stmt.query_map(params![folded, greek, hebrew, limit], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(err)?;
            found.collect::<Result<_, _>>().map_err(err)?
        };
        rows.into_iter().map(|(id, key, title)| Ok(Heading { id, key, title: self.label(id, title)?, children: 0 })).collect()
    }

    /// The entry whose headword or alias is exactly this, ignoring case and accents.
    pub fn entry_by_key(&self, key: &str) -> Result<Option<EntryRow>, String> {
        let folded = fold(key.trim(), &self.manifest.language);
        if let Some(found) = self.entry_rows("SELECT id, parent, key, title, body FROM entries WHERE fold = ?1 ORDER BY id LIMIT 1", params![folded])?.pop() {
            return Ok(Some(found));
        }
        if !self.has_table("aliases")? {
            return Ok(None);
        }
        // A bare number is a Strong's number in whichever language the lexicon has.
        let wanted = if folded.bytes().all(|b| b.is_ascii_digit()) && !folded.is_empty() {
            vec![format!("g{}", folded.trim_start_matches('0')), format!("h{}", folded.trim_start_matches('0'))]
        } else {
            vec![folded]
        };
        for alias in wanted {
            let found = self
                .entry_rows(
                    "SELECT id, parent, key, title, body FROM entries WHERE id = (SELECT entry FROM aliases WHERE alias = ?1 ORDER BY entry LIMIT 1)",
                    params![alias],
                )?
                .pop();
            if found.is_some() {
                return Ok(found);
            }
        }
        Ok(None)
    }

    /// Places cited between two verses, with how often, most cited first, then in the order they come.
    pub fn places_in(&self, first: Ref, last: Ref) -> Result<Vec<PlaceView>, String> {
        if !self.has_table("places")? {
            return Ok(Vec::new());
        }
        let (a, b) = (pack(first), pack(last));
        let low = pack(Ref::new(first.book, 0, 0));
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT e.id, e.key, e.title, p.lat, p.lon, COUNT(*) AS n FROM spans s
                 JOIN places p ON p.entry = s.entry JOIN entries e ON e.id = s.entry
                 WHERE s.first BETWEEN ?1 AND ?3 AND s.last >= ?2
                 GROUP BY e.id ORDER BY n DESC, MIN(s.first), e.id",
            )
            .map_err(err)?;
        let rows = stmt.query_map(params![low, a, b], |r| {
            Ok(PlaceView { id: r.get(0)?, key: r.get(1)?, title: r.get(2)?, lat: r.get::<_, i64>(3)? as f64 / 1e5, lon: r.get::<_, i64>(4)? as f64 / 1e5, count: r.get(5)? })
        });
        let found = rows.map_err(err)?.collect::<Result<_, _>>().map_err(err);
        found
    }

    /// Places whose name starts with the folded text.
    pub fn place_search(&self, text: &str, limit: u32) -> Result<Vec<PlaceView>, String> {
        if !self.has_table("places")? {
            return Ok(Vec::new());
        }
        let folded = fold(text.trim(), &self.manifest.language);
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT e.id, e.key, e.title, p.lat, p.lon, (SELECT COUNT(*) FROM spans WHERE entry = e.id) FROM entries e
                 JOIN places p ON p.entry = e.id
                 WHERE e.fold >= ?1 AND e.fold < ?1 || char(1114111) ORDER BY e.fold, e.id LIMIT ?2",
            )
            .map_err(err)?;
        let rows = stmt.query_map(params![folded, limit], |r| {
            Ok(PlaceView { id: r.get(0)?, key: r.get(1)?, title: r.get(2)?, lat: r.get::<_, i64>(3)? as f64 / 1e5, lon: r.get::<_, i64>(4)? as f64 / 1e5, count: r.get(5)? })
        });
        let found = rows.map_err(err)?.collect::<Result<_, _>>().map_err(err);
        found
    }

    /// Every dated event, in order of time, each with the first verse that tells it.
    pub fn timeline(&self) -> Result<Vec<EventView>, String> {
        if !self.has_table("events")? {
            return Ok(Vec::new());
        }
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT e.id, e.title, v.first, v.last, (SELECT MIN(first) FROM spans WHERE entry = e.id),
                        (SELECT MAX(last) FROM spans WHERE entry = e.id)
                 FROM events v JOIN entries e ON e.id = v.entry ORDER BY v.first, e.id",
            )
            .map_err(err)?;
        let rows = stmt.query_map([], |r| {
            let from: Option<i64> = r.get(4)?;
            let to: Option<i64> = r.get(5)?;
            Ok(EventView {
                id: r.get(0)?,
                title: r.get(1)?,
                first: r.get(2)?,
                last: r.get(3)?,
                span: match (from, to) {
                    (Some(a), Some(b)) => range_osis(unpack(a), unpack(b)),
                    _ => String::new(),
                },
            })
        });
        let found = rows.map_err(err)?.collect::<Result<_, _>>().map_err(err);
        found
    }

    fn person_row(r: &rusqlite::Row) -> rusqlite::Result<PersonView> {
        Ok(PersonView { id: r.get(0)?, title: r.get(1)?, gender: r.get(2)?, born: r.get(3)?, died: r.get(4)?, count: r.get(5)? })
    }

    /// People named between two verses, most named first, then in the order they come.
    pub fn people_in(&self, first: Ref, last: Ref) -> Result<Vec<PersonView>, String> {
        if !self.has_table("people")? {
            return Ok(Vec::new());
        }
        let (a, b) = (pack(first), pack(last));
        let low = pack(Ref::new(first.book, 0, 0));
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT e.id, e.title, p.gender, p.born, p.died, COUNT(*) AS n FROM spans s
                 JOIN people p ON p.entry = s.entry JOIN entries e ON e.id = s.entry
                 WHERE s.first BETWEEN ?1 AND ?3 AND s.last >= ?2
                 GROUP BY e.id ORDER BY n DESC, MIN(s.first), e.id",
            )
            .map_err(err)?;
        let rows = stmt.query_map(params![low, a, b], Self::person_row);
        let found = rows.map_err(err)?.collect::<Result<_, _>>().map_err(err);
        found
    }

    /// People whose name, or another name of theirs, starts with the folded text, most named first.
    pub fn person_search(&self, text: &str, limit: u32) -> Result<Vec<PersonView>, String> {
        if !self.has_table("people")? {
            return Ok(Vec::new());
        }
        let folded = fold(text.trim(), &self.manifest.language);
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT e.id, e.title, p.gender, p.born, p.died, (SELECT COUNT(*) FROM spans WHERE entry = e.id) AS n
                 FROM entries e JOIN people p ON p.entry = e.id
                 WHERE e.id IN (SELECT id FROM entries WHERE fold >= ?1 AND fold < ?1 || char(1114111)
                                UNION SELECT entry FROM aliases WHERE alias >= ?1 AND alias < ?1 || char(1114111))
                 ORDER BY n DESC, e.fold, e.id LIMIT ?2",
            )
            .map_err(err)?;
        let rows = stmt.query_map(params![folded, limit], Self::person_row);
        let found = rows.map_err(err)?.collect::<Result<_, _>>().map_err(err);
        found
    }

    /// A person and their family, or nothing when the entry is not a person.
    pub fn person(&self, id: i64) -> Result<Option<PersonPage>, String> {
        if !self.has_table("people")? {
            return Ok(None);
        }
        const VIEW: &str = "SELECT e.id, e.title, p.gender, p.born, p.died, (SELECT COUNT(*) FROM spans WHERE entry = e.id)
                            FROM entries e JOIN people p ON p.entry = e.id";
        let person = self.db.query_row(&format!("{VIEW} WHERE e.id = ?1"), params![id], Self::person_row).optional().map_err(err)?;
        let Some(person) = person else { return Ok(None) };
        let mut stmt = self
            .db
            .prepare_cached(&format!(
                "SELECT r.relation, v.* FROM relations r JOIN ({VIEW}) v ON v.id = r.other WHERE r.person = ?1 ORDER BY r.rowid"
            ))
            .map_err(err)?;
        let rows = stmt.query_map(params![id], |r| {
            let relation: String = r.get(0)?;
            let p = PersonView { id: r.get(1)?, title: r.get(2)?, gender: r.get(3)?, born: r.get(4)?, died: r.get(5)?, count: r.get(6)? };
            Ok((relation, p))
        });
        let mut family: Vec<(String, PersonView)> = rows.map_err(err)?.collect::<Result<_, _>>().map_err(err)?;
        family.sort_by_key(|(r, _)| RELATIONS.iter().position(|k| k == r).unwrap_or(RELATIONS.len()));
        family.dedup_by(|a, b| a.0 == b.0 && a.1.id == b.1.id);
        Ok(Some(PersonPage { person, family }))
    }

    /// The outlines of the map.
    pub fn shapes(&self) -> Result<Vec<(String, String)>, String> {
        if !self.has_table("shapes")? {
            return Ok(Vec::new());
        }
        let mut stmt = self.db.prepare_cached("SELECT kind, path FROM shapes ORDER BY id").map_err(err)?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)));
        let all: Vec<(String, String)> = rows.map_err(err)?.collect::<Result<_, _>>().map_err(err)?;
        // Path data comes from a file: only moves, lines and numbers are passed on.
        Ok(all.into_iter().filter(|(_, d)| d.bytes().all(|b| b"MLZ0123456789.- ".contains(&b))).collect())
    }

    /// A value of the meta table that the manifest does not hold, such as the signature.
    pub fn meta(&self, key: &str) -> Result<Option<String>, String> {
        self.db.query_row("SELECT value FROM meta WHERE key = ?1", params![key], |r| r.get(0)).optional().map_err(err)
    }

    /// The digest of everything in the module but its signature.
    pub fn digest(&self) -> Result<[u8; 32], String> {
        content_digest(&self.db)
    }

    fn has_table(&self, name: &str) -> Result<bool, String> {
        Ok(self
            .db
            .query_row("SELECT 1 FROM sqlite_master WHERE name = ?1 AND type = 'table'", params![name], |_| Ok(()))
            .optional()
            .map_err(err)?
            .is_some())
    }

    /// Whether the module carries words with lemmas or morphology.
    pub fn has_words(&self) -> Result<bool, String> {
        if self.kind() != "bible" || !self.has_table("words")? {
            return Ok(false);
        }
        self.db.query_row("SELECT EXISTS (SELECT 1 FROM words)", [], |r| r.get::<_, bool>(0)).map_err(err)
    }

    /// The words of a chapter, in order, with what is known of each.
    pub fn chapter_words(&self, book: u8, chapter: u16) -> Result<Vec<WordView>, String> {
        if !self.has_table("words")? {
            return Ok(Vec::new());
        }
        let syntax = if self.has_table("syntax")? {
            "LEFT JOIN syntax x ON x.book_id = w.book_id AND x.chapter = w.chapter AND x.verse = w.verse AND x.position = w.position"
        } else {
            "LEFT JOIN (SELECT 0 AS head, '' AS role) x ON 0"
        };
        let mut stmt = self
            .db
            .prepare_cached(&format!(
                "SELECT w.verse, w.position, w.text, COALESCE(l.lemma, ''), COALESCE(l.strong, ''), COALESCE(l.gloss, ''),
                        COALESCE(m.code, ''), COALESCE(m.features, ''), COALESCE(l.xlit, ''), COALESCE(x.head, 0), COALESCE(x.role, '')
                 FROM words w LEFT JOIN lemmas l ON l.id = w.lemma LEFT JOIN morphs m ON m.id = w.morph {syntax}
                 WHERE w.book_id = ?1 AND w.chapter = ?2 ORDER BY w.verse, w.position"
            ))
            .map_err(err)?;
        let rows = stmt
            .query_map(params![book, chapter], |r| {
                Ok(WordView {
                    verse: r.get(0)?,
                    position: r.get(1)?,
                    text: r.get(2)?,
                    lemma: r.get(3)?,
                    strong: r.get(4)?,
                    gloss: r.get(5)?,
                    morph: r.get(6)?,
                    features: r.get(7)?,
                    xlit: r.get(8)?,
                    head: r.get(9)?,
                    role: r.get(10)?,
                })
            })
            .map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    /// Lemmas with a Strong's number, or whose folded form is this.
    pub fn find_lemmas(&self, strong: Option<&str>, lemma: Option<&str>) -> Result<Vec<LemmaRow>, String> {
        if !self.has_table("lemmas")? {
            return Ok(Vec::new());
        }
        let (sql, arg) = match (strong, lemma) {
            (Some(s), _) => ("SELECT id, lemma, strong, gloss, xlit FROM lemmas WHERE strong = ?1 ORDER BY id", s.to_string()),
            (None, Some(l)) => ("SELECT id, lemma, strong, gloss, xlit FROM lemmas WHERE key = ?1 ORDER BY id", fold(l.trim(), &self.manifest.language)),
            _ => return Ok(Vec::new()),
        };
        let mut stmt = self.db.prepare_cached(sql).map_err(err)?;
        let rows = stmt
            .query_map(params![arg], |r| Ok(LemmaRow { id: r.get(0)?, lemma: r.get(1)?, strong: r.get(2)?, gloss: r.get(3)?, xlit: r.get(4)? }))
            .map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    /// The verses where words match, each with the positions of the matching words.
    pub fn word_matches(&self, filter: &WordFilter) -> Result<Vec<WordMatch>, String> {
        if !self.has_table("words")? {
            return Ok(Vec::new());
        }
        let mut conditions = Vec::new();
        let mut args: Vec<String> = Vec::new();
        if !filter.lemma_ids.is_empty() {
            conditions.push(format!("w.lemma IN ({})", filter.lemma_ids.iter().map(i64::to_string).collect::<Vec<_>>().join(",")));
        }
        if let Some(pattern) = &filter.features {
            args.push(pattern.clone());
            conditions.push(format!("w.morph IN (SELECT id FROM morphs WHERE features LIKE ?{})", args.len()));
        }
        if let Some(text) = &filter.text {
            args.push(text.clone());
            conditions.push(format!("w.text = ?{}", args.len()));
        }
        if conditions.is_empty() {
            return Ok(Vec::new());
        }
        let sql = format!(
            "SELECT w.book_id, w.chapter, w.verse, w.position FROM words w WHERE {} ORDER BY w.book_id, w.chapter, w.verse, w.position LIMIT 500000",
            conditions.join(" AND ")
        );
        let mut stmt = self.db.prepare(&sql).map_err(err)?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(args.iter()), |r| Ok((r.get::<_, u8>(0)?, r.get::<_, u16>(1)?, r.get::<_, u16>(2)?, r.get::<_, u32>(3)?)))
            .map_err(err)?;
        let mut out: Vec<WordMatch> = Vec::new();
        for row in rows {
            let (b, c, v, p) = row.map_err(err)?;
            match out.last_mut() {
                Some(last) if (last.0, last.1, last.2) == (b, c, v) => last.3.push(p),
                _ => out.push((b, c, v, vec![p])),
            }
        }
        Ok(out)
    }

    /// Every occurrence of some lemmas: place, position, printed form and features.
    pub fn occurrences(&self, lemma_ids: &[i64], limit: u32) -> Result<Vec<Occurrence>, String> {
        if lemma_ids.is_empty() || !self.has_table("words")? {
            return Ok(Vec::new());
        }
        let ids = lemma_ids.iter().map(i64::to_string).collect::<Vec<_>>().join(",");
        let sql = format!(
            "SELECT w.book_id, w.chapter, w.verse, w.position, w.text, COALESCE(m.features, '')
             FROM words w LEFT JOIN morphs m ON m.id = w.morph WHERE w.lemma IN ({ids})
             ORDER BY w.book_id, w.chapter, w.verse, w.position LIMIT ?1"
        );
        let mut stmt = self.db.prepare(&sql).map_err(err)?;
        let rows = stmt
            .query_map(params![limit], |r| {
                Ok(Occurrence { book: r.get(0)?, chapter: r.get(1)?, verse: r.get(2)?, position: r.get(3)?, text: r.get(4)?, features: r.get(5)? })
            })
            .map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    /// The verses whose text matches a folded FTS5 query, in canon order.
    pub fn text_matches(&self, fts: &str) -> Result<Vec<(u8, u16, u16)>, String> {
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT v.book_id, v.chapter, v.verse FROM verses_fts f JOIN verses v ON v.rowid = f.rowid
                 WHERE verses_fts MATCH ?1 ORDER BY v.book_id, v.chapter, v.verse LIMIT 500000",
            )
            .map_err(err)?;
        let rows = stmt.query_map(params![fts], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    /// The words of one verse as printed, by position.
    pub fn verse_words(&self, book: u8, chapter: u16, verse: u16) -> Result<Vec<(u32, String)>, String> {
        if !self.has_table("words")? {
            return Ok(Vec::new());
        }
        let mut stmt = self
            .db
            .prepare_cached("SELECT position, text FROM words WHERE book_id = ?1 AND chapter = ?2 AND verse = ?3 ORDER BY position")
            .map_err(err)?;
        let rows = stmt.query_map(params![book, chapter, verse], |r| Ok((r.get(0)?, r.get(1)?))).map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    /// Sections of a book under a parent, or at the top with `None`.
    pub fn children(&self, parent: Option<i64>) -> Result<Vec<Heading>, String> {
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT e.id, e.key, e.title, (SELECT COUNT(*) FROM entries c WHERE c.parent = e.id)
                 FROM entries e WHERE e.parent IS ?1 ORDER BY e.id",
            )
            .map_err(err)?;
        let rows = stmt
            .query_map(params![parent], |r| Ok(Heading { id: r.get(0)?, key: r.get(1)?, title: r.get(2)?, children: r.get(3)? }))
            .map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    /// Cross-references whose source includes a verse, in the order of the module.
    pub fn links_at(&self, r: Ref) -> Result<Vec<LinkGroup>, String> {
        let v = pack(r);
        let mut stmt = self
            .db
            .prepare_cached(
                "SELECT first, last, label, targets FROM links WHERE first BETWEEN ?1 AND ?2 AND last >= ?2 ORDER BY position",
            )
            .map_err(err)?;
        let rows: Vec<(i64, i64, String, String)> = stmt
            .query_map(params![pack(Ref::new(r.book, 0, 0)), v], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        Ok(rows
            .into_iter()
            .map(|(first, last, label, targets)| LinkGroup {
                first: unpack(first),
                last: unpack(last),
                label,
                targets: targets.split_whitespace().filter_map(crate::refs::parse_range).collect(),
            })
            .collect())
    }

    pub fn books(&self) -> Result<Vec<BookInfo>, String> {
        let mut stmt = self.db.prepare("SELECT id, osis, name, abbrev, chapters FROM books ORDER BY position").map_err(err)?;
        let rows = stmt
            .query_map([], |r| {
                Ok(BookInfo { index: r.get(0)?, osis: r.get(1)?, name: r.get(2)?, abbrev: r.get(3)?, chapters: r.get(4)? })
            })
            .map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    pub fn chapter(&self, book: u8, chapter: u16) -> Result<Chapter, String> {
        let mut out = Chapter::default();
        let mut stmt = self
            .db
            .prepare_cached("SELECT chapter, verse, text, paragraph FROM verses WHERE book_id = ?1 AND chapter = ?2 ORDER BY verse")
            .map_err(err)?;
        out.verses = stmt
            .query_map(params![book, chapter], |r| {
                Ok(VerseRow { chapter: r.get(0)?, verse: r.get(1)?, text: r.get(2)?, paragraph: r.get::<_, i32>(3)? != 0 })
            })
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        let mut stmt = self
            .db
            .prepare_cached("SELECT chapter, verse, kind, text FROM titles WHERE book_id = ?1 AND chapter = ?2 ORDER BY verse, rowid")
            .map_err(err)?;
        out.titles = stmt
            .query_map(params![book, chapter], |r| {
                Ok(TitleRow { chapter: r.get(0)?, verse: r.get(1)?, kind: r.get(2)?, text: r.get(3)? })
            })
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        let mut stmt = self
            .db
            .prepare_cached("SELECT chapter, verse, COALESCE(marker, ''), text FROM notes WHERE book_id = ?1 AND chapter = ?2 ORDER BY verse, rowid")
            .map_err(err)?;
        out.notes = stmt
            .query_map(params![book, chapter], |r| {
                Ok(NoteRow { chapter: r.get(0)?, verse: r.get(1)?, marker: r.get(2)?, text: r.get(3)? })
            })
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        if self.has_table("red")? {
            let mut stmt = self
                .db
                .prepare_cached("SELECT chapter, verse, start, end FROM red WHERE book_id = ?1 AND chapter = ?2 ORDER BY verse, start")
                .map_err(err)?;
            out.red = stmt
                .query_map(params![book, chapter], |r| Ok(RedRow { chapter: r.get(0)?, verse: r.get(1)?, start: r.get(2)?, end: r.get(3)? }))
                .map_err(err)?
                .collect::<Result<_, _>>()
                .map_err(err)?;
        }
        Ok(out)
    }

    pub fn verse_numbers(&self, book: u8, chapter: u16) -> Result<Vec<u16>, String> {
        let mut stmt = self
            .db
            .prepare_cached("SELECT verse FROM verses WHERE book_id = ?1 AND chapter = ?2 ORDER BY verse")
            .map_err(err)?;
        let rows = stmt.query_map(params![book, chapter], |r| r.get(0)).map_err(err)?;
        rows.collect::<Result<_, _>>().map_err(err)
    }

    pub fn verse(&self, book: u8, chapter: u16, verse: u16) -> Result<Option<String>, String> {
        self.db
            .query_row(
                "SELECT text FROM verses WHERE book_id = ?1 AND chapter = ?2 AND verse = ?3",
                params![book, chapter, verse],
                |r| r.get(0),
            )
            .optional()
            .map_err(err)
    }

    /// Verses matching a folded FTS5 query, in canon order.
    pub fn search(&self, fts: &str, books_filter: &[u8], limit: u32, offset: u32) -> Result<(u32, Vec<Hit>), String> {
        let filter = if books_filter.is_empty() {
            String::new()
        } else {
            format!(
                " AND v.book_id IN ({})",
                books_filter.iter().map(|b| b.to_string()).collect::<Vec<_>>().join(",")
            )
        };
        let count_sql = format!(
            "SELECT COUNT(*) FROM verses_fts f JOIN verses v ON v.rowid = f.rowid WHERE verses_fts MATCH ?1{filter}"
        );
        let total: u32 = self.db.query_row(&count_sql, params![fts], |r| r.get(0)).map_err(err)?;
        let sql = format!(
            "SELECT v.book_id, v.chapter, v.verse, v.text FROM verses_fts f JOIN verses v ON v.rowid = f.rowid
             WHERE verses_fts MATCH ?1{filter} ORDER BY v.book_id, v.chapter, v.verse LIMIT ?2 OFFSET ?3"
        );
        let mut stmt = self.db.prepare(&sql).map_err(err)?;
        let hits = stmt
            .query_map(params![fts, limit, offset], |r| {
                Ok(Hit { book: r.get(0)?, chapter: r.get(1)?, verse: r.get(2)?, text: r.get(3)? })
            })
            .map_err(err)?
            .collect::<Result<_, _>>()
            .map_err(err)?;
        Ok((total, hits))
    }

    /// Whether a book is in the module, by canon index.
    pub fn has_book(&self, index: u8) -> bool {
        self.db
            .query_row("SELECT 1 FROM books WHERE id = ?1", params![index], |_| Ok(()))
            .optional()
            .ok()
            .flatten()
            .is_some()
    }
}

/// Canon books a module does not contain, as OSIS names.
pub fn missing_books(content: &BTreeMap<u8, BookContent>) -> Vec<String> {
    books().iter().filter(|b| !content.contains_key(&b.index)).map(|b| b.osis.to_string()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assemble::{assemble_resource, Description};

    fn r(text: &str) -> Ref {
        Ref::parse(text).unwrap()
    }

    fn description() -> Description {
        Description {
            id: "test".into(),
            abbreviation: "TST".into(),
            title: "Test".into(),
            language: "en".into(),
            versification: "english".into(),
            license: "Public domain".into(),
            ..Default::default()
        }
    }

    fn written(kind: &str, entries: Vec<EntryContent>, links: Vec<LinkGroup>) -> (tempfile::TempDir, Module) {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("TST.grtb");
        let content = assemble_resource(&description(), kind, entries, links, vec!["GreekDef".into()], "2026-10-27", "");
        write(&path, &content).unwrap();
        let again = dir.path().join("again.grtb");
        write(&again, &content).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), std::fs::read(&again).unwrap(), "same content, same bytes");
        let module = Module::open(&path).unwrap();
        module.quick_check().unwrap();
        (dir, module)
    }

    #[test]
    fn packed_references_keep_their_order() {
        assert_eq!(unpack(pack(r("Ps.119.176"))), r("Ps.119.176"));
        assert!(pack(r("Gen.50.26")) < pack(r("Exod.1.1")));
        assert!(pack(r("Ps.9.21")) < pack(r("Ps.10.1")));
    }

    #[test]
    fn a_commentary_answers_by_verse() {
        let entry = |spans: Vec<(Ref, Ref)>, body: &str| EntryContent { body: body.into(), spans, ..Default::default() };
        let intro = Ref::new(r("John.1.1").book, 1, 0);
        let (_dir, m) = written("commentary", vec![
            entry(vec![(intro, intro)], "<p>Chapter.</p>"),
            entry(vec![(r("John.1.1"), r("John.1.5"))], "<p>Word.</p>"),
            entry(vec![(r("John.1.6"), r("John.1.8"))], "<p>John.</p>"),
        ], vec![]);
        assert_eq!(m.kind(), "commentary");
        assert_eq!(m.manifest.features, ["GreekDef"]);
        let found: Vec<String> = m.entries_at(r("John.1.3")).unwrap().into_iter().map(|e| e.body).collect();
        assert_eq!(found, ["<p>Chapter.</p>", "<p>Word.</p>"]);
        assert_eq!(m.entries_at(r("John.1.3")).unwrap()[1].spans, ["John.1.1-John.1.5"]);
        assert_eq!(m.next_span(r("John.1.3"), true).unwrap().as_deref(), Some("John.1.6"));
        assert_eq!(m.next_span(r("John.1.6"), false).unwrap().as_deref(), Some("John.1.1"));
        assert!(m.entries_at(r("Gen.1.1")).unwrap().is_empty());
        assert_eq!(m.entry_count().unwrap(), 3);
    }

    #[test]
    fn a_dictionary_answers_by_headword() {
        let entry = |key: &str| EntryContent { key: key.into(), title: key.into(), body: format!("<p>{key}</p>"), ..Default::default() };
        let (_dir, m) = written("dictionary", vec![entry("Aaron"), entry("Aaronites"), entry("Abba"), entry("Élie")], vec![]);
        let keys = |q: &str| m.lookup(q, 10).unwrap().into_iter().map(|h| h.key).collect::<Vec<_>>();
        assert_eq!(keys("aar"), ["Aaron", "Aaronites"]);
        assert_eq!(keys("elie"), ["Élie"]);
        assert_eq!(keys("").len(), 4);
        assert_eq!(m.entry_by_key("AARON").unwrap().unwrap().body, "<p>Aaron</p>");
    }

    #[test]
    fn a_word_index_is_built_once_and_ranks_titles_first() {
        let entry = |key: &str, body: &str| EntryContent { key: key.into(), title: key.into(), body: body.into(), ..Default::default() };
        let (dir, m) = written("dictionary", vec![
            entry("MOSES", "<p>The lawgiver, brother of Aaron.</p>"),
            entry("AARON", "<p>Brother of Moses, the first high priest.</p>"),
            entry("ZION", "<p>A hill of Jerusalem.</p>"),
        ], vec![]);
        let path = dir.path().join("index").join("TST.sqlite");
        let index = crate::index::EntryIndex::open_or_build(&m, &path).unwrap();
        let (total, hits) = index.search(&m, "\"aaron\"*", &["aaron".into()], 10, 0).unwrap();
        assert_eq!(total, 2);
        assert_eq!(hits[0].title, "AARON");
        assert_eq!(hits[1].title, "MOSES");
        assert!(hits[1].snippet.contains("Aaron"));
        drop(index);
        let again = crate::index::EntryIndex::open_or_build(&m, &path).unwrap();
        assert_eq!(again.search(&m, "\"jerusalem\"*", &["jerusalem".into()], 10, 0).unwrap().0, 1);
        assert!(!path.with_extension("building").exists());
    }

    #[test]
    fn a_dictionary_answers_by_the_verses_it_cites() {
        let entry = |key: &str, spans: Vec<(Ref, Ref)>| EntryContent { key: key.into(), title: key.into(), body: String::new(), spans, ..Default::default() };
        let (_dir, m) = written("dictionary", vec![
            entry("Abraham", vec![(r("Gen.12.1"), r("Gen.12.5"))]),
            entry("Faith", vec![(r("Gen.15.6"), r("Gen.15.6")), (r("Gen.12.4"), r("Gen.12.4"))]),
            entry("Moses", vec![(r("Exod.2.10"), r("Exod.2.10"))]),
        ], vec![]);
        let titles = |at: &str| m.entries_citing(r(at), 10).unwrap().into_iter().map(|h| h.title).collect::<Vec<_>>();
        assert_eq!(titles("Gen.12.4"), ["Abraham", "Faith"]);
        assert_eq!(titles("Gen.12.6"), Vec::<String>::new());
        assert_eq!(titles("Exod.2.10"), ["Moses"]);
    }

    #[test]
    fn an_atlas_answers_by_passage_name_and_time() {
        let place = |title: &str, spans: Vec<(Ref, Ref)>, point| EntryContent { key: title.into(), title: title.into(), spans, point: Some(point), ..Default::default() };
        let event = |title: &str, spans: Vec<(Ref, Ref)>, years| EntryContent { key: title.into(), title: title.into(), spans, years: Some(years), ..Default::default() };
        let description = description();
        let mut content = crate::assemble::assemble_resource(&description, "atlas", vec![
            place("Bethel", vec![(r("Gen.12.8"), r("Gen.12.8")), (r("Gen.28.19"), r("Gen.28.19"))], (3193000, 3523000)),
            place("Ai", vec![(r("Gen.12.8"), r("Gen.12.8"))], (3191600, 3526100)),
            place("Haran", vec![(r("Gen.12.4"), r("Gen.12.5"))], (3686000, 3903000)),
            event("The call of Abram", vec![(r("Gen.12.1"), r("Gen.12.9"))], (-1920, -1920)),
            event("Creation", vec![(r("Gen.1.1"), r("Gen.2.3"))], (-4003, -4003)),
        ], vec![], vec![], "2026-11-14", "");
        content.shapes = vec![("land".into(), "M0 0 L10 0 L10 10 Z".into()), ("land".into(), "M0 0 <script>".into())];
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("ATL.grtb");
        write(&path, &content).unwrap();
        let m = Module::open(&path).unwrap();
        assert_eq!(m.manifest.schema_version, 4);
        let titles = |list: Vec<PlaceView>| list.into_iter().map(|p| (p.title, p.count)).collect::<Vec<_>>();
        assert_eq!(titles(m.places_in(r("Gen.12.0"), r("Gen.12.999")).unwrap()), [("Haran".to_string(), 1), ("Bethel".into(), 1), ("Ai".into(), 1)]);
        assert_eq!(titles(m.places_in(r("Gen.28.1"), r("Gen.28.22")).unwrap()), [("Bethel".to_string(), 1)]);
        let bethel = &m.place_search("beth", 5).unwrap()[0];
        assert_eq!((bethel.title.as_str(), bethel.count, bethel.lat), ("Bethel", 2, 31.93));
        let time = m.timeline().unwrap();
        assert_eq!(time.iter().map(|e| (e.title.as_str(), e.first)).collect::<Vec<_>>(), [("Creation", -4003), ("The call of Abram", -1920)]);
        assert_eq!(time[1].span, "Gen.12.1-Gen.12.9");
        // A path with anything but moves, lines and numbers is not passed on.
        assert_eq!(m.shapes().unwrap(), [("land".to_string(), "M0 0 L10 0 L10 10 Z".to_string())]);
        // Packs of older kinds still declare the schema older programs read.
        let (_dir, old) = written("commentary", vec![EntryContent { title: "A".into(), body: "<p>a</p>".into(), spans: vec![(r("Gen.1.1"), r("Gen.1.1"))], ..Default::default() }], vec![]);
        assert_eq!(old.manifest.schema_version, 2);
    }

    #[test]
    fn people_answer_by_passage_name_and_family() {
        let person = |title: &str, aliases: &[&str], spans: Vec<(Ref, Ref)>, gender: &str, born| EntryContent {
            key: title.into(),
            title: title.into(),
            body: format!("<p>{title}</p>"),
            spans,
            aliases: aliases.iter().map(|a| a.to_string()).collect(),
            person: Some(Person { gender: gender.into(), born, died: None }),
            ..Default::default()
        };
        let mut content = crate::assemble::assemble_resource(&description(), "people", vec![
            person("Abraham", &["Abram"], vec![(r("Gen.12.1"), r("Gen.12.1")), (r("Gen.12.4"), r("Gen.12.5")), (r("Gen.17.5"), r("Gen.17.5"))], "male", Some(-2166)),
            person("Sarah", &["Sarai"], vec![(r("Gen.12.5"), r("Gen.12.5"))], "female", None),
            person("Isaac", &[], vec![(r("Gen.21.3"), r("Gen.21.3"))], "male", Some(-2066)),
            person("Lot", &[], vec![(r("Gen.12.4"), r("Gen.12.5"))], "male", None),
        ], vec![], vec![], "2026-12-05", "");
        let kin = |person, relation: &str, other| Relation { person, relation: relation.into(), other };
        content.relations = vec![kin(0, "child", 2), kin(0, "partner", 1), kin(1, "child", 2), kin(2, "father", 0), kin(2, "mother", 1)];
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("PPL.grtb");
        write(&path, &content).unwrap();
        let m = Module::open(&path).unwrap();
        assert_eq!(m.manifest.schema_version, 5);
        let names = |list: Vec<PersonView>| list.into_iter().map(|p| (p.title, p.count)).collect::<Vec<_>>();
        assert_eq!(names(m.people_in(r("Gen.12.0"), r("Gen.12.999")).unwrap()), [("Abraham".to_string(), 2), ("Lot".into(), 1), ("Sarah".into(), 1)]);
        // Another name finds the person too, the most named first.
        assert_eq!(names(m.person_search("sara", 5).unwrap()), [("Sarah".to_string(), 1)]);
        assert_eq!(names(m.person_search("abr", 5).unwrap()), [("Abraham".to_string(), 3)]);
        let isaac = m.person(3).unwrap().unwrap();
        assert_eq!((isaac.person.gender.as_str(), isaac.person.born), ("male", Some(-2066)));
        assert_eq!(isaac.family.iter().map(|(k, p)| (k.as_str(), p.title.as_str())).collect::<Vec<_>>(), [("father", "Abraham"), ("mother", "Sarah")]);
        let abraham = m.person(1).unwrap().unwrap();
        assert_eq!(abraham.family.iter().map(|(k, _)| k.as_str()).collect::<Vec<_>>(), ["partner", "child"]);
        assert!(m.person(99).unwrap().is_none());
        // A relation must name entries of the list and a known kinship.
        content.relations.push(kin(0, "cousin", 3));
        assert!(write(&dir.path().join("bad.grtb"), &content).is_err());
    }

    #[test]
    fn a_book_names_the_sections_that_cite_a_verse() {
        let section = |key: &str, parent: Option<u32>, spans: Vec<(Ref, Ref)>| EntryContent {
            key: key.into(),
            title: key.to_uppercase(),
            body: "<p>text</p>".into(),
            parent,
            spans,
            ..Default::default()
        };
        let content = crate::assemble::assemble_resource(&description(), "book", vec![
            section("part", None, vec![]),
            section("one", Some(0), vec![(r("Matt.16.18"), r("Matt.16.18"))]),
            section("two", Some(0), vec![(r("Matt.16.13"), r("Matt.16.20")), (r("John.1.1"), r("John.1.1"))]),
            section("three", Some(0), vec![(r("Matt.16.19"), r("Matt.16.19"))]),
        ], vec![], vec![], "2026-12-20", "");
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("BK.grtb");
        write(&path, &content).unwrap();
        let m = Module::open(&path).unwrap();
        let (total, items) = m.citing(r("Matt.16.18"), 10).unwrap();
        assert_eq!(total, 2);
        assert_eq!(items.iter().map(|c| (c.title.as_str(), c.path.clone())).collect::<Vec<_>>(), [("ONE", vec!["PART".to_string()]), ("TWO", vec!["PART".into()])]);
        assert_eq!(m.citing(r("Matt.16.18"), 1).unwrap().1.len(), 1);
        assert_eq!(m.citing(r("Gen.1.1"), 10).unwrap().0, 0);
    }

    #[test]
    fn the_sections_over_a_chapter_come_in_its_order() {
        let row = |key: &str, spans: Vec<(Ref, Ref)>| EntryContent { key: key.into(), title: key.into(), body: String::new(), spans, ..Default::default() };
        let content = crate::assemble::assemble_resource(&description(), "harmony", vec![
            row("late", vec![(r("Mark.1.9"), r("Mark.1.11")), (r("Matt.3.13"), r("Matt.3.17"))]),
            row("early", vec![(r("Matt.3.1"), r("Matt.3.6"))]),
            row("before", vec![(r("Matt.2.23"), r("Matt.3.2"))]),
            row("elsewhere", vec![(r("Matt.4.1"), r("Matt.4.11"))]),
        ], vec![], vec![], "2026-12-20", "");
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("H.grtb");
        write(&path, &content).unwrap();
        let m = Module::open(&path).unwrap();
        let keys = |a, b| m.entries_over(r(a), r(b)).unwrap().into_iter().map(|e| e.key).collect::<Vec<_>>();
        assert_eq!(keys("Matt.3.1", "Matt.3.999"), ["before", "early", "late"]);
        assert_eq!(keys("Mark.1.1", "Mark.1.999"), ["late"]);
    }

    #[test]
    fn words_carry_their_syntax_where_the_source_gives_it() {
        use crate::assemble::{assemble, Description};
        let mut body = BookContent::default();
        body.verses.push(VerseRow { chapter: 1, verse: 1, text: "ἐν ἀρχῇ ἦν ὁ λόγος".into(), paragraph: true });
        for (text, head, role) in [("ἐν", 3, "adv"), ("ἀρχῇ", 1, "pp"), ("ἦν", 0, "v"), ("ὁ", 5, "det"), ("λόγος", 3, "s")] {
            body.words.push(WordRow { chapter: 1, verse: 1, text: text.into(), head, role: role.into(), ..Default::default() });
        }
        let mut books = BTreeMap::new();
        books.insert(crate::canon::book_by_osis("John").unwrap().index, body.clone());
        let description = Description { id: "t".into(), abbreviation: "T".into(), title: "T".into(), language: "grc".into(), versification: "hebrew".into(), license: "x".into(), ..Default::default() };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("T.grtb");
        write(&path, &assemble(&description, books.clone(), "2026-12-05", "")).unwrap();
        let m = Module::open(&path).unwrap();
        assert_eq!(m.manifest.schema_version, 5);
        let john = crate::canon::book_by_osis("John").unwrap().index;
        let words = m.chapter_words(john, 1).unwrap();
        assert_eq!(words.iter().map(|w| (w.head, w.role.as_str())).collect::<Vec<_>>(), [(3, "adv"), (1, "pp"), (0, "v"), (5, "det"), (3, "s")]);
        // Without syntax the module stays readable by 0.5 and the words have none.
        for w in &mut books.values_mut().next().unwrap().words {
            w.role.clear();
        }
        let plain = dir.path().join("P.grtb");
        write(&plain, &assemble(&description, books, "2026-12-05", "")).unwrap();
        let m = Module::open(&plain).unwrap();
        assert_eq!(m.manifest.schema_version, 3);
        assert!(m.chapter_words(john, 1).unwrap().iter().all(|w| w.head == 0 && w.role.is_empty()));
    }

    #[test]
    fn a_numbered_lexicon_answers_by_number_and_word() {
        let entry = |key: &str, aliases: &[&str]| EntryContent {
            key: key.into(),
            title: key.into(),
            body: format!("<p>{key}</p>"),
            aliases: aliases.iter().map(|a| a.to_string()).collect(),
            ..Default::default()
        };
        let (_dir, m) = written("dictionary", vec![
            entry("00000", &[]),
            entry("00025", &["G25", "ἀγαπάω"]),
            entry("00026", &["G26", "ἀγάπη"]),
            entry("00250", &["G250", "ἀλόη"]),
            entry("00012", &["G12", "ἄβυσσος"]),
        ], vec![]);
        let titles = |q: &str| m.lookup(q, 10).unwrap().into_iter().map(|h| h.title).collect::<Vec<_>>();
        assert_eq!(titles("αγαπ"), ["G25 αγαπαω", "G26 αγαπη"]);
        assert_eq!(titles("G25"), ["G25 αγαπαω", "G250 αλοη"]);
        assert_eq!(titles("26"), ["G26 αγαπη"]);
        assert_eq!(titles("αβυσσος"), ["G12 αβυσσος"]);
        assert_eq!(titles("")[0], "Introduction");
        assert_eq!(m.entry_by_key("26").unwrap().unwrap().title, "G26 αγαπη");
        assert_eq!(m.entry_by_key("ἀγάπη").unwrap().unwrap().key, "00026");
    }

    #[test]
    fn a_book_answers_by_section() {
        let entry = |parent: Option<u32>, title: &str| EntryContent { parent, title: title.into(), body: String::new(), ..Default::default() };
        let (_dir, m) = written("book", vec![entry(None, "Part"), entry(Some(0), "One"), entry(Some(0), "Two"), entry(None, "End")], vec![]);
        let top = m.children(None).unwrap();
        assert_eq!(top.iter().map(|h| (h.title.as_str(), h.children)).collect::<Vec<_>>(), [("Part", 2), ("End", 0)]);
        let inner = m.children(Some(top[0].id)).unwrap();
        assert_eq!(inner.iter().map(|h| h.title.as_str()).collect::<Vec<_>>(), ["One", "Two"]);
    }

    #[test]
    fn cross_references_answer_by_verse() {
        let group = |at: &str, label: &str, to: &[&str]| LinkGroup {
            first: r(at),
            last: r(at),
            label: label.into(),
            targets: to.iter().map(|t| crate::refs::parse_range(t).unwrap()).collect(),
        };
        let (_dir, m) = written("crossrefs", vec![], vec![
            group("Gen.1.1", "beginning", &["Prov.8.22-Prov.8.24", "John.1.1"]),
            group("Gen.1.1", "God", &["Exod.20.11"]),
            group("Gen.1.2", "without", &["Job.26.7"]),
        ]);
        let at = m.links_at(r("Gen.1.1")).unwrap();
        assert_eq!(at.iter().map(|g| g.label.as_str()).collect::<Vec<_>>(), ["beginning", "God"]);
        assert_eq!(at[0].targets[0], (r("Prov.8.22"), r("Prov.8.24")));
        assert_eq!(m.entry_count().unwrap(), 3);
        assert_eq!(m.manifest.books_present, 1);
    }

    #[test]
    fn a_view_in_place_of_a_table_is_refused() {
        let entry = |key: &str| EntryContent { key: key.into(), title: key.into(), body: "<p>x</p>".into(), ..Default::default() };
        let (dir, _) = written("dictionary", vec![entry("A")], vec![]);
        let path = dir.path().join("TST.grtb");
        {
            let db = Connection::open(&path).unwrap();
            db.execute_batch("ALTER TABLE links RENAME TO old_links; CREATE VIEW links AS SELECT * FROM old_links;").unwrap();
        }
        let error = Module::open(&path).err().unwrap();
        assert!(error.contains("view"), "{error}");
    }

    #[test]
    fn an_unknown_kind_is_refused() {
        let mut map = BTreeMap::new();
        for (k, v) in [("kind", "hymnal"), ("id", "x"), ("abbreviation", "X"), ("title", "X"), ("language", "en"), ("canon", ""), ("versification", ""), ("license", ""), ("books_present", "0"), ("source_notes", "false"), ("schema_version", "2")] {
            map.insert(k.to_string(), v.to_string());
        }
        assert!(Manifest::from_pairs(&map).unwrap_err().contains("hymnal"));
        map.remove("kind");
        assert_eq!(Manifest::from_pairs(&map).unwrap().kind, "bible");
    }
}
