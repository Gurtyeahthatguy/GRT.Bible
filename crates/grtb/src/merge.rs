//! Dates the reader's changes on saving, and merges two copies item by item, the later change winning.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;

use crate::userdata::{Bookmark, Card, DayLog, Highlight, JournalEntry, Note, PlanProgress, Removed, SavedSearch, UserData, VideoAnchor, VideoList};

/// How many deletions are remembered; the oldest go first.
const REMOVED_LIMIT: usize = 2000;
/// How many chapters the merged history keeps, as reading does.
const HISTORY_LIMIT: usize = 100;

trait Item: Clone + PartialEq {
    const KIND: &'static str;
    fn key(&self) -> String;
    fn modified(&self) -> u64;
    fn set_modified(&mut self, at: u64);
    /// The item without its time, to tell a real change from a copy.
    fn bare(&self) -> Self {
        let mut copy = self.clone();
        copy.set_modified(0);
        copy
    }
}

macro_rules! item {
    ($type:ty, $kind:literal, |$it:ident| $key:expr) => {
        impl Item for $type {
            const KIND: &'static str = $kind;
            fn key(&self) -> String {
                let $it = self;
                $key
            }
            fn modified(&self) -> u64 {
                self.modified
            }
            fn set_modified(&mut self, at: u64) {
                self.modified = at;
            }
        }
    };
}

item!(Note, "note", |n| n.id.clone());
item!(Highlight, "highlight", |h| format!("{}-{}", h.start, h.end));
item!(Bookmark, "bookmark", |b| b.id.clone());
item!(VideoList, "video-list", |l| l.id.clone());
item!(VideoAnchor, "video-anchor", |a| a.id.clone());
item!(SavedSearch, "search", |s| s.id.clone());
item!(PlanProgress, "plan", |p| p.plan.clone());
item!(JournalEntry, "journal", |j| j.id.clone());
item!(Card, "card", |c| c.id.clone());
item!(DayLog, "day", |d| d.day.clone());

fn tombstone(removed: &mut Vec<Removed>, kind: &str, key: String, at: u64) {
    removed.retain(|r| !(r.kind == kind && r.key == key));
    removed.push(Removed { kind: kind.to_string(), key, at });
}

fn date_list<T: Item>(old: &[T], new: &mut [T], removed: &mut Vec<Removed>, now: u64) {
    let before: BTreeMap<String, &T> = old.iter().map(|i| (i.key(), i)).collect();
    let mut kept = BTreeSet::new();
    for item in new.iter_mut() {
        let key = item.key();
        match before.get(&key) {
            Some(prev) if prev.bare() == item.bare() => item.set_modified(prev.modified()),
            _ => item.set_modified(now),
        }
        // Written again after a deletion, it is no longer deleted.
        removed.retain(|r| !(r.kind == T::KIND && r.key == key));
        kept.insert(key);
    }
    for key in before.keys().filter(|k| !kept.contains(*k)) {
        tombstone(removed, T::KIND, key.clone(), now);
    }
}

/// Dates what changed since the last save and records deletions; the interface's own times are not trusted.
pub fn stamp(old: &UserData, new: &mut UserData, now: u64) {
    let mut removed = old.removed.clone();
    date_list(&old.notes, &mut new.notes, &mut removed, now);
    date_list(&old.highlights, &mut new.highlights, &mut removed, now);
    date_list(&old.bookmarks, &mut new.bookmarks, &mut removed, now);
    date_list(&old.video_lists, &mut new.video_lists, &mut removed, now);
    date_list(&old.video_anchors, &mut new.video_anchors, &mut removed, now);
    date_list(&old.saved_searches, &mut new.saved_searches, &mut removed, now);
    date_list(&old.plans, &mut new.plans, &mut removed, now);
    date_list(&old.journal, &mut new.journal, &mut removed, now);
    date_list(&old.cards, &mut new.cards, &mut removed, now);
    date_list(&old.days, &mut new.days, &mut removed, now);
    let saved: BTreeSet<&String> = new.saved_videos.iter().collect();
    removed.retain(|r| !(r.kind == "video" && saved.contains(&r.key)));
    for video in old.saved_videos.iter().filter(|v| !saved.contains(v)) {
        tombstone(&mut removed, "video", video.clone(), now);
    }
    trim(&mut removed);
    new.removed = removed;
}

fn revive_list<T: Item>(items: &mut [T], removed: &mut Vec<Removed>, now: u64) {
    for item in items {
        let key = item.key();
        if deleted_at(removed, T::KIND, &key).is_some_and(|at| at >= item.modified()) {
            item.set_modified(now);
        }
        removed.retain(|r| !(r.kind == T::KIND && r.key == key));
    }
}

/// A copy put back by the reader: what it holds and was deleted since is dated now, so the next merge does not delete it again.
pub fn revive(old: &UserData, copy: &mut UserData, now: u64) {
    let mut removed = old.removed.clone();
    for r in &copy.removed {
        if deleted_at(&removed, &r.kind, &r.key).is_none_or(|at| r.at > at) {
            tombstone(&mut removed, &r.kind, r.key.clone(), r.at);
        }
    }
    revive_list(&mut copy.notes, &mut removed, now);
    revive_list(&mut copy.highlights, &mut removed, now);
    revive_list(&mut copy.bookmarks, &mut removed, now);
    revive_list(&mut copy.video_lists, &mut removed, now);
    revive_list(&mut copy.video_anchors, &mut removed, now);
    revive_list(&mut copy.saved_searches, &mut removed, now);
    revive_list(&mut copy.plans, &mut removed, now);
    revive_list(&mut copy.journal, &mut removed, now);
    revive_list(&mut copy.cards, &mut removed, now);
    revive_list(&mut copy.days, &mut removed, now);
    removed.retain(|r| !(r.kind == "video" && copy.saved_videos.contains(&r.key)));
    trim(&mut removed);
    copy.removed = removed;
}

fn trim(removed: &mut Vec<Removed>) {
    removed.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| (&a.kind, &a.key).cmp(&(&b.kind, &b.key))));
    removed.truncate(REMOVED_LIMIT);
    removed.sort_by(|a, b| (&a.kind, &a.key).cmp(&(&b.kind, &b.key)));
}

/// What a merge changed in the reader's data.
#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize)]
pub struct MergeReport {
    pub added: usize,
    pub updated: usize,
    pub removed: usize,
}

fn deleted_at(removed: &[Removed], kind: &str, key: &str) -> Option<u64> {
    removed.iter().filter(|r| r.kind == kind && r.key == key).map(|r| r.at).max()
}

fn merge_list<T: Item>(
    mine: &[T],
    theirs: &[T],
    removed: &[Removed],
    report: &mut MergeReport,
    combine: impl Fn(&T, &T) -> Option<T>,
) -> Vec<T> {
    let mut out: Vec<T> = Vec::new();
    let theirs_by_key: BTreeMap<String, &T> = theirs.iter().map(|i| (i.key(), i)).collect();
    let mine_keys: BTreeSet<String> = mine.iter().map(Item::key).collect();
    let alive = |item: &T| deleted_at(removed, T::KIND, &item.key()).is_none_or(|at| item.modified() > at);
    for item in mine {
        let chosen = match theirs_by_key.get(&item.key()) {
            Some(other) if other.bare() != item.bare() => {
                let pick = combine(item, other).unwrap_or_else(|| if other.modified() > item.modified() { (*other).clone() } else { item.clone() });
                if pick.bare() != item.bare() {
                    report.updated += 1;
                }
                pick
            }
            _ => item.clone(),
        };
        if alive(&chosen) {
            out.push(chosen);
        } else {
            report.removed += 1;
        }
    }
    for item in theirs.iter().filter(|i| !mine_keys.contains(&i.key())) {
        if alive(item) {
            out.push(item.clone());
            report.added += 1;
        }
    }
    out
}

fn keep<T>(_: &T, _: &T) -> Option<T> {
    None
}

/// Days read on either copy of a plan started on the same day count on both.
fn combine_plans(a: &PlanProgress, b: &PlanProgress) -> Option<PlanProgress> {
    if a.start != b.start {
        return None;
    }
    let mut done: Vec<u32> = a.done.iter().chain(&b.done).copied().collect::<BTreeSet<_>>().into_iter().collect();
    done.sort_unstable();
    let mut merged = if b.modified > a.modified { b.clone() } else { a.clone() };
    merged.done = done;
    merged.modified = a.modified.max(b.modified);
    Some(merged)
}

/// Chapters read on the same day on either device all count.
fn combine_days(a: &DayLog, b: &DayLog) -> Option<DayLog> {
    let mut merged = if b.modified > a.modified { b.clone() } else { a.clone() };
    merged.chapters = a.chapters.clone();
    for c in &b.chapters {
        if !merged.chapters.contains(c) {
            merged.chapters.push(c.clone());
        }
    }
    merged.modified = a.modified.max(b.modified);
    Some(merged)
}

/// Merges another copy into this one; the reading position stays this device's.
pub fn merge(mine: &UserData, theirs: &UserData) -> (UserData, MergeReport) {
    let mut removed = mine.removed.clone();
    for r in &theirs.removed {
        if deleted_at(&removed, &r.kind, &r.key).is_none_or(|at| r.at > at) {
            tombstone(&mut removed, &r.kind, r.key.clone(), r.at);
        }
    }
    trim(&mut removed);
    let mut report = MergeReport::default();
    let mut out = UserData {
        reading: mine.reading.clone(),
        notes: merge_list(&mine.notes, &theirs.notes, &removed, &mut report, keep),
        highlights: merge_list(&mine.highlights, &theirs.highlights, &removed, &mut report, keep),
        bookmarks: merge_list(&mine.bookmarks, &theirs.bookmarks, &removed, &mut report, keep),
        saved_videos: Vec::new(),
        video_lists: merge_list(&mine.video_lists, &theirs.video_lists, &removed, &mut report, keep),
        video_anchors: merge_list(&mine.video_anchors, &theirs.video_anchors, &removed, &mut report, keep),
        saved_searches: merge_list(&mine.saved_searches, &theirs.saved_searches, &removed, &mut report, keep),
        plans: merge_list(&mine.plans, &theirs.plans, &removed, &mut report, combine_plans),
        removed: Vec::new(),
        journal: merge_list(&mine.journal, &theirs.journal, &removed, &mut report, keep),
        cards: merge_list(&mine.cards, &theirs.cards, &removed, &mut report, keep),
        days: merge_list(&mine.days, &theirs.days, &removed, &mut report, combine_days),
    };
    // A saved video has no time of its own, so a deletion on either side wins.
    let gone = |v: &String| deleted_at(&removed, "video", v).is_some();
    for video in &mine.saved_videos {
        if gone(video) {
            report.removed += 1;
        } else {
            out.saved_videos.push(video.clone());
        }
    }
    for video in theirs.saved_videos.iter().filter(|v| !mine.saved_videos.contains(v) && !gone(v)) {
        out.saved_videos.push(video.clone());
        report.added += 1;
    }
    let mut seen: BTreeSet<(u8, u16)> = out.reading.history.iter().map(|p| (p.reference.book, p.reference.chapter)).collect();
    if out.reading.current.is_none() {
        out.reading.current = theirs.reading.current.clone();
    }
    for p in &theirs.reading.history {
        if seen.insert((p.reference.book, p.reference.chapter)) {
            out.reading.history.push(p.clone());
        }
    }
    out.reading.history.truncate(HISTORY_LIMIT);
    out.removed = removed;
    (out, report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::refs::Ref;
    use crate::userdata::Position;

    fn note(id: &str, text: &str, modified: u64) -> Note {
        Note {
            id: id.into(),
            start: Ref::parse("John.1.1").unwrap(),
            end: Ref::parse("John.1.1").unwrap(),
            text: text.into(),
            tags: Vec::new(),
            quote: String::new(),
            module: String::new(),
            links: Vec::new(),
            modified,
        }
    }

    fn plan(done: &[u32], modified: u64) -> PlanProgress {
        PlanProgress { plan: "gospels-40".into(), start: "2026-12-01".into(), done: done.to_vec(), modified }
    }

    #[test]
    fn saving_dates_only_what_changed_and_remembers_deletions() {
        let mut old = UserData::default();
        old.notes = vec![note("a", "same", 10), note("b", "before", 10), note("c", "gone", 10)];
        let mut new = old.clone();
        // The interface sends items without their times.
        for n in &mut new.notes {
            n.modified = 0;
        }
        new.notes[1].text = "after".into();
        new.notes.remove(2);
        stamp(&old, &mut new, 50);
        assert_eq!(new.notes[0].modified, 10);
        assert_eq!(new.notes[1].modified, 50);
        assert_eq!(new.removed, vec![Removed { kind: "note".into(), key: "c".into(), at: 50 }]);
        // Written again, it is no longer deleted.
        let mut again = new.clone();
        again.notes.push(note("c", "back", 0));
        stamp(&new, &mut again, 60);
        assert!(again.removed.is_empty());
        assert_eq!(again.notes[2].modified, 60);
    }

    #[test]
    fn the_copy_changed_last_wins_and_deletions_travel() {
        let mut phone = UserData::default();
        phone.notes = vec![note("a", "edited on the phone", 30), note("p", "phone only", 20)];
        phone.removed = vec![Removed { kind: "note".into(), key: "x".into(), at: 25 }];
        let mut pc = UserData::default();
        pc.notes = vec![note("a", "edited on the pc", 40), note("x", "deleted on the phone", 10), note("k", "pc only", 5)];
        let (merged, report) = merge(&phone, &pc);
        let texts: Vec<&str> = merged.notes.iter().map(|n| n.text.as_str()).collect();
        assert_eq!(texts, ["edited on the pc", "phone only", "pc only"]);
        assert_eq!(report, MergeReport { added: 1, updated: 1, removed: 0 });
        // The other way round gives the same notes.
        let (back, report) = merge(&pc, &phone);
        let mut a: Vec<_> = back.notes.iter().map(|n| n.id.clone()).collect();
        a.sort();
        assert_eq!(a, ["a", "k", "p"]);
        assert_eq!(report.removed, 1);
    }

    #[test]
    fn a_note_edited_after_its_deletion_elsewhere_stays() {
        let mut mine = UserData::default();
        mine.notes = vec![note("a", "kept and edited", 90)];
        let mut theirs = UserData::default();
        theirs.removed = vec![Removed { kind: "note".into(), key: "a".into(), at: 50 }];
        let (merged, _) = merge(&mine, &theirs);
        assert_eq!(merged.notes.len(), 1);
    }

    #[test]
    fn a_copy_put_back_is_not_deleted_again_by_the_next_merge() {
        let mut copy = UserData::default();
        copy.notes = vec![note("a", "from the copy", 10), note("b", "never deleted", 10)];
        copy.saved_videos = vec!["v".into()];
        let mut now = UserData::default();
        now.notes = vec![note("b", "never deleted", 10), note("later", "written after the copy", 60)];
        now.removed = vec![Removed { kind: "note".into(), key: "a".into(), at: 50 }, Removed { kind: "video".into(), key: "v".into(), at: 50 }];
        let phone = now.clone();
        revive(&now, &mut copy, 70);
        assert_eq!(copy.notes.iter().map(|n| n.modified).collect::<Vec<_>>(), [70, 10]);
        assert!(copy.removed.is_empty(), "{:?}", copy.removed);
        let (merged, _) = merge(&copy, &phone);
        // What was written after the copy comes back from the other device.
        assert_eq!(merged.notes.iter().map(|n| n.id.as_str()).collect::<Vec<_>>(), ["a", "b", "later"]);
    }

    #[test]
    fn days_read_on_both_devices_add_up() {
        let mut phone = UserData::default();
        phone.plans = vec![plan(&[1, 2, 5], 30)];
        let mut pc = UserData::default();
        pc.plans = vec![plan(&[1, 2, 3], 40)];
        let (merged, report) = merge(&phone, &pc);
        assert_eq!(merged.plans[0].done, [1, 2, 3, 5]);
        assert_eq!(report.updated, 1);
    }

    #[test]
    fn chapters_read_the_same_day_on_both_devices_add_up() {
        let day = |chapters: &[&str], modified| DayLog { day: "2026-12-20".into(), chapters: chapters.iter().map(|c| c.to_string()).collect(), modified };
        let mut phone = UserData::default();
        phone.days = vec![day(&["Luke.1", "Ps.23"], 30)];
        let mut pc = UserData::default();
        pc.days = vec![day(&["Ps.23", "Isa.7"], 40)];
        let (merged, _) = merge(&phone, &pc);
        assert_eq!(merged.days[0].chapters, ["Luke.1", "Ps.23", "Isa.7"]);
    }

    #[test]
    fn a_card_reviewed_later_wins() {
        let card = |due: &str, modified| Card { id: "c".into(), kind: "verse".into(), target: "John.3.16-John.3.16".into(), due: due.into(), interval: 3, ease: 2500, reps: 2, modified };
        let mut phone = UserData::default();
        phone.cards = vec![card("2026-12-22", 30)];
        let mut pc = UserData::default();
        pc.cards = vec![card("2026-12-28", 40)];
        assert_eq!(merge(&phone, &pc).0.cards[0].due, "2026-12-28");
    }

    #[test]
    fn merging_a_copy_with_itself_changes_nothing() {
        let mut data = UserData::default();
        data.notes = vec![note("a", "one", 1)];
        data.saved_videos = vec!["v1".into()];
        data.visit(Position { module: "MAR".into(), reference: Ref::parse("Gen.1.1").unwrap(), offset: 0.0 });
        let (merged, report) = merge(&data, &data);
        assert_eq!(merged, data);
        assert_eq!(report, MergeReport::default());
    }

    #[test]
    fn the_history_gains_the_other_chapters_and_the_position_stays() {
        let mut mine = UserData::default();
        mine.visit(Position { module: "MAR".into(), reference: Ref::parse("Gen.1.1").unwrap(), offset: 0.0 });
        let mut theirs = UserData::default();
        theirs.visit(Position { module: "RIV".into(), reference: Ref::parse("Exod.3.1").unwrap(), offset: 0.0 });
        theirs.visit(Position { module: "RIV".into(), reference: Ref::parse("Gen.1.5").unwrap(), offset: 0.0 });
        let (merged, _) = merge(&mine, &theirs);
        assert_eq!(merged.reading.current.unwrap().module, "MAR");
        let chapters: Vec<String> = merged.reading.history.iter().map(|p| p.reference.to_string()).collect();
        assert_eq!(chapters, ["Gen.1.1", "Exod.3.1"]);
    }

    #[test]
    fn a_saved_video_removed_on_either_side_goes() {
        let mut mine = UserData::default();
        mine.saved_videos = vec!["a".into(), "b".into()];
        let mut theirs = UserData::default();
        theirs.saved_videos = vec!["a".into(), "c".into()];
        theirs.removed = vec![Removed { kind: "video".into(), key: "b".into(), at: 9 }];
        let (merged, report) = merge(&mine, &theirs);
        assert_eq!(merged.saved_videos, ["a", "c"]);
        assert_eq!(report, MergeReport { added: 1, updated: 0, removed: 1 });
    }
}
