/** Visual filters: a lemma, a grammatical form or a saved search coloured wherever it appears, and the words of Jesus in red. */

import { api } from './api.js';
import { foldWithMap } from './dom.js';
import { markRanges, textOf } from './phrase.js';
import { wordsOf } from './diff.js';
import { shortParsing } from './original.js';

export const FILTER_COLORS = ['blue', 'green', 'orange', 'purple', 'teal'];
export const FILTER_KINDS = { lemma: 'Word (lemma or Strong\'s number)', form: 'Grammatical form', search: 'Saved search' };

/** The filters as settings keep them: kind, value, colour, and whether they are on. */
export function normaliseFilters(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((f) => f && FILTER_KINDS[f.kind] && typeof f.value === 'string' && f.value.trim()).slice(0, 20).map((f, i) => ({
    id: typeof f.id === 'string' ? f.id : `f${i}`,
    kind: f.kind,
    value: f.value.trim(),
    label: typeof f.label === 'string' && f.label ? f.label : f.value.trim(),
    color: FILTER_COLORS.includes(f.color) ? f.color : FILTER_COLORS[i % FILTER_COLORS.length],
    on: f.on !== false,
  }));
}

const active = (settings, kinds) => (settings.filters || []).filter((f) => f.on && kinds.includes(f.kind));

export function wantsWords(settings) {
  return active(settings, ['lemma', 'form']).length > 0;
}

/** The first filter a word answers to, or null. */
export function filterFor(word, settings) {
  for (const f of active(settings, ['lemma', 'form'])) {
    if (f.kind === 'lemma') {
      const v = f.value.toLowerCase();
      if ((word.strong && word.strong.toLowerCase() === v) || (word.lemma && foldWithMap(word.lemma).folded === foldWithMap(f.value).folded)) return f;
    } else if (word.features) {
      const parsing = shortParsing(word.features, (word.strong || '').startsWith('H')).toLowerCase().split(/\s+/);
      if (f.value.toLowerCase().split(/\s+/).every((t) => parsing.includes(t))) return f;
    }
  }
  return null;
}

/** Character ranges of each word of a text, in the order wordsOf finds them. */
function wordRanges(text) {
  return [...text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’]*/gu)].map((m) => [m.index, m.index + m[0].length]);
}

/** Colours the words of the filters in a verse of plain text, where the module's words line up with it. */
export function colourWords(vt, words, settings) {
  if (!words?.length) return;
  const text = textOf(vt);
  const ranges = wordRanges(text);
  const tokens = wordsOf(text);
  const byColour = new Map();
  let at = 0;
  for (const w of words) {
    const key = wordsOf(w.text)[0];
    if (!key) continue;
    // A word of the module is looked for a little ahead, so a token split differently costs only itself.
    let found = -1;
    for (let k = at; k < Math.min(tokens.length, at + 4); k++) {
      if (tokens[k] === key) {
        found = k;
        break;
      }
    }
    if (found < 0) continue;
    at = found + 1;
    const f = filterFor(w, settings);
    if (!f) continue;
    const list = byColour.get(f.color) || [];
    list.push(ranges[found]);
    byColour.set(f.color, list);
  }
  for (const [colour, list] of byColour) markRanges(vt, list, `filter filter-${colour}`);
}

/** Code point offsets of a verse turned into offsets of its JavaScript string. */
export function redRanges(text, red) {
  if (!red?.length) return [];
  const points = Array.from(text);
  const unit = [0];
  for (const p of points) unit.push(unit[unit.length - 1] + p.length);
  return red.filter(([a, b]) => b <= points.length && a < b).map(([a, b]) => [unit[a], unit[b]]);
}

/** Runs the saved searches of the filters over the chapter and colours the words they matched. */
export async function colourSearches(article, ctx, module, book, chapter) {
  const filters = active(ctx.settings(), ['search']);
  for (const f of filters) {
    let reply;
    try {
      reply = await api.search(f.value, [module.abbreviation], [book], 0, 2000);
    } catch {
      continue;
    }
    if (!article.isConnected) return;
    for (const hit of reply.hits) {
      if (hit.chapter !== chapter || hit.book !== book) continue;
      const vt = article.querySelector(`.verse[data-verse="${hit.verse}"] .vt`);
      if (!vt) continue;
      const terms = [...reply.terms, ...(hit.marks || [])].map((t) => foldWithMap(t, module.language).folded).filter(Boolean);
      const text = textOf(vt);
      const { folded, map } = foldWithMap(text, module.language);
      const ranges = [];
      for (const term of terms) {
        for (let i = folded.indexOf(term); i !== -1; i = folded.indexOf(term, i + term.length)) {
          ranges.push([map[i], (map[i + term.length - 1] ?? text.length - 1) + 1]);
        }
      }
      ranges.sort((a, b) => a[0] - b[0]);
      const kept = ranges.filter((r, i) => i === 0 || r[0] >= ranges[i - 1][1]);
      if (kept.length) markRanges(vt, kept, `filter filter-${f.color}`);
      else vt.classList.add(`filter-verse`, `filter-${f.color}`);
    }
  }
}
