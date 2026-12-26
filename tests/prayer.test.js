// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';

import { mysteriesFor } from '../src/js/prayer.js';
import { MYSTERIES, PRAYERS } from '../src/js/prayers-text.js';
import { bookCoverage, logChapter, streaks, weekly } from '../src/js/stats.js';
import { splitRange } from '../src/js/markup.js';

describe('prayer', () => {
  it('gives each day of the week its mysteries', () => {
    // 20 December 2026 is a Sunday.
    const names = [20, 21, 22, 23, 24, 25, 26].map((d) => mysteriesFor(new Date(2026, 11, d)).id);
    expect(names).toEqual(['glorious', 'joyful', 'sorrowful', 'glorious', 'luminous', 'sorrowful', 'joyful']);
  });

  it('has every prayer in three languages and every mystery a passage', () => {
    for (const p of PRAYERS) expect(Object.keys(p.text).sort()).toEqual(['en', 'it', 'la']);
    const items = MYSTERIES.flatMap((m) => m.items);
    expect(items).toHaveLength(20);
    for (const item of items) expect(splitRange(item.osis)).not.toBeNull();
  });
});

describe('statistics', () => {
  it('logs a chapter once a day', () => {
    const days = [];
    expect(logChapter(days, '2026-12-20', 'John.3')).toBe(true);
    expect(logChapter(days, '2026-12-20', 'John.3')).toBe(false);
    logChapter(days, '2026-12-21', 'John.4');
    expect(days).toEqual([{ day: '2026-12-20', chapters: ['John.3'] }, { day: '2026-12-21', chapters: ['John.4'] }]);
  });

  it('counts the days in a row and the longest run', () => {
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-18', '2026-12-19'].map((day) => ({ day, chapters: ['Ps.1'] }));
    expect(streaks(days, '2026-12-20')).toEqual({ current: 2, longest: 3 });
    expect(streaks(days, '2026-12-22')).toEqual({ current: 0, longest: 3 });
  });

  it('measures books and weeks', () => {
    const days = [{ day: '2026-12-20', chapters: ['Gen.1', 'Gen.2', 'John.1'] }, { day: '2026-12-10', chapters: ['Gen.1'] }];
    expect(bookCoverage(days, { Gen: 50, John: 21 })).toEqual([{ book: 'Gen', read: 2, of: 50 }, { book: 'John', read: 1, of: 21 }]);
    expect(bookCoverage([{ day: '2026-12-01', chapters: ['Dan.13', 'Dan.14', 'Dan.1'] }], { Dan: 12 })).toEqual([{ book: 'Dan', read: 3, of: 12 }]);
    expect(bookCoverage([{ day: '2026-12-01', chapters: ['Obad.1', 'Obad.2'] }], { Obad: 1 })).toEqual([{ book: 'Obad', read: 1, of: 1 }]);
    expect(weekly(days, 3, '2026-12-20')).toEqual([0, 1, 3]);
  });
});
