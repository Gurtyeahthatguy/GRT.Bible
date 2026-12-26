//! The reader's own file, with every reference in the internal scheme.

use grt_container::{read_archive, write_archive, Entry, Manifest, Part, README_NAME, README_TEXT};
use serde::{Deserialize, Serialize};

use crate::refs::Ref;

pub const KIND: &str = "bible";
pub const FORMAT_VERSION: u32 = 1;
pub const SCHEME: &str = "hebrew";
const HISTORY_LIMIT: usize = 100;

const PARTS: [&str; 11] = [
    "content/reading.json",
    "content/notes.json",
    "content/highlights.json",
    "content/bookmarks.json",
    "content/videos.json",
    "content/searches.json",
    "content/plans.json",
    "content/removed.json",
    "content/journal.json",
    "content/cards.json",
    "content/days.json",
];

fn is_zero(n: &u64) -> bool {
    *n == 0
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Position {
    pub module: String,
    #[serde(rename = "ref")]
    pub reference: Ref,
    /// How far into that verse the top of the window was, from 0 to 1.
    #[serde(default)]
    pub offset: f32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Reading {
    #[serde(default)]
    pub current: Option<Position>,
    #[serde(default)]
    pub history: Vec<Position>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Note {
    pub id: String,
    pub start: Ref,
    pub end: Ref,
    pub text: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    /// The words of the verse the note is about, as the reader selected them.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub quote: String,
    /// The translation the words were selected in.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub module: String,
    /// Other notes this one points to, by id.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub links: Vec<String>,
    /// When the item last changed, in milliseconds since 1970; 0 in files from before 1.0.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Highlight {
    pub start: Ref,
    pub end: Ref,
    pub color: String,
    /// A name the reader gives the highlight, to filter by.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub category: String,
    /// When the item last changed, in milliseconds since 1970; 0 in files from before 1.0.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Bookmark {
    pub id: String,
    #[serde(rename = "ref")]
    pub reference: Ref,
    #[serde(default)]
    pub label: String,
    /// The folder the bookmark is kept in, empty for none.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub folder: String,
    /// When the item last changed, in milliseconds since 1970; 0 in files from before 1.0.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// A named list of videos the reader keeps.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VideoList {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub videos: Vec<String>,
    /// When the item last changed, in milliseconds since 1970; 0 in files from before 1.0.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// A video the reader tied to a passage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VideoAnchor {
    pub id: String,
    pub video: String,
    pub start: Ref,
    pub end: Ref,
    /// When the item last changed, in milliseconds since 1970; 0 in files from before 1.0.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// A search the reader kept, to run again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SavedSearch {
    pub id: String,
    pub query: String,
    #[serde(default)]
    pub label: String,
    /// When the item last changed, in milliseconds since 1970; 0 in files from before 1.0.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// A reading plan the reader follows: when it started and which days are read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlanProgress {
    pub plan: String,
    /// The first day, `YYYY-MM-DD`.
    pub start: String,
    #[serde(default)]
    pub done: Vec<u32>,
    /// When the item last changed, in milliseconds since 1970; 0 in files from before 1.0.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// A lectio divina on a passage: what the reader wrote at each step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct JournalEntry {
    pub id: String,
    /// The day, `YYYY-MM-DD`.
    pub date: String,
    pub start: Ref,
    pub end: Ref,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub meditation: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub prayer: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub contemplation: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub action: String,
    /// When the item last changed, in milliseconds since 1970.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// Something to remember, with its place in spaced repetition: a passage learnt by heart, or a note or highlight reviewed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Card {
    pub id: String,
    /// `verse`, `note` or `highlight`.
    pub kind: String,
    /// `John.3.16-John.3.17` for a passage, the id of a note, or the key of a highlight.
    pub target: String,
    /// The next day it is due, `YYYY-MM-DD`.
    pub due: String,
    /// Days until then.
    #[serde(default)]
    pub interval: u32,
    /// How fast the interval grows, in thousandths.
    #[serde(default)]
    pub ease: u32,
    /// Answers in a row that were right.
    #[serde(default)]
    pub reps: u32,
    /// When the item last changed, in milliseconds since 1970.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// The chapters read on one day, for the reader's statistics.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DayLog {
    /// `YYYY-MM-DD`.
    pub day: String,
    /// Chapters as `John.3`, in the order first read.
    #[serde(default)]
    pub chapters: Vec<String>,
    /// When the item last changed, in milliseconds since 1970.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub modified: u64,
}

/// Something the reader deleted, kept so that merging another copy does not bring it back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Removed {
    pub kind: String,
    pub key: String,
    pub at: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct UserData {
    pub reading: Reading,
    pub notes: Vec<Note>,
    pub highlights: Vec<Highlight>,
    pub bookmarks: Vec<Bookmark>,
    pub saved_videos: Vec<String>,
    #[serde(default)]
    pub video_lists: Vec<VideoList>,
    #[serde(default)]
    pub video_anchors: Vec<VideoAnchor>,
    #[serde(default)]
    pub saved_searches: Vec<SavedSearch>,
    #[serde(default)]
    pub plans: Vec<PlanProgress>,
    #[serde(default)]
    pub removed: Vec<Removed>,
    #[serde(default)]
    pub journal: Vec<JournalEntry>,
    #[serde(default)]
    pub cards: Vec<Card>,
    #[serde(default)]
    pub days: Vec<DayLog>,
}

#[derive(Serialize, Deserialize)]
struct Wrapped<T> {
    version: u32,
    scheme: String,
    #[serde(flatten)]
    body: T,
}

#[derive(Serialize, Deserialize)]
struct NotesBody {
    notes: Vec<Note>,
}

#[derive(Serialize, Deserialize)]
struct HighlightsBody {
    highlights: Vec<Highlight>,
}

#[derive(Serialize, Deserialize)]
struct BookmarksBody {
    bookmarks: Vec<Bookmark>,
}

#[derive(Serialize, Deserialize)]
struct SearchesBody {
    searches: Vec<SavedSearch>,
}

#[derive(Serialize, Deserialize)]
struct PlansBody {
    plans: Vec<PlanProgress>,
}

#[derive(Serialize, Deserialize)]
struct RemovedBody {
    removed: Vec<Removed>,
}

#[derive(Serialize, Deserialize)]
struct JournalBody {
    journal: Vec<JournalEntry>,
}

#[derive(Serialize, Deserialize)]
struct CardsBody {
    cards: Vec<Card>,
}

#[derive(Serialize, Deserialize)]
struct DaysBody {
    days: Vec<DayLog>,
}

#[derive(Serialize, Deserialize)]
struct VideosBody {
    saved: Vec<String>,
    #[serde(default)]
    lists: Vec<VideoList>,
    #[serde(default)]
    anchors: Vec<VideoAnchor>,
}

fn json<T: Serialize>(body: T) -> Result<Vec<u8>, String> {
    let wrapped = Wrapped { version: FORMAT_VERSION, scheme: SCHEME.to_string(), body };
    let mut text = serde_json::to_string_pretty(&wrapped).map_err(|e| e.to_string())?;
    text.push('\n');
    Ok(text.into_bytes())
}

impl UserData {
    /// Records a reading position and keeps the history short and free of repeats.
    pub fn visit(&mut self, position: Position) {
        let same_chapter = |a: &Position, b: &Position| {
            a.reference.book == b.reference.book && a.reference.chapter == b.reference.chapter
        };
        self.reading.history.retain(|p| !same_chapter(p, &position));
        self.reading.history.insert(0, position.clone());
        self.reading.history.truncate(HISTORY_LIMIT);
        self.reading.current = Some(position);
    }

    pub fn to_archive(&self) -> Result<Vec<u8>, String> {
        let mut manifest = Manifest::new(KIND);
        for path in PARTS {
            manifest.parts.push(Part { path: path.into(), media_type: "application/json".into() });
        }
        let entries = vec![
            Entry::new(README_NAME, README_TEXT.as_bytes().to_vec()),
            Entry::new("manifest.json", manifest.to_json().map_err(|e| e.to_string())?.into_bytes()),
            Entry::new(PARTS[0], json(&self.reading)?),
            Entry::new(PARTS[1], json(NotesBody { notes: self.notes.clone() })?),
            Entry::new(PARTS[2], json(HighlightsBody { highlights: self.highlights.clone() })?),
            Entry::new(PARTS[3], json(BookmarksBody { bookmarks: self.bookmarks.clone() })?),
            Entry::new(
                PARTS[4],
                json(VideosBody { saved: self.saved_videos.clone(), lists: self.video_lists.clone(), anchors: self.video_anchors.clone() })?,
            ),
            Entry::new(PARTS[5], json(SearchesBody { searches: self.saved_searches.clone() })?),
            Entry::new(PARTS[6], json(PlansBody { plans: self.plans.clone() })?),
            Entry::new(PARTS[7], json(RemovedBody { removed: self.removed.clone() })?),
            Entry::new(PARTS[8], json(JournalBody { journal: self.journal.clone() })?),
            Entry::new(PARTS[9], json(CardsBody { cards: self.cards.clone() })?),
            Entry::new(PARTS[10], json(DaysBody { days: self.days.clone() })?),
        ];
        write_archive(entries).map_err(|e| e.to_string())
    }

    pub fn from_archive(bytes: &[u8]) -> Result<UserData, String> {
        let entries = read_archive(bytes).map_err(|e| format!("not a readable .grt file: {e}"))?;
        let find = |name: &str| entries.iter().find(|e| e.name == name).map(|e| e.data.as_slice());
        let manifest = find("manifest.json")
            .ok_or("the file has no manifest")
            .and_then(|d| Manifest::from_json(&String::from_utf8_lossy(d)).map_err(|_| "unreadable manifest"))?;
        if manifest.kind != KIND {
            return Err(format!("this is a '{}' file, not GRT Bible data", manifest.kind));
        }
        if manifest.format_version > FORMAT_VERSION {
            return Err("this file was written by a newer GRT Bible".into());
        }
        fn part<T: for<'de> Deserialize<'de>>(data: Option<&[u8]>) -> Result<Option<T>, String> {
            match data {
                None => Ok(None),
                Some(d) => {
                    let w: Wrapped<T> = serde_json::from_slice(d).map_err(|e| e.to_string())?;
                    if w.scheme != SCHEME {
                        return Err(format!("references use the '{}' scheme", w.scheme));
                    }
                    Ok(Some(w.body))
                }
            }
        }
        let videos = part::<VideosBody>(find(PARTS[4]))?;
        let (saved_videos, video_lists, video_anchors) = videos.map(|b| (b.saved, b.lists, b.anchors)).unwrap_or_default();
        Ok(UserData {
            reading: part::<Reading>(find(PARTS[0]))?.unwrap_or_default(),
            notes: part::<NotesBody>(find(PARTS[1]))?.map(|b| b.notes).unwrap_or_default(),
            highlights: part::<HighlightsBody>(find(PARTS[2]))?.map(|b| b.highlights).unwrap_or_default(),
            bookmarks: part::<BookmarksBody>(find(PARTS[3]))?.map(|b| b.bookmarks).unwrap_or_default(),
            saved_videos,
            video_lists,
            video_anchors,
            saved_searches: part::<SearchesBody>(find(PARTS[5]))?.map(|b| b.searches).unwrap_or_default(),
            plans: part::<PlansBody>(find(PARTS[6]))?.map(|b| b.plans).unwrap_or_default(),
            removed: part::<RemovedBody>(find(PARTS[7]))?.map(|b| b.removed).unwrap_or_default(),
            journal: part::<JournalBody>(find(PARTS[8]))?.map(|b| b.journal).unwrap_or_default(),
            cards: part::<CardsBody>(find(PARTS[9]))?.map(|b| b.cards).unwrap_or_default(),
            days: part::<DaysBody>(find(PARTS[10]))?.map(|b| b.days).unwrap_or_default(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> UserData {
        let mut data = UserData::default();
        data.visit(Position { module: "VUL".into(), reference: Ref::parse("Ps.23.1").unwrap(), offset: 0.0 });
        data.notes.push(Note {
            id: "n1".into(),
            start: Ref::parse("Sir.24.3").unwrap(),
            end: Ref::parse("Sir.24.4").unwrap(),
            text: "Wisdom speaks.".into(),
            tags: Vec::new(),
            quote: String::new(),
            module: String::new(),
            links: Vec::new(),
            modified: 0,
        });
        data.notes.push(Note {
            id: "n2".into(),
            start: Ref::parse("John.1.1").unwrap(),
            end: Ref::parse("John.1.1").unwrap(),
            text: "The Word, as in [[n1]].".into(),
            tags: vec!["logos".into(), "wisdom".into()],
            quote: "In principio erat Verbum".into(),
            module: "VUL".into(),
            links: vec!["n1".into()],
            modified: 1_764_000_000_000,
        });
        data.plans.push(PlanProgress { plan: "gospels-40".into(), start: "2026-11-06".into(), done: vec![1, 2, 4], modified: 0 });
        data.highlights.push(Highlight {
            start: Ref::parse("Dan.13.45").unwrap(),
            end: Ref::parse("Dan.13.45").unwrap(),
            color: "yellow".into(),
            category: "prophecy".into(),
            modified: 0,
        });
        data.bookmarks.push(Bookmark { id: "b1".into(), reference: Ref::parse("John.3.16").unwrap(), label: String::new(), folder: "Gospel".into(), modified: 0 });
        data.journal.push(JournalEntry {
            id: "j1".into(),
            date: "2026-12-20".into(),
            start: Ref::parse("Luke.1.39").unwrap(),
            end: Ref::parse("Luke.1.45").unwrap(),
            meditation: "She went in haste.".into(),
            prayer: String::new(),
            contemplation: String::new(),
            action: "Visit someone alone.".into(),
            modified: 0,
        });
        data.cards.push(Card { id: "c1".into(), kind: "verse".into(), target: "John.3.16-John.3.16".into(), due: "2026-12-21".into(), interval: 1, ease: 2500, reps: 1, modified: 0 });
        data.days.push(DayLog { day: "2026-12-20".into(), chapters: vec!["Luke.1".into(), "Ps.23".into()], modified: 0 });
        data.saved_videos.push("ps23".into());
        data.video_lists.push(VideoList { id: "l1".into(), name: "Psalms".into(), videos: vec!["ps23".into()], modified: 0 });
        data.saved_searches.push(SavedSearch { id: "s1".into(), query: "G25 NEAR/3 G2316".into(), label: "love and God".into(), modified: 0 });
        data.video_anchors.push(VideoAnchor {
            id: "a1".into(),
            video: "ps23".into(),
            start: Ref::parse("Ps.23.1").unwrap(),
            end: Ref::parse("Ps.23.4").unwrap(),
            modified: 0,
        });
        data.removed.push(Removed { kind: "note".into(), key: "n0".into(), at: 1_764_000_000_000 });
        data
    }

    #[test]
    fn round_trip() {
        let bytes = sample().to_archive().unwrap();
        assert_eq!(UserData::from_archive(&bytes).unwrap(), sample());
    }

    #[test]
    fn identical_bytes_for_identical_data() {
        assert_eq!(sample().to_archive().unwrap(), sample().to_archive().unwrap());
    }

    #[test]
    fn references_are_osis_strings() {
        let bytes = sample().to_archive().unwrap();
        let entries = read_archive(&bytes).unwrap();
        let notes = entries.iter().find(|e| e.name == "content/notes.json").unwrap();
        let text = String::from_utf8(notes.data.clone()).unwrap();
        assert!(text.contains("\"start\": \"Sir.24.3\""));
        assert!(text.contains("\"scheme\": \"hebrew\""));
    }

    #[test]
    fn a_file_from_0_1_without_lists_still_reads() {
        let mut old = sample();
        old.video_lists.clear();
        old.video_anchors.clear();
        old.saved_searches.clear();
        old.plans.clear();
        old.removed.clear();
        old.notes.truncate(1);
        let bytes = old.to_archive().unwrap();
        let mut entries = read_archive(&bytes).unwrap();
        let videos = entries.iter_mut().find(|e| e.name == "content/videos.json").unwrap();
        videos.data = b"{\"version\": 1, \"scheme\": \"hebrew\", \"saved\": [\"ps23\"]}".to_vec();
        entries.retain(|e| e.name != "content/plans.json");
        let rewritten = write_archive(entries).unwrap();
        assert_eq!(UserData::from_archive(&rewritten).unwrap(), old);
    }

    /// Files written by the code of each published format, from tests/fixtures.
    fn fixture(version: &str) -> UserData {
        let path = format!("{}/../../tests/fixtures/user-{version}.grt", env!("CARGO_MANIFEST_DIR"));
        UserData::from_archive(&std::fs::read(path).unwrap()).unwrap()
    }

    #[test]
    fn files_written_by_every_version_open_whole() {
        for version in ["0.1", "0.2", "0.3", "0.5"] {
            let data = fixture(version);
            let current = data.reading.current.as_ref().unwrap();
            assert_eq!((current.module.as_str(), current.reference.to_string()), ("MAR", "John.3.16".to_string()), "{version}");
            assert_eq!(data.reading.history.len(), 2, "{version}");
            let notes: Vec<(&str, &str)> = data.notes.iter().map(|n| (n.id.as_str(), n.text.as_str())).collect();
            assert_eq!(notes, [("n1", "God so loved the world."), ("n2", "Wisdom speaks; see [[n1]].")], "{version}");
            assert_eq!(data.highlights[0].color, "yellow", "{version}");
            assert_eq!(data.bookmarks[0].label, "Go into all the world", "{version}");
            assert_eq!(data.saved_videos, ["ps23"], "{version}");
            // What each version could hold is still there, and saving again loses nothing.
            if version != "0.1" {
                assert_eq!(data.video_lists[0].videos, ["ps23"], "{version}");
                assert_eq!(data.video_anchors[0].end.to_string(), "Ps.23.6", "{version}");
            }
            if version >= "0.3" {
                assert_eq!(data.saved_searches[0].query, "G25 NEAR/3 G2316", "{version}");
            }
            if version >= "0.5" {
                assert_eq!(data.plans[0].done, [1, 2, 4]);
                assert_eq!(data.notes[0].tags, ["love"]);
                assert_eq!(data.notes[0].quote, "Dio ha tanto amato");
                assert_eq!(data.notes[0].links, ["n2"]);
            }
            assert_eq!(UserData::from_archive(&data.to_archive().unwrap()).unwrap(), data, "{version}");
        }
    }

    #[test]
    fn history_has_no_repeated_chapters() {
        let mut data = sample();
        data.visit(Position { module: "MAR".into(), reference: Ref::parse("Ps.23.4").unwrap(), offset: 0.5 });
        assert_eq!(data.reading.history.len(), 1);
        assert_eq!(data.reading.current.as_ref().unwrap().module, "MAR");
    }
}
