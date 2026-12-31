/** The four Gospels side by side, chapter by chapter, in the sections of the Eusebian canons. */

import { api } from './api.js';
import { clear, h, withBreaks } from './dom.js';
import { closeOverlay, openOverlay } from './overlay.js';
import { splitRange } from './markup.js';
import { compareOsis, splitOsis } from './reference.js';

export const GOSPELS = [['Matt', 'Matthew', 28], ['Mark', 'Mark', 16], ['Luke', 'Luke', 24], ['John', 'John', 21]];

/** The rows of a chapter: each with its spans shared out among the four columns. */
export function synopsisRows(items, book) {
  return items.map((row) => {
    const columns = GOSPELS.map(([osis]) => row.spans.map(splitRange).filter((r) => r && splitOsis(r.start)?.book === osis)
      .sort((a, b) => compareOsis(a.start, b.start)));
    return { title: row.title, columns, lead: columns[GOSPELS.findIndex(([o]) => o === book)] };
  });
}

function startOf(ctx) {
  const s = splitOsis(ctx.focus() || '');
  return s && GOSPELS.some(([o]) => o === s.book) ? { book: s.book, chapter: s.chapter } : { book: 'Matt', chapter: 1 };
}

export async function synopsisTab(container, ctx, options = {}) {
  const at = options.book ? { book: options.book, chapter: options.chapter || 1 } : startOf(ctx);
  const module = ctx.module();
  const book = h('select', { 'aria-label': 'Gospel' }, GOSPELS.map(([osis, name]) => h('option', { value: osis, selected: osis === at.book }, name)));
  const chapter = h('input', { type: 'number', min: 1, value: at.chapter, 'aria-label': 'Chapter', class: 'chapter-input' });
  const table = h('div', { class: 'synopsis', 'aria-live': 'polite' });
  const step = (by) => {
    const max = GOSPELS.find(([o]) => o === book.value)[2];
    chapter.value = Math.min(max, Math.max(1, Number(chapter.value) + by));
    draw();
  };
  let asked = 0;
  const draw = async () => {
    const ticket = ++asked;
    const max = GOSPELS.find(([o]) => o === book.value)[2];
    const c = Math.min(max, Math.max(1, Number(chapter.value) || 1));
    chapter.max = max;
    chapter.value = c;
    const sets = await api.synopsis(`${book.value}.${c}.0`, `${book.value}.${c}.999`).catch(() => []);
    if (ticket !== asked) return;
    if (!sets.length) {
      clear(table, h('p', { class: 'empty-state' }, 'Install a harmony of the Gospels, such as the Eusebian canons, to read them side by side.'));
      return;
    }
    const rows = synopsisRows(sets[0].items, book.value);
    const ranges = rows.flatMap((r) => r.columns.flat());
    const texts = new Map(await Promise.all(ranges.map(async (r) => [`${r.start}-${r.end}`,
      await api.passage(module.abbreviation, r.start, r.end).catch(() => [])])));
    const { rangeLabels } = await import('./library.js');
    const labels = new Map((await rangeLabels(ctx, ranges)).map((label, i) => [`${ranges[i].start}-${ranges[i].end}`, label]));
    if (ticket !== asked) return;
    const cell = (list, i) => h('div', { class: `synopsis-cell${GOSPELS[i][0] === book.value ? ' lead' : ''}`, lang: module.language, dir: module.direction || 'ltr' },
      list.map((r) => {
        const verses = texts.get(`${r.start}-${r.end}`) || [];
        return h('div', {},
          h('button', { type: 'button', class: 'link ref', onclick: () => { if (options.wide) closeOverlay(); ctx.openRange(r.start, r.end); } }, labels.get(`${r.start}-${r.end}`)),
          h('p', {}, verses.length ? verses.map((v) => [h('sup', { class: 'vn' }, String(v.verse)), withBreaks(v.text), ' ']) : h('span', { class: 'fine' }, `Not in ${module.abbreviation}.`)));
      }));
    clear(table,
      h('div', { class: 'synopsis-row synopsis-head', role: 'row' }, GOSPELS.map(([, name]) => h('strong', { role: 'columnheader' }, name))),
      rows.map((r) => h('section', { class: 'synopsis-block', 'aria-label': r.title },
        h('p', { class: 'fine' }, r.title),
        h('div', { class: 'synopsis-row', role: 'row' }, r.columns.map(cell)))),
      h('p', { class: 'fine' }, `${sets[0].module} · ${sets[0].title}`));
  };
  book.addEventListener('change', () => { chapter.value = 1; draw(); });
  chapter.addEventListener('change', draw);
  container.append(h('div', { class: 'row synopsis-picker' },
    book,
    h('button', { type: 'button', class: 'quiet', 'aria-label': 'Previous chapter', onclick: () => step(-1) }, '‹'),
    chapter,
    h('button', { type: 'button', class: 'quiet', 'aria-label': 'Next chapter', onclick: () => step(1) }, '›'),
    options.wide ? null : h('button', {
      type: 'button',
      onclick: () => {
        const body = h('div', { class: 'synopsis-wide' }, h('h2', {}, 'Synopsis of the Gospels'));
        openOverlay(body, { label: 'Synopsis of the Gospels', wide: true });
        synopsisTab(body, ctx, { book: book.value, chapter: Number(chapter.value) || 1, wide: true });
      },
    }, 'Side by side')), table);
  await draw();
}
