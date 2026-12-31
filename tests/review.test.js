import { describe, expect, it } from 'vitest';
import { addDays, cardId, initials, memorise, queue, returnIn, schedule } from '../src/js/review.js';
import { journalSheet } from '../src/js/sheet.js';

const user = (extra = {}) => ({ cards: [], highlights: [], notes: [], ...extra });

describe('spaced repetition', () => {
  it('spaces right answers further apart and starts again after a lapse', () => {
    let card = { id: 'v:John.3.16', kind: 'verse', target: 'John.3.16', due: '2026-12-20', interval: 0, ease: 0, reps: 0 };
    card = schedule(card, 2, '2026-12-20');
    expect([card.interval, card.due]).toEqual([1, '2026-12-21']);
    card = schedule(card, 2, '2026-12-21');
    expect(card.interval).toBe(6);
    card = schedule(card, 2, '2026-12-27');
    expect(card.interval).toBe(15);
    card = schedule(card, 0, '2027-01-11');
    expect([card.interval, card.reps, card.ease]).toEqual([1, 0, 2300]);
    expect(schedule(card, 3, '2027-01-12').interval).toBe(3);
  });

  it('crosses months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('learns a passage once, under one id on every device', () => {
    const u = user();
    expect(memorise(u, 'Ps.23.1', 'Ps.23.4')).toBe(true);
    expect(memorise(u, 'Ps.23.1', 'Ps.23.4')).toBe(false);
    expect(u.cards[0].id).toBe(cardId('verse', 'Ps.23.1-Ps.23.4'));
  });

  it('brings back the verses due and a few highlights and notes a day', () => {
    const highlights = Array.from({ length: 8 }, (_, i) => ({ start: `Gen.1.${i + 1}`, end: `Gen.1.${i + 1}`, color: 'yellow' }));
    const notes = [{ id: 'n1', start: 'Exod.3.14', text: 'I am' }, { id: 'n2', start: 'Exod.3.15', text: '  ' }];
    const cards = [
      { id: 'v:John.1.1', kind: 'verse', target: 'John.1.1', due: '2026-12-19' },
      { id: 'v:John.1.2', kind: 'verse', target: 'John.1.2', due: '2026-12-25' },
      { id: 'h:Gen.1.8-Gen.1.8', kind: 'highlight', target: 'Gen.1.8-Gen.1.8', due: '2026-12-18' },
      { id: 'h:Gen.1.1-Gen.1.1', kind: 'highlight', target: 'Gen.1.1-Gen.1.1', due: '9999-12-31' },
    ];
    const { verses, reading } = queue(user({ cards, highlights, notes }), '2026-12-20', 5);
    expect(verses.map((c) => c.target)).toEqual(['John.1.1']);
    expect(reading.map((c) => c.target)).toEqual(['Gen.1.8-Gen.1.8', 'Gen.1.2-Gen.1.2', 'Gen.1.3-Gen.1.3', 'Gen.1.4-Gen.1.4', 'Gen.1.5-Gen.1.5']);
    expect(queue(user({ notes }), '2026-12-20').reading.map((c) => c.target)).toEqual(['n1']);
  });

  it('stops at the few of the day, and keeps the promise of each button', () => {
    const highlights = Array.from({ length: 12 }, (_, i) => ({ start: `Gen.1.${i + 1}`, end: `Gen.1.${i + 1}`, color: 'yellow' }));
    const u = user({ highlights });
    let answered = 0;
    for (let next = queue(u, '2026-12-20', 5).reading[0]; next && answered < 20; next = queue(u, '2026-12-20', 5).reading[0]) {
      u.cards.push(returnIn(next, 1 + (answered % 3), '2026-12-20'));
      answered += 1;
    }
    expect(answered).toBe(5);
    expect(u.cards.slice(0, 3).map((c) => c.interval)).toEqual([3, 7, 30]);
    expect(returnIn(u.cards[2], 3, '2027-01-19').interval).toBe(60);
    expect(queue(u, '2026-12-21', 5).reading).toHaveLength(5);
  });

  it('gives first letters as a hint', () => {
    expect(initials('In the beginning, God created.')).toBe('I t b, G c.');
    expect(initials('Ἐν ἀρχῇ ἦν ὁ λόγος')).toBe('Ἐ ἀ ἦ ὁ λ');
  });
});

describe('the study journal', () => {
  const at = (day) => new Date(`${day}T10:00:00`).getTime();
  const user = {
    notes: [
      { id: 'a', start: 'John.1.1', text: 'The Word', tags: ['logos'], modified: at('2026-12-02') },
      { id: 'b', start: 'Gen.1.1', text: 'Beginning', quote: 'In the beginning', tags: [], modified: at('2026-11-20') },
      { id: 'c', start: 'Ps.23.1', text: 'Shepherd', tags: ['logos'], modified: 0 },
    ],
    journal: [{ id: 'lectio-2026-12-03', date: '2026-12-03', start: 'Luke.1.26', meditation: 'Fiat', prayer: '', contemplation: '', action: 'Say yes' }],
  };
  const label = (osis) => osis.replace(/\./g, ' ');

  it('takes a period, day by day, lectio included', () => {
    const sheet = journalSheet(user, { from: '2026-12-01', to: '2026-12-31' }, label);
    expect(sheet.title).toBe('Study journal · 2026-12-01 to 2026-12-31');
    expect(sheet.count).toBe(2);
    expect(sheet.sections.length).toBe(2);
    expect(sheet.sections[0].lines.map((l) => l.label || l.text)).toEqual(['John 1 1', '#logos']);
    expect(sheet.sections[1].lines.map((l) => l.label)).toEqual(['Lectio divina', 'Meditatio', 'Actio']);
  });

  it('takes a tag, with undated notes, and leaves the lectio out', () => {
    const sheet = journalSheet(user, { tag: 'logos' }, label);
    expect(sheet.count).toBe(2);
    expect(sheet.sections[0].heading).toBe('Undated');
  });
});

describe('verse pictures', () => {
  it('wraps words to the width, a long word alone on its line', async () => {
    const { wrap } = await import('../src/js/verse-image.js');
    const measure = (t) => t.length;
    expect(wrap(measure, 'In the beginning God created the heavens', 16)).toEqual(['In the beginning', 'God created the', 'heavens']);
    expect(wrap(measure, 'a supercalifragilistic b', 5)).toEqual(['a', 'supercalifragilistic', 'b']);
    expect(wrap(measure, 'one\ntwo', 20)).toEqual(['one', 'two']);
  });

  it('cuts a text too long for the picture', async () => {
    const { draw } = await import('../src/js/verse-image.js');
    const drawn = [];
    const g = { createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, measureText: (t) => ({ width: t.length * 10 }), fillText: (t) => drawn.push(t) };
    const canvas = { getContext: () => g };
    draw(canvas, { text: 'word '.repeat(5000), reference: 'Ps 119', background: 'sea', font: 'serif', shape: 'square' });
    const lines = drawn.slice(0, -1);
    expect(lines.length * 22 * 1.35).toBeLessThanOrEqual(1080 - 216 - 120);
    expect(lines.at(-1).endsWith('…')).toBe(true);
    expect(drawn.at(-1)).toBe('Ps 119');
  });
});

describe('protections', () => {
  it('says what the confinement label means', async () => {
    const { confinementText } = await import('../src/js/preferences.js');
    expect(confinementText('linux', 'grt-bible (enforce)')).toMatch(/^AppArmor profile grt-bible loaded and enforced/);
    expect(confinementText('linux', 'grt-bible (complain)')).toMatch(/complain mode/);
    expect(confinementText('linux', 'unconfined')).toMatch(/^No AppArmor profile/);
    expect(confinementText('linux', 'other-launcher (unconfined)')).toMatch(/^No AppArmor profile/);
    expect(confinementText('android', 'u:r:untrusted_app:s0:c1,c2')).toBe("Android's sandbox for apps (untrusted_app).");
    expect(confinementText('windows', null)).toMatch(/^Windows/);
  });
});
