/** The chapter as semantic HTML: headings, paragraphs or one verse per line, notes at the end. */

import { h, withBreaks } from './dom.js';
import { changedWords, markChanged, wordsOf } from './diff.js';
import { markPhrase, markRanges } from './phrase.js';
import { colourWords, filterFor, redRanges } from './filters.js';
import { isGreek, isHebrew, shaper, shortParsing, transliterateGreek } from './original.js';
import { compareOsis, splitOsis } from './reference.js';

function overlaps(start, end, a, b) {
  return compareOsis(start, b) <= 0 && compareOsis(end, a) >= 0;
}

/** Highlight colour, note and bookmark markers for each verse of the chapter. */
export function annotationsFor(verses, user) {
  const out = new Map();
  // A psalm title is a verse in some translations and not in others, where what is noted on it goes to the first verse.
  const top = splitOsis(verses[0]?.canon);
  const onTitle = (ref) => {
    const r = top?.book === 'Ps' && top.verse <= 3 ? splitOsis(ref) : null;
    return Boolean(r) && r.book === 'Ps' && r.chapter === top.chapter && r.verse < top.verse;
  };
  for (const v of verses) {
    const entry = { color: null, notes: [], bookmark: null };
    for (const hl of user.highlights) {
      if (overlaps(v.canon, v.canonEnd, hl.start, hl.end)) entry.color = hl.color;
    }
    for (const note of user.notes) {
      if (overlaps(v.canon, v.canonEnd, note.start, note.start) || (v === verses[0] && onTitle(note.start))) entry.notes.push(note);
    }
    for (const mark of user.bookmarks) {
      if (overlaps(v.canon, v.canonEnd, mark.ref, mark.ref) || (v === verses[0] && onTitle(mark.ref))) entry.bookmark = mark;
    }
    out.set(v.verse, entry);
  }
  return out;
}

function verseNode(v, settings, marks, noteNumbers, anchors, shape = (t) => t, words = null) {
  const mark = marks.get(v.verse) || { color: null, notes: [], bookmark: null };
  const cls = ['verse'];
  if (mark.color) cls.push(`hl-${mark.color}`);
  const node = h(
    'span',
    { class: cls.join(' '), id: `v${v.verse}`, dataset: { verse: v.verse, canon: v.canon } },
    settings.verseNumbers ? h('sup', { class: 'vn' }, String(v.verse)) : null,
    h('span', { class: 'vt' }, withBreaks(shape(v.text))),
  );
  const vt = node.querySelector('.vt');
  const shaped = shape(v.text);
  // Ranges count characters of the text as stored, so they hold only where shaping left its length alone.
  if (settings.redLetters !== false && v.red?.length && shaped.length === v.text.length) markRanges(vt, redRanges(v.text, v.red), 'red-letter');
  if (words) colourWords(vt, words, settings);
  for (const n of noteNumbers.get(v.verse) || []) {
    node.append(h('a', { class: 'fn-ref', href: `#fn${n}`, id: `fnref${n}`, role: 'doc-noteref', 'aria-label': `Note ${n}` }, String(n)));
  }
  if (mark.bookmark) {
    node.append(h('span', { class: 'marker bookmark', title: 'Bookmarked', 'aria-label': 'Bookmarked' }));
  }
  for (const note of mark.notes) {
    const text = note.quote && node.querySelector('.vt');
    if (text) markPhrase(text, note.quote);
    node.append(h('button', { class: 'marker note', title: 'Your note', 'aria-label': 'Open your note', dataset: { note: note.id } }));
  }
  const videos = anchors.get(v.verse);
  if (videos?.length) {
    const label = videos.length === 1 ? 'A video you linked here' : `${videos.length} videos you linked here`;
    node.append(h('button', { class: 'marker video', title: label, 'aria-label': label, dataset: { verse: v.verse } }));
  }
  return node;
}

function titleNode(t) {
  if (t.kind === 'summary') return h('p', { class: 'summary' }, t.text);
  if (t.kind === 'psalm') return h('p', { class: 'psalm-title' }, t.text);
  if (t.kind === 'major') return h('h2', { class: 'major' }, t.text);
  return h('h2', { class: 'section' }, t.text);
}

/** The chapter article, with the reader's annotations marked. */
export function renderChapter({ data, module, bookName, settings, user, videos = [], anchors = new Map(), words = null, summary = null }) {
  const lang = module.language;
  const article = h('article', { class: `chapter layout-${settings.layout}`, lang, dir: module.direction || 'ltr' });
  const header = h('header', { class: 'chapter-head' }, h('h1', {}, `${bookName} ${data.chapter}`));
  if (videos.length) {
    header.append(
      h('button', { class: 'video-link', id: 'chapter-videos', title: 'Videos about this chapter', dataset: { count: videos.length } },
        `${videos.length} ${videos.length === 1 ? 'video' : 'videos'}`),
    );
  }
  article.append(header);
  if (summary && settings.titles) {
    article.append(h('aside', { class: 'borrowed-summary', 'aria-label': `Summary of the chapter, from ${summary.module}` },
      h('p', { class: 'summary', lang: summary.language }, summary.text),
      h('p', { class: 'fine', lang: 'en' }, `${summary.module}, ${summary.label}`)));
  }

  const marks = annotationsFor(data.verses, user);
  const shape = shaper(lang, settings.original);
  const titles = new Map();
  for (const t of data.titles) {
    if (t.kind !== 'psalm' && !settings.titles) continue;
    const list = titles.get(t.verse) || [];
    list.push(t);
    titles.set(t.verse, list);
  }
  const noteNumbers = new Map();
  if (settings.sourceNotes) {
    data.notes.forEach((n, i) => {
      const list = noteNumbers.get(n.verse) || [];
      list.push(i + 1);
      noteNumbers.set(n.verse, list);
    });
  }

  const wordsByVerse = new Map();
  for (const w of words || []) {
    const list = wordsByVerse.get(w.verse) || [];
    list.push(w);
    wordsByVerse.set(w.verse, list);
  }
  let paragraph = null;
  for (const v of data.verses) {
    const before = titles.get(v.verse) || [];
    if (before.length) paragraph = null;
    for (const t of before) article.append(titleNode(t));
    const node = verseNode(v, settings, marks, noteNumbers, anchors, shape, wordsByVerse.get(v.verse));
    if (settings.layout === 'verses') {
      article.append(h('p', { class: 'line' }, node));
      continue;
    }
    if (!paragraph || v.paragraph) {
      paragraph = h('p', { class: 'para' });
      article.append(paragraph);
    } else {
      paragraph.append(' ');
    }
    paragraph.append(node);
  }

  if (settings.sourceNotes && data.notes.length) {
    const list = h('ol', { class: 'notes' });
    data.notes.forEach((n, i) => {
      list.append(
        h('li', { id: `fn${i + 1}`, role: 'doc-footnote' },
          h('a', { href: `#fnref${i + 1}`, class: 'fn-back', 'aria-label': `Back to verse ${n.verse}` }, String(n.verse)),
          ' ',
          n.marker ? h('b', {}, `${n.marker} `) : null,
          withBreaks(n.text)),
      );
    });
    article.append(h('section', { class: 'source-notes', role: 'doc-endnotes', 'aria-label': 'Notes of the edition' }, h('h2', {}, 'Notes'), list));
  }
  return article;
}

/** Translations side by side, one row per verse of the first; with differences on, words that part from the first column are marked. */
export function renderParallel({ data, modules, bookNames, settings }) {
  const table = h('table', { class: 'parallel' });
  const head = h('tr', {});
  const compare = Boolean(settings.parallel?.differences);
  modules.forEach((m, i) => {
    const apart = compare && i > 0 && m.language !== modules[0].language;
    head.append(h('th', { scope: 'col', lang: m.language, dir: m.direction }, `${m.abbreviation} · ${bookNames[i]}`,
      apart ? h('span', { class: 'fine' }, ' · another language, not compared') : null));
  });
  table.append(h('thead', {}, head));
  const body = h('tbody', {});
  const joined = (cell) => cell.map((p) => p.text).join(' ');
  for (const row of data.rows) {
    const tr = h('tr', { dataset: { canon: row.canon } });
    // The first column is marked where it parts from every other column in its language.
    const peers = row.cells.map((cell, i) => (i > 0 && modules[i].language === modules[0].language ? changedWords(joined(row.cells[0]), joined(cell)) : null));
    const marked = row.cells.map((_, i) => {
      if (!compare) return new Set();
      if (i > 0) return peers[i]?.right || new Set();
      const all = peers.filter(Boolean);
      if (!all.length) return new Set();
      return new Set([...all[0].left].filter((w) => all.every((p) => p.left.has(w))));
    });
    row.cells.forEach((cell, i) => {
      const m = modules[i];
      const td = h('td', { lang: m.language, dir: m.direction });
      let word = 0;
      for (const piece of cell) {
        const label = piece.chapter !== data.primary.chapter && i > 0 ? `${piece.chapter},${piece.verse}` : String(piece.verse);
        const text = shaper(m.language, settings.original)(piece.text);
        let content;
        if (compare && marked[i].size) {
          const { nodes, next } = markChanged(text, marked[i], word);
          content = nodes;
          word = next;
        } else {
          content = withBreaks(text);
          word += wordsOf(piece.text).length;
        }
        td.append(
          h('span', { class: 'verse', dataset: i === 0 ? { verse: piece.verse, canon: row.canon } : { } },
            settings.verseNumbers ? h('sup', { class: 'vn' }, label) : null,
            h('span', { class: 'vt' }, content), ' '),
        );
      }
      if (!cell.length && i > 0) td.append(h('span', { class: 'empty', 'aria-label': 'No corresponding verse' }, '·'));
      tr.append(td);
    });
    body.append(tr);
  }
  table.append(body);
  return h('div', { class: 'parallel-wrap' }, h('h1', { class: 'sr-only' }, `${bookNames[0]} ${data.primary.chapter}`), table);
}

/** The roles of MACULA's syntax trees, short and in full. */
export const ROLES = {
  s: ['S', 'Subject'], v: ['V', 'Verb'], vc: ['V', 'Verb "to be"'], aux: ['Aux', 'Auxiliary'], o: ['O', 'Object'], o2: ['O2', 'Second object'],
  io: ['IO', 'Indirect object'], p: ['P', 'Predicate'], adv: ['Adv', 'Adverbial'],
};

/** One word of the interlinear: the word, then what is known of it, each on its own line. */
function wordCell(w, language, shape, hebrew, settings) {
  const role = ROLES[w.role];
  const filter = filterFor(w, settings);
  const greek = isGreek(language);
  const xlit = greek ? transliterateGreek(w.text) : w.xlit;
  const lemmaLanguage = w.original ? (w.strong.startsWith('H') ? 'hbo' : 'grc') : language;
  return h('button', {
    type: 'button',
    class: `iword${w.strong || w.lemma ? '' : ' plain'}${filter ? ` filter filter-${filter.color}` : ''}`,
    dataset: { position: w.position, head: w.head || 0, strong: w.strong, lemma: w.lemma, gloss: w.gloss || '', parsing: w.parsing || '' },
    title: [w.lemma, w.strong, w.parsing, role?.[1]].filter(Boolean).join(' · '),
  },
  h('span', { class: 'w-text' }, shape(w.text)),
  w.lemma ? h('span', { class: 'w-lemma', lang: lemmaLanguage, dir: isHebrew(lemmaLanguage) ? 'rtl' : 'ltr' }, shaper(lemmaLanguage, {})(w.lemma)) : h('span', { class: 'w-lemma' }, '\u00a0'),
  h('span', { class: 'w-xlit', lang: 'und-Latn', dir: 'ltr' }, xlit || '\u00a0'),
  h('span', { class: 'w-gloss', dir: 'ltr' }, w.gloss || '\u00a0'),
  h('span', { class: 'w-morph', dir: 'ltr' }, shortParsing(w.features, hebrew) || '\u00a0'),
  h('span', { class: 'w-strong', dir: 'ltr' }, w.strong || '\u00a0'),
  role ? h('span', { class: `w-role role-${w.role}`, dir: 'ltr' }, role[0]) : null);
}

/** While a word has the pointer or the focus, the verb it hangs on and the words that hang on it are marked. */
function linkSyntax(article) {
  const unmark = () => article.querySelectorAll('.iword.governs, .iword.depends').forEach((n) => n.classList.remove('governs', 'depends'));
  const mark = (event) => {
    const word = event.target.closest?.('.iword');
    unmark();
    if (!word) return;
    const verse = word.closest('.iverse');
    if (!verse) return;
    const { position, head } = word.dataset;
    for (const other of verse.querySelectorAll('.iword')) {
      if (other === word) continue;
      if (head !== '0' && other.dataset.position === head) other.classList.add('governs');
      else if (other.dataset.head === position) other.classList.add('depends');
    }
  };
  article.addEventListener('mouseover', mark);
  article.addEventListener('focusin', mark);
  article.addEventListener('mouseleave', unmark);
  article.addEventListener('focusout', unmark);
}

/** The chapter word by word: the original with lemma, transliteration, gloss, morphology and Strong's
 * number under each word, or a tagged translation with the original lemma under its words. */
export function renderInterlinear({ data, words, module, bookName, settings }) {
  const lang = module.language;
  const shape = shaper(lang, settings.original);
  const hebrew = isHebrew(lang);
  const article = h('article', { class: 'chapter interlinear', lang, dir: module.direction || 'ltr' },
    h('header', { class: 'chapter-head' }, h('h1', {}, `${bookName} ${data.chapter}`)));
  const byVerse = new Map();
  for (const w of words) {
    const list = byVerse.get(w.verse) || [];
    list.push(w);
    byVerse.set(w.verse, list);
  }
  if (settings.syntax !== false && words.some((w) => ROLES[w.role])) {
    article.append(h('p', { class: 'syntax-legend fine', dir: 'ltr', lang: 'en' }, 'Syntax: ',
      ['s', 'v', 'o', 'io', 'p', 'adv'].map((r) => [h('span', { class: `w-role role-${r}` }, ROLES[r][0]), ` ${ROLES[r][1].toLowerCase()}  `]),
      '· point at a word to see the verb it belongs to and the words that belong to it. Trees: MACULA, CC BY 4.0.'));
    linkSyntax(article);
  } else {
    article.classList.add('no-syntax');
  }
  for (const v of data.verses) {
    const list = byVerse.get(v.verse);
    const row = h('div', { class: 'iverse verse', id: `v${v.verse}`, dataset: { verse: v.verse, canon: v.canon } },
      h('sup', { class: 'vn' }, String(v.verse)));
    if (list?.length) row.append(...list.map((w) => wordCell(w, lang, shape, hebrew, settings)));
    else row.append(h('span', { class: 'vt' }, withBreaks(shape(v.text))));
    article.append(row);
  }
  return article;
}
