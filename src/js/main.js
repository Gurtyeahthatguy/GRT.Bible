/** Starts the program and ties the pieces together. */

import { api, setPlatform } from './api.js';
import { BY_OSIS, nameIn } from './books.js';
import { copyHtml, copyText } from './copy.js';
import { $, $$, clear, debounce, h } from './dom.js';
import { openNavigator } from './navigator.js';
import { closeOverlay, isOpen, toast } from './overlay.js';
import { openPalette } from './palette.js';
import { libraryTabs, renderLibrary } from './library.js';
import { askAboutVideos, openPreferences } from './preferences.js';
import { closePrint, openPrint, printPreviewOpen } from './print.js';
import { renderChapter, renderInterlinear, renderParallel } from './reader.js';
import { buildSheet } from './sheet.js';
import { compareOsis, formatReference, splitOsis } from './reference.js';
import { renderSearch } from './search.js';
import { applyAppearance, HIGHLIGHT_COLORS, normalise } from './settings.js';
import { renderStudy, STUDY_TABS } from './study.js';
import { dayOf, logChapter } from './stats.js';
import { openSection } from './prayer.js';
import { feedWidget } from './widget.js';
import { colourSearches, wantsWords } from './filters.js';
import { memorise } from './review.js';
import { setupImmersive } from './immersive.js';
import { openVerseImage } from './verse-image.js';
import { anchorsByVerse, renderVideos } from './videos.js';

/** Immersive reading, set up when the interface is bound. */
let immersive = null;

const HISTORY_LIMIT = 100;

const state = {
  version: '',
  platform: '',
  /** Every installed module; `modules` are the Bibles among them. */
  all: [],
  modules: [],
  settings: normalise({}),
  user: null,
  module: null,
  book: 'Gen',
  chapter: 1,
  data: null,
  parallel: null,
  selection: [],
  anchor: null,
  /** Words selected inside one verse, which a new note is anchored to. */
  phrase: null,
  panel: null,
  studyTab: 'today',
  libraryTab: 'passage',
  /** The chapter word by word, when the interlinear is on and the module has words. */
  words: null,
  /** The word being studied in the library. */
  wordFocus: null,
};

export function normaliseUser(raw) {
  const user = raw && typeof raw === 'object' ? raw : {};
  return {
    reading: {
      current: user.reading?.current ?? null,
      history: Array.isArray(user.reading?.history) ? user.reading.history : [],
    },
    notes: Array.isArray(user.notes) ? user.notes.filter((n) => n && typeof n === 'object').map((n) => ({
      ...n,
      tags: Array.isArray(n.tags) ? n.tags : [],
      links: Array.isArray(n.links) ? n.links : [],
      quote: typeof n.quote === 'string' ? n.quote : '',
      module: typeof n.module === 'string' ? n.module : '',
    })) : [],
    highlights: Array.isArray(user.highlights) ? user.highlights : [],
    bookmarks: Array.isArray(user.bookmarks) ? user.bookmarks : [],
    saved_videos: Array.isArray(user.saved_videos) ? user.saved_videos : [],
    video_lists: Array.isArray(user.video_lists) ? user.video_lists : [],
    video_anchors: Array.isArray(user.video_anchors) ? user.video_anchors : [],
    saved_searches: Array.isArray(user.saved_searches) ? user.saved_searches : [],
    plans: Array.isArray(user.plans) ? user.plans.filter((p) => p && typeof p.plan === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.start))
      .map((p) => ({ plan: p.plan, start: p.start, done: Array.isArray(p.done) ? p.done.filter(Number.isInteger) : [] })) : [],
    journal: Array.isArray(user.journal) ? user.journal.filter((j) => j && typeof j.id === 'string') : [],
    cards: Array.isArray(user.cards) ? user.cards.filter((c) => c && typeof c.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.due)) : [],
    days: Array.isArray(user.days) ? user.days.filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.day)).map((d) => ({ ...d, chapters: Array.isArray(d.chapters) ? d.chapters : [] })) : [],
  };
}

/** Bibles first, the way the translation list wants them. */
function setModules(all) {
  state.all = all.map((m) => (m.kind ? m : { ...m, kind: 'bible' }));
  state.modules = state.all.filter((m) => m.kind === 'bible');
}

const moduleInfo = (abbr = state.module) => state.modules.find((m) => m.abbreviation === abbr) || null;

function bookName(module, osis) {
  const own = module?.books.find((b) => b.osis === osis);
  return own ? own.name : nameIn(osis, module?.language || 'en')[0];
}

function newId(prefix) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// Saving

const saveUserSoon = debounce(async () => {
  try {
    await api.saveUser(state.user);
  } catch (error) {
    toast(`Your data could not be saved: ${error}`, 6000);
  }
}, 1000);

const saveSettingsSoon = debounce(async () => {
  try {
    await api.saveSettings(state.settings);
  } catch (error) {
    toast(`Settings could not be saved: ${error}`, 6000);
  }
}, 400);

function setSetting(key, value) {
  const before = state.settings;
  state.settings = normalise({ ...before, [key]: value });
  applyAppearance(state.settings);
  saveSettingsSoon();
  if (['layout', 'verseNumbers', 'titles', 'sourceNotes', 'original', 'syntax', 'redLetters'].includes(key)) render();
  if (key === 'summaries' && state.data) openPlace(state.module, state.book, state.chapter);
  if (key === 'filters') refilter();
  if (key === 'videos') {
    $('#btn-videos').hidden = state.settings.videos !== true;
    if (!state.settings.videos && state.panel === 'videos') hidePanel();
    render();
  }
}

/** Martini's summary of the same chapter, for a translation that has none of its own. */
async function borrowedSummary(info, data) {
  const lender = moduleInfo('MAR');
  if (!state.settings.summaries || !lender || info.abbreviation === lender.abbreviation) return null;
  if (data.titles.some((t) => t.kind === 'summary') || !data.verses.length) return null;
  try {
    const [place] = await api.resolve(lender.abbreviation, [data.verses[0].canon]);
    if (!place) return null;
    const other = await api.chapter(lender.abbreviation, place.book, place.chapter);
    const text = other.titles.filter((t) => t.kind === 'summary').map((t) => t.text).join(' ');
    return text ? { text, module: lender.abbreviation, language: lender.language, label: `${bookName(lender, place.book)} ${place.chapter}` } : null;
  } catch {
    return null;
  }
}

/** Draws the chapter again under the new filters, loading its words if a filter needs them. */
async function refilter() {
  const info = moduleInfo();
  if (!state.data || !info) return;
  const at = state.data;
  const words = !state.words && !state.parallel && info.words && wantsWords(state.settings)
    ? await api.chapterWords(info.abbreviation, state.book, state.chapter).catch(() => null)
    : null;
  // Another chapter opened meanwhile brought its own words.
  if (state.data !== at) return;
  state.filterWords = words;
  render();
}

// Reading position

function visit(ref) {
  const [book, chapter] = ref.split('.');
  const history = state.user.reading.history.filter((p) => {
    const [b, c] = p.ref.split('.');
    return !(b === book && c === chapter);
  });
  history.unshift({ module: state.module, ref, offset: 0 });
  state.user.reading.history = history.slice(0, HISTORY_LIMIT);
  logChapter(state.user.days, dayOf(), `${book}.${chapter}`);
}

function topVerse() {
  const reader = $('#reader');
  const top = reader.getBoundingClientRect().top;
  for (const el of $$('.verse[data-canon]', reader)) {
    const box = el.getBoundingClientRect();
    if (box.bottom > top + 4) {
      const offset = box.height > 0 ? Math.min(1, Math.max(0, (top - box.top) / box.height)) : 0;
      return { canon: el.dataset.canon, verse: Number(el.dataset.verse), offset };
    }
  }
  return null;
}

const trackPosition = debounce(() => {
  if (!state.data) return;
  const found = topVerse();
  if (!found) return;
  state.user.reading.current = { module: state.module, ref: found.canon, offset: Number(found.offset.toFixed(3)) };
  saveUserSoon();
}, 600);

function scrollToVerse(verse, offset = 0) {
  const reader = $('#reader');
  if (!verse) {
    reader.scrollTop = 0;
    return;
  }
  const el = $(`.verse[data-verse="${verse}"]`, reader);
  if (!el) return;
  const header = $('.parallel thead', reader);
  const covered = header ? header.getBoundingClientRect().height : 0;
  const delta = el.getBoundingClientRect().top - reader.getBoundingClientRect().top;
  reader.scrollTop += delta - 12 - covered + el.getBoundingClientRect().height * offset;
}

// Opening chapters

/** Only the latest chapter asked for is shown, however the answers arrive. */
let opening = 0;

async function openPlace(module, book, chapter, verse = null, verseEnd = null, { offset = 0, select = false } = {}) {
  const ticket = ++opening;
  let info = moduleInfo(module) || moduleInfo(state.settings.module) || state.modules[0];
  if (!info) return;
  if (!info.books.some((b) => b.osis === book)) {
    toast(`${info.abbreviation} does not contain ${bookName(info, book)}.`);
    book = info.books[0].osis;
    chapter = 1;
    verse = null;
  }
  let data;
  try {
    data = await api.chapter(info.abbreviation, book, chapter);
  } catch (error) {
    if (ticket === opening) toast(String(error), 5000);
    return;
  }
  let parallel = null;
  if (state.settings.parallel.enabled) {
    const others = state.settings.parallel.modules.filter((m) => m !== info.abbreviation && moduleInfo(m));
    if (others.length) {
      try {
        parallel = await api.parallel([info.abbreviation, ...others], data.book, data.chapter);
      } catch (error) {
        toast(String(error), 5000);
      }
    }
  }
  let words = null;
  let filterWords = null;
  if (state.settings.interlinear && info.words && !parallel) {
    try {
      words = await api.chapterWords(info.abbreviation, data.book, data.chapter);
    } catch (error) {
      toast(String(error), 5000);
    }
  } else if (info.words && !parallel && wantsWords(state.settings)) {
    filterWords = await api.chapterWords(info.abbreviation, data.book, data.chapter).catch(() => null);
  }
  const summary = parallel ? null : await borrowedSummary(info, data);
  if (ticket !== opening) return;
  state.module = info.abbreviation;
  state.book = data.book;
  state.chapter = data.chapter;
  state.data = data;
  state.parallel = parallel;
  state.words = words;
  state.filterWords = filterWords;
  state.summary = summary;
  if (state.settings.module !== info.abbreviation) setSetting('module', info.abbreviation);
  state.selection = [];
  state.anchor = null;
  state.phrase = null;
  if (data.verses.length) visit(data.verses[0].canon);
  render();
  if (state.panel === 'library' && state.libraryTab === 'passage') refreshLibrarySoon();
  scrollToVerse(verse, offset);
  if (select && verse) {
    const last = verseEnd && verseEnd >= verse ? verseEnd : verse;
    state.selection = data.verses.map((v) => v.verse).filter((v) => v >= verse && v <= last);
    state.anchor = verse;
    showSelection();
  } else if (verse) {
    const el = $(`.verse[data-verse="${verse}"]`);
    if (el) {
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1600);
    }
  }
  updateToolbar();
  trackPosition();
  if (state.panel === 'videos') refreshPanel();
}

async function openCanon(ref, module = state.module) {
  const [place] = await api.resolve(module, [ref]);
  // A translation without this book still opens, at its first book, and says why.
  if (place) await openPlace(module, place.book, place.chapter, place.verse);
  else await openPlace(module, state.book, state.chapter);
}

function render() {
  const reader = $('#reader');
  const info = moduleInfo();
  if (!state.data || !info) return;
  const scroll = reader.scrollTop;
  let content;
  if (state.words) {
    content = renderInterlinear({ data: state.data, words: state.words, module: info, bookName: bookName(info, state.book), settings: state.settings });
  } else if (state.parallel) {
    const modules = state.parallel.modules.map((m) => moduleInfo(m));
    const names = modules.map((m) => bookName(m, state.book));
    content = renderParallel({ data: state.parallel, modules, bookNames: names, settings: state.settings });
  } else {
    content = renderChapter({
      data: state.data,
      module: info,
      bookName: bookName(info, state.book),
      settings: state.settings,
      user: state.user,
      videos: state.settings.videos ? chapterVideoIds() : [],
      anchors: state.settings.videos ? anchorsByVerse(state.user.video_anchors, state.data.verses) : new Map(),
      words: state.filterWords,
      summary: state.summary,
    });
  }
  const head = content.querySelector?.('.chapter-head');
  if (head) {
    head.append(h('button', { type: 'button', class: 'quiet immersive-toggle', 'aria-label': 'Immersive reading', title: 'Immersive reading (F11)', onclick: () => immersive.toggle() }, '⛶'));
  }
  const next = state.data.next;
  if (next && !state.words && !state.parallel) {
    content.append(h('nav', { class: 'chapter-next', 'aria-label': 'Next chapter' },
      h('button', { type: 'button', class: 'link', onclick: () => goRelative('next') }, `${bookName(info, next.book)} ${next.chapter} ›`)));
  }
  clear(reader, content);
  reader.scrollTop = scroll;
  showSelection();
  immersive?.refresh();
  if (!state.words && !state.parallel) colourSearches(content, ctx, info, state.book, state.chapter).catch(() => {});
}

function updateToolbar() {
  const info = moduleInfo();
  $('#btn-location').textContent = `${bookName(info, state.book)} ${state.chapter}`;
  $('#btn-prev').disabled = !state.data?.prev;
  $('#btn-next').disabled = !state.data?.next;
  $('#module-picker').value = state.module;
  $('#module-label').textContent = state.module;
  $('#btn-parallel').setAttribute('aria-pressed', state.settings.parallel.enabled ? 'true' : 'false');
  $('#btn-words').hidden = !info?.words;
  $('#btn-words').setAttribute('aria-pressed', state.settings.interlinear && info?.words ? 'true' : 'false');
  document.title = `${bookName(info, state.book)} ${state.chapter} · ${state.module} · GRT Bible`;
  drawParallelBar();
}

function fillModulePicker() {
  clear($('#module-picker'), state.modules.map((m) => h('option', { value: m.abbreviation }, `${m.abbreviation} · ${m.title}`)));
}

function drawParallelBar() {
  const bar = $('#parallel-bar');
  bar.hidden = !state.settings.parallel.enabled;
  if (bar.hidden) return;
  const chosen = new Set(state.settings.parallel.modules);
  clear(bar,
    h('span', { class: 'muted' }, 'Compare with'),
    state.modules.filter((m) => m.abbreviation !== state.module).map((m) => {
      const box = h('input', { type: 'checkbox', value: m.abbreviation });
      box.checked = chosen.has(m.abbreviation);
      box.addEventListener('change', () => {
        let list = state.settings.parallel.modules.filter((x) => x !== m.abbreviation);
        if (box.checked) list = [...list, m.abbreviation].slice(-3);
        setSetting('parallel', { ...state.settings.parallel, enabled: true, modules: list });
        reopen();
      });
      return h('label', { class: 'check', title: m.title }, box, h('span', {}, m.abbreviation));
    }),
    differencesToggle());
}

function differencesToggle() {
  const box = h('input', { type: 'checkbox' });
  box.checked = state.settings.parallel.differences;
  box.addEventListener('change', () => {
    setSetting('parallel', { ...state.settings.parallel, differences: box.checked });
    reopen();
  });
  return h('label', { class: 'check differences', title: 'Mark the words that part from the first column, in translations of the same language' }, box, h('span', {}, 'Differences'));
}

function reopen() {
  const found = topVerse();
  openPlace(state.module, state.book, state.chapter, found?.verse ?? null, null, { offset: found?.offset ?? 0 });
}

// Selection

/** Tabs reached with Tab once, then moved through with the arrow keys, Home and End. */
function tabList(label, tabs, current, pick) {
  const nav = h('nav', { class: 'tabs', role: 'tablist', 'aria-label': label }, tabs.map((t) => h('button', {
    type: 'button',
    role: 'tab',
    'aria-selected': t.id === current ? 'true' : 'false',
    tabindex: t.id === current ? '0' : '-1',
    dataset: { tab: t.id },
    onclick: () => pick(t.id),
  }, t.label)));
  nav.addEventListener('keydown', (event) => {
    const keys = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity };
    if (!(event.key in keys)) return;
    event.preventDefault();
    event.stopPropagation();
    const at = tabs.findIndex((t) => t.id === current);
    const step = keys[event.key];
    const next = Number.isFinite(step) ? (at + step + tabs.length) % tabs.length : step < 0 ? 0 : tabs.length - 1;
    pick(tabs[next].id);
  });
  return nav;
}

/** The selection after clicking a verse, always one unbroken run. */
export function nextSelection(current, verse, anchor, order) {
  const at = (v) => order.indexOf(v);
  if (anchor !== null && anchor !== undefined && at(anchor) >= 0) {
    const [a, b] = [Math.min(at(anchor), at(verse)), Math.max(at(anchor), at(verse))];
    return order.slice(a, b + 1);
  }
  if (!current.length) return [verse];
  const first = at(current[0]);
  const last = at(current[current.length - 1]);
  const here = at(verse);
  if (current.includes(verse)) {
    if (current.length === 1) return [];
    if (here === first) return order.slice(first + 1, last + 1);
    if (here === last) return order.slice(first, last);
    return [verse];
  }
  if (here === first - 1) return order.slice(here, last + 1);
  if (here === last + 1) return order.slice(first, here + 1);
  return [verse];
}

/** Moves or stretches the selection from the keyboard; false when there is nothing to move. */
function moveSelection(key, stretch) {
  const order = (state.data?.verses || []).map((v) => v.verse);
  if (!order.length) return false;
  if (key === 'Enter') {
    if (state.selection.length) return false;
    const found = topVerse();
    state.selection = [found?.verse ?? order[0]];
    state.anchor = state.selection[0];
  } else {
    if (!state.selection.length) return false;
    const down = key === 'ArrowDown';
    const edge = down ? state.selection[state.selection.length - 1] : state.selection[0];
    const next = order[order.indexOf(edge) + (down ? 1 : -1)];
    if (next === undefined) return true;
    if (stretch) {
      state.selection = down ? [...state.selection, next] : [next, ...state.selection];
    } else {
      state.selection = [next];
      state.anchor = next;
    }
  }
  showSelection();
  const verse = state.selection[key === 'ArrowUp' ? 0 : state.selection.length - 1];
  $(`#reader .verse[data-verse="${verse}"]`)?.scrollIntoView?.({ block: 'nearest' });
  // A screen reader hears the selection, since the text itself does not take the focus.
  const said = (state.data.verses.find((v) => v.verse === verse)?.text || '').replace(/\n/g, ' ');
  const announce = $('#announce');
  if (announce) announce.textContent = `${selectionLabel()} selected. ${stretch ? '' : said}`.trim();
  return true;
}

function selectedVerses() {
  const set = new Set(state.selection);
  return (state.data?.verses || []).filter((v) => set.has(v.verse));
}

function selectionLabel(verses = selectedVerses()) {
  const info = moduleInfo();
  if (!verses.length) return '';
  const own = info.books.find((b) => b.osis === state.book);
  return formatReference(info.language, state.book, state.chapter, verses[0].verse, state.chapter, verses[verses.length - 1].verse, own?.abbrev);
}

function showSelection() {
  const set = new Set(state.selection);
  for (const el of $$('#reader .verse[data-verse]')) {
    el.classList.toggle('selected', set.has(Number(el.dataset.verse)));
  }
  const bar = $('#selection-bar');
  const verses = selectedVerses();
  // Verses no longer on the page select nothing.
  if (!verses.length) {
    state.selection = [];
    bar.hidden = true;
    return;
  }
  const first = verses[0];
  const last = verses[verses.length - 1];
  const bookmarked = state.user.bookmarks.some((b) => b.ref === first.canon);
  if (state.panel === 'library' && state.libraryTab === 'passage') refreshLibrarySoon();
  if (state.panel === 'videos') refreshPanelSoon();
  const phrase = state.phrase && verses.length === 1 && state.phrase.verse === first.verse ? state.phrase.quote : '';
  clear(bar,
    h('span', { class: 'selection-label' }, selectionLabel(verses), phrase ? h('span', { class: 'fine' }, ` · “${phrase.length > 40 ? `${phrase.slice(0, 40)}…` : phrase}”`) : null),
    h('button', { onclick: () => copySelection() }, 'Copy'),
    h('span', { class: 'swatches', role: 'group', 'aria-label': 'Highlight' },
      HIGHLIGHT_COLORS.map((color) => h('button', { class: `swatch hl-${color}`, 'aria-label': `Highlight ${color}`, title: `Highlight ${color}`, onclick: () => highlight(color) })),
      h('button', { class: 'swatch none', 'aria-label': 'Remove highlight', title: 'Remove highlight', onclick: () => highlight(null) })),
    h('button', {
      onclick: () => {
        const phrase = state.phrase && verses.length === 1 && state.phrase.verse === first.verse ? state.phrase.quote : '';
        const note = { id: newId('n'), start: first.canon, end: last.canonEnd, text: '', tags: [], links: [], quote: phrase, module: phrase ? state.module : '' };
        state.phrase = null;
        state.user.notes.push(note);
        saveUserSoon();
        render();
        state.studyTab = 'notes';
        showPanel('study').then(() => {
          const area = $(`textarea[data-note="${note.id}"]`);
          if (area) {
            area.scrollIntoView?.({ block: 'nearest' });
            area.focus();
          }
        });
      },
    }, 'Note'),
    h('button', {
      'aria-pressed': bookmarked ? 'true' : 'false',
      onclick: () => {
        if (bookmarked) state.user.bookmarks = state.user.bookmarks.filter((b) => b.ref !== first.canon);
        else state.user.bookmarks.push({ id: newId('b'), ref: first.canon, label: '' });
        saveUserSoon();
        render();
        refreshPanel();
      },
    }, bookmarked ? 'Bookmarked' : 'Bookmark'),
    h('button', {
      title: 'Learn these verses by heart, with a review that comes back as you need it',
      onclick: () => {
        const added = memorise(state.user, first.canon, last.canonEnd);
        if (added) saveUserSoon();
        toast(added ? 'Added to Study › Review.' : 'Already in Study › Review.');
        if (state.panel === 'study') refreshPanel();
      },
    }, 'Memorise'),
    h('button', {
      title: 'Cross-references and commentary on these verses',
      onclick: () => {
        state.libraryTab = 'passage';
        showPanel('library');
      },
    }, 'References'),
    h('button', { title: 'Print these verses', onclick: () => print('selection') }, 'Print'),
    h('button', {
      title: 'A picture of these verses, to save as PNG',
      onclick: () => openVerseImage({
        text: phrase || verses.map((v) => v.text).join(' ').replace(/\n/g, ' '),
        reference: `${selectionLabel(verses)} (${state.module})`,
        rtl: moduleInfo()?.direction === 'rtl',
        lastChoice: state.settings.verseImage,
        remember: (choice) => setSetting('verseImage', choice),
      }),
    }, 'Picture'),
    h('button', { class: 'quiet', 'aria-label': 'Clear selection', onclick: clearSelection }, 'Close'));
  bar.hidden = false;
}

function clearSelection() {
  state.selection = [];
  state.anchor = null;
  showSelection();
  if (state.panel === 'library' && state.libraryTab === 'passage') refreshLibrarySoon();
  if (state.panel === 'videos') refreshPanelSoon();
}

/** Highlights with the selected verses taken out: one that runs past them keeps its parts on either side. */
export function cutHighlights(highlights, order, first, last) {
  const start = first.canon;
  const end = last.canonEnd;
  const before = order[order.indexOf(first) - 1]?.canonEnd;
  const after = order[order.indexOf(last) + 1]?.canon;
  const out = [];
  for (const x of highlights) {
    if (compareOsis(x.end, start) < 0 || compareOsis(x.start, end) > 0) {
      out.push(x);
      continue;
    }
    if (before && compareOsis(x.start, start) < 0) out.push({ ...x, end: before });
    if (after && compareOsis(x.end, end) > 0) out.push({ ...x, start: after });
  }
  return out;
}

function highlight(color) {
  const verses = selectedVerses();
  if (!verses.length) return;
  const start = verses[0].canon;
  const end = verses[verses.length - 1].canonEnd;
  state.user.highlights = cutHighlights(state.user.highlights, state.data.verses, verses[0], verses[verses.length - 1]);
  if (color) state.user.highlights.push({ start, end, color });
  saveUserSoon();
  render();
  refreshPanel();
}

/** Text and, for programs that take it, the same quotation as HTML. */
let pendingCopy = null;

async function writeClipboard(text, html = null) {
  if (html) {
    // The copy event carries both forms; the asynchronous clipboard is not always allowed to.
    pendingCopy = { text, html };
    const done = document.execCommand?.('copy');
    pendingCopy = null;
    if (done) return;
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = h('textarea', { class: 'sr-only' });
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

function copyArgs(verses, excerpt = null) {
  const info = moduleInfo();
  const own = info.books.find((b) => b.osis === state.book);
  return {
    verses: verses.map((v) => ({ chapter: state.chapter, verse: v.verse, text: v.text })),
    excerpt,
    book: state.book,
    language: info.language,
    abbrev: own?.abbrev,
    module: info.abbreviation,
    options: state.settings.copy,
  };
}

function copyPayload(verses, excerpt = null) {
  return copyText(copyArgs(verses, excerpt));
}

async function copySelection() {
  const verses = selectedVerses();
  if (!verses.length) return false;
  await writeClipboard(copyPayload(verses), copyHtml(copyArgs(verses)));
  toast(`Copied ${selectionLabel(verses)}`);
  return true;
}

/** What the reader selected with the mouse, as verses and clean text. */
function textSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const reader = $('#reader');
  const range = selection.getRangeAt(0);
  if (!reader.contains(range.commonAncestorContainer)) return null;
  const numbers = $$('.verse[data-verse]', reader).filter((el) => selection.containsNode(el, true)).map((el) => Number(el.dataset.verse));
  if (!numbers.length) return null;
  const fragment = range.cloneContents();
  for (const el of fragment.querySelectorAll('.vn, .fn-ref, .marker, .notes, .chapter-head')) el.remove();
  const set = new Set(numbers);
  const verses = state.data.verses.filter((v) => set.has(v.verse));
  return { verses, excerpt: fragment.textContent.replace(/\s+/g, ' ').trim() };
}

/** Words selected inside the text of a single verse, without its number or markers. */
function phraseSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const verseOf = (node) => (node.nodeType === 1 ? node : node.parentElement)?.closest?.('#reader .verse[data-verse]');
  const verse = verseOf(range.startContainer);
  if (!verse || verse !== verseOf(range.endContainer)) return null;
  const fragment = range.cloneContents();
  for (const el of fragment.querySelectorAll('.vn, .fn-ref, .marker')) el.remove();
  const quote = fragment.textContent.replace(/\s+/g, ' ').trim();
  return quote.length >= 2 && quote.length <= 300 ? { verse: Number(verse.dataset.verse), quote } : null;
}

/** A quick horizontal stroke turns the page: to the left for the next chapter, to the right for the previous. */
export function swipeDirection(start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (end.at - start.at > 600 || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) / 2) return null;
  return dx < 0 ? 'next' : 'prev';
}

// Layers the Android back button closes, topmost first

const back = { listener: null, queue: Promise.resolve() };

function layerOpen() {
  return printPreviewOpen() || isOpen() || !$('#selection-bar').hidden || !$('#panel').hidden;
}

function closeTopLayer() {
  if (!layerOpen() && immersive?.active()) immersive.toggle(false);
  else if (printPreviewOpen()) closePrint();
  else if (isOpen()) closeOverlay();
  else if (state.selection.length) clearSelection();
  else if (state.panel) hidePanel();
}

/** Listens to the back button only while something is open, so with nothing open it leaves the program. */
function syncBackButton() {
  const app = window.__TAURI__?.app;
  if (state.platform !== 'android' || !app?.onBackButtonPress) return;
  back.queue = back.queue.then(async () => {
    if (layerOpen() && !back.listener) {
      back.listener = await app.onBackButtonPress(closeTopLayer);
    } else if (!layerOpen() && back.listener) {
      const listener = back.listener;
      back.listener = null;
      await listener.unregister();
    }
  }).catch(() => {});
}

// Panel

async function showPanel(kind, options = {}) {
  state.panel = kind;
  if (state.settings.panel !== kind) setSetting('panel', kind);
  const panel = $('#panel');
  panel.hidden = false;
  panel.classList.remove('wide');
  const body = h('div', { class: 'panel-body' });
  const close = h('button', { class: 'quiet', 'aria-label': 'Close panel', onclick: hidePanel }, 'Close');
  const titles = { search: 'Search', study: 'Study', videos: 'Videos', library: 'Library' };
  const header = h('header', { class: 'panel-head' }, h('h2', {}, titles[kind]), close);
  const parts = [header];
  if (kind === 'library') {
    const tabs = libraryTabs(state.all);
    if (!tabs.some((t) => t.id === state.libraryTab)) state.libraryTab = 'passage';
    if (state.settings.library.tab !== state.libraryTab) setSetting('library', { ...state.settings.library, tab: state.libraryTab });
    parts.push(tabList('Library', tabs, state.libraryTab, (id) => {
      state.libraryTab = id;
      showPanel('library', { focusTab: true });
    }));
  }
  if (kind === 'study') {
    parts.push(tabList('Study', STUDY_TABS, state.studyTab, (id) => {
      state.studyTab = id;
      showPanel('study', { focusTab: true });
    }));
  }
  if (kind === 'library' || kind === 'study') body.setAttribute('role', 'tabpanel');
  parts.push(body);
  clear(panel, parts);
  if (options.focusTab) panel.querySelector('[role="tab"][aria-selected="true"]')?.focus();
  if (kind === 'search') {
    const input = renderSearch(body, ctx, options.initial || '');
    input.focus();
  } else if (kind === 'study') {
    await renderStudy(body, state.studyTab, ctx);
  } else if (kind === 'videos') {
    await renderVideos(body, ctx, options);
  } else if (kind === 'library') {
    await renderLibrary(body, state.libraryTab, libraryCtx, options);
  }
  for (const [id, k] of PANEL_BUTTONS) {
    $(id).setAttribute('aria-pressed', state.panel === k ? 'true' : 'false');
  }
}

const PANEL_BUTTONS = [['#btn-search', 'search'], ['#btn-study', 'study'], ['#btn-library', 'library'], ['#btn-videos', 'videos']];

// Redraws the tab that asked, never one the reader has moved to since.
let refreshTab = null;
const redrawLibrary = debounce(() => {
  if (state.panel === 'library' && state.libraryTab === refreshTab) showPanel('library');
}, 250);
const refreshLibrarySoon = () => {
  refreshTab = state.libraryTab;
  redrawLibrary();
};

const refreshPanelSoon = debounce(() => refreshPanel(), 250);

function hidePanel() {
  const kind = state.panel;
  const hadFocus = $('#panel').contains(document.activeElement);
  state.panel = null;
  if (state.settings.panel !== null) setSetting('panel', null);
  $('#panel').hidden = true;
  $('#reader').inert = false;
  $('header.toolbar').inert = false;
  for (const [id] of PANEL_BUTTONS) $(id).setAttribute('aria-pressed', 'false');
  // The focus was in the panel, which is gone: it goes back to the button that opened it.
  const opener = PANEL_BUTTONS.find(([, k]) => k === kind);
  if (hadFocus) $(opener ? opener[0] : '#reader').focus();
}

function togglePanel(kind, options) {
  if (state.panel === kind) hidePanel();
  else showPanel(kind, options);
}

function refreshPanel() {
  if (state.panel && state.panel !== 'search') showPanel(state.panel);
}

// The context panels and dialogs work through

const ctx = {
  module: () => moduleInfo(),
  modules: () => state.modules,
  allModules: () => state.all,
  settings: () => state.settings,
  setSetting,
  user: () => state.user,
  saveUser: () => saveUserSoon(),
  flushUser: () => api.saveUser(state.user),
  replaceUser: (data) => {
    state.user = normaliseUser(data);
    render();
    refreshPanel();
  },
  refresh: () => {
    render();
    refreshPanel();
  },
  openPlace: (module, book, chapter, verse, verseEnd) => openPlace(module, book, chapter, verse, verseEnd, { select: Boolean(verseEnd) }),
  place: () => ({ book: state.book, chapter: state.chapter }),
  testament: (osis) => BY_OSIS.get(osis)?.testament,
  placeLabel: (place, verseEnd = null, module = moduleInfo()) => {
    const own = module?.books.find((b) => b.osis === place.book);
    return formatReference(module?.language || 'en', place.book, place.chapter, place.verse, place.chapter, verseEnd ?? place.verse, own?.abbrev);
  },
  chapterLabel: (module, book, chapter) => `${bookName(moduleInfo(module), book)} ${chapter}`,
  osisLabel: (start, end = start) => {
    const a = splitOsis(start);
    const b = splitOsis(end) || a;
    if (!a) return start;
    const module = moduleInfo();
    const own = module?.books.find((x) => x.osis === a.book);
    return formatReference(module?.language || 'en', a.book, a.chapter, a.verse, b.chapter, b.verse, own?.abbrev);
  },
  chapterVideos: () => chapterVideoIds(),
  focus: () => focusRef(),
  selectionRange: () => {
    const verses = selectedVerses();
    return verses.length ? { start: verses[0].canon, end: verses[verses.length - 1].canonEnd, label: selectionLabel(verses) } : null;
  },
  openRange: (start, end) => openRange(start, end),
  openEntry: (module, key, id = null) => {
    state.libraryTab = state.all.find((m) => m.abbreviation === module)?.kind === 'book' ? 'books' : 'dictionary';
    showPanel('library', { module, key, id });
  },
  openStudy: (tab, section = null) => {
    state.studyTab = tab;
    if (section) openSection(section);
    closeOverlay();
    showPanel('study');
  },
  openLibrary: (tab, options) => {
    state.libraryTab = tab;
    closeOverlay();
    showPanel('library', options);
  },
  print: (what) => print(what),
  studyWord: (focus) => {
    state.wordFocus = focus;
    state.libraryTab = 'word';
    showPanel('library');
  },
  wordFocus: () => state.wordFocus,
  search: (query) => showPanel('search', { initial: query }),
  version: () => state.version,
  platform: () => state.platform,
  modulesChanged: async (abbreviation) => {
    const info = await api.startup();
    setModules(info.modules);
    if (state.panel === 'library') refreshLibrarySoon();
    fillModulePicker();
    const target = abbreviation && moduleInfo(abbreviation) ? abbreviation : moduleInfo(state.module) ? state.module : state.modules[0].abbreviation;
    const found = topVerse();
    if (found && target !== state.module) {
      await openCanon(found.canon, target);
    } else {
      await openPlace(target, state.book, state.chapter);
    }
  },
};

/** The verse the library speaks about: the first one selected, or the first one in view. */
function focusRef() {
  const selected = selectedVerses();
  if (selected.length) return selected[0].canon;
  return topVerse()?.canon || state.data?.verses[0]?.canon || null;
}

/** Catalogue videos and the reader's own about this chapter. */
function chapterVideoIds() {
  const ids = new Set(state.data?.videos || []);
  for (const a of anchorsByVerse(state.user.video_anchors, state.data?.verses || []).values()) {
    for (const id of a) ids.add(id);
  }
  return [...ids];
}

async function openRange(start, end) {
  const [a, b] = await api.resolve(state.module, [start, end]);
  if (!a) {
    toast(`${state.module} does not contain this passage.`);
    return;
  }
  const verseEnd = b && b.book === a.book && b.chapter === a.chapter ? b.verse : null;
  await openPlace(state.module, a.book, a.chapter, a.verse, verseEnd, { select: true });
}

/** The library sees every module, Bibles included. */
const libraryCtx = {
  ...ctx,
  // On a phone the panel covers the text, so opening a passage closes it.
  openRange: async (start, end) => {
    await openRange(start, end);
    if (window.matchMedia?.('(max-width: 640px)').matches) hidePanel();
  },
  modules: () => state.all,
  bookName: (osis) => bookName(moduleInfo(), osis),
  hasSelection: () => state.selection.length > 0,
  refreshLibrary: () => refreshLibrarySoon(),
};

/** Names for the verses the notes and the lectio journal start at, as the current translation numbers them. */
async function verseLabels() {
  const refs = [...new Set([...state.user.notes.map((n) => n.start), ...state.user.journal.map((e) => e.start)].filter(Boolean))];
  const module = moduleInfo();
  const places = refs.length ? await api.resolve(module.abbreviation, refs) : [];
  const names = new Map(refs.map((r, i) => [r, places[i] ? ctx.placeLabel(places[i]) : r]));
  return (osis) => names.get(osis) || osis;
}

function print(initial = null) {
  const info = moduleInfo();
  if (!info || !state.data) return;
  const own = info.books.find((b) => b.osis === state.book);
  const parallelModules = state.parallel ? state.parallel.modules.map((m) => moduleInfo(m)) : null;
  openPrint({
    initial,
    title: `${bookName(info, state.book)} ${state.chapter}`,
    module: info,
    data: state.data,
    bookName: bookName(info, state.book),
    settings: state.settings,
    user: state.user,
    selection: new Set(state.selection),
    parallel: state.parallel,
    modules: parallelModules,
    bookNames: parallelModules ? parallelModules.map((m) => bookName(m, state.book)) : null,
    label: (first, last) => formatReference(info.language, state.book, state.chapter, first, state.chapter, last, own?.abbrev),
    verseLabels,
    sheet: () => {
      const verses = selectedVerses();
      const all = state.data.verses;
      const range = verses.length
        ? { start: verses[0].canon, end: verses[verses.length - 1].canonEnd, title: selectionLabel(verses) }
        : { start: all[0]?.canon, end: all[all.length - 1]?.canonEnd || all[all.length - 1]?.canon, title: `${bookName(info, state.book)} ${state.chapter}` };
      return buildSheet(libraryCtx, range);
    },
  }, state.settings.print, (value) => setSetting('print', value));
}

// Commands

function goRelative(which) {
  const target = state.data?.[which];
  if (target) openPlace(state.module, target.book, target.chapter);
}

function goBook(step) {
  const books = moduleInfo().books;
  const at = books.findIndex((b) => b.osis === state.book);
  const next = books[at + step];
  if (next) openPlace(state.module, next.osis, 1);
}

function palette() {
  openPalette({
    module: moduleInfo(),
    onGo: (osis, reference) => {
      const own = moduleInfo().books.find((b) => b.osis === osis);
      const chapter = Math.min(reference.chapter, own ? own.chapters : reference.chapter);
      const sameChapterEnd = reference.chapterEnd === null || reference.chapterEnd === reference.chapter;
      openPlace(state.module, osis, chapter, reference.verse, sameChapterEnd ? reference.verseEnd : null, { select: reference.verse !== null });
    },
    onSearch: (text) => showPanel('search', { initial: text }),
  });
}

function bind() {
  immersive = setupImmersive({ reader: $('#reader'), settings: () => state.settings, data: () => state.data, module: () => moduleInfo(), next: () => goRelative('next') });
  $('#btn-prev').addEventListener('click', () => goRelative('prev'));
  $('#btn-next').addEventListener('click', () => goRelative('next'));
  $('#btn-location').addEventListener('click', () =>
    openNavigator({ module: moduleInfo(), current: { book: state.book, chapter: state.chapter }, onPick: (book, chapter) => openPlace(state.module, book, chapter) }));
  $('#module-picker').addEventListener('change', async (e) => {
    const target = e.target.value;
    const found = topVerse();
    if (found) await openCanon(found.canon, target);
    else await openPlace(target, state.book, state.chapter);
  });
  $('#btn-words').addEventListener('click', () => {
    setSetting('interlinear', !state.settings.interlinear);
    if (state.settings.interlinear && state.settings.parallel.enabled) setSetting('parallel', { ...state.settings.parallel, enabled: false });
    reopen();
  });
  $('#btn-parallel').addEventListener('click', () => {
    const enabled = !state.settings.parallel.enabled;
    let modules = state.settings.parallel.modules.filter((m) => m !== state.module && moduleInfo(m));
    if (enabled && !modules.length) {
      const other = state.modules.find((m) => m.abbreviation !== state.module && m.books.some((b) => b.osis === state.book));
      if (other) modules = [other.abbreviation];
    }
    setSetting('parallel', { ...state.settings.parallel, enabled, modules });
    reopen();
  });
  $('#btn-goto').addEventListener('click', palette);
  $('#btn-search').addEventListener('click', () => togglePanel('search'));
  $('#btn-study').addEventListener('click', () => togglePanel('study'));
  $('#btn-library').addEventListener('click', () => togglePanel('library'));
  $('#btn-videos').addEventListener('click', () => togglePanel('videos'));
  $('#btn-settings').addEventListener('click', () => openPreferences(ctx));

  const reader = $('#reader');
  reader.addEventListener('scroll', trackPosition);
  let touch = null;
  reader.addEventListener('touchstart', (event) => {
    const t = event.touches[0];
    touch = event.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: event.timeStamp } : null;
  }, { passive: true });
  reader.addEventListener('touchend', (event) => {
    const start = touch;
    touch = null;
    const t = event.changedTouches[0];
    if (!start || !t || isOpen() || !window.getSelection()?.isCollapsed) return;
    const direction = swipeDirection(start, { x: t.clientX, y: t.clientY, at: event.timeStamp });
    if (direction) goRelative(direction);
  }, { passive: true });
  reader.addEventListener('click', (event) => {
    const noteButton = event.target.closest('.marker.note');
    if (noteButton) {
      state.studyTab = 'notes';
      showPanel('study').then(() => {
        const area = $(`textarea[data-note="${noteButton.dataset.note}"]`);
        if (area) {
          area.scrollIntoView?.({ block: 'nearest' });
          area.focus();
        }
      });
      return;
    }
    if (event.target.closest('#chapter-videos')) {
      showPanel('videos', { scope: 'chapter' });
      return;
    }
    const word = event.target.closest('.iword');
    if (word && !word.classList.contains('plain')) {
      const verse = word.closest('.verse');
      ctx.studyWord({
        module: state.module,
        strong: word.dataset.strong || '',
        lemma: word.dataset.lemma || '',
        gloss: word.dataset.gloss || '',
        form: word.querySelector('.w-text')?.textContent || '',
        parsing: word.dataset.parsing || '',
        short: word.querySelector('.w-morph')?.textContent.trim() || '',
        canon: verse?.dataset.canon,
      });
      return;
    }
    const videoMarker = event.target.closest('.marker.video');
    if (videoMarker) {
      const verse = state.data.verses.find((v) => v.verse === Number(videoMarker.dataset.verse));
      showPanel('videos', { scope: 'verse', at: verse?.canon });
      return;
    }
    if (event.target.closest('a')) return;
    const verse = event.target.closest('.verse[data-verse]');
    if (!verse) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    const number = Number(verse.dataset.verse);
    state.selection = nextSelection(state.selection, number, event.shiftKey ? state.anchor : null, state.data.verses.map((v) => v.verse));
    state.anchor = state.selection.length ? (event.shiftKey ? state.anchor : number) : null;
    showSelection();
  });

  // Words selected inside one verse select that verse, and a note made now is about those words.
  document.addEventListener('selectionchange', debounce(() => {
    if (!state.data) return;
    const picked = phraseSelection();
    if (!picked) {
      if (state.phrase) {
        state.phrase = null;
        showSelection();
      }
      return;
    }
    const { verse, quote } = picked;
    state.phrase = { verse, quote };
    if (!(state.selection.length === 1 && state.selection[0] === verse)) {
      state.selection = [verse];
      state.anchor = verse;
    }
    showSelection();
  }, 300));

  document.addEventListener('copy', (event) => {
    if (pendingCopy) {
      event.preventDefault();
      event.clipboardData.setData('text/plain', pendingCopy.text);
      event.clipboardData.setData('text/html', pendingCopy.html);
      return;
    }
    const picked = textSelection();
    if (!picked) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', copyPayload(picked.verses, picked.excerpt));
    event.clipboardData.setData('text/html', copyHtml(copyArgs(picked.verses, picked.excerpt)));
  });

  document.addEventListener('keydown', (event) => {
    const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (event.key === 'Escape') {
      closeTopLayer();
      return;
    }
    if (event.key === 'F11') {
      event.preventDefault();
      immersive.toggle();
      return;
    }
    if (ctrl && key === 'k') {
      event.preventDefault();
      if (!isOpen() && !printPreviewOpen()) palette();
      return;
    }
    if (ctrl && key === 'p') {
      event.preventDefault();
      if (!isOpen() && !printPreviewOpen()) print();
      return;
    }
    if (isOpen() || printPreviewOpen()) return;
    if (ctrl && key === 'f') {
      event.preventDefault();
      showPanel('search');
      return;
    }
    if (ctrl && key === 'c' && !typing) {
      if (!textSelection() && state.selection.length) {
        event.preventDefault();
        copySelection();
      }
      return;
    }
    if (ctrl && (event.key === '+' || event.key === '=' || event.key === '-')) {
      event.preventDefault();
      setSetting('fontSize', state.settings.fontSize + (event.key === '-' ? -1 : 1));
      return;
    }
    if (typing || ctrl || event.altKey) return;
    if (!event.target.closest?.('button, a, summary') && immersive.key(event)) {
      event.preventDefault();
      return;
    }
    // In the text, the arrow keys move the selection by a verse and Shift stretches it; Enter selects the verse at the top.
    const inReader = event.target === document.body || event.target.closest?.('#reader');
    if (inReader && !event.target.closest?.('button') && (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter')) {
      if (moveSelection(event.key, event.shiftKey)) {
        event.preventDefault();
        return;
      }
    }
    if (event.key === 'ArrowLeft') goRelative('prev');
    else if (event.key === 'ArrowRight') goRelative('next');
    else if (event.key === '[') goBook(-1);
    else if (event.key === ']') goBook(1);
  });

  window.addEventListener('pagehide', () => {
    saveUserSoon.flush();
    saveSettingsSoon.flush();
  });

  // On a phone the panel covers the text and the toolbar, so a screen reader must not read them behind it.
  const narrow = window.matchMedia?.('(max-width: 640px)');
  const syncCovered = () => {
    const covered = !$('#panel').hidden && Boolean(narrow?.matches);
    $('#reader').inert = covered;
    $('header.toolbar').inert = covered;
  };
  const layers = new MutationObserver(() => {
    syncBackButton();
    syncCovered();
  });
  for (const id of ['#overlay', '#selection-bar', '#panel']) layers.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
  narrow?.addEventListener?.('change', syncCovered);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyAppearance(state.settings));
}

export async function boot() {
  let info;
  try {
    info = await api.startup();
  } catch (error) {
    clear($('#reader'), h('p', { class: 'empty-state' }, `GRT Bible could not start: ${error}`));
    return;
  }
  state.version = info.version;
  state.platform = info.platform || '';
  setPlatform(state.platform);
  document.documentElement.dataset.platform = state.platform;
  setModules(info.modules);
  state.settings = normalise(info.settings);
  state.libraryTab = state.settings.library.tab;
  state.user = normaliseUser(info.user);
  applyAppearance(state.settings);
  $('#btn-videos').hidden = state.settings.videos !== true;
  bind();
  if (!state.modules.length) {
    clear($('#reader'), h('p', { class: 'empty-state' }, 'No translations are installed. Open Settings to import one.'));
    return;
  }
  fillModulePicker();
  for (const notice of info.notices) toast(notice, 8000);

  const current = state.user.reading.current;
  const module = moduleInfo(current?.module) ? current.module : moduleInfo(state.settings.module) ? state.settings.module : state.modules[0].abbreviation;
  let opened = false;
  if (current?.ref) {
    try {
      const [place] = await api.resolve(module, [current.ref]);
      if (place) {
        await openPlace(module, place.book, place.chapter, place.verse, null, { offset: current.offset || 0 });
        opened = true;
      }
    } catch {
      opened = false;
    }
  }
  if (!opened) {
    const first = moduleInfo(module).books[0].osis;
    await openPlace(module, first, 1);
  }
  if (state.settings.videos === null) askAboutVideos(ctx);
  const panel = state.settings.panel;
  if (panel === 'study' || panel === 'search' || panel === 'library' || (panel === 'videos' && state.settings.videos)) showPanel(panel);
  // The home-screen widget gets its days once the page is drawn.
  setTimeout(() => feedWidget(ctx).catch(() => {}), 2000);
}

if (typeof window !== 'undefined' && window.__TAURI__ && !window.__GRT_TEST__) {
  boot();
}

export { state, ctx };
