//! Rust backend for GRT Bible.

#[cfg(any(target_os = "android", test))]
mod bundled;
mod importer;
mod library;
mod picked;
#[cfg(not(target_os = "android"))]
mod print;
mod store;
mod videos;

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Mutex, RwLock};

use grtb::refs::Ref;
use grtb::userdata::UserData;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

use library::{Library, ModuleInfo, Origin};
use store::Store;
use videos::Videos;

struct Paths {
    bundled_modules: PathBuf,
    imported_modules: PathBuf,
    bundled_catalog: PathBuf,
    imported_catalog: PathBuf,
    /// Word indexes of commentaries, dictionaries and books, built on the first search.
    indexes: PathBuf,
}

struct AppState {
    paths: Paths,
    store: Store,
    library: RwLock<Library>,
    origins: Mutex<std::collections::BTreeMap<String, Origin>>,
    user: Mutex<UserData>,
    videos: RwLock<Videos>,
    /// Held while word indexes are built, so two searches never write the same one.
    indexing: Mutex<()>,
    notices: Vec<String>,
}

type Shared<'a> = State<'a, AppState>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Startup {
    version: &'static str,
    platform: &'static str,
    modules: Vec<ModuleInfo>,
    settings: serde_json::Value,
    user: UserData,
    videos: usize,
    notices: Vec<String>,
    schemes: Vec<&'static str>,
}

fn read_lock<T>(lock: &RwLock<T>) -> std::sync::RwLockReadGuard<'_, T> {
    lock.read().unwrap_or_else(|e| e.into_inner())
}

fn write_lock<T>(lock: &RwLock<T>) -> std::sync::RwLockWriteGuard<'_, T> {
    lock.write().unwrap_or_else(|e| e.into_inner())
}

fn parse_ref(text: &str) -> Result<Ref, String> {
    Ref::parse(text).ok_or_else(|| format!("not a reference: {text}"))
}

#[tauri::command]
fn startup(state: Shared) -> Startup {
    Startup {
        version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
        modules: read_lock(&state.library).infos(),
        settings: state.store.load_settings(),
        user: state.user.lock().unwrap_or_else(|e| e.into_inner()).clone(),
        videos: read_lock(&state.videos).catalog.videos.len(),
        notices: state.notices.clone(),
        schemes: grtb::versification::GENERAL_SCHEMES.to_vec(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ChapterReply {
    #[serde(flatten)]
    view: library::ChapterView,
    videos: Vec<String>,
}

#[tauri::command]
fn chapter(state: Shared, module: String, book: String, chapter: u16) -> Result<ChapterReply, String> {
    let entry = read_lock(&state.library).bible(&module)?;
    let view = library::chapter(&entry, &book, chapter)?;
    let videos = match (view.canon_first.as_deref().and_then(Ref::parse), view.canon_last.as_deref().and_then(Ref::parse)) {
        (Some(a), Some(b)) => read_lock(&state.videos).about(Ref { verse: 1, ..a }, Ref { verse: u16::MAX, ..b }),
        _ => Vec::new(),
    };
    Ok(ChapterReply { view, videos })
}

#[tauri::command]
fn resolve(state: Shared, module: String, refs: Vec<String>) -> Result<Vec<Option<library::Place>>, String> {
    let entry = read_lock(&state.library).bible(&module)?;
    refs.iter().map(|r| Ok(library::resolve(&entry, parse_ref(r)?))).collect()
}

#[tauri::command]
fn to_canon(state: Shared, module: String, book: String, chapter: u16, verse: u16) -> Result<(String, String), String> {
    let entry = read_lock(&state.library).bible(&module)?;
    let (a, b) = entry.scheme().to_canon(Ref::new(library::book_index(&book)?, chapter, verse));
    Ok((a.osis(), b.osis()))
}

#[tauri::command]
fn verse_texts(state: Shared, module: String, refs: Vec<String>) -> Result<Vec<Option<String>>, String> {
    let entry = read_lock(&state.library).bible(&module)?;
    refs.iter()
        .map(|r| {
            let canon = parse_ref(r)?;
            Ok(library::resolve(&entry, canon).and_then(|p| {
                let index = library::book_index(p.book).ok()?;
                entry.with(|m| m.verse(index, p.chapter, p.verse).ok().flatten())
            }))
        })
        .collect()
}

#[tauri::command]
fn parallel(state: Shared, modules: Vec<String>, book: String, chapter: u16) -> Result<library::ParallelView, String> {
    let lib = read_lock(&state.library);
    let primary = lib.bible(modules.first().ok_or("no module chosen")?)?;
    let others = modules.iter().skip(1).map(|m| lib.bible(m)).collect::<Result<Vec<_>, _>>()?;
    library::parallel(&primary, &others, &book, chapter)
}

#[tauri::command]
fn search(state: Shared, query: String, modules: Vec<String>, books: Vec<String>, offset: u32, limit: u32) -> Result<library::SearchView, String> {
    let lib = read_lock(&state.library);
    let entries = if modules.is_empty() {
        lib.bibles()
    } else {
        modules.iter().map(|m| lib.bible(m)).collect::<Result<Vec<_>, _>>()?
    };
    let books = books.iter().map(|b| library::book_index(b)).collect::<Result<Vec<_>, _>>()?;
    if grtb::query::is_advanced(&query) {
        let node = grtb::query::parse(&query)?;
        return library::advanced_search(&entries, &node, &books, offset, limit);
    }
    library::search(&entries, &query, &books, offset, limit)
}

#[derive(Serialize)]
struct LibraryGroup {
    module: String,
    title: String,
    kind: String,
    total: u32,
    hits: Vec<grtb::index::EntryHit>,
}

/// Searches the commentaries, dictionaries and books, or one of them when `module` is given.
#[tauri::command]
async fn library_search(app: AppHandle, query: String, module: Option<String>, offset: u32, limit: u32) -> Result<Vec<LibraryGroup>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let entries: Vec<_> = {
            let lib = read_lock(&state.library);
            match &module {
                Some(m) => vec![lib.get(m)?],
                None => ["commentary", "dictionary", "book"].iter().flat_map(|k| lib.kind(k)).collect(),
            }
        };
        let limit = limit.clamp(1, 100);
        // Each pack has its own index: missing ones are built side by side, then searched one by one, which is faster than together.
        let size = |entry: &std::sync::Arc<library::Entry>| std::fs::metadata(&entry.path).map(|m| m.len()).unwrap_or(0);
        // Building reads the pack through a connection of its own, so the reader can go on using it, and one search builds at a time.
        let path = |entry: &std::sync::Arc<library::Entry>| library::index_path(&state.paths.indexes, entry);
        let missing = entries.iter().any(|entry| grtb::index::EntryIndex::open(&path(entry)).is_none());
        let building = missing.then(|| state.indexing.lock().unwrap_or_else(|e| e.into_inner()));
        let indexes = grtb::index::in_parallel(&entries, size, |entry| match grtb::index::EntryIndex::open(&path(entry)) {
            Some(index) => Ok(index),
            None => grtb::index::EntryIndex::open_or_build(&grtb::module::Module::open(&entry.path)?, &path(entry)),
        });
        drop(building);
        let mut groups = Vec::new();
        for (entry, index) in entries.iter().zip(indexes) {
            let index = index?;
            let language = entry.info.language.clone();
            let Some(fts) = grtb::text::fts_query(&query, &language) else { continue };
            let terms: Vec<String> = grtb::text::fold(&query, &language)
                .split(|c: char| !c.is_alphanumeric())
                .filter(|w| !w.is_empty())
                .map(str::to_string)
                .collect();
            let (total, hits) = entry.with(|m| index.search(m, &fts, &terms, limit, offset))?;
            if total > 0 {
                groups.push(LibraryGroup { module: entry.info.abbreviation.clone(), title: entry.info.title.clone(), kind: entry.info.kind.clone(), total, hits });
            }
        }
        Ok(groups)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The verses of a translation inside an internal range, for previews and printing.
#[tauri::command]
fn passage(state: Shared, module: String, first: String, last: String) -> Result<Vec<library::PassageVerse>, String> {
    let entry = read_lock(&state.library).bible(&module)?;
    library::passage(&entry, parse_ref(&first)?, parse_ref(&last)?, 2000)
}

/// How many words each chapter of a book has, for the time left to read.
#[tauri::command]
fn book_words(state: Shared, module: String, book: String) -> Result<Vec<u32>, String> {
    let entry = read_lock(&state.library).bible(&module)?;
    let index = library::book_index(&book)?;
    let chapters = entry.book_info(index).map(|b| b.chapters).unwrap_or(0);
    entry.with(|m| {
        (1..=chapters)
            .map(|c| Ok(m.chapter(index, c)?.verses.iter().map(|v| v.text.split_whitespace().count() as u32).sum()))
            .collect()
    })
}

#[tauri::command]
fn chapter_words(state: Shared, module: String, book: String, chapter: u16) -> Result<Vec<library::WordOut>, String> {
    let lib = read_lock(&state.library);
    let entry = lib.bible(&module)?;
    let sources: Vec<_> = lib.bibles().into_iter().filter(|e| e.info.words && e.info.abbreviation != module).collect();
    library::chapter_words(&entry, &book, chapter, &sources)
}

#[tauri::command]
async fn word_study(app: AppHandle, module: String, strong: String, lemma: String, gloss: Option<String>) -> Result<library::WordStudy, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let lib = read_lock(&state.library);
        let entry = lib.bible(&module)?;
        // A translation tagged with Strong's numbers studies the lemma in an original-language module.
        let entry = if entry.info.words && !lemma.is_empty() || strong.is_empty() {
            entry
        } else {
            let original = lib.bibles().into_iter().find(|e| e.info.words && e.with(|m| m.find_lemmas(Some(&strong), None)).map(|v| !v.is_empty()).unwrap_or(false));
            original.unwrap_or(entry)
        };
        library::word_study(&entry, &strong, &lemma, gloss.as_deref().unwrap_or(""), &lib.kind("dictionary"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn commentary(state: Shared, module: String, at: String) -> Result<Vec<grtb::module::EntryRow>, String> {
    let entry = read_lock(&state.library).of_kind(&module, "commentary")?;
    let at = parse_ref(&at)?;
    entry.with(|m| m.entries_at(at))
}

/// The variants of a verse in every installed apparatus.
#[tauri::command]
fn apparatus(state: Shared, at: String) -> Result<Vec<SetView<grtb::module::EntryRow>>, String> {
    let at = parse_ref(&at)?;
    let lib = read_lock(&state.library);
    let mut out = Vec::new();
    for entry in lib.kind("apparatus") {
        let items = entry.with(|m| m.entries_at(at))?.into_iter().filter(|e| !e.spans.is_empty()).collect::<Vec<_>>();
        let legend = entry.with(|m| m.entry_by_key("sigla"))?.map(|e| e.body).unwrap_or_default();
        if !items.is_empty() {
            out.push(SetView { module: entry.info.abbreviation.clone(), title: entry.info.title.clone(), legend, items });
        }
    }
    Ok(out)
}

/// The rows of the Eusebian canons, or another harmony, that hold a verse.
#[tauri::command]
fn harmony(state: Shared, at: String) -> Result<Vec<SetView<grtb::module::EntryRow>>, String> {
    let at = parse_ref(&at)?;
    let lib = read_lock(&state.library);
    let mut out = Vec::new();
    for entry in lib.kind("harmony") {
        let items = entry.with(|m| m.entries_at(at))?.into_iter().filter(|e| !e.spans.is_empty()).collect::<Vec<_>>();
        if !items.is_empty() {
            out.push(SetView { module: entry.info.abbreviation.clone(), title: entry.info.title.clone(), legend: String::new(), items });
        }
    }
    Ok(out)
}

/// The rows of the harmonies that touch a passage, in its order: a synopsis of a Gospel chapter.
#[tauri::command]
fn synopsis(state: Shared, first: String, last: String) -> Result<Vec<SetView<grtb::module::EntryRow>>, String> {
    let (first, last) = (parse_ref(&first)?, parse_ref(&last)?);
    let lib = read_lock(&state.library);
    let mut out = Vec::new();
    for entry in lib.kind("harmony") {
        let items = entry.with(|m| m.entries_over(first, last))?;
        if !items.is_empty() {
            out.push(SetView { module: entry.info.abbreviation.clone(), title: entry.info.title.clone(), legend: String::new(), items });
        }
    }
    Ok(out)
}

#[derive(Serialize)]
struct SetView<T> {
    module: String,
    title: String,
    legend: String,
    items: Vec<T>,
}

fn atlas_entry(state: &AppState) -> Result<std::sync::Arc<library::Entry>, String> {
    read_lock(&state.library).kind("atlas").into_iter().next().ok_or_else(|| "No atlas is installed.".to_string())
}

/// The places cited in a passage, most cited first.
#[tauri::command]
fn atlas_places(state: Shared, first: String, last: String) -> Result<Vec<grtb::module::PlaceView>, String> {
    let (first, last) = (parse_ref(&first)?, parse_ref(&last)?);
    atlas_entry(&state)?.with(|m| m.places_in(first, last))
}

#[tauri::command]
fn atlas_search(state: Shared, text: String) -> Result<Vec<grtb::module::PlaceView>, String> {
    atlas_entry(&state)?.with(|m| m.place_search(&text, 40))
}

#[tauri::command]
fn atlas_timeline(state: Shared) -> Result<Vec<grtb::module::EventView>, String> {
    atlas_entry(&state)?.with(|m| m.timeline())
}

#[tauri::command]
fn atlas_shapes(state: Shared) -> Result<Vec<(String, String)>, String> {
    atlas_entry(&state)?.with(|m| m.shapes())
}

#[derive(Serialize)]
struct CitingView {
    module: String,
    title: String,
    total: u32,
    items: Vec<grtb::module::Cited>,
}

/// The sections of every installed book that cite a verse.
#[tauri::command]
fn books_citing(state: Shared, at: String) -> Result<Vec<CitingView>, String> {
    let at = parse_ref(&at)?;
    let mut out = Vec::new();
    for entry in read_lock(&state.library).kind("book") {
        let (total, items) = entry.with(|m| m.citing(at, 20))?;
        if total > 0 {
            out.push(CitingView { module: entry.info.abbreviation.clone(), title: entry.info.title.clone(), total, items });
        }
    }
    Ok(out)
}

fn people_entry(state: &AppState) -> Result<std::sync::Arc<library::Entry>, String> {
    read_lock(&state.library).kind("people").into_iter().next().ok_or_else(|| "No list of people is installed.".to_string())
}

/// The people named in a passage, most named first.
#[tauri::command]
fn people_in(state: Shared, first: String, last: String) -> Result<Vec<grtb::module::PersonView>, String> {
    let (first, last) = (parse_ref(&first)?, parse_ref(&last)?);
    people_entry(&state)?.with(|m| m.people_in(first, last))
}

#[tauri::command]
fn people_search(state: Shared, text: String) -> Result<Vec<grtb::module::PersonView>, String> {
    people_entry(&state)?.with(|m| m.person_search(&text, 60))
}

#[tauri::command]
fn person(state: Shared, id: i64) -> Result<Option<grtb::module::PersonPage>, String> {
    people_entry(&state)?.with(|m| m.person(id))
}

/// Checks an installed pack's signature again and keeps the answer.
#[tauri::command]
async fn module_verify(app: AppHandle, module: String) -> Result<grtb::signing::Seal, String> {
    let state = app.state::<AppState>();
    let entry = read_lock(&state.library).get(&module)?;
    let checked = entry.clone();
    let seal = tauri::async_runtime::spawn_blocking(move || checked.with(grtb::signing::check)).await.map_err(|e| e.to_string())??;
    let mut origins = state.origins.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(origin) = origins.get_mut(&file_name(&entry.path)) {
        origin.seal = Some(seal.clone());
        state.store.save_origins(&origins)?;
    }
    Ok(seal)
}

/// The next or previous verse the commentary speaks about.
#[tauri::command]
fn commentary_step(state: Shared, module: String, at: String, forward: bool) -> Result<Option<String>, String> {
    let entry = read_lock(&state.library).of_kind(&module, "commentary")?;
    let at = parse_ref(&at)?;
    entry.with(|m| m.next_span(at, forward))
}

#[derive(Serialize)]
struct GroupView {
    label: String,
    targets: Vec<String>,
}

#[derive(Serialize)]
struct LinksView {
    module: String,
    title: String,
    groups: Vec<GroupView>,
}

/// What every installed set of cross-references says about a verse.
#[tauri::command]
fn crossrefs(state: Shared, at: String) -> Result<Vec<LinksView>, String> {
    let at = parse_ref(&at)?;
    let lib = read_lock(&state.library);
    lib.kind("crossrefs")
        .into_iter()
        .map(|entry| {
            let groups = entry.with(|m| m.links_at(at))?;
            Ok(LinksView {
                module: entry.info.abbreviation.clone(),
                title: entry.info.title.clone(),
                groups: groups
                    .into_iter()
                    .map(|g| GroupView { label: g.label, targets: g.targets.iter().map(|(a, b)| grtb::module::range_osis(*a, *b)).collect() })
                    .collect(),
            })
        })
        .collect()
}

#[derive(Serialize)]
struct TopicsView {
    module: String,
    title: String,
    entries: Vec<grtb::module::Heading>,
}

/// Entries of the dictionaries of things that cite a verse.
#[tauri::command]
fn topics(state: Shared, at: String) -> Result<Vec<TopicsView>, String> {
    let at = parse_ref(&at)?;
    let lib = read_lock(&state.library);
    let mut out = Vec::new();
    for entry in lib.kind("dictionary") {
        let entries = entry.with(|m| m.entries_citing(at, 60))?;
        if !entries.is_empty() {
            out.push(TopicsView { module: entry.info.abbreviation.clone(), title: entry.info.title.clone(), entries });
        }
    }
    Ok(out)
}

#[tauri::command]
fn entry(state: Shared, module: String, id: i64) -> Result<Option<grtb::module::EntryRow>, String> {
    let entry = read_lock(&state.library).get(&module)?;
    entry.with(|m| m.entry(id))
}

#[tauri::command]
fn entry_by_key(state: Shared, module: String, key: String) -> Result<Option<grtb::module::EntryRow>, String> {
    let entry = read_lock(&state.library).get(&module)?;
    if !matches!(entry.info.kind.as_str(), "dictionary" | "book") {
        return Err(format!("{module} is not a dictionary or a book"));
    }
    entry.with(|m| m.entry_by_key(&key))
}

#[tauri::command]
fn lookup(state: Shared, module: String, text: String, limit: u32) -> Result<Vec<grtb::module::Heading>, String> {
    let entry = read_lock(&state.library).of_kind(&module, "dictionary")?;
    entry.with(|m| m.lookup(&text, limit.clamp(1, 500)))
}

#[tauri::command]
fn sections(state: Shared, module: String, parent: Option<i64>) -> Result<Vec<grtb::module::Heading>, String> {
    let entry = read_lock(&state.library).of_kind(&module, "book")?;
    entry.with(|m| m.children(parent))
}

/// The module guide, kept inside the program so it reads offline.
#[tauri::command]
fn guide() -> &'static str {
    include_str!("../../MODULES.md")
}

/// Prints the page, on paper of the given width and height in millimetres.
#[cfg(not(target_os = "android"))]
#[tauri::command]
async fn print_page(webview: tauri::Webview, width: f64, height: f64) -> Result<(), String> {
    if !(width.is_finite() && height.is_finite() && width > 0.0 && height > 0.0) {
        return Err("The paper has no size".to_string());
    }
    print::print(&webview, width, height).map_err(|e| format!("Cannot print: {e}"))
}

/// Android prints through the activity, which the page reaches directly.
#[cfg(target_os = "android")]
#[tauri::command]
async fn print_page(width: f64, height: f64) -> Result<(), String> {
    let _ = (width, height);
    Err("Printing goes through the system on Android".into())
}

/// The liturgical day of a date, `YYYY-MM-DD`, by the calendar of Italy.
#[tauri::command]
fn liturgy(date: String) -> Result<grtb::liturgy::Day, String> {
    grtb::liturgy::day_of(&date).ok_or_else(|| format!("not a date: {date}"))
}

/// Where the calendar and the references come from, with their licences.
#[tauri::command]
fn liturgy_notice() -> &'static str {
    include_str!("../../crates/grtb/data/LITURGY-NOTICE.txt")
}

#[tauri::command]
fn votd(day: u32) -> (String, String) {
    let (a, b) = grtb::votd::for_day(day);
    (a.osis(), b.osis())
}

#[tauri::command]
fn user_save(state: Shared, mut data: UserData) -> Result<BTreeMap<String, u64>, String> {
    let mut user = state.user.lock().unwrap_or_else(|e| e.into_inner());
    grtb::merge::stamp(&user, &mut data, store::now_ms());
    state.store.save_user(&data)?;
    let dates = data.notes.iter().map(|n| (n.id.clone(), n.modified)).collect();
    *user = data;
    Ok(dates)
}

#[tauri::command]
fn user_export(app: AppHandle, state: Shared, path: String) -> Result<(), String> {
    let data = state.user.lock().unwrap_or_else(|e| e.into_inner()).clone();
    picked::write(&app, &path, &data.to_archive()?)
}

#[tauri::command]
fn user_import(app: AppHandle, state: Shared, path: String) -> Result<UserData, String> {
    let bytes = picked::read(&app, &path)?;
    let mut data = UserData::from_archive(&bytes)?;
    let mut user = state.user.lock().unwrap_or_else(|e| e.into_inner());
    grtb::merge::revive(&user, &mut data, store::now_ms());
    state.store.backup()?;
    state.store.save_user(&data)?;
    *user = data.clone();
    Ok(data)
}

#[derive(Serialize)]
struct Merged {
    data: UserData,
    report: grtb::merge::MergeReport,
}

/// Merges a copy of the reader's data from another device into this one, after keeping a copy.
#[tauri::command]
fn user_merge(app: AppHandle, state: Shared, path: String) -> Result<Merged, String> {
    let theirs = UserData::from_archive(&picked::read(&app, &path)?)?;
    let mut user = state.user.lock().unwrap_or_else(|e| e.into_inner());
    let (data, report) = grtb::merge::merge(&user, &theirs);
    state.store.backup()?;
    state.store.save_user(&data)?;
    *user = data.clone();
    Ok(Merged { data, report })
}

#[tauri::command]
fn user_backups(state: Shared) -> Vec<store::Backup> {
    state.store.backups()
}

/// Puts a kept copy back, after keeping a copy of the data it replaces.
#[tauri::command]
fn user_restore(state: Shared, name: String) -> Result<UserData, String> {
    let mut data = state.store.read_backup(&name)?;
    let mut user = state.user.lock().unwrap_or_else(|e| e.into_inner());
    grtb::merge::revive(&user, &mut data, store::now_ms());
    state.store.backup()?;
    state.store.save_user(&data)?;
    *user = data.clone();
    Ok(data)
}

/// Text the reader chose to bring back, such as notes edited in GRT Notes or a calendar from GRT Dates.
#[tauri::command]
fn read_text(app: AppHandle, path: String) -> Result<String, String> {
    const LIMIT: u64 = 16 * 1024 * 1024;
    let too_large = || "The file is larger than 16 MB, too large for notes or a calendar".to_string();
    // A file on disk is measured before it is read.
    if std::fs::metadata(&path).is_ok_and(|m| m.len() > LIMIT) {
        return Err(too_large());
    }
    let bytes = picked::read(&app, &path)?;
    if bytes.len() as u64 > LIMIT {
        return Err(too_large());
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[derive(Serialize)]
struct PlanView {
    id: &'static str,
    title: &'static str,
    days: u32,
}

#[tauri::command]
fn plans() -> Vec<PlanView> {
    grtb::plans::PLANS.iter().map(|p| PlanView { id: p.id, title: p.title, days: p.days }).collect()
}

/// The ranges to read on each day of a plan.
#[tauri::command]
fn plan_schedule(id: String) -> Result<Vec<Vec<String>>, String> {
    let plan = grtb::plans::plan(&id).ok_or_else(|| format!("no plan called {id}"))?;
    Ok(plan.schedule().into_iter().map(|day| day.into_iter().map(|(a, b)| grtb::module::range_osis(a, b)).collect()).collect())
}

#[derive(Serialize)]
struct Protections {
    platform: &'static str,
    /// The label the kernel gives this process: AppArmor on Linux, SELinux on Android.
    confinement: Option<String>,
    /// Internet sockets held right now by this process and the window's own processes.
    internet_sockets: Option<u32>,
    /// Sockets that stay inside this computer.
    local_sockets: u32,
    /// Processes whose sockets could not be read, so the count above may miss some.
    unreadable: u32,
    /// Where the window may connect, from its content security policy.
    connect_src: String,
    bundled: u32,
    signed: u32,
    unsigned: u32,
    unknown_key: u32,
    data_dir: String,
}

/// What protects the reader right now, read from the system rather than assumed.
#[tauri::command]
fn protections(app: AppHandle, state: Shared) -> Protections {
    let platform = if cfg!(target_os = "android") { "android" } else if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "macos" } else { "linux" };
    let confinement = ["/proc/self/attr/apparmor/current", "/proc/self/attr/current"]
        .iter()
        .find_map(|p| std::fs::read_to_string(p).ok())
        .map(|s| s.trim_matches(|c: char| c == '\0' || c.is_whitespace()).to_string())
        .filter(|s| !s.is_empty());
    let (internet_sockets, local_sockets, unreadable) = internet_sockets();
    let csp = app.config().app.security.csp.as_ref().map(|c| c.to_string()).unwrap_or_default();
    let connect_src = csp.split(';').map(str::trim).find_map(|d| d.strip_prefix("connect-src ")).unwrap_or("").to_string();
    let (mut bundled, mut signed, mut unsigned, mut unknown_key) = (0, 0, 0, 0);
    for info in read_lock(&state.library).infos() {
        bundled += u32::from(info.bundled);
        match info.origin.and_then(|o| o.seal) {
            Some(grtb::signing::Seal::Signed { .. }) => signed += 1,
            Some(grtb::signing::Seal::Unknown { .. }) => unknown_key += 1,
            Some(grtb::signing::Seal::Unsigned) => unsigned += 1,
            None => {}
        }
    }
    Protections {
        platform,
        confinement,
        internet_sockets,
        local_sockets,
        unreadable,
        connect_src,
        bundled,
        signed,
        unsigned,
        unknown_key,
        data_dir: state.store.user_file.parent().map(|p| p.display().to_string()).unwrap_or_default(),
    }
}

/// Counts the TCP and UDP sockets of this process and its children, where `/proc` says; `None` elsewhere.
/// Gives the internet ones, the ones inside this computer, and the processes that could not be read.
fn internet_sockets() -> (Option<u32>, u32, u32) {
    // Sockets bound to this computer's own address (loopback) are not internet ones: a test driver uses them.
    let mut inodes = std::collections::HashMap::new();
    for table in ["tcp", "tcp6", "udp", "udp6"] {
        let Ok(text) = std::fs::read_to_string(format!("/proc/self/net/{table}")) else { return (None, 0, 0) };
        for line in text.lines().skip(1) {
            let fields: Vec<&str> = line.split_whitespace().collect();
            let (Some(local), Some(inode)) = (fields.get(1), fields.get(9)) else { continue };
            if *inode != "0" {
                inodes.insert(inode.to_string(), is_loopback(local));
            }
        }
    }
    let me = std::process::id();
    let parent_of = |pid: u32| -> Option<u32> {
        let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
        stat.rsplit_once(')')?.1.split_whitespace().nth(1)?.parse().ok()
    };
    let mut ours = vec![me];
    let all: Vec<u32> = std::fs::read_dir("/proc").map(|d| d.filter_map(Result::ok).filter_map(|e| e.file_name().to_str()?.parse().ok()).collect()).unwrap_or_default();
    // Children and their children: the window's own processes.
    let mut changed = true;
    while changed {
        changed = false;
        for &pid in &all {
            if !ours.contains(&pid) && parent_of(pid).is_some_and(|p| ours.contains(&p)) {
                ours.push(pid);
                changed = true;
            }
        }
    }
    let (mut count, mut local, mut unreadable) = (0, 0, 0);
    for pid in ours {
        let Ok(fds) = std::fs::read_dir(format!("/proc/{pid}/fd")) else {
            unreadable += 1;
            continue;
        };
        for fd in fds.filter_map(Result::ok) {
            let Ok(target) = std::fs::read_link(fd.path()) else { continue };
            let inode = target.to_str().and_then(|t| t.strip_prefix("socket:[")).and_then(|t| t.strip_suffix(']'));
            match inode.and_then(|i| inodes.get(i)) {
                Some(true) => local += 1,
                Some(false) => count += 1,
                None => {}
            }
        }
    }
    (Some(count), local, unreadable)
}

/// Whether an address as `/proc/net` prints it, such as `0100007F:1F90`, is this computer's own.
fn is_loopback(field: &str) -> bool {
    let hex = field.split(':').next().unwrap_or("");
    let words: Vec<u32> = (0..hex.len() / 8).filter_map(|i| u32::from_str_radix(&hex[i * 8..i * 8 + 8], 16).ok()).collect();
    let bytes: Vec<u8> = words.iter().flat_map(|w| w.to_ne_bytes()).collect();
    match bytes.len() {
        4 => bytes[0] == 127,
        16 => {
            let a = std::net::Ipv6Addr::from(<[u8; 16]>::try_from(bytes.as_slice()).unwrap_or([0; 16]));
            a.is_loopback() || a.to_ipv4_mapped().is_some_and(|v4| v4.is_loopback())
        }
        _ => false,
    }
}

/// Writes text the reader asked to save, such as notes as Markdown.
#[tauri::command]
fn save_text(app: AppHandle, path: String, text: String) -> Result<(), String> {
    picked::write(&app, &path, text.as_bytes())
}

/// Writes a picture of a verse the reader made and chose to save; nothing but a PNG goes through.
/// The bytes come as base64: Android sends any body as JSON, and a list of a million numbers took a minute.
#[tauri::command]
fn save_png(app: AppHandle, path: String, data: String) -> Result<(), String> {
    let bytes = from_base64(&data).ok_or("That is not a picture this program made.")?;
    check_png(&bytes)?;
    picked::write(&app, &path, &bytes)
}

fn check_png(bytes: &[u8]) -> Result<(), String> {
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.len() > 20_000_000 {
        return Err("That is not a picture this program made.".into());
    }
    Ok(())
}

/// Strict standard base64 with padding; anything else is refused.
fn from_base64(text: &str) -> Option<Vec<u8>> {
    fn value(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let bytes = text.as_bytes();
    if bytes.len() % 4 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len() / 4 * 3);
    for (i, quad) in bytes.chunks(4).enumerate() {
        let last = i == bytes.len() / 4 - 1;
        let pad = quad.iter().rev().take_while(|&&c| c == b'=').count();
        if pad > 2 || (pad > 0 && !last) {
            return None;
        }
        let mut n = 0u32;
        for &c in &quad[..4 - pad] {
            n = n << 6 | value(c)?;
        }
        n <<= 6 * pad as u32;
        let three = [(n >> 16) as u8, (n >> 8) as u8, n as u8];
        out.extend_from_slice(&three[..3 - pad]);
    }
    Some(out)
}

#[tauri::command]
fn settings_save(state: Shared, settings: serde_json::Value) -> Result<(), String> {
    state.store.save_settings(&settings)
}

#[tauri::command]
fn videos_list(state: Shared) -> videos::CatalogView {
    read_lock(&state.videos).views()
}

#[tauri::command]
fn videos_import(app: AppHandle, state: Shared, path: String) -> Result<usize, String> {
    let bytes = picked::read(&app, &path)?;
    let loaded = Videos::from_bytes(&bytes)?;
    store::atomic_write(&state.paths.imported_catalog, &bytes)?;
    let count = loaded.catalog.videos.len();
    *write_lock(&state.videos) = loaded;
    Ok(count)
}

#[tauri::command]
fn video_open(app: AppHandle, state: Shared, id: String) -> Result<(), String> {
    let url = read_lock(&state.videos).link(&id)?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("The browser could not be started: {e}"))
}

#[tauri::command]
fn channel_open(app: AppHandle, state: Shared, id: String) -> Result<(), String> {
    let url = read_lock(&state.videos).channel_link(&id)?;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("The browser could not be started: {e}"))
}

#[tauri::command]
async fn import_inspect(app: AppHandle, path: String) -> Result<importer::Inspection, String> {
    tauri::async_runtime::spawn_blocking(move || importer::inspect(&picked::local(&app, &path)?))
        .await
        .map_err(|e| e.to_string())?
}

fn file_name(path: &std::path::Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()
}

/// Adds a written module to the library and remembers the file it came from.
fn register(state: &AppState, written: &std::path::Path, from: String, seal: Option<grtb::signing::Seal>) -> Result<ModuleInfo, String> {
    let mut origins = state.origins.lock().unwrap_or_else(|e| e.into_inner());
    let today = importer::today();
    origins.insert(file_name(written), Origin { file: from, installed: today, seal });
    let result = write_lock(&state.library).add(written, &origins);
    match &result {
        Ok(_) => state.store.save_origins(&origins)?,
        Err(_) => {
            origins.remove(&file_name(written));
            let _ = std::fs::remove_file(written);
        }
    }
    result
}

#[tauri::command]
async fn import_module(app: AppHandle, path: String, choices: importer::Choices) -> Result<ModuleInfo, String> {
    let state = app.state::<AppState>();
    if read_lock(&state.library).contains(&choices.abbreviation) {
        return Err(format!("A module called {} is already installed.", choices.abbreviation));
    }
    let folder = state.paths.imported_modules.clone();
    let handle = app.clone();
    let (written, from) = tauri::async_runtime::spawn_blocking(move || {
        let local = picked::local(&handle, &path)?;
        importer::import(&local, &choices, &folder).map(|w| (w, file_name(&local)))
    })
    .await
    .map_err(|e| e.to_string())??;
    register(&state, &written, from, None)
}

/// Installs a `.grtb` file as it is, after checking it.
#[tauri::command]
async fn module_install(app: AppHandle, path: String) -> Result<ModuleInfo, String> {
    let state = app.state::<AppState>();
    let handle = app.clone();
    let (local, abbreviation, seal) = tauri::async_runtime::spawn_blocking(move || {
        let local = picked::local(&handle, &path)?;
        let module = grtb::module::Module::open(&local).map_err(|e| {
            if e.contains("is not a GRT Bible module") || e.starts_with("cannot open") || e.contains("in meta") {
                "This file is not a GRT Bible module (.grtb).".to_string()
            } else {
                e
            }
        })?;
        module.quick_check()?;
        // A pack changed after it was signed is refused; an unsigned one is installed and says so.
        let seal = grtb::signing::check(&module).map_err(|e| format!("This pack was refused: {e}."))?;
        let abbreviation = module.manifest.abbreviation.clone();
        importer::validate_abbreviation(&abbreviation)?;
        Ok::<_, String>((local, abbreviation, seal))
    })
    .await
    .map_err(|e| e.to_string())??;
    if read_lock(&state.library).contains(&abbreviation) {
        return Err(format!("A module called {abbreviation} is already installed. Remove it first to install this one."));
    }
    let target = state.paths.imported_modules.join(format!("{abbreviation}.{}", grtb::module::EXTENSION));
    let source = local.clone();
    let copy = target.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = std::fs::read(&source).map_err(|e| format!("Cannot read {}: {e}", source.display()))?;
        store::atomic_write(&copy, &bytes)
    })
    .await
    .map_err(|e| e.to_string())??;
    register(&state, &target, file_name(&local), Some(seal))
}

#[tauri::command]
fn module_remove(state: Shared, module: String) -> Result<(), String> {
    let path = write_lock(&state.library).remove(&module)?;
    std::fs::remove_file(&path).map_err(|e| format!("Cannot delete {}: {e}", path.display()))?;
    let mut origins = state.origins.lock().unwrap_or_else(|e| e.into_inner());
    if origins.remove(&file_name(&path)).is_some() {
        state.store.save_origins(&origins)?;
    }
    Ok(())
}

#[tauri::command]
fn module_report(state: Shared, module: String) -> Result<Option<grtb::integrity::Report>, String> {
    let entry = read_lock(&state.library).get(&module)?;
    Ok(entry.with(|m| m.integrity.clone()))
}

fn build_state(app: &AppHandle) -> Result<AppState, String> {
    let resolver = app.path();
    let resources = resolver.resource_dir().map_err(|e| e.to_string())?;
    let data = resolver.app_data_dir().map_err(|e| e.to_string())?;
    let config = resolver.app_config_dir().map_err(|e| e.to_string())?;
    let mut notices = Vec::new();

    // Android keeps the texts inside the package, and SQLite needs them as ordinary files.
    #[cfg(target_os = "android")]
    let resource_root = {
        use tauri_plugin_fs::{FsExt, OpenOptions};
        let root = data.join("bundled");
        let unpacked = bundled::unpack(&root, bundled::STAMP, bundled::FILES, |name| {
            let mut options = OpenOptions::new();
            options.read(true);
            app.fs().open(resources.join(name), options)
        });
        notices.extend(unpacked.err());
        // The fs plugin leaves its own copy of each asset in the cache.
        if let Ok(cache) = resolver.app_cache_dir() {
            let _ = std::fs::remove_dir_all(cache.join("_assets"));
        }
        root
    };

    // Packages put the texts in the resource folder; a copied binary keeps them beside itself.
    #[cfg(not(target_os = "android"))]
    let mut resource_root = resources.clone();
    #[cfg(not(target_os = "android"))]
    if !resource_root.join("modules").is_dir() {
        let beside_binary = std::env::current_exe().ok().and_then(|p| p.parent().map(PathBuf::from));
        if let Some(dir) = beside_binary.filter(|d| d.join("modules").is_dir()) {
            resource_root = dir;
        }
        #[cfg(debug_assertions)]
        {
            let source_tree = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
            if !resource_root.join("modules").is_dir() && source_tree.join("modules").is_dir() {
                resource_root = source_tree;
            }
        }
    }
    let paths = Paths {
        bundled_modules: resource_root.join("modules"),
        imported_modules: data.join("modules"),
        bundled_catalog: resource_root.join("catalog").join("videos.grt"),
        imported_catalog: data.join("videos.grt"),
        indexes: resolver.app_cache_dir().unwrap_or_else(|_| data.join("cache")).join("index"),
    };
    let store = Store { user_file: data.join("user.grt"), settings_file: config.join("settings.json"), origins_file: data.join("origins.json"), locked: Default::default() };

    let origins = store.load_origins();
    let (library, problems) = Library::load(&[(paths.bundled_modules.clone(), true), (paths.imported_modules.clone(), false)], &origins);
    notices.extend(problems);
    let (user, problem) = store.load_user();
    notices.extend(problem);
    let (videos, problem) = Videos::load(&paths.imported_catalog, &paths.bundled_catalog);
    notices.extend(problem);

    Ok(AppState {
        paths,
        store,
        library: RwLock::new(library),
        origins: Mutex::new(origins),
        user: Mutex::new(user),
        videos: RwLock::new(videos),
        indexing: Mutex::new(()),
        notices,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_fs::init());
    builder
        .setup(|app| {
            let state = build_state(app.handle())?;
            app.manage(state);
            // The window opens once the texts are ready, so no command can arrive before them.
            tauri::WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            startup,
            chapter,
            resolve,
            to_canon,
            verse_texts,
            parallel,
            search,
            votd,
            liturgy,
            liturgy_notice,
            user_save,
            user_export,
            user_import,
            user_merge,
            library_search,
            user_backups,
            user_restore,
            settings_save,
            videos_list,
            videos_import,
            video_open,
            channel_open,
            import_inspect,
            import_module,
            module_install,
            module_remove,
            passage,
            chapter_words,
            book_words,
            word_study,
            commentary,
            commentary_step,
            crossrefs,
            topics,
            apparatus,
            harmony,
            synopsis,
            atlas_places,
            atlas_search,
            atlas_timeline,
            atlas_shapes,
            books_citing,
            people_in,
            people_search,
            person,
            module_verify,
            entry,
            entry_by_key,
            lookup,
            sections,
            save_text,
            save_png,
            protections,
            read_text,
            plans,
            plan_schedule,
            guide,
            print_page,
            module_report
        ])
        .run(tauri::generate_context!())
        .expect("error while running GRT Bible");
}

#[cfg(test)]
mod tests {
    use super::{check_png, from_base64};

    #[test]
    fn base64_comes_back_as_the_interface_sent_it() {
        assert_eq!(from_base64("iVBORw0KGgo=").as_deref(), Some(&b"\x89PNG\r\n\x1a\n"[..]));
        assert_eq!(from_base64("TWFu").as_deref(), Some(&b"Man"[..]));
        assert_eq!(from_base64("TWE=").as_deref(), Some(&b"Ma"[..]));
        assert_eq!(from_base64("TQ==").as_deref(), Some(&b"M"[..]));
        assert_eq!(from_base64("").as_deref(), Some(&b""[..]));
        assert_eq!(from_base64("TQ"), None);
        assert_eq!(from_base64("TQ==TWFu"), None);
        assert_eq!(from_base64("T==="), None);
        assert_eq!(from_base64("TW-u"), None);
    }

    #[test]
    fn only_a_png_is_saved() {
        assert!(check_png(b"\x89PNG\r\n\x1a\nrest").is_ok());
        assert!(check_png(b"<svg>").is_err());
    }
}
