/** The reader's own statistics: chapters opened by day, streaks and the books gone through. */

import { BY_OSIS } from './books.js';

/** `YYYY-MM-DD` of a local date. */
export function dayOf(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Adds a chapter such as `John.3` to the day's log, once. */
export function logChapter(days, day, chapter) {
  let entry = days.find((d) => d.day === day);
  if (!entry) {
    entry = { day, chapters: [] };
    days.push(entry);
  }
  if (entry.chapters.includes(chapter)) return false;
  entry.chapters.push(chapter);
  return true;
}

function previousDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return dayOf(new Date(y, m - 1, d - 1));
}

/** Days in a row with reading, ending today or yesterday, and the longest run ever. */
export function streaks(days, today = dayOf()) {
  const read = new Set(days.filter((d) => d.chapters.length).map((d) => d.day));
  let current = 0;
  let at = read.has(today) ? today : previousDay(today);
  while (read.has(at)) {
    current++;
    at = previousDay(at);
  }
  let longest = 0;
  for (const day of read) {
    if (read.has(previousDay(day))) continue;
    let run = 0;
    const [y, m, d] = day.split('-').map(Number);
    while (read.has(dayOf(new Date(y, m - 1, d + run)))) run++;
    longest = Math.max(longest, run);
  }
  return { current, longest };
}

/** Per book: how many of its chapters were ever opened, out of how many it has. */
export function bookCoverage(days, chapterCounts) {
  const seen = new Map();
  for (const d of days) {
    for (const c of d.chapters) {
      const [book, chapter] = c.split('.');
      if (!seen.has(book)) seen.set(book, new Set());
      seen.get(book).add(chapter);
    }
  }
  // A translation with fewer chapters than one read before still never shows more than all of them.
  return [...seen].map(([book, chapters]) => ({ book, read: Math.min(chapters.size, chapterCounts[book] || chapters.size), of: chapterCounts[book] || chapters.size }))
    .sort((a, b) => (BY_OSIS.get(a.book)?.index ?? 999) - (BY_OSIS.get(b.book)?.index ?? 999));
}

/** Chapters opened in each of the last `weeks` weeks, oldest first. */
export function weekly(days, weeks = 12, today = dayOf()) {
  const [y, m, d] = today.split('-').map(Number);
  const end = new Date(y, m - 1, d);
  const out = Array.from({ length: weeks }, () => 0);
  for (const entry of days) {
    const [ey, em, ed] = entry.day.split('-').map(Number);
    const ago = Math.round((end - new Date(ey, em - 1, ed)) / 86_400_000);
    const week = Math.floor(ago / 7);
    if (ago >= 0 && week < weeks) out[weeks - 1 - week] += entry.chapters.length;
  }
  return out;
}
