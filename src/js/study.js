/** The reader's own material: verse of the day, notes, highlights, bookmarks and history. */

import { api, pickFile, pickSave } from './api.js';
import { append, clear, foldWithMap, h } from './dom.js';
import { liturgySection } from './liturgy.js';
import { notesCanvas } from './graph.js';
import { findPhrase } from './phrase.js';
import { renderPlans } from './plans.js';
import { renderPrayer, todayPrayer } from './prayer.js';
import { memorise, renderReview, reviewLine } from './review.js';
import { bookCoverage, streaks, weekly } from './stats.js';
import { BY_OSIS } from './books.js';
import { toast } from './overlay.js';
import { compareOsis } from './reference.js';
import { HIGHLIGHT_COLORS } from './settings.js';

export const STUDY_TABS = [
  { id: 'today', label: 'Today' },
  { id: 'prayer', label: 'Prayer' },
  { id: 'review', label: 'Review' },
  { id: 'notes', label: 'Notes' },
  { id: 'plans', label: 'Plans' },
  { id: 'highlights', label: 'Highlights' },
  { id: 'bookmarks', label: 'Bookmarks' },
  { id: 'history', label: 'History' },
];

export function dayOfYear(date = new Date()) {
  // Days counted in UTC are all as long, where a local one loses or gains an hour with summer time.
  const [y, m, d] = [date.getFullYear(), date.getMonth(), date.getDate()];
  return (Date.UTC(y, m, d) - Date.UTC(y, 0, 1)) / 86_400_000 + 1;
}

/** Labels and texts of internal references in the current translation. */
async function describe(ctx, refs) {
  const module = ctx.module();
  if (!refs.length) return [];
  const [places, texts] = await Promise.all([api.resolve(module.abbreviation, refs), api.verseTexts(module.abbreviation, refs)]);
  return refs.map((ref, i) => ({ ref, place: places[i], text: texts[i], label: places[i] ? ctx.placeLabel(places[i]) : ref }));
}

function empty(text) {
  return h('p', { class: 'empty-state' }, text);
}

async function today(container, ctx) {
  const waiting = reviewLine(ctx);
  if (waiting) container.append(waiting);
  try {
    container.append(await liturgySection(ctx));
  } catch (error) {
    container.append(empty(String(error)));
  }
  try {
    container.append(await todayPrayer(ctx));
  } catch (error) {
    container.append(empty(String(error)));
  }
  const [start, end] = await api.votd(dayOfYear());
  const module = ctx.module();
  const [first, last] = await api.resolve(module.abbreviation, [start, end]);
  if (!first) {
    container.append(empty(`Today's passage is not in ${module.abbreviation}.`));
    return;
  }
  const chapter = await api.chapter(module.abbreviation, first.book, first.chapter);
  const lastVerse = last && last.chapter === first.chapter ? last.verse : first.verse;
  const verses = chapter.verses.filter((v) => v.verse >= first.verse && v.verse <= lastVerse);
  const label = ctx.placeLabel(first, lastVerse);
  container.append(
    h('section', { class: 'votd', lang: module.language, dir: module.direction },
      h('h3', {}, 'Verse of the day'),
      h('blockquote', {}, verses.map((v) => v.text.replace(/\n/g, ' ')).join(' ')),
      h('p', { class: 'votd-ref' }, `${label} (${module.abbreviation})`),
      h('div', { class: 'row' },
        h('button', { onclick: () => ctx.openPlace(module.abbreviation, first.book, first.chapter, first.verse, lastVerse) }, 'Read the chapter'),
        h('button', {
          onclick: (event) => {
            const added = memorise(ctx.user(), start, end);
            if (added) ctx.saveUser();
            event.target.textContent = added ? 'Added to Review' : 'Already in Review';
            event.target.disabled = true;
          },
        }, 'Memorise'))),
  );
}

const MARKER = /^<!-- grt-bible (\S+) (\S+) (\S+) -->$/;

/** Notes as one Markdown file for GRT Notes, each with a marker that brings it back. */
export function notesMarkdown(entries, { module, date }) {
  const lines = ['---', 'title: Notes from GRT Bible', 'tags:', '  - bible', `created: ${date}`, '---', '', '# Notes from GRT Bible', ''];
  // Two notes on one verse get distinct headings.
  const used = new Map();
  const headings = entries.map(({ label }) => {
    const base = `${label} (${module})`;
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    return n > 1 ? `${base} ${n}` : base;
  });
  const heading = new Map(entries.map(({ note }, i) => [note.id, headings[i]]));
  for (const [i, { text, note }] of entries.entries()) {
    lines.push(`## ${headings[i]}`);
    if (note.id && note.start) lines.push(`<!-- grt-bible ${note.id} ${note.start} ${note.end || note.start} -->`);
    lines.push('');
    const body = (note.text || '').trim();
    if (text) lines.push(...text.split('\n').map((l) => `> ${l}`.trimEnd()), '');
    // Without the verse, a quotation that begins the note would be taken for it.
    else if (!note.quote && body.startsWith('>')) lines.push('>', '');
    // An empty line of its kind says that one like it in the note is text.
    if (note.quote || /^\*\*“.*”\*\*$/m.test(body.split('\n')[0])) lines.push(`**“${note.quote || ''}”**`, '');
    if (body) lines.push(body, '');
    if (note.tags?.length || /^Tags:\s*(#|$)/m.test(body)) lines.push(`Tags: ${(note.tags || []).map((t) => `#${t}`).join(' ')}`.trimEnd(), '');
    const links = (note.links || []).filter((id) => heading.has(id));
    if (links.length || /^Links:\s*(\[\[#|$)/m.test(body)) lines.push(`Links: ${links.map((id) => `[[#${heading.get(id)}]]`).join(' ')}`.trimEnd(), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/** The notes of a file written by notesMarkdown, after any editing: text, tags and links by heading. */
export function parseNotesMarkdown(markdown) {
  const blocks = [];
  let current = null;
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  for (const [i, line] of lines.entries()) {
    const head = /^## (.+)$/.exec(line);
    // A heading followed by a marker starts a note; any other heading is text of the note.
    if (head && (MARKER.test((lines[i + 1] || '').trim()) || !current || !current.id)) {
      current = { heading: head[1].trim(), id: null, start: null, end: null, quote: '', quoteLine: '', verse: 'before', lines: [], tags: [], links: [] };
      blocks.push(current);
      continue;
    }
    if (!current) continue;
    const marker = MARKER.exec(line.trim());
    if (marker) {
      [, current.id, current.start, current.end] = marker;
      continue;
    }
    const started = current.lines.some((l) => l.trim());
    // The verse quoted under the heading: one block, before anything of the note.
    if (/^>( |$)/.test(line) && current.verse !== 'after' && !current.quote && !started) {
      current.verse = 'inside';
      continue;
    }
    if (current.verse === 'inside' || line.trim()) current.verse = 'after';
    const quote = current.quoted || started ? null : /^\*\*“(.*)”\*\*$/.exec(line.trim());
    if (quote) {
      current.quoted = true;
      current.quote = quote[1];
      if (quote[1]) current.quoteLine = line;
      continue;
    }
    current.lines.push(line);
  }
  for (const b of blocks) {
    // The note's own tags and links are the last lines of their kind; earlier ones are its text.
    const take = (shape) => {
      const at = b.lines.findLastIndex((l) => shape.test(l));
      return at < 0 ? '' : b.lines.splice(at, 1)[0];
    };
    b.links = [...take(/^Links:\s*(\[\[#|$)/).matchAll(/\[\[#([^\]]+)\]\]/g)].map((m) => m[1].trim());
    b.tags = [...take(/^Tags:\s*(#|$)/).matchAll(/#([^\s#]+)/g)].map((m) => m[1]);
  }
  return blocks.map((b) => ({
    heading: b.heading, id: b.id, start: b.start, end: b.end, quote: b.quote, tags: b.tags, links: b.links,
    text: b.lines.join('\n').trim(),
    // For a note that quotes no words, a line that looks like the quotation is its first.
    whole: [b.quoteLine, ...b.lines].join('\n').trim(),
  }));
}

const OSIS_VERSE = /^[1-4]?[A-Za-z]+\.\d+\.\d+$/;

/** Folds the notes of a file into the reader's: edits replace, notes deleted here come back; returns how many changed. */
export function mergeNotes(notes, parsed) {
  const byHeading = new Map(parsed.filter((b) => b.id).map((b) => [b.heading, b.id]));
  let changed = 0;
  for (const block of parsed) {
    // A spoilt marker is left out.
    if (!block.id || !OSIS_VERSE.test(block.start || '') || (block.end && !OSIS_VERSE.test(block.end))) continue;
    const links = block.links.map((h) => byHeading.get(h)).filter(Boolean);
    const existing = notes.find((n) => n.id === block.id);
    if (existing) {
      const text = existing.quote ? block.text : block.whole;
      const same = existing.text.trim() === text && existing.tags.join(' ') === block.tags.join(' ') && existing.links.join(' ') === links.join(' ');
      if (!same) {
        Object.assign(existing, { text, tags: block.tags, links });
        changed++;
      }
    } else {
      notes.push({ id: block.id, start: block.start, end: block.end || block.start, text: block.text, tags: block.tags, links, quote: block.quote, module: '' });
      changed++;
    }
  }
  return changed;
}

function isoDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Whether a note matches what the reader typed in the filter: words of the text, the quote, the place or #tags. */
export function noteMatches(note, label, query) {
  const fold = (text) => foldWithMap(text).folded;
  const words = fold(query).split(/\s+/).filter(Boolean);
  const haystack = fold(`${note.text} ${note.quote || ''} ${label}`);
  return words.every((w) => (w.startsWith('#') ? (note.tags || []).some((t) => fold(t) === w.slice(1)) : haystack.includes(w)));
}

let noteFilter = '';

function tagList(tags) {
  return tags.map((t) => t.trim().replace(/^#/, '').replace(/\s+/g, '-')).filter(Boolean).filter((t, i, all) => all.indexOf(t) === i);
}

async function notes(container, ctx) {
  const user = ctx.user();
  if (!user.notes.length) {
    container.append(empty('No notes yet. Select a verse, or some words in it, and choose Note.'));
    container.append(h('div', { class: 'row' }, importButton(ctx)));
    return;
  }
  const sorted = [...user.notes].sort((a, b) => compareOsis(a.start, b.start));
  const described = await describe(ctx, sorted.map((n) => n.start));
  const labelOf = new Map(sorted.map((n, i) => [n.id, described[i].label]));
  const module = ctx.module();
  container.append(h('div', { class: 'row' },
    h('button', {
      onclick: async () => {
        const path = await pickSave('Export your notes', 'GRT Bible notes.md', [{ name: 'Markdown', extensions: ['md'] }]);
        if (!path) return;
        try {
          const entries = sorted.map((note, i) => ({ note, label: described[i].label, text: described[i].text }));
          await api.saveText(path, notesMarkdown(entries, { module: module.abbreviation, date: isoDate() }));
          toast('Your notes were exported as Markdown. Edit them in GRT Notes and bring them back with Import.');
        } catch (error) {
          toast(String(error), 5000);
        }
      },
    }, 'Export as Markdown…'),
    importButton(ctx),
    h('button', {
      class: 'quiet',
      title: 'Your notes as cards and their links as arrows, in a canvas that GRT Graphs opens',
      onclick: async () => {
        const path = await pickSave('Send your notes to GRT Graphs', 'GRT Bible notes.canvas', [{ name: 'JSON Canvas', extensions: ['canvas'] }]);
        if (!path) return;
        try {
          await api.saveText(path, notesCanvas(sorted.map((note, i) => ({ note, label: described[i].label }))));
          toast('Open the file in GRT Graphs.');
        } catch (error) {
          toast(String(error), 5000);
        }
      },
    }, 'Send to Graphs…'),
    h('button', { class: 'quiet', onclick: () => ctx.print('notes') }, 'Print…')));
  const tags = [...new Set(user.notes.flatMap((n) => n.tags || []))].sort();
  const filter = h('input', { type: 'search', placeholder: 'Search your notes, or #tag', 'aria-label': 'Search your notes', value: noteFilter });
  const list = h('div', { class: 'note-list' });
  append(container, [filter, tags.length ? h('p', { class: 'tags' }, tags.map((t) => h('button', {
    type: 'button',
    class: 'tag',
    onclick: () => {
      filter.value = `#${t}`;
      filter.dispatchEvent(new Event('input'));
    },
  }, `#${t}`))) : null, list]);
  const draw = () => {
    clear(list);
    const shown = sorted.map((note, i) => [note, described[i]]).filter(([note, d]) => noteMatches(note, d.label, noteFilter));
    if (!shown.length) list.append(empty('No note matches.'));
    for (const [note, d] of shown) list.append(noteCard(ctx, note, d, sorted, labelOf));
  };
  filter.addEventListener('input', () => {
    noteFilter = filter.value;
    draw();
  });
  draw();
}

function importButton(ctx) {
  return h('button', {
    class: 'quiet',
    title: 'Bring back a Markdown file of notes exported earlier and edited, for example in GRT Notes',
    onclick: async () => {
      const path = await pickFile('Import notes', [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }]);
      if (!path) return;
      try {
        const parsed = parseNotesMarkdown(await api.readText(path));
        if (!parsed.some((b) => b.id)) {
          toast('This file has no notes exported by GRT Bible.', 5000);
          return;
        }
        const changed = mergeNotes(ctx.user().notes, parsed);
        ctx.saveUser();
        ctx.refresh();
        toast(changed ? `${changed} ${changed === 1 ? 'note' : 'notes'} brought back.` : 'Nothing had changed.');
      } catch (error) {
        toast(String(error), 5000);
      }
    },
  }, 'Import…');
}

function noteCard(ctx, note, d, all, labelOf) {
  const user = ctx.user();
  const module = ctx.module();
  const area = h('textarea', { class: 'note-text', rows: 4, 'aria-label': `Note on ${d.label}`, dataset: { note: note.id } });
  area.value = note.text;
  area.addEventListener('input', () => {
    note.text = area.value;
    ctx.saveUser();
  });
  const tags = h('input', { type: 'text', class: 'note-tags', placeholder: 'Tags, separated by spaces', 'aria-label': `Tags of the note on ${d.label}`, value: (note.tags || []).map((t) => `#${t}`).join(' ') });
  tags.addEventListener('change', () => {
    note.tags = tagList(tags.value.split(/[\s,]+/));
    ctx.saveUser();
  });
  let phrase = null;
  if (note.quote) {
    const here = d.text && findPhrase(d.text, note.quote);
    phrase = h('p', { class: 'note-quote' }, `“${note.quote}”`,
      here ? null : h('span', { class: 'fine' }, ` · not in ${module.abbreviation}: the note stays on the verse`));
  }
  const others = all.filter((n) => n.id !== note.id);
  const backlinks = all.filter((n) => (n.links || []).includes(note.id));
  const jump = (id) => document.getElementById(`note-${id}`)?.scrollIntoView?.({ block: 'center' });
  const links = h('p', { class: 'tags' },
    (note.links || []).filter((id) => labelOf.has(id)).map((id) => h('span', { class: 'tag' },
      h('button', { class: 'link', onclick: () => jump(id) }, `→ ${labelOf.get(id)}`),
      h('button', {
        class: 'link',
        'aria-label': 'Remove this link',
        onclick: () => {
          note.links = note.links.filter((x) => x !== id);
          ctx.saveUser();
          ctx.refresh();
        },
      }, ' ×'))),
    backlinks.map((n) => h('span', { class: 'tag' }, h('button', { class: 'link', onclick: () => jump(n.id) }, `← ${labelOf.get(n.id)}`))));
  const linker = others.length ? h('select', { 'aria-label': 'Link to another note' },
    h('option', { value: '' }, 'Link to another note…'),
    others.filter((n) => !(note.links || []).includes(n.id)).map((n) => h('option', { value: n.id }, `${labelOf.get(n.id)}${n.text ? ` · ${n.text.slice(0, 30)}` : ''}`))) : null;
  linker?.addEventListener('change', () => {
    if (!linker.value) return;
    note.links = [...(note.links || []), linker.value];
    ctx.saveUser();
    ctx.refresh();
  });
  return h('article', { class: 'card', id: `note-${note.id}` },
    h('header', {},
      h('button', { class: 'link', onclick: () => d.place && ctx.openPlace(ctx.module().abbreviation, d.place.book, d.place.chapter, d.place.verse) }, d.label),
      h('button', {
        class: 'quiet danger',
        'aria-label': `Delete note on ${d.label}`,
        onclick: () => {
          user.notes = user.notes.filter((n) => n.id !== note.id);
          for (const n of user.notes) n.links = (n.links || []).filter((id) => id !== note.id);
          ctx.saveUser();
          ctx.refresh();
        },
      }, 'Delete')),
    d.text ? h('p', { class: 'quote' }, d.text.replace(/\n/g, ' ')) : null,
    phrase,
    area,
    tags,
    links.childNodes.length ? links : null,
    linker);
}

/** What the highlights and bookmarks tabs are showing, kept while the program runs. */
const shown = { color: '', category: '', folder: null };

/** A text box that offers the names already in use, and saves on change. */
let fields = 0;

function nameField(label, value, names, onchange) {
  const id = `names-${label.replace(/\W+/g, '-').toLowerCase()}-${++fields}`;
  const input = h('input', { type: 'text', value: value || '', placeholder: label, 'aria-label': label, list: id, class: 'name-field' });
  input.addEventListener('change', () => onchange(input.value.trim()));
  return [input, h('datalist', { id }, names.map((n) => h('option', { value: n })))];
}

function picker(label, options, value, onchange) {
  const select = h('select', { 'aria-label': label }, options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
  select.addEventListener('change', () => onchange(select.value));
  return select;
}

async function highlights(container, ctx) {
  const user = ctx.user();
  if (!user.highlights.length) {
    container.append(empty('Nothing highlighted yet.'));
    return;
  }
  const categories = [...new Set(user.highlights.map((x) => x.category).filter(Boolean))].sort();
  const redraw = () => ctx.refresh();
  container.append(h('div', { class: 'row study-filters' },
    picker('Colour', [['', 'Every colour'], ...HIGHLIGHT_COLORS.map((c) => [c, c[0].toUpperCase() + c.slice(1)])], shown.color, (v) => { shown.color = v; redraw(); }),
    categories.length ? picker('Category', [['', 'Every category'], ['-', 'Without a category'], ...categories.map((c) => [c, c])], shown.category, (v) => { shown.category = v; redraw(); }) : null));
  const sorted = [...user.highlights]
    .filter((x) => !shown.color || (x.color || 'yellow') === shown.color)
    .filter((x) => !shown.category || (shown.category === '-' ? !x.category : x.category === shown.category))
    .sort((a, b) => compareOsis(a.start, b.start));
  if (!sorted.length) {
    container.append(empty('No highlight answers to these filters.'));
    return;
  }
  const described = await describe(ctx, sorted.map((x) => x.start));
  for (const [i, hl] of sorted.entries()) {
    const d = described[i];
    container.append(
      h('article', { class: `card hl-card hl-${HIGHLIGHT_COLORS.includes(hl.color) ? hl.color : 'yellow'}` },
        h('header', {},
          h('button', { class: 'link', onclick: () => d.place && ctx.openPlace(ctx.module().abbreviation, d.place.book, d.place.chapter, d.place.verse) }, d.label),
          h('button', {
            class: 'quiet danger',
            onclick: () => {
              user.highlights = user.highlights.filter((x) => x !== hl);
              ctx.saveUser();
              ctx.refresh();
            },
          }, 'Remove')),
        d.text ? h('p', { class: 'quote' }, d.text.replace(/\n/g, ' ')) : null,
        h('div', { class: 'row' }, nameField('Category', hl.category, categories, (v) => {
          hl.category = v;
          ctx.saveUser();
        }))),
    );
  }
}

async function bookmarks(container, ctx) {
  const user = ctx.user();
  if (!user.bookmarks.length) {
    container.append(empty('No bookmarks yet.'));
    return;
  }
  const folders = [...new Set(user.bookmarks.map((b) => b.folder).filter(Boolean))].sort();
  if (shown.folder && !folders.includes(shown.folder)) shown.folder = null;
  if (folders.length) {
    container.append(h('div', { class: 'row study-filters' },
      picker('Folder', [['', 'Every folder'], ...folders.map((f) => [f, f])], shown.folder || '', (v) => { shown.folder = v || null; ctx.refresh(); })));
  }
  const described = new Map((await describe(ctx, user.bookmarks.map((b) => b.ref))).map((d, i) => [user.bookmarks[i], d]));
  const groups = new Map();
  for (const mark of user.bookmarks) {
    if (shown.folder && mark.folder !== shown.folder) continue;
    const list = groups.get(mark.folder || '') || [];
    list.push(mark);
    groups.set(mark.folder || '', list);
  }
  const order = [...groups.keys()].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
  for (const folder of order) {
    const marks = groups.get(folder);
    const rename = folder ? h('button', {
      type: 'button',
      class: 'link',
      onclick: () => {
        const [input, list] = nameField('Folder name', folder, folders, (v) => {
          for (const b of user.bookmarks) {
            if (b.folder === folder) {
              b.folder = v;
            }
          }
          if (shown.folder === folder) shown.folder = v || null;
          ctx.saveUser();
          ctx.refresh();
        });
        rename.replaceWith(input, list);
        input.focus();
      },
    }, 'Rename') : null;
    const cards = marks.map((mark) => {
      const d = described.get(mark);
      return h('article', { class: 'card' },
        h('header', {},
          h('button', { class: 'link', onclick: () => d.place && ctx.openPlace(ctx.module().abbreviation, d.place.book, d.place.chapter, d.place.verse) }, mark.label || d.label),
          h('button', {
            class: 'quiet danger',
            onclick: () => {
              user.bookmarks = user.bookmarks.filter((b) => b.id !== mark.id);
              ctx.saveUser();
              ctx.refresh();
            },
          }, 'Remove')),
        d.text ? h('p', { class: 'quote' }, d.text.replace(/\n/g, ' ')) : null,
        h('div', { class: 'row' }, nameField('Folder', mark.folder, folders, (v) => {
          mark.folder = v;
          ctx.saveUser();
          ctx.refresh();
        })));
    });
    container.append(folders.length
      ? h('details', { class: 'folder', open: true }, h('summary', {}, h('strong', {}, folder || 'Not in a folder'), h('span', { class: 'fine' }, ` ${marks.length} `), rename), cards)
      : cards);
  }
}

/** Streaks, weeks and books: kept in the reader's file, shown to nobody else. */
function readingStats(ctx) {
  const days = ctx.user().days || [];
  if (!days.some((d) => d.chapters.length)) return null;
  const module = ctx.module();
  const counts = Object.fromEntries(module.books.map((b) => [b.osis, b.chapters]));
  const { current, longest } = streaks(days);
  const weeks = weekly(days, 12);
  const top = Math.max(1, ...weeks);
  const coverage = bookCoverage(days, counts);
  const total = new Set(days.flatMap((d) => d.chapters)).size;
  const part = (testament) => {
    const books = module.books.filter((b) => BY_OSIS.get(b.osis)?.testament === testament);
    const of = books.reduce((n, b) => n + b.chapters, 0);
    const read = coverage.filter((c) => BY_OSIS.get(c.book)?.testament === testament).reduce((n, c) => n + c.read, 0);
    return of ? `${read} of ${of} chapters (${Math.round((read / of) * 100)}%)` : '';
  };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  return h('section', { class: 'reading-stats' },
    h('h3', {}, 'Your reading'),
    h('p', {}, `${plural(current, 'day', 'days')} in a row now, ${plural(longest, 'day', 'days')} at most; ${plural(total, 'chapter', 'different chapters')} opened on ${plural(days.filter((d) => d.chapters.length).length, 'day', 'days')}.`),
    h('div', { class: 'week-bars', role: 'img', 'aria-label': `Chapters opened in the last twelve weeks, oldest first: ${weeks.join(', ')}` },
      weeks.map((n, i) => h('span', { class: 'week-bar', title: `${i === 11 ? 'This week' : `${11 - i} weeks ago`}: ${n}`, style: `height: ${Math.round((n / top) * 100)}%` }))),
    h('p', { class: 'fine' }, 'Chapters a week, the last twelve weeks.'),
    h('p', {}, `Old Testament: ${part('OT')}. New Testament: ${part('NT')}.`),
    h('details', {}, h('summary', {}, `Books opened (${coverage.length})`),
      h('ul', { class: 'book-coverage' }, coverage.map((c) => h('li', {},
        h('span', {}, ctx.chapterLabel(module.abbreviation, c.book, 0).replace(/\s*0$/, '')),
        h('progress', { max: c.of, value: c.read, 'aria-label': `${c.read} of ${c.of}` }),
        h('span', { class: 'fine' }, `${c.read}/${c.of}`))))),
    h('p', { class: 'fine' }, 'Counted from the chapters you open. They stay in your data file and are shown to nobody.'));
}

async function history(container, ctx) {
  const stats = readingStats(ctx);
  if (stats) container.append(stats);
  const entries = ctx.user().reading.history || [];
  if (!entries.length) {
    container.append(empty('Chapters you read will be listed here.'));
    return;
  }
  const list = h('ol', { class: 'history' });
  const known = new Set(ctx.modules().map((m) => m.abbreviation));
  const groups = new Map();
  for (const entry of entries) {
    const module = known.has(entry.module) ? entry.module : ctx.module().abbreviation;
    const refs = groups.get(module) || [];
    refs.push(entry.ref);
    groups.set(module, refs);
  }
  const places = new Map();
  for (const [module, refs] of groups) {
    const resolved = await api.resolve(module, refs);
    refs.forEach((r, i) => places.set(`${module}|${r}`, resolved[i]));
  }
  for (const entry of entries) {
    const module = known.has(entry.module) ? entry.module : ctx.module().abbreviation;
    const place = places.get(`${module}|${entry.ref}`);
    if (!place) continue;
    list.append(h('li', {}, h('button', { class: 'link', onclick: () => ctx.openPlace(module, place.book, place.chapter, place.verse) },
      `${ctx.chapterLabel(module, place.book, place.chapter)}`, h('span', { class: 'muted' }, ` · ${module}`))));
  }
  container.append(list);
}

const RENDERERS = { today, prayer: renderPrayer, review: renderReview, notes, plans: renderPlans, highlights, bookmarks, history };

export async function renderStudy(container, tab, ctx) {
  const renderer = RENDERERS[tab] || today;
  try {
    await renderer(container, ctx);
  } catch (error) {
    container.append(empty(String(error)));
  }
}
