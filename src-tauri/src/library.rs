//! The installed modules and what can be read from them.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use grtb::canon::{book, book_by_osis};
use grtb::module::{BookInfo, Module, NoteRow, TitleRow};
use serde::Deserialize;
use grtb::refs::Ref;
use grtb::versification::{scheme, Scheme};
use serde::Serialize;

/// Bundled modules in the order they are offered.
const PREFERRED: [&str; 8] = ["VUL", "MAR", "WEBC", "DRA", "RIV", "LXX", "N1904", "WLC"];

/// The file a module was installed from, and when.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Origin {
    pub file: String,
    pub installed: String,
    /// The signature found when the pack was installed or last checked.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seal: Option<grtb::signing::Seal>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleInfo {
    pub kind: String,
    pub abbreviation: String,
    pub id: String,
    pub title: String,
    pub language: String,
    pub direction: String,
    pub year: Option<i32>,
    pub versification: String,
    pub license: String,
    pub source: String,
    pub generated_at: String,
    pub bundled: bool,
    pub has_notes: bool,
    /// Whether the words carry lemmas, Strong's numbers or morphology.
    pub words: bool,
    pub books: Vec<BookInfo>,
    pub missing_books: Vec<String>,
    pub summary: String,
    pub features: Vec<String>,
    pub entries: u32,
    pub file_name: String,
    pub origin: Option<Origin>,
}

pub struct Entry {
    pub info: ModuleInfo,
    pub path: PathBuf,
    module: Mutex<Module>,
}

impl Entry {
    pub fn with<T>(&self, f: impl FnOnce(&Module) -> T) -> T {
        let guard = self.module.lock().unwrap_or_else(|e| e.into_inner());
        f(&guard)
    }

    pub fn scheme(&self) -> &'static Scheme {
        scheme(&self.info.versification)
    }

    pub fn book_info(&self, index: u8) -> Option<&BookInfo> {
        self.info.books.iter().find(|b| b.index == index)
    }
}

#[derive(Default)]
pub struct Library {
    entries: Vec<Arc<Entry>>,
}

fn open_entry(path: &Path, bundled: bool, origins: &BTreeMap<String, Origin>) -> Result<Entry, String> {
    let module = Module::open(path)?;
    let bible = module.kind() == "bible";
    let books = if bible { module.books()? } else { Vec::new() };
    let entries = module.entry_count()?;
    let m = &module.manifest;
    let file_name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let summary = if bible {
        module.integrity.as_ref().map(grtb::integrity::summary).unwrap_or_default()
    } else if m.kind == "crossrefs" {
        format!("{entries} groups of references")
    } else {
        format!("{entries} entries")
    };
    let info = ModuleInfo {
        kind: m.kind.clone(),
        abbreviation: m.abbreviation.clone(),
        id: m.id.clone(),
        title: m.title.clone(),
        language: m.language.clone(),
        direction: m.direction.clone(),
        year: m.year,
        versification: m.versification.clone(),
        license: m.license.clone(),
        source: m.source.clone(),
        generated_at: m.generated_at.clone(),
        bundled,
        has_notes: m.source_notes,
        words: module.has_words()?,
        books,
        missing_books: m.missing_books.clone(),
        summary,
        features: m.features.clone(),
        entries,
        origin: origins.get(&file_name).cloned(),
        file_name,
    };
    Ok(Entry { info, path: path.to_path_buf(), module: Mutex::new(module) })
}

impl Library {
    /// Opens every module in the given folders; problems are returned, not fatal.
    pub fn load(folders: &[(PathBuf, bool)], origins: &BTreeMap<String, Origin>) -> (Library, Vec<String>) {
        let mut library = Library::default();
        let mut problems = Vec::new();
        for (folder, bundled) in folders {
            let Ok(read) = std::fs::read_dir(folder) else { continue };
            let mut paths: Vec<PathBuf> = read
                .filter_map(Result::ok)
                .map(|e| e.path())
                .filter(|p| p.extension().map(|x| x == grtb::module::EXTENSION).unwrap_or(false))
                .collect();
            paths.sort();
            for path in paths {
                match open_entry(&path, *bundled, origins) {
                    Ok(entry) if library.entries.iter().any(|e| e.info.abbreviation == entry.info.abbreviation) => {
                        problems.push(format!("{} skipped: another module is already called {}", path.display(), entry.info.abbreviation));
                    }
                    Ok(entry) => library.entries.push(Arc::new(entry)),
                    Err(e) => problems.push(e),
                }
            }
        }
        library.sort();
        (library, problems)
    }

    fn sort(&mut self) {
        let rank = |e: &Arc<Entry>| PREFERRED.iter().position(|p| *p == e.info.abbreviation).unwrap_or(PREFERRED.len());
        let kind = |e: &Arc<Entry>| grtb::module::KINDS.iter().position(|k| *k == e.info.kind).unwrap_or(0);
        self.entries.sort_by(|a, b| {
            (kind(a), !a.info.bundled, rank(a), a.info.abbreviation.clone()).cmp(&(kind(b), !b.info.bundled, rank(b), b.info.abbreviation.clone()))
        });
    }

    pub fn infos(&self) -> Vec<ModuleInfo> {
        self.entries.iter().map(|e| e.info.clone()).collect()
    }

    pub fn get(&self, abbreviation: &str) -> Result<Arc<Entry>, String> {
        self.entries
            .iter()
            .find(|e| e.info.abbreviation == abbreviation)
            .cloned()
            .ok_or_else(|| format!("no module called {abbreviation}"))
    }

    /// A module that must be a Bible, for reading, comparing and searching.
    pub fn bible(&self, abbreviation: &str) -> Result<Arc<Entry>, String> {
        let entry = self.get(abbreviation)?;
        if entry.info.kind != "bible" {
            return Err(format!("{abbreviation} is not a Bible"));
        }
        Ok(entry)
    }

    /// A module that must be of the given kind.
    pub fn of_kind(&self, abbreviation: &str, kind: &str) -> Result<Arc<Entry>, String> {
        let entry = self.get(abbreviation)?;
        if entry.info.kind != kind {
            return Err(format!("{abbreviation} is not a {kind} module"));
        }
        Ok(entry)
    }

    pub fn contains(&self, abbreviation: &str) -> bool {
        self.entries.iter().any(|e| e.info.abbreviation.eq_ignore_ascii_case(abbreviation))
    }

    pub fn add(&mut self, path: &Path, origins: &BTreeMap<String, Origin>) -> Result<ModuleInfo, String> {
        let entry = open_entry(path, false, origins)?;
        let info = entry.info.clone();
        self.entries.push(Arc::new(entry));
        self.sort();
        Ok(info)
    }

    pub fn remove(&mut self, abbreviation: &str) -> Result<PathBuf, String> {
        let entry = self.get(abbreviation)?;
        if entry.info.bundled {
            return Err("modules that come with the program cannot be removed".into());
        }
        self.entries.retain(|e| e.info.abbreviation != abbreviation);
        Ok(entry.path.clone())
    }

    pub fn bibles(&self) -> Vec<Arc<Entry>> {
        self.entries.iter().filter(|e| e.info.kind == "bible").cloned().collect()
    }

    pub fn kind(&self, kind: &str) -> Vec<Arc<Entry>> {
        self.entries.iter().filter(|e| e.info.kind == kind).cloned().collect()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Place {
    pub book: &'static str,
    pub chapter: u16,
    pub verse: u16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerseView {
    pub verse: u16,
    pub text: String,
    pub paragraph: bool,
    pub canon: String,
    pub canon_end: String,
    /// Words of Jesus, as character ranges of the text.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub red: Vec<[u32; 2]>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterView {
    pub module: String,
    pub book: &'static str,
    pub chapter: u16,
    pub verses: Vec<VerseView>,
    pub titles: Vec<TitleRow>,
    pub notes: Vec<NoteRow>,
    pub prev: Option<Place>,
    pub next: Option<Place>,
    pub canon_first: Option<String>,
    pub canon_last: Option<String>,
}

pub fn book_index(osis: &str) -> Result<u8, String> {
    book_by_osis(osis).map(|b| b.index).ok_or_else(|| format!("unknown book {osis}"))
}

fn osis_of(index: u8) -> &'static str {
    book(index).map(|b| b.osis).unwrap_or("Gen")
}

/// Chapter text with the internal reference of every verse.
pub fn chapter(entry: &Entry, osis: &str, chapter: u16) -> Result<ChapterView, String> {
    let index = book_index(osis)?;
    let info = entry.book_info(index).ok_or_else(|| format!("{} does not contain {osis}", entry.info.abbreviation))?;
    let chapter = chapter.clamp(1, info.chapters.max(1));
    let raw = entry.with(|m| m.chapter(index, chapter))?;
    let s = entry.scheme();
    let verses: Vec<VerseView> = raw
        .verses
        .into_iter()
        .map(|v| {
            let (a, b) = s.to_canon(Ref::new(index, v.chapter, v.verse));
            let red = raw.red.iter().filter(|r| r.chapter == v.chapter && r.verse == v.verse).map(|r| [r.start, r.end]).collect();
            VerseView { verse: v.verse, text: v.text, paragraph: v.paragraph, canon: a.osis(), canon_end: b.osis(), red }
        })
        .collect();
    let canon_refs: Vec<Ref> = verses.iter().filter_map(|v| Ref::parse(&v.canon)).filter(Ref::in_canon).collect();
    let books = &entry.info.books;
    let position = books.iter().position(|b| b.index == index).unwrap();
    let prev = if chapter > 1 {
        Some(Place { book: osis_of(index), chapter: chapter - 1, verse: 1 })
    } else if position > 0 {
        let b = &books[position - 1];
        Some(Place { book: osis_of(b.index), chapter: b.chapters, verse: 1 })
    } else {
        None
    };
    let next = if chapter < info.chapters {
        Some(Place { book: osis_of(index), chapter: chapter + 1, verse: 1 })
    } else {
        books.get(position + 1).map(|b| Place { book: osis_of(b.index), chapter: 1, verse: 1 })
    };
    Ok(ChapterView {
        module: entry.info.abbreviation.clone(),
        book: osis_of(index),
        chapter,
        canon_first: canon_refs.iter().min().map(Ref::osis),
        canon_last: canon_refs.iter().max().map(Ref::osis),
        verses,
        titles: raw.titles,
        notes: raw.notes,
        prev,
        next,
    })
}

/// Where an internal reference is shown in a module.
pub fn resolve(entry: &Entry, canon: Ref) -> Option<Place> {
    let info = entry.book_info(canon.book)?;
    let exists = |r: Ref| entry.with(|m| m.verse(r.book, r.chapter, r.verse).ok().flatten().is_some());
    if let Some(r) = entry.scheme().from_canon(canon, &exists) {
        return Some(Place { book: osis_of(r.book), chapter: r.chapter, verse: r.verse });
    }
    Some(Place { book: osis_of(canon.book), chapter: canon.chapter.min(info.chapters), verse: 1 })
}

#[derive(Debug, Clone, Serialize)]
pub struct PassageVerse {
    pub book: &'static str,
    pub chapter: u16,
    pub verse: u16,
    pub text: String,
    pub canon: String,
}

/// The verses of a module that fall inside an internal range, at most `limit` of them.
pub fn passage(entry: &Entry, first: Ref, last: Ref, limit: usize) -> Result<Vec<PassageVerse>, String> {
    let s = entry.scheme();
    let mut found = Vec::new();
    for b in entry.info.books.iter().filter(|b| b.index >= first.book && b.index <= last.book) {
        // The internal chapters asked for, and every chapter of the module that holds a part of them.
        let from = if b.index == first.book { first.chapter } else { 1 };
        let to = if b.index == last.book { last.chapter } else { book(b.index).map(|c| c.chapters()).unwrap_or(b.chapters) };
        for c in s.chapters_over(b.index, from, to).into_iter().filter(|c| *c >= 1 && *c <= b.chapters) {
            for v in entry.with(|m| m.chapter(b.index, c))?.verses {
                let (a, z) = s.to_canon(Ref::new(b.index, c, v.verse));
                if z >= first && a <= last {
                    found.push((a, PassageVerse { book: osis_of(b.index), chapter: c, verse: v.verse, text: v.text, canon: a.osis() }));
                }
            }
        }
    }
    // In the order of the passage, whatever chapter the module keeps each verse in.
    found.sort_by_key(|(a, _)| *a);
    Ok(found.into_iter().take(limit).map(|(_, v)| v).collect())
}

#[derive(Debug, Clone, Serialize)]
pub struct Cell {
    pub verse: u16,
    pub chapter: u16,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Row {
    pub canon: String,
    pub cells: Vec<Vec<Cell>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ParallelView {
    pub modules: Vec<String>,
    pub primary: ChapterView,
    pub rows: Vec<Row>,
}

/// The primary module's chapter, with what each other module has for the same verses.
pub fn parallel(primary: &Entry, others: &[Arc<Entry>], osis: &str, chapter_number: u16) -> Result<ParallelView, String> {
    let view = chapter(primary, osis, chapter_number)?;
    let ranges: Vec<(Ref, Ref)> = view
        .verses
        .iter()
        .map(|v| (Ref::parse(&v.canon).unwrap_or(Ref::new(0, 0, 0)), Ref::parse(&v.canon_end).unwrap_or(Ref::new(0, 0, 0))))
        .collect();
    let mut rows: Vec<Row> = view
        .verses
        .iter()
        .map(|v| Row { canon: v.canon.clone(), cells: vec![vec![Cell { verse: v.verse, chapter: view.chapter, text: v.text.clone() }]] })
        .collect();
    for other in others {
        let column = rows.first().map(|r| r.cells.len()).unwrap_or(1);
        for row in rows.iter_mut() {
            row.cells.push(Vec::new());
        }
        let index = book_index(osis)?;
        let Some(info) = other.book_info(index) else { continue };
        let s = other.scheme();
        let asked: std::collections::BTreeSet<u16> = ranges.iter().map(|(a, _)| a.chapter).collect();
        let wanted: std::collections::BTreeSet<u16> = asked.iter().flat_map(|c| s.chapters_over(index, *c, *c)).filter(|c| *c >= 1 && *c <= info.chapters).collect();
        let shown = |r: Ref| primary.with(|m| m.verse(r.book, r.chapter, r.verse).ok().flatten().is_some());
        for c in wanted {
            for v in other.with(|m| m.chapter(index, c))?.verses {
                let (a, z) = s.to_canon(Ref::new(index, v.chapter, v.verse));
                let slot = match ranges.iter().position(|(from, to)| a <= *to && z >= *from) {
                    Some(slot) => slot,
                    // The first translation has it in another of its chapters.
                    None if primary.scheme().exact(a, &shown).is_some() => continue,
                    // It does not have it: beside the verse it follows, or the first one of the chapter.
                    None => {
                        let near = ranges.iter().enumerate().filter(|(_, (from, _))| from.chapter == a.chapter);
                        match near.clone().filter(|(_, (from, _))| *from < a).max_by_key(|(_, (from, _))| *from).or_else(|| near.min_by_key(|(_, (from, _))| *from)) {
                            Some((slot, _)) => slot,
                            None => continue,
                        }
                    }
                };
                rows[slot].cells[column].push(Cell { verse: v.verse, chapter: v.chapter, text: v.text });
            }
        }
    }
    let mut modules = vec![primary.info.abbreviation.clone()];
    modules.extend(others.iter().map(|o| o.info.abbreviation.clone()));
    Ok(ParallelView { modules, primary: view, rows })
}

#[derive(Debug, Clone, Serialize)]
pub struct HitView {
    pub module: String,
    pub book: &'static str,
    pub chapter: u16,
    pub verse: u16,
    pub text: String,
    /// Words to mark that the query found by lemma, number or form.
    pub marks: Vec<String>,
}

/// Where a module's word index lives: named by the pack's size and time, so a new pack gets a new index.
pub fn index_path(dir: &Path, entry: &Entry) -> PathBuf {
    let meta = std::fs::metadata(&entry.path).ok();
    let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let time = meta.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
    let name = format!("{}-{size}-{time}.sqlite", entry.info.abbreviation);
    // Indexes of earlier copies of the same pack are left behind otherwise.
    let prefix = format!("{}-", entry.info.abbreviation);
    if let Ok(found) = std::fs::read_dir(dir) {
        for file in found.flatten() {
            let other = file.file_name().to_string_lossy().to_string();
            if other.starts_with(&prefix) && other != name && other[prefix.len()..].starts_with(|c: char| c.is_ascii_digit()) {
                let _ = std::fs::remove_file(file.path());
            }
        }
    }
    dir.join(name)
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchView {
    pub total: u32,
    pub hits: Vec<HitView>,
    pub terms: Vec<String>,
}

/// The most verses a search gives at once: what the reader asks for to colour every match in a book.
const MOST_HITS: u32 = 2000;

pub fn search(entries: &[Arc<Entry>], query: &str, books: &[u8], offset: u32, limit: u32) -> Result<SearchView, String> {
    let limit = limit.clamp(1, MOST_HITS);
    let mut total = 0u32;
    let mut hits = Vec::new();
    let mut skip = offset;
    let mut terms: Vec<String> = Vec::new();
    for entry in entries {
        let language = entry.info.language.clone();
        let Some(fts) = grtb::text::fts_query(query, &language) else { continue };
        for word in grtb::text::fold(query, &language).split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()) {
            if !terms.iter().any(|t| t == word) {
                terms.push(word.to_string());
            }
        }
        let want = limit.saturating_sub(hits.len() as u32);
        let (count, found) = entry.with(|m| m.search(&fts, books, want.max(1), skip))?;
        total += count;
        if skip >= count {
            skip -= count;
            continue;
        }
        skip = 0;
        if want == 0 {
            continue;
        }
        for h in found {
            hits.push(HitView { module: entry.info.abbreviation.clone(), book: osis_of(h.book), chapter: h.chapter, verse: h.verse, text: h.text, marks: Vec::new() });
        }
    }
    Ok(SearchView { total, hits, terms })
}

/// Whether a language is written in Hebrew script.
fn hebrew(language: &str) -> bool {
    matches!(language, "hbo" | "he" | "heb" | "arc")
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WordOut {
    pub verse: u16,
    pub position: u32,
    pub text: String,
    pub lemma: String,
    pub strong: String,
    pub gloss: String,
    pub xlit: String,
    pub features: String,
    /// The morphology in words.
    pub parsing: String,
    /// The original word behind a translation's word, found in another module.
    pub original: bool,
}

/// What original-language modules know about a Strong's number.
fn lemma_elsewhere(sources: &[Arc<Entry>], strong: &str) -> Option<grtb::module::LemmaRow> {
    sources.iter().find_map(|s| s.with(|m| m.find_lemmas(Some(strong), None)).ok().and_then(|v| v.into_iter().next()))
}

/// The words of a chapter. A translation tagged with Strong's numbers borrows lemma and
/// gloss from an installed original-language module, which makes the reverse interlinear.
pub fn chapter_words(entry: &Entry, osis: &str, chapter: u16, sources: &[Arc<Entry>]) -> Result<Vec<WordOut>, String> {
    let index = book_index(osis)?;
    let words = entry.with(|m| m.chapter_words(index, chapter))?;
    let is_hebrew = hebrew(&entry.info.language);
    let mut cache: std::collections::HashMap<String, Option<grtb::module::LemmaRow>> = std::collections::HashMap::new();
    Ok(words
        .into_iter()
        .map(|w| {
            let mut out = WordOut {
                verse: w.verse,
                position: w.position,
                parsing: grtb::morph::describe(&w.features, is_hebrew || w.morph.starts_with("oshb:"), w.morph.starts_with("oshb:A")),
                text: w.text,
                lemma: w.lemma,
                strong: w.strong,
                gloss: w.gloss,
                xlit: w.xlit,
                features: w.features,
                original: false,
            };
            if out.lemma.is_empty() && !out.strong.is_empty() {
                let found = cache.entry(out.strong.clone()).or_insert_with(|| lemma_elsewhere(sources, &out.strong));
                if let Some(l) = found {
                    out.lemma = l.lemma.clone();
                    out.gloss = l.gloss.clone();
                    out.xlit = l.xlit.clone();
                    out.original = true;
                }
            }
            out
        })
        .collect())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LexiconView {
    pub module: String,
    pub title: String,
    pub entry: grtb::module::EntryRow,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WordStudy {
    pub module: String,
    pub lemma: String,
    pub strong: String,
    pub gloss: String,
    pub xlit: String,
    pub total: usize,
    pub books: Vec<(&'static str, u32)>,
    pub forms: Vec<(String, u32)>,
    pub lexicon: Vec<LexiconView>,
    pub occurrences: Vec<OccurrenceView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OccurrenceView {
    pub book: &'static str,
    pub chapter: u16,
    pub verse: u16,
    pub text: String,
    pub parsing: String,
}

/// Everything about one lemma: where it occurs, in which forms, and what the lexicons say.
pub fn word_study(entry: &Entry, strong: &str, lemma: &str, gloss: &str, lexicons: &[Arc<Entry>]) -> Result<WordStudy, String> {
    let rows = entry.with(|m| m.find_lemmas((!strong.is_empty()).then_some(strong), (!lemma.is_empty()).then_some(lemma)))?;
    let rows: Vec<_> = if !strong.is_empty() && !lemma.is_empty() {
        let key = grtb::text::fold(lemma, &entry.info.language);
        let same: Vec<_> = rows.iter().filter(|r| grtb::text::fold(&r.lemma, &entry.info.language) == key).cloned().collect();
        if same.is_empty() { rows } else { same }
    } else {
        rows
    };
    // Homonyms share a number and a headword; the gloss of the word chosen tells them apart.
    let rows: Vec<_> = match rows.iter().filter(|r| !gloss.is_empty() && r.gloss == gloss).cloned().collect::<Vec<_>>() {
        exact if !exact.is_empty() => exact,
        _ => rows,
    };
    let ids: Vec<i64> = rows.iter().map(|r| r.id).collect();
    let found = entry.with(|m| m.occurrences(&ids, 200_000))?;
    let is_hebrew = hebrew(&entry.info.language);
    let mut books: Vec<(&'static str, u32)> = Vec::new();
    let mut forms: BTreeMap<String, u32> = BTreeMap::new();
    for o in &found {
        let osis = osis_of(o.book);
        match books.last_mut() {
            Some((b, n)) if *b == osis => *n += 1,
            _ => books.push((osis, 1)),
        }
        *forms.entry(grtb::text::bare(&o.text)).or_default() += 1;
    }
    let mut forms: Vec<(String, u32)> = forms.into_iter().collect();
    forms.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    forms.truncate(40);
    let first = rows.first();
    let strong = first.map(|r| r.strong.clone()).filter(|s| !s.is_empty()).unwrap_or_else(|| strong.to_string());
    let lemma_text = first.map(|r| r.lemma.clone()).filter(|s| !s.is_empty()).unwrap_or_else(|| lemma.to_string());
    let mut lexicon = Vec::new();
    for dict in lexicons {
        let mut hit = None;
        for key in [strong.as_str(), lemma_text.as_str()] {
            if key.is_empty() {
                continue;
            }
            if let Some(e) = dict.with(|m| m.entry_by_key(key))? {
                hit = Some(e);
                break;
            }
        }
        if let Some(e) = hit {
            lexicon.push(LexiconView { module: dict.info.abbreviation.clone(), title: dict.info.title.clone(), entry: e });
        }
    }
    let occurrences = found
        .iter()
        .map(|o| OccurrenceView {
            book: osis_of(o.book),
            chapter: o.chapter,
            verse: o.verse,
            text: o.text.clone(),
            parsing: grtb::morph::describe(&o.features, is_hebrew, false),
        })
        .collect();
    Ok(WordStudy {
        module: entry.info.abbreviation.clone(),
        lemma: lemma_text,
        strong,
        gloss: first.map(|r| r.gloss.clone()).unwrap_or_default(),
        xlit: first.map(|r| r.xlit.clone()).unwrap_or_default(),
        total: found.len(),
        books,
        forms,
        lexicon,
        occurrences,
    })
}

/// A search with Strong's numbers, lemmas, morphology or operators, across modules.
pub fn advanced_search(entries: &[Arc<Entry>], node: &grtb::query::Node, books: &[u8], offset: u32, limit: u32) -> Result<SearchView, String> {
    let limit = limit.clamp(1, MOST_HITS) as usize;
    // Which module, which verse, and the positions of the words that made it.
    let mut all: Vec<(usize, grtb::query::Matches)> = Vec::new();
    for (i, entry) in entries.iter().enumerate() {
        let matches: grtb::query::Matches = entry.with(|m| grtb::query::run(m, node))?.into_iter().filter(|(k, _)| books.is_empty() || books.contains(&k.0)).collect();
        all.push((i, matches));
    }
    let total = all.iter().map(|(_, m)| m.len()).sum::<usize>() as u32;
    let mut hits = Vec::new();
    let page = all.into_iter().flat_map(|(i, m)| m.into_iter().map(move |(k, p)| (i, k, p)));
    for (i, (b, c, v), positions) in page.skip(offset as usize).take(limit) {
        let entry = &entries[i];
        let (text, words) = entry.with(|m| Ok::<_, String>((m.verse(b, c, v)?.unwrap_or_default(), if positions.is_empty() { Vec::new() } else { m.verse_words(b, c, v)? })))?;
        let marks = words.into_iter().filter(|(p, _)| positions.contains(p)).map(|(_, t)| grtb::text::bare(&t)).collect();
        hits.push(HitView { module: entry.info.abbreviation.clone(), book: osis_of(b), chapter: c, verse: v, text, marks });
    }
    let mut terms = Vec::new();
    // Each language folds the words its own way.
    for entry in entries {
        grtb::query::text_terms(node, &entry.info.language, &mut terms);
    }
    Ok(SearchView { total, hits, terms })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn modules_dir() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../modules")
    }

    fn library() -> Library {
        let (library, problems) = Library::load(&[(modules_dir(), true)], &BTreeMap::new());
        assert!(problems.is_empty(), "{problems:?}");
        library
    }

    #[test]
    fn bundled_modules_open_in_order() {
        let names: Vec<String> = library().infos().into_iter().map(|i| i.abbreviation).collect();
        assert_eq!(names, PREFERRED.iter().map(|s| s.to_string()).collect::<Vec<_>>());
    }

    #[test]
    fn psalm_numbering_meets_in_the_internal_scheme() {
        let lib = library();
        let vul = chapter(&lib.get("VUL").unwrap(), "Ps", 22).unwrap();
        assert_eq!(vul.verses[0].canon, "Ps.23.1");
        let webc = lib.get("WEBC").unwrap();
        let place = resolve(&webc, Ref::parse("Ps.51.3").unwrap()).unwrap();
        assert_eq!((place.chapter, place.verse), (51, 1));
        let vul_place = resolve(&lib.get("VUL").unwrap(), Ref::parse("Ps.23.1").unwrap()).unwrap();
        assert_eq!((vul_place.chapter, vul_place.verse), (22, 1));
    }

    #[test]
    fn navigation_skips_missing_books() {
        let lib = library();
        let riv = chapter(&lib.get("RIV").unwrap(), "Neh", 13).unwrap();
        assert_eq!(riv.next.unwrap().book, "Esth");
        let mar = chapter(&lib.get("MAR").unwrap(), "Neh", 13).unwrap();
        assert_eq!(mar.next.unwrap().book, "Tob");
        assert!(chapter(&lib.get("MAR").unwrap(), "Gen", 1).unwrap().prev.is_none());
    }

    #[test]
    fn parallel_aligns_by_internal_reference() {
        let lib = library();
        let view = parallel(&lib.get("WEBC").unwrap(), &[lib.get("VUL").unwrap()], "Ps", 51).unwrap();
        let first = &view.rows[0];
        assert_eq!(first.canon, "Ps.51.3");
        assert!(first.cells[1].iter().any(|c| c.chapter == 50 && c.verse == 3), "{:?}", first.cells[1]);
    }

    #[test]
    fn a_passage_crosses_chapters_in_the_module_numbering() {
        let lib = library();
        let vul = lib.get("VUL").unwrap();
        let verses = passage(&vul, Ref::parse("Ps.23.1").unwrap(), Ref::parse("Ps.23.3").unwrap(), 50).unwrap();
        assert_eq!(verses.iter().map(|v| (v.chapter, v.verse)).collect::<Vec<_>>(), [(22, 1), (22, 2), (22, 3)]);
        let long = passage(&vul, Ref::parse("Gen.1.30").unwrap(), Ref::parse("Gen.2.2").unwrap(), 50).unwrap();
        assert_eq!(long.iter().map(|v| (v.chapter, v.verse)).collect::<Vec<_>>(), [(1, 30), (1, 31), (2, 1), (2, 2)]);
        assert_eq!(passage(&vul, Ref::parse("Gen.1.1").unwrap(), Ref::parse("Gen.50.26").unwrap(), 10).unwrap().len(), 10);
    }

    #[test]
    fn the_septuagint_keeps_its_lettered_verses() {
        let lib = library();
        let lxx = lib.get("LXX").unwrap();
        let prayers = lxx.with(|m| m.verse(book_index("Esth").unwrap(), 4, 17)).unwrap().unwrap();
        assert!(prayers.chars().count() > 2000, "{prayers}");
        // The prologue of the Lamentations stands above the first verse.
        let lamentations = lxx.with(|m| m.chapter(book_index("Lam").unwrap(), 1)).unwrap();
        assert!(lamentations.titles.iter().any(|t| t.verse == 1 && t.text.starts_with("ΚΑΙ ἐγένετο μετὰ τὸ αἰχμαλωτισθῆναι")));
    }

    #[test]
    fn verses_a_module_keeps_in_another_chapter_are_read_and_compared() {
        let lib = library();
        let r = |t: &str| Ref::parse(t).unwrap();
        // The doxology of Romans closes chapter 14 in WEBC and chapter 16 in the others.
        let end = passage(&lib.get("WEBC").unwrap(), r("Rom.16.22"), r("Rom.16.27"), 50).unwrap();
        let canon: Vec<&str> = end.iter().map(|v| v.canon.as_str()).collect();
        for verse in 25..=27 {
            assert!(canon.contains(&format!("Rom.16.{verse}").as_str()), "{canon:?}");
        }
        // Sirach is counted differently inside its chapters.
        let sirach = passage(&lib.get("DRA").unwrap(), r("Sir.24.34"), r("Sir.24.34"), 5).unwrap();
        assert!(sirach.iter().any(|v| v.verse == 47), "{sirach:?}");
    }

    #[test]
    fn a_search_gives_every_hit_of_a_book_and_folds_its_words_for_each_language() {
        let lib = library();
        let both = [lib.get("WEBC").unwrap(), lib.get("VUL").unwrap()];
        let genesis = [book_index("Gen").unwrap()];
        let view = search(&both[..1], "and", &genesis, 0, 2000).unwrap();
        assert!(view.total > 200 && view.hits.len() as u32 == view.total, "{} of {}", view.hits.len(), view.total);
        let node = grtb::query::parse("(jesus OR ejus) AND NOT zzz").unwrap();
        let terms = advanced_search(&both, &node, &[], 0, 10).unwrap().terms;
        assert!(["jesus", "ejus", "iesus", "eius"].iter().all(|w| terms.iter().any(|t| t == w)), "{terms:?}");
    }

    fn with_packs() -> Option<Library> {
        let packs = Path::new(env!("CARGO_MANIFEST_DIR")).join("../packs");
        if !packs.join("SBLGNT.grtb").exists() {
            return None;
        }
        let (library, problems) = Library::load(&[(modules_dir(), true), (packs, false)], &BTreeMap::new());
        assert!(problems.is_empty(), "{problems:?}");
        Some(library)
    }

    #[test]
    fn the_commentaries_and_dictionaries_follow_the_verse() {
        let Some(lib) = with_packs() else { return };
        let at = grtb::Ref::parse("John.3.16").unwrap();
        for name in ["HAYDOCK", "CATENA"] {
            let entries = lib.get(name).unwrap().with(|m| m.entries_at(at)).unwrap();
            assert!(!entries.is_empty(), "{name} says nothing on John 3:16");
        }
        let catena = lib.get("CATENA").unwrap().with(|m| m.entries_at(at)).unwrap();
        assert!(catena.iter().any(|e| e.body.contains("Hilary of Poitiers")));
        // Haydock numbers the Psalms as the Vulgate; its note on "The Lord ruleth me" is on Psalm 23.
        let shepherd = lib.get("HAYDOCK").unwrap().with(|m| m.entries_at(grtb::Ref::parse("Ps.23.1").unwrap())).unwrap();
        assert!(shepherd.iter().any(|e| e.body.contains("David")), "{:?}", shepherd.iter().map(|e| &e.body[..60.min(e.body.len())]).collect::<Vec<_>>());
        let nave = lib.get("NAVE").unwrap().with(|m| m.entries_citing(at, 60)).unwrap();
        assert!(nave.iter().any(|h| h.title == "FAITH"), "{:?}", nave.iter().map(|h| &h.title).collect::<Vec<_>>());
        let easton = lib.get("EASTON").unwrap().with(|m| m.entries_citing(at, 60)).unwrap();
        assert!(easton.iter().any(|h| h.title == "NICODEMUS"));
        // Lexicons of words are not listed by the verses they cite.
        assert!(lib.get("STRONGG").unwrap().with(|m| m.entries_citing(at, 60)).unwrap().is_empty());
    }

    #[test]
    fn the_packs_of_variants_parallels_and_places_answer_and_are_signed() {
        let Some(lib) = with_packs() else { return };
        let r = |t: &str| grtb::Ref::parse(t).unwrap();
        let variants = lib.get("SBLGNTAPP").unwrap().with(|m| m.entries_at(r("John.1.18"))).unwrap();
        let line = variants.iter().find(|e| !e.spans.is_empty()).unwrap();
        assert!(line.body.contains("<b>μονογενὴς θεὸς</b>") && line.body.contains("ὁ μονογενὴς υἱός <i>RP</i>"), "{}", line.body);
        // The baptism of Jesus stands in the first canon, told by all four.
        let rows = lib.get("EUSEBIUS").unwrap().with(|m| m.entries_at(r("Matt.3.16"))).unwrap();
        assert!(rows.iter().any(|e| e.title.starts_with("Canon I ·") && e.spans.contains(&"John.1.32-John.1.34".to_string())), "{:?}", rows.iter().map(|e| &e.title).collect::<Vec<_>>());
        let atlas = lib.get("ATLAS").unwrap();
        let places = atlas.with(|m| m.places_in(r("Gen.12.0"), r("Gen.12.999"))).unwrap();
        let names: Vec<&str> = places.iter().map(|p| p.title.as_str()).collect();
        for name in ["Bethel", "Haran", "Egypt"] {
            assert!(names.iter().any(|n| n.starts_with(name)), "{name} not in {names:?}");
        }
        let jerusalem = atlas.with(|m| m.place_search("Jerusalem", 3)).unwrap();
        assert!((jerusalem[0].lat - 31.77).abs() < 0.05 && jerusalem[0].count > 500, "{:?}", jerusalem[0]);
        let time = atlas.with(|m| m.timeline()).unwrap();
        assert!(time.len() > 400 && time.windows(2).all(|w| w[0].first <= w[1].first));
        assert!(atlas.with(|m| m.shapes()).unwrap().iter().any(|(k, _)| k == "land"));
        for entry in lib.kind("apparatus").into_iter().chain(lib.kind("harmony")).chain(lib.kind("atlas")).chain(lib.kind("commentary")) {
            let seal = entry.with(grtb::signing::check).unwrap();
            assert!(matches!(seal, grtb::signing::Seal::Signed { ref by, .. } if by == "GRT Project"), "{}: {seal:?}", entry.info.abbreviation);
        }
    }

    #[test]
    fn the_original_language_packs_read_word_by_word() {
        let Some(lib) = with_packs() else { return };
        let sbl = lib.bible("SBLGNT").unwrap();
        assert!(sbl.info.words);
        let words = chapter_words(&sbl, "John", 3, &[]).unwrap();
        let loved = words.iter().find(|w| w.verse == 16 && w.position == 3).unwrap();
        assert_eq!((loved.text.as_str(), loved.lemma.as_str(), loved.strong.as_str()), ("ἠγάπησεν", "ἀγαπάω", "G25"));
        assert_eq!(loved.parsing, "verb, third person, aorist, active, indicative, singular");
        let oshb = lib.bible("OSHB").unwrap();
        let genesis = chapter_words(&oshb, "Gen", 1, &[]).unwrap();
        assert_eq!((genesis[1].strong.as_str(), genesis[1].xlit.as_str()), ("H1254", "bārāʾ"));
        assert_eq!(genesis[1].parsing, "verb, third person, perfect, singular, masculine, qal");

        let study = word_study(&sbl, "G25", "", "", &lib.kind("dictionary")).unwrap();
        assert_eq!(study.lemma, "ἀγαπάω");
        assert!(study.total > 100 && study.books.iter().any(|(b, _)| *b == "1John"));
        let lexicons: Vec<&str> = study.lexicon.iter().map(|l| l.module.as_str()).collect();
        assert!(lexicons.contains(&"STRONGG") && lexicons.contains(&"ABBOTT"), "{lexicons:?}");
        let create = word_study(&oshb, "H1254", "", "", &lib.kind("dictionary")).unwrap();
        // The two words numbered 1254 are counted apart when the reader chose one of them.
        let fat = genesis.iter().find(|w| w.strong == "H1254").unwrap();
        let only = word_study(&oshb, "H1254", &fat.lemma, &fat.gloss, &[]).unwrap();
        assert!(only.total < create.total, "{} of {}", only.total, create.total);
        assert!(create.lexicon.iter().any(|l| l.module == "BDB" && grtb::text::fold(&l.entry.key, "hbo") == "ברא"), "{:?}", create.lexicon.iter().map(|l| &l.entry.key).collect::<Vec<_>>());

        // A lexicon numbered by Strong is found by number, by G number and by its Greek word.
        let strong = lib.get("STRONGG").unwrap();
        let titles = |q: &str| strong.with(|m| m.lookup(q, 5)).unwrap().into_iter().map(|h| h.title).collect::<Vec<_>>();
        assert_eq!(titles("G26")[0], "G26 ἀγάπη");
        assert_eq!(titles("26")[0], "G26 ἀγάπη");
        assert!(titles("αγαπη").contains(&"G26 ἀγάπη".to_string()));
        assert_eq!(titles("agape")[0], "G26 ἀγάπη");
        assert_eq!(strong.with(|m| m.entry_by_key("26")).unwrap().unwrap().key, "00026");

        let node = grtb::query::parse("G25 NEAR/3 G2316").unwrap();
        let found = advanced_search(&[sbl.clone()], &node, &[], 0, 50).unwrap();
        assert!(found.hits.iter().any(|h| h.book == "1John"));
        assert!(found.hits[0].marks.len() >= 2);
    }

    /// The same count two ways: the query engine over the pack, and the MorphGNT files read directly.
    #[test]
    fn a_morphological_search_agrees_with_the_source() {
        let Some(lib) = with_packs() else { return };
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../sources/sblgnt");
        if !dir.exists() {
            return;
        }
        let sbl = lib.bible("SBLGNT").unwrap();
        let cases = [("ἀγαπάω", "imperative", 'D', 3), ("πιστεύω", "aorist", 'A', 1), ("λέγω", "participle", 'P', 3)];
        for (lemma, word, letter, slot) in cases {
            let mut expected = 0usize;
            for file in std::fs::read_dir(&dir).unwrap().flatten() {
                for line in std::fs::read_to_string(file.path()).unwrap().lines() {
                    let f: Vec<&str> = line.split(' ').collect();
                    if f[6] == lemma && f[2].chars().nth(slot) == Some(letter) {
                        expected += 1;
                    }
                }
            }
            let query = format!("lemma:{lemma}+morph:{word}");
            let matches = sbl.with(|m| grtb::query::run(m, &grtb::query::parse(&query).unwrap())).unwrap();
            let found: usize = matches.values().map(Vec::len).sum();
            assert!(expected > 0);
            assert_eq!(found, expected, "{query}");
        }
    }

    #[test]
    fn search_folds_accents() {
        let lib = library();
        let result = search(&[lib.get("MAR").unwrap()], "perche iddio", &[], 0, 10).unwrap();
        assert!(result.total > 0);
        assert!(result.hits[0].text.to_lowercase().contains("perch"));
    }
}
