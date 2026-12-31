/** The library: what the installed material says about a passage, dictionaries, books, and the modules themselves. */

import { api, ask, onAndroid, pickFile, pickFolder, pickSave } from './api.js';
import { clear, h, withBreaks } from './dom.js';
import { openGuide } from './guide.js';
import { renderMarkup, splitRange } from './markup.js';
import { isGreek, isHebrew, transliterateGreek } from './original.js';
import { closeOverlay, openOverlay, toast } from './overlay.js';
import { compareOsis, formatReference, splitOsis } from './reference.js';
import { mapTab, placesSection, timelineTab } from './atlas.js';
import { referencesCanvas } from './graph.js';
import { peopleSection, peopleTab } from './people.js';
import { synopsisTab } from './synopsis.js';
import { FILTER_COLORS } from './filters.js';
import { changedWords, markChanged } from './diff.js';

export const LIBRARY_TABS = [
  { id: 'passage', label: 'This passage' },
  { id: 'word', label: 'Word', words: true },
  { id: 'dictionary', label: 'Dictionary', kind: 'dictionary' },
  { id: 'books', label: 'Books', kind: 'book' },
  { id: 'synopsis', label: 'Synopsis', kind: 'harmony' },
  { id: 'people', label: 'People', kind: 'people' },
  { id: 'map', label: 'Map', kind: 'atlas' },
  { id: 'timeline', label: 'Timeline', kind: 'atlas' },
  { id: 'installed', label: 'Installed' },
];

export const KIND_LABELS = {
  bible: ['Bible', 'Bibles'],
  commentary: ['Commentary', 'Commentaries'],
  crossrefs: ['Cross-references', 'Cross-references'],
  dictionary: ['Dictionary or lexicon', 'Dictionaries and lexicons'],
  book: ['Book', 'Books'],
  apparatus: ['Critical apparatus', 'Critical apparatuses'],
  harmony: ['Harmony of the Gospels', 'Harmonies of the Gospels'],
  atlas: ['Atlas of places and events', 'Atlases'],
  people: ['People of the Bible', 'People of the Bible'],
};

const SCHEME_LABELS = {
  hebrew: 'Hebrew numbering',
  vulgate: 'Vulgate numbering',
  english: 'English numbering',
  lxx: 'Septuagint numbering',
  martini: 'Martini numbering',
  douay: 'Douay-Rheims numbering',
  webc: 'World English Bible numbering',
};

/** Verses shown in a preview before it offers the whole passage instead. */
const PREVIEW_VERSES = 12;

export function schemeLabel(name) {
  return SCHEME_LABELS[name] || name;
}

function empty(text) {
  return h('p', { class: 'empty-state' }, text);
}

/** Tabs worth showing: a dictionary tab only with a dictionary installed, and so on. */
export function libraryTabs(modules) {
  return LIBRARY_TABS.filter((t) => (!t.kind || modules.some((m) => m.kind === t.kind)) && (!t.words || modules.some((m) => m.words)));
}

/** Labels for internal ranges in the reader's translation, such as "Gv 3,16-18". */
async function rangeLabels(ctx, ranges) {
  const module = ctx.module();
  const refs = ranges.flatMap((r) => [r.start, r.end]);
  if (!refs.length) return [];
  let places = [];
  try {
    places = await api.resolve(module.abbreviation, refs);
  } catch {
    places = [];
  }
  return ranges.map((r, i) => {
    const a = places[i * 2];
    const b = places[i * 2 + 1];
    if (!a) {
      const s = splitOsis(r.start);
      const e = splitOsis(r.end);
      if (!s) return r.start;
      return e && e.book === s.book ? formatReference(module.language, s.book, s.chapter, s.verse, e.chapter, e.verse) : formatReference(module.language, s.book, s.chapter, s.verse);
    }
    const own = module.books.find((x) => x.osis === a.book);
    if (!b || b.book !== a.book) return formatReference(module.language, a.book, a.chapter, a.verse, a.chapter, a.verse, own?.abbrev);
    return formatReference(module.language, a.book, a.chapter, a.verse, b.chapter, b.verse, own?.abbrev);
  });
}

/** The verses of a range in the reader's translation, with a way to read them in place. */
function preview(ctx, range, anchor) {
  const next = anchor.nextElementSibling;
  if (next?.classList.contains('preview')) {
    next.remove();
    anchor.setAttribute('aria-expanded', 'false');
    return;
  }
  const module = ctx.module();
  const box = h('div', { class: 'preview', lang: module.language, dir: module.direction || 'ltr' }, h('p', { class: 'fine' }, 'Reading…'));
  anchor.after(box);
  anchor.setAttribute('aria-expanded', 'true');
  api.passage(module.abbreviation, range.start, range.end).then((verses) => {
    if (!verses.length) {
      clear(box, h('p', { class: 'fine' }, `This passage is not in ${module.abbreviation}.`));
      return;
    }
    const shown = verses.slice(0, PREVIEW_VERSES);
    clear(box,
      h('p', {}, shown.map((v) => [h('sup', { class: 'vn' }, String(v.verse)), withBreaks(v.text), ' '])),
      verses.length > shown.length ? h('p', { class: 'fine' }, `${verses.length - shown.length} more verses`) : null,
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => ctx.openRange(range.start, range.end) }, `Open in ${module.abbreviation}`)));
  }).catch((error) => clear(box, h('p', { class: 'fine' }, String(error))));
}

/** Markup handlers shared by every tab: passages preview in place, headwords open in the dictionary. */
function handlersFor(ctx, module = null) {
  return {
    onRef: (range, button) => preview(ctx, range, button),
    onKey: (key) => ctx.openEntry?.(module, key),
  };
}

/** Adds a visual filter, or turns on the one that is already there. */
export function addFilter(ctx, kind, value, label) {
  if (!value?.trim()) return;
  const list = ctx.settings().filters || [];
  const same = list.find((f) => f.kind === kind && f.value.toLowerCase() === value.toLowerCase());
  const used = new Set(list.map((f) => f.color));
  const color = FILTER_COLORS.find((c) => !used.has(c)) || FILTER_COLORS[list.length % FILTER_COLORS.length];
  ctx.setSetting('filters', same ? list.map((f) => (f === same ? { ...f, on: true } : f)) : [...list, { id: `f${Date.now().toString(36)}`, kind, value, label, color, on: true }]);
  toast(`“${label}” is coloured in the text. Settings › Visual filters changes or removes it.`, 5000);
}

// This passage

async function crossReferences(ctx, at) {
  const section = h('section', { class: 'lib-section' }, h('h3', {}, 'Cross-references'));
  if (!ctx.modules().some((m) => m.kind === 'crossrefs')) {
    section.append(h('p', { class: 'fine' }, 'No cross-references are installed. The Treasury of Scripture Knowledge is published as a module beside each release.'));
    return section;
  }
  const sets = await api.crossrefs(at);
  const all = sets.flatMap((s) => s.groups.flatMap((g) => g.targets));
  const ranges = all.map((t) => splitRange(t)).filter(Boolean);
  const labels = await rangeLabels(ctx, ranges);
  const labelOf = new Map(all.map((t, i) => [t, labels[i]]));
  for (const set of sets) {
    const body = h('div', { class: 'groups' });
    if (!set.groups.length) body.append(h('p', { class: 'fine' }, 'Nothing for this verse.'));
    for (const group of set.groups) {
      const line = h('p', { class: 'group' }, group.label ? h('b', {}, `${group.label} `) : null);
      for (const target of group.targets) {
        const range = splitRange(target);
        if (!range) continue;
        const button = h('button', { class: 'link ref', type: 'button', 'aria-expanded': 'false' }, labelOf.get(target) || target);
        button.addEventListener('click', () => preview(ctx, range, button));
        line.append(button, ' ');
      }
      body.append(line);
    }
    section.append(h('details', { open: true }, h('summary', {}, `${set.module} · ${set.title}`), body));
  }
  if (all.length) {
    section.append(h('button', {
      type: 'button',
      class: 'quiet',
      title: 'Save the verse and its references as a canvas that GRT Graphs opens',
      onclick: () => sendReferences(ctx, at, sets, labelOf),
    }, 'Send to Graphs…'));
  }
  return section;
}

async function sendReferences(ctx, at, sets, labelOf) {
  const module = ctx.module();
  const text = async (range) => (await api.passage(module.abbreviation, range.start, range.end).catch(() => [])).slice(0, 3).map((v) => v.text).join(' ');
  const [label] = await rangeLabels(ctx, [{ start: at, end: at }]);
  const groups = [];
  for (const set of sets) {
    for (const group of set.groups) {
      const targets = [];
      for (const target of group.targets.slice(0, 40)) {
        const range = splitRange(target);
        if (range) targets.push({ label: labelOf.get(target) || target, text: await text(range) });
      }
      groups.push({ label: group.label, targets });
    }
  }
  const path = await pickSave('Send to GRT Graphs', `${label}.canvas`, [{ name: 'JSON Canvas', extensions: ['canvas'] }]);
  if (!path) return;
  try {
    await api.saveText(path, referencesCanvas({ label, text: await text({ start: at, end: at }) }, groups));
    toast('Open the file in GRT Graphs to arrange and draw on it.');
  } catch (error) {
    toast(String(error), 5000);
  }
}

function spanLabel(ctx, span, label) {
  const range = splitRange(span);
  if (!range) return label;
  const s = splitOsis(range.start);
  if (s && s.verse === 0 && s.chapter === 0) return `Introduction to ${ctx.bookName(s.book)}`;
  if (s && s.verse === 0) return `Introduction to ${ctx.bookName(s.book)} ${s.chapter}`;
  return label;
}

/** The commentaries shown side by side: the reader's choice, or the first installed. */
export function shownCommentaries(installed, library) {
  const known = new Set(installed.map((m) => m.abbreviation));
  const chosen = (library.commentaries || []).filter((c) => known.has(c));
  if (chosen.length) return chosen;
  const single = installed.find((m) => m.abbreviation === library.commentary) || installed[0];
  return single ? [single.abbreviation] : [];
}

async function commentaryColumn(ctx, at, module, shown) {
  const column = h('div', { class: 'commentary-column' });
  const setShown = (list) => {
    ctx.setSetting('library', { ...ctx.settings().library, commentaries: list, commentary: list[0] || null });
    ctx.refreshLibrary();
  };
  const step = (forward) => async () => {
    try {
      const target = await api.commentaryStep(module.abbreviation, at, forward);
      if (target) await ctx.moveTo(target);
      else toast(forward ? 'The commentary ends here.' : 'The commentary starts here.');
    } catch (error) {
      toast(String(error), 5000);
    }
  };
  column.append(h('div', { class: 'row commentary-head' },
    h('strong', { title: module.title }, module.abbreviation),
    h('span', { class: 'fine grow' }, module.title),
    h('button', { type: 'button', class: 'quiet', 'aria-label': `Previous comment in ${module.abbreviation}`, title: 'Previous comment', onclick: step(false) }, '‹'),
    h('button', { type: 'button', class: 'quiet', 'aria-label': `Next comment in ${module.abbreviation}`, title: 'Next comment', onclick: step(true) }, '›'),
    shown.length > 1
      ? h('button', { type: 'button', class: 'quiet', 'aria-label': `Close ${module.abbreviation}`, title: 'Close this commentary', onclick: () => setShown(shown.filter((c) => c !== module.abbreviation)) }, '×')
      : null));
  const entries = await api.commentary(module.abbreviation, at);
  if (!entries.length) {
    column.append(h('p', { class: 'fine' }, `${module.abbreviation} says nothing about this verse.`));
    return column;
  }
  const spans = entries.map((e) => splitRange(e.spans[0]) || { start: at, end: at });
  const labels = await rangeLabels(ctx, spans);
  const handlers = handlersFor(ctx);
  for (const [i, entry] of entries.entries()) {
    const label = spanLabel(ctx, entry.spans[0], labels[i]);
    const intro = /\.0(-|$)/.test(entry.spans[0] || '');
    const article = h('article', { class: 'entry', lang: module.language, dir: module.direction || 'ltr' }, renderMarkup(entry.body, handlers));
    column.append(intro
      ? h('details', { class: 'entry-wrap' }, h('summary', {}, label), article)
      : h('div', { class: 'entry-wrap' }, h('h4', { class: 'entry-label' }, label), article));
  }
  return column;
}

async function commentarySection(ctx, at, container) {
  const commentaries = ctx.modules().filter((m) => m.kind === 'commentary');
  const section = h('section', { class: 'lib-section' }, h('h3', {}, 'Commentary'));
  if (!commentaries.length) {
    section.append(h('p', { class: 'fine' }, 'No commentary is installed. Haydock, the Catena Aurea and the Fathers are published as modules beside each release.'));
    return section;
  }
  const shown = shownCommentaries(commentaries, ctx.settings().library);
  const others = commentaries.filter((m) => !shown.includes(m.abbreviation));
  if (others.length && shown.length < 4) {
    const add = h('select', { 'aria-label': 'Add a commentary beside' },
      h('option', { value: '' }, 'Add a commentary beside…'),
      others.map((m) => h('option', { value: m.abbreviation }, `${m.abbreviation} · ${m.title}`)));
    add.addEventListener('change', () => {
      if (!add.value) return;
      const list = [...shown, add.value];
      ctx.setSetting('library', { ...ctx.settings().library, commentaries: list, commentary: list[0] });
      ctx.refreshLibrary();
    });
    section.append(h('div', { class: 'row' }, add));
  }
  container?.closest?.('.panel')?.classList.toggle('wide', shown.length > 1);
  const columns = await Promise.all(shown.map((abbreviation) => commentaryColumn(ctx, at, commentaries.find((m) => m.abbreviation === abbreviation), shown)));
  section.append(h('div', { class: `commentary-columns${shown.length > 1 ? ' several' : ''}` }, columns));
  return section;
}

/** Entries of the dictionaries of things that cite the verse, each opening in the Dictionary tab. */
async function topicsSection(ctx, at) {
  const sets = await api.topics(at);
  if (!sets.length) return null;
  const section = h('section', { class: 'lib-section' }, h('h3', {}, 'In the dictionaries'));
  for (const set of sets) {
    section.append(h('details', { open: sets.length === 1 },
      h('summary', {}, `${set.module} · ${set.title} (${set.entries.length})`),
      h('p', { class: 'topic-list' }, set.entries.map((e) => [h('button', {
        type: 'button',
        class: 'link',
        onclick: () => ctx.openEntry?.(set.module, e.key),
      }, e.title || e.key), ' ']))));
  }
  return section;
}

async function passageTab(container, ctx) {
  const at = ctx.focus();
  if (!at) {
    container.append(empty('Open a chapter to see what the library says about it.'));
    return;
  }
  const [label] = await rangeLabels(ctx, [{ start: at, end: at }]);
  container.append(h('p', { class: 'lib-focus' }, h('strong', {}, label),
    h('span', { class: 'fine' }, ctx.hasSelection() ? ' · the selected verse' : ' · the first verse in view, or select one'), ' ',
    h('button', { type: 'button', class: 'quiet', title: 'The passage with your notes, the commentaries, the variants and the words, to print or send to GRT Paper', onclick: () => ctx.print('sheet') }, 'Study sheet…')));
  const quiet = (promise) => promise.catch(() => null);
  const [numbering, mine, refs, variants, parallels, commentary, books, topics, people, places, versions] = await Promise.all([
    quiet(numberingSection(ctx, at)), quiet(notesSection(ctx, at)), crossReferences(ctx, at), quiet(apparatusSection(ctx, at)), quiet(parallelsSection(ctx, at)),
    commentarySection(ctx, at, container), quiet(booksSection(ctx, at)), quiet(topicsSection(ctx, at)), quiet(peopleSection(ctx, at)),
    quiet(placesSection(ctx, at)), quiet(translationsSection(ctx, at))]);
  container.append(h('nav', { class: 'row fine passage-jump', 'aria-label': 'Sections of the guide' },
    [mine, refs, variants, parallels, commentary, books, topics, people, places, versions].filter(Boolean).map((s) => {
      const title = s.querySelector('h3')?.textContent;
      return title ? h('button', { type: 'button', class: 'link', onclick: () => s.scrollIntoView?.({ block: 'start' }) }, title) : null;
    })));
  container.append(...[numbering, mine, refs, variants, parallels, commentary, books, topics, people, places, versions].filter(Boolean));
}

/** The reader's notes that touch the verse. */
async function notesSection(ctx, at) {
  const notes = ctx.user().notes.filter((n) => compareOsis(n.start, at) <= 0 && compareOsis(at, n.end || n.start) <= 0);
  if (!notes.length) return null;
  return h('section', { class: 'lib-section' }, h('h3', {}, 'Your notes'),
    notes.map((n) => h('article', { class: 'card' },
      n.quote ? h('p', { class: 'note-quote' }, `“${n.quote}”`) : null,
      h('p', {}, withBreaks(n.text || '(empty)')),
      n.tags?.length ? h('p', { class: 'tags' }, n.tags.map((t) => `#${t}`).join(' ')) : null)));
}

/** Sections of the installed books, the Catechism and the Fathers among them, that cite the verse. */
async function booksSection(ctx, at) {
  const sets = await api.booksCiting(at);
  if (!sets.length) return null;
  return h('section', { class: 'lib-section' }, h('h3', {}, 'In the books'),
    sets.map((set) => h('details', { open: sets.length <= 2 },
      h('summary', {}, `${set.module} · ${set.title} (${set.total})`),
      h('ul', { class: 'cited' }, set.items.map((c) => h('li', {},
        h('button', { type: 'button', class: 'link', onclick: () => ctx.openEntry?.(set.module, c.key, c.id) }, c.title || c.key),
        c.path?.length ? h('span', { class: 'fine' }, ` · ${c.path.slice(-2).join(' › ')}`) : null))),
      set.total > set.items.length ? h('p', { class: 'fine' }, `The first ${set.items.length} of ${set.total}, in the order of the book.`) : null)));
}

/** The verse in every installed translation; words that differ from the first of the same language are marked. */
async function translationsSection(ctx, at) {
  const bibles = ctx.modules().filter((m) => m.kind === 'bible' || !m.kind);
  const current = ctx.module();
  const ordered = [current, ...bibles.filter((m) => m.abbreviation !== current.abbreviation)];
  const texts = await Promise.all(ordered.map((m) => api.verseTexts(m.abbreviation, [at]).then((t) => t[0]).catch(() => null)));
  const rows = ordered.map((m, i) => ({ m, text: texts[i] })).filter((r) => r.text);
  if (rows.length < 2) return null;
  const firstOf = new Map();
  for (const r of rows) if (!firstOf.has(r.m.language)) firstOf.set(r.m.language, r);
  return h('section', { class: 'lib-section translations' }, h('h3', {}, 'In every translation'),
    h('p', { class: 'fine' }, 'Marked: words that differ from the first translation of the same language.'),
    h('dl', { class: 'versions' }, rows.map((r) => {
      const base = firstOf.get(r.m.language);
      const marked = base !== r ? markChanged(r.text, changedWords(base.text, r.text).right).nodes : [r.text];
      return [h('dt', { title: r.m.title }, r.m.abbreviation),
        // The marks break the line into pieces, so a screen reader gets the text whole beside them.
        h('dd', { lang: r.m.language, dir: r.m.direction || 'ltr' }, base !== r
          ? [h('span', { class: 'sr-only' }, r.text), h('span', { 'aria-hidden': 'true' }, marked)] : marked)];
    })));
}

// Word

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Every occurrence as rows Grid opens: reference, form, parsing, lemma and number. */
export function occurrencesCsv(study, label) {
  const rows = [['Reference', 'Book', 'Chapter', 'Verse', 'Form', 'Parsing', 'Lemma', 'Strong']];
  for (const o of study.occurrences) {
    rows.push([label(o), o.book, o.chapter, o.verse, o.text, o.parsing, study.lemma, study.strong]);
  }
  return `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`;
}

async function wordTab(container, ctx) {
  const focus = ctx.wordFocus();
  if (!focus) {
    container.append(empty('Turn on Words in the toolbar, with SBLGNT, OSHB or a translation tagged with Strong\'s numbers, and choose a word to study it.'));
    return;
  }
  const study = await api.wordStudy(focus.module, focus.strong, focus.lemma, focus.gloss || '');
  const module = ctx.modules().find((m) => m.abbreviation === study.module);
  const language = study.strong.startsWith('H') ? 'hbo' : study.strong.startsWith('G') ? 'grc' : module?.language;
  const xlit = study.xlit || (isGreek(language) ? transliterateGreek(study.lemma) : '');
  const label = (o) => {
    const own = module?.books.find((b) => b.osis === o.book);
    return formatReference(module?.language || 'en', o.book, o.chapter, o.verse, o.chapter, o.verse, own?.abbrev);
  };
  const most = Math.max(1, ...study.books.map(([, n]) => n));
  const exportButton = h('button', {
    type: 'button',
    onclick: async () => {
      const path = await pickSave('Export the occurrences', `${study.strong || 'word'} ${study.module}.csv`, [{ name: 'CSV for GRT Grid', extensions: ['csv'] }]);
      if (!path) return;
      try {
        await api.saveText(path, occurrencesCsv(study, label));
        toast(`${study.total} occurrences exported; GRT Grid opens them with Import CSV.`, 6000);
      } catch (error) {
        toast(String(error), 5000);
      }
    },
  }, 'Export for Grid…');
  const query = study.strong ? study.strong : `lemma:${study.lemma}`;
  container.append(
    h('header', { class: 'word-head' },
      h('h3', { class: 'word-lemma', lang: language, dir: isHebrew(language) ? 'rtl' : 'ltr' }, study.lemma || focus.form),
      h('p', {}, [xlit ? h('i', {}, xlit) : null, study.strong ? ` · ${study.strong}` : null, study.gloss ? ` · ${study.gloss}` : null]),
      focus.form ? h('p', { class: 'fine' }, `${focus.form}${focus.parsing ? `: ${focus.parsing}` : ''}`) : null),
    h('div', { class: 'row' },
      h('button', { type: 'button', onclick: () => ctx.search(query) }, 'Find every occurrence'),
      study.total ? exportButton : null,
      h('button', { type: 'button', onclick: () => addFilter(ctx, 'lemma', study.strong || study.lemma, study.lemma || study.strong) }, 'Colour this word'),
      focus.short ? h('button', { type: 'button', onclick: () => addFilter(ctx, 'form', focus.short, focus.short) }, 'Colour this form') : null),
    h('section', { class: 'lib-section' },
      h('h3', {}, `${study.total} ${study.total === 1 ? 'occurrence' : 'occurrences'} in ${study.module}`),
      h('ul', { class: 'bars' }, study.books.map(([book, n]) => h('li', {},
        h('span', { class: 'bar-label' }, ctx.bookName(book)),
        h('span', { class: 'bar', style: `width: ${Math.round((n / most) * 100)}%` }),
        h('span', { class: 'bar-count' }, String(n))))),
      study.forms.length ? h('details', {}, h('summary', {}, `Forms (${study.forms.length})`),
        h('p', { lang: language, dir: isHebrew(language) ? 'rtl' : 'ltr' }, study.forms.map(([form, n]) => [h('span', { class: 'tag' }, `${form} ${n}`), ' ']))) : null),
    h('section', { class: 'lib-section' },
      h('h3', {}, 'Lexicons'),
      study.lexicon.length
        ? study.lexicon.map((l, i) => h('details', { open: i === 0 }, h('summary', {}, `${l.module} · ${l.title}`),
          h('article', { class: 'entry' }, renderMarkup(l.entry.body, handlersFor(ctx, l.module)))))
        : h('p', { class: 'fine' }, 'No installed lexicon has this word. Strong\'s dictionaries, Abbott-Smith and Brown-Driver-Briggs are published beside each release.')));
}

// Dictionary

async function dictionaryTab(container, ctx, options = {}) {
  const dictionaries = ctx.modules().filter((m) => m.kind === 'dictionary');
  if (!dictionaries.length) {
    container.append(empty('No dictionary is installed.'));
    return;
  }
  const settings = ctx.settings().library;
  const chosen = dictionaries.find((m) => m.abbreviation === (options.module || settings.dictionary)) || dictionaries[0];
  const picker = h('select', { 'aria-label': 'Dictionary' }, dictionaries.map((m) => h('option', { value: m.abbreviation }, `${m.abbreviation} · ${m.title}`)));
  picker.value = chosen.abbreviation;
  const input = h('input', { type: 'search', placeholder: 'Look up a word', 'aria-label': 'Look up a word', autocapitalize: 'none', value: options.key || '' });
  const list = h('ul', { class: 'headwords' });
  const article = h('article', { class: 'entry', lang: chosen.language, dir: chosen.direction || 'ltr', 'aria-live': 'polite' });

  const show = (row) => {
    if (!row) {
      clear(article, h('p', { class: 'fine' }, 'No entry with that headword.'));
      return;
    }
    const handlers = {
      onRef: (range, button) => preview(ctx, range, button),
      onKey: async (key) => {
        input.value = key;
        await search();
        show(await api.entryByKey(chosen.abbreviation, key));
      },
    };
    clear(article, h('h3', {}, row.title || row.key), renderMarkup(row.body, handlers));
    article.scrollIntoView?.({ block: 'nearest' });
  };

  // Answers can arrive out of order; only the latest lookup draws the list.
  let asked = 0;
  const search = async () => {
    const ticket = ++asked;
    const found = await api.lookup(chosen.abbreviation, input.value, 80);
    if (ticket !== asked) return found;
    clear(list, found.map((row) => h('li', {}, h('button', {
      type: 'button',
      class: 'link',
      onclick: async () => show(await api.entry(chosen.abbreviation, row.id)),
    }, row.title || row.key))));
    if (!found.length) list.append(h('li', { class: 'fine' }, 'Nothing starts with that.'));
    return found;
  };

  picker.addEventListener('change', () => {
    ctx.setSetting('library', { ...ctx.settings().library, dictionary: picker.value });
    ctx.refreshLibrary();
  });
  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(search, 150);
  });
  input.addEventListener('keydown', async (event) => {
    if (event.key !== 'Enter') return;
    const exact = await api.entryByKey(chosen.abbreviation, input.value);
    if (exact) show(exact);
  });
  container.append(h('div', { class: 'search-form' }, picker, input), list, article);
  const found = await search();
  if (options.id) show(await api.entry(chosen.abbreviation, options.id));
  else if (options.key) show(await api.entryByKey(chosen.abbreviation, options.key) || (found[0] && await api.entry(chosen.abbreviation, found[0].id)));
}

// Books

async function booksTab(container, ctx, options = {}) {
  const books = ctx.modules().filter((m) => m.kind === 'book');
  if (!books.length) {
    container.append(empty('No book is installed.'));
    return;
  }
  const chosen = books.find((m) => m.abbreviation === (options.module || ctx.settings().library.book)) || books[0];
  const picker = h('select', { 'aria-label': 'Book' }, books.map((m) => h('option', { value: m.abbreviation }, `${m.abbreviation} · ${m.title}`)));
  picker.value = chosen.abbreviation;
  picker.addEventListener('change', () => {
    ctx.setSetting('library', { ...ctx.settings().library, book: picker.value });
    ctx.refreshLibrary();
  });
  const trail = h('nav', { class: 'trail', 'aria-label': 'Sections' });
  const list = h('ul', { class: 'sections' });
  const article = h('article', { class: 'entry', lang: chosen.language, dir: chosen.direction || 'ltr' });
  let path = [];

  let asked = 0;
  // Only the latest section asked for is shown, and only then is it on the trail.
  const open = async (heading, above = path) => {
    const ticket = ++asked;
    const parent = heading;
    const [children, row] = await Promise.all([
      api.sections(chosen.abbreviation, parent ? parent.id : null),
      parent ? api.entry(chosen.abbreviation, parent.id) : null,
    ]);
    if (ticket !== asked) return;
    path = heading ? [...above, heading] : [];
    clear(trail,
      h('button', { type: 'button', class: 'link', onclick: () => open(null) }, chosen.abbreviation),
      path.map((p, i) => [' › ', h('button', {
        type: 'button',
        class: 'link',
        onclick: () => open(p, path.slice(0, i)),
      }, p.title || '·')]));
    clear(list, children.map((c) => h('li', {}, h('button', { type: 'button', class: 'link', onclick: () => open(c) },
      c.title || '·', c.children ? h('span', { class: 'muted' }, ` (${c.children})`) : null))));
    clear(article, row?.body ? renderMarkup(row.body, handlersFor(ctx)) : null);
  };
  container.append(picker, trail, list, article);
  await open(null);
  // A search result opens its section directly.
  if (options.id) {
    const row = await api.entry(chosen.abbreviation, options.id);
    if (row) {
      clear(list);
      clear(article, h('h3', {}, row.title || '·'), row.body ? renderMarkup(row.body, handlersFor(ctx)) : null);
    }
  }
}

/** How the verse is numbered in each installed translation, shown only where the numbers differ. */
async function numberingSection(ctx, at) {
  const bibles = ctx.modules().filter((m) => m.kind === 'bible');
  const found = await Promise.all(bibles.map((m) => api.resolve(m.abbreviation, [at]).then(([place]) => (place ? { m, place } : null)).catch(() => null)));
  const known = found.filter(Boolean);
  const key = (p) => `${p.book}.${p.chapter}.${p.verse}`;
  if (new Set(known.map((k) => key(k.place))).size < 2) return null;
  const groups = new Map();
  for (const { m, place } of known) {
    const k = key(place);
    if (!groups.has(k)) groups.set(k, { place, modules: [] });
    groups.get(k).modules.push(m);
  }
  return h('section', { class: 'lib-section numbering' }, h('h3', {}, 'Numbering'),
    h('p', { class: 'fine' }, 'This verse carries a different number in some translations, because they follow different traditions of numbering.'),
    h('ul', {}, [...groups.values()].map(({ place, modules }) => h('li', {},
      h('strong', {}, ctx.placeLabel(place, null, modules[0])), ' ',
      h('span', { class: 'fine' }, `${modules.map((m) => m.abbreviation).join(', ')} · ${schemeLabel(modules[0].versification)}`)))));
}

/** The readings of the editions where they part from the printed Greek text. */
async function apparatusSection(ctx, at) {
  const sets = await api.apparatus(at);
  if (!sets.length) return null;
  const section = h('section', { class: 'lib-section apparatus' }, h('h3', {}, 'Variants'));
  for (const set of sets) {
    const legend = set.legend ? h('details', { class: 'sigla' }, h('summary', {}, 'Sigla'), renderMarkup(set.legend, handlersFor(ctx))) : null;
    section.append(h('div', { class: 'apparatus-set' },
      h('p', { class: 'fine' }, `${set.module} · ${set.title}`),
      set.items.map((item) => h('article', { class: 'entry', lang: 'grc' }, renderMarkup(item.body, handlersFor(ctx)))),
      legend));
  }
  return section;
}

const GOSPEL_ORDER = ['Matt', 'Mark', 'Luke', 'John'];

/** The parallel passages of the other Gospels, side by side in the reader's translation. */
async function parallelsSection(ctx, at) {
  const sets = await api.harmony(at);
  if (!sets.length) return null;
  const module = ctx.module();
  const section = h('section', { class: 'lib-section parallels' }, h('h3', {}, 'Parallels'));
  const here = splitOsis(at)?.book;
  for (const set of sets) {
    for (const row of set.items) {
      const ranges = row.spans.map((s) => splitRange(s)).filter(Boolean)
        .sort((a, b) => GOSPEL_ORDER.indexOf(splitOsis(a.start)?.book) - GOSPEL_ORDER.indexOf(splitOsis(b.start)?.book));
      const labels = await rangeLabels(ctx, ranges);
      const texts = await Promise.all(ranges.map((r) => api.passage(module.abbreviation, r.start, r.end).catch(() => [])));
      const alone = new Set(ranges.map((r) => splitOsis(r.start)?.book)).size === 1;
      section.append(h('div', { class: 'parallel-row' },
        h('p', { class: 'fine' }, alone ? `${row.title}: told by this Gospel alone` : row.title),
        h('div', { class: `parallel-columns${ranges.length > 1 ? ' several' : ''}` }, ranges.map((r, i) => h('div', {
          class: `parallel-column${splitOsis(r.start)?.book === here ? ' here' : ''}`,
          lang: module.language,
          dir: module.direction || 'ltr',
        },
        h('button', { type: 'button', class: 'link ref', onclick: () => ctx.openRange(r.start, r.end) }, labels[i]),
        h('p', {}, texts[i].length
          ? texts[i].slice(0, 20).map((v) => [h('sup', { class: 'vn' }, String(v.verse)), withBreaks(v.text), ' '])
          : h('span', { class: 'fine' }, `Not in ${module.abbreviation}.`)))))));
    }
    section.append(h('p', { class: 'fine' }, `${set.module} · ${set.title}`));
  }
  return section;
}

// Installed

function moduleCard(m, ctx, redraw) {
  const facts = [KIND_LABELS[m.kind]?.[0] || m.kind, m.language, m.year,
    m.kind === 'bible' || m.kind === 'commentary' || m.kind === 'crossrefs' ? schemeLabel(m.versification) : null].filter(Boolean);
  const origin = m.bundled
    ? 'Comes with the program.'
    : m.origin ? `Installed from ${m.origin.file} on ${m.origin.installed}.` : 'Installed from a file.';
  const seal = m.bundled ? null : h('p', { class: 'fine seal' }, sealText(m.origin?.seal));
  const check = m.bundled ? null : h('button', {
    type: 'button',
    class: 'link',
    onclick: async () => {
      check.disabled = true;
      try {
        seal.textContent = sealText(await api.verifyModule(m.abbreviation));
      } catch (error) {
        seal.textContent = `Not trusted: ${error}`;
        seal.classList.add('danger');
      }
      check.disabled = false;
    },
  }, 'Check the signature');
  return h('article', { class: 'card module', dataset: { module: m.abbreviation } },
    h('header', {}, h('strong', {}, `${m.abbreviation} · ${m.title}`),
      m.bundled ? null : h('button', {
        type: 'button',
        class: 'quiet danger',
        onclick: async () => {
          if (!(await ask(`Remove ${m.abbreviation} from this ${onAndroid() ? 'phone' : 'computer'}? Your notes are not affected.`))) return;
          try {
            await api.removeModule(m.abbreviation);
            await ctx.modulesChanged(null);
            redraw();
          } catch (error) {
            toast(String(error), 5000);
          }
        },
      }, 'Remove')),
    h('p', { class: 'fine' }, facts.join(' · ')),
    h('p', { class: 'fine' }, `Licence: ${m.license || 'not stated'}`),
    m.source ? h('p', { class: 'fine' }, `Source: ${m.source}`) : null,
    h('p', { class: 'fine' }, `${origin} File: ${m.fileName}`),
    seal, check,
    m.summary ? h('p', { class: 'fine' }, m.summary) : null);
}

/** What the library knows of a pack's signature. */
export function sealText(seal, bundled = false) {
  if (bundled) return 'Part of the program.';
  if (!seal) return 'Signature not checked yet.';
  if (seal.state === 'signed') return `Signed by ${seal.by}, key ${fingerprint(seal.key)}.`;
  if (seal.state === 'unknown') return `Signed by a key this program does not know: ${fingerprint(seal.key)}.`;
  return 'Not signed: nothing says who made it.';
}

function fingerprint(key) {
  return (key || '').slice(0, 16).match(/.{1,4}/g)?.join(' ') || '';
}

function installedTab(container, ctx) {
  const draw = () => {
    clear(container);
    const install = h('button', {
      type: 'button',
      class: 'primary',
      onclick: async () => {
        const path = await pickFile('Install a module', [{ name: 'GRT Bible module', extensions: ['grtb'] }]);
        if (!path) return;
        install.disabled = true;
        toast('Checking the module…', 8000);
        try {
          const info = await api.installModule(path);
          toast(`${info.abbreviation} installed: ${info.summary}`, 6000);
          await ctx.modulesChanged(info.kind === 'bible' ? info.abbreviation : null);
          draw();
        } catch (error) {
          toast(String(error), 8000);
        } finally {
          install.disabled = false;
        }
      },
    }, 'Install a .grtb file…');
    container.append(
      h('div', { class: 'row' }, install,
        h('button', { type: 'button', onclick: () => importDialog(ctx) }, 'Convert a SWORD or USFM module…')),
      h('p', { class: 'fine' },
        onAndroid() ? 'The file picker shows every file, because .grtb is not a type Android knows. ' : '',
        h('button', { type: 'button', class: 'link', onclick: () => openGuide() }, 'How to find and install modules')));
    for (const [kind, [, plural]] of Object.entries(KIND_LABELS)) {
      const modules = ctx.modules().filter((m) => m.kind === kind);
      if (!modules.length) continue;
      container.append(h('h3', { class: 'kind-head' }, `${plural} (${modules.length})`), ...modules.map((m) => moduleCard(m, ctx, draw)));
    }
  };
  draw();
}

const RENDERERS = { passage: passageTab, word: wordTab, dictionary: dictionaryTab, books: booksTab, synopsis: synopsisTab, people: peopleTab, map: mapTab, timeline: timelineTab, installed: installedTab };

export async function renderLibrary(container, tab, ctx, options = {}) {
  const renderer = RENDERERS[tab] || passageTab;
  try {
    await renderer(container, ctx, options);
  } catch (error) {
    container.append(empty(String(error)));
  }
}

// Converting a SWORD or USFM module

function field(label, control, note = null) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, note ? h('span', { class: 'fine' }, note) : null);
}

export function importDialog(ctx) {
  const body = h('div', { class: 'import' });
  const status = h('p', { class: 'fine', 'aria-live': 'polite' });

  const chooseStep = () => {
    const android = onAndroid();
    clear(body,
      h('h2', {}, 'Convert a module'),
      h('p', {}, android
        ? 'Choose a SWORD module as a ZIP, or USFM files as a ZIP or a single file. Bibles, commentaries, dictionaries and books are all read. Only import texts you have the right to use.'
        : 'Choose a SWORD module (a ZIP or its folder) or USFM files (a ZIP, a folder or a single file). Bibles, commentaries, dictionaries and books are all read. Only import texts you have the right to use.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: async () => inspect(await pickFile('Choose a module file', [{ name: 'SWORD or USFM', extensions: ['zip', 'usfm', 'sfm'] }])) }, 'Choose a file…'),
        android ? null : h('button', { type: 'button', onclick: async () => inspect(await pickFolder('Choose a module folder')) }, 'Choose a folder…')),
      status);
  };

  const inspect = async (path) => {
    if (!path) return;
    status.textContent = 'Reading the file… a large commentary takes a few seconds.';
    try {
      formStep(path, await api.inspectImport(path));
    } catch (error) {
      status.textContent = String(error);
    }
  };

  const formStep = (path, found) => {
    const abbreviation = h('input', { type: 'text', value: found.abbreviation, maxlength: 10, required: true });
    const title = h('input', { type: 'text', value: found.title, required: true });
    const language = h('input', { type: 'text', value: found.language, placeholder: 'it, en, la…', maxlength: 8, required: true });
    const kind = h('select', {}, found.kinds.map((k) => h('option', { value: k }, KIND_LABELS[k]?.[0] || k)));
    kind.value = found.moduleKind;
    const byVerse = found.moduleKind !== 'dictionary' && found.moduleKind !== 'book';
    const best = found.ranking[0]?.[0];
    const scheme = h('select', {}, found.ranking.map(([name, score]) =>
      h('option', { value: name }, `${schemeLabel(name)}${name === best && found.moduleKind === 'bible' ? ' (best fit)' : ''}${score ? `, ${score} mismatches` : ''}`)));
    if (!found.ranking.some(([name]) => name === found.versification)) scheme.append(h('option', { value: found.versification }, schemeLabel(found.versification)));
    scheme.value = found.versification;
    const go = h('button', { type: 'button', class: 'primary' }, 'Import');
    const result = h('p', { class: 'fine', 'aria-live': 'polite' });
    go.addEventListener('click', async () => {
      go.disabled = true;
      result.textContent = 'Converting… this can take a minute.';
      try {
        const info = await api.importModule(path, {
          abbreviation: abbreviation.value.trim(),
          title: title.value.trim(),
          language: language.value.trim(),
          versification: scheme.value,
          kind: kind.value,
        });
        closeOverlay();
        toast(`${info.abbreviation} installed. ${info.summary}`, 6000);
        ctx.modulesChanged(info.kind === 'bible' ? info.abbreviation : null);
      } catch (error) {
        result.textContent = String(error);
        go.disabled = false;
      }
    });
    const what = found.moduleKind === 'bible'
      ? `${found.kind === 'sword' ? 'SWORD module' : 'USFM text'} with ${found.books} books of the canon.`
      : `SWORD ${(KIND_LABELS[found.moduleKind]?.[0] || found.moduleKind).toLowerCase()} with ${found.entries} entries.`;
    clear(body,
      h('h2', {}, 'Convert a module'),
      h('p', {}, what),
      found.warnings.length ? h('details', {}, h('summary', {}, `${found.warnings.length} notes from the converter`), h('ul', {}, found.warnings.map((w) => h('li', {}, w)))) : null,
      found.kinds.length > 1 ? field('Read it as', kind, 'A commentary made mostly of references, such as the Treasury of Scripture Knowledge, works best as cross-references.') : null,
      field('Abbreviation', abbreviation, 'Shown in lists and in copied references.'),
      field('Title', title),
      field('Language code', language),
      byVerse ? field('Verse numbering', scheme, 'Notes, highlights and references land on the right verse only if this is right.') : null,
      h('div', { class: 'row' }, h('button', { type: 'button', onclick: chooseStep }, 'Back'), go),
      result);
  };

  chooseStep();
  openOverlay(body, { label: 'Convert a module' });
}

export { rangeLabels, preview };
