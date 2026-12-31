/** Small helpers for building the page. */

/** Creates an element: `h('button', { class: 'x', onclick }, 'Label')`. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2), value);
    } else if (key === 'class') {
      el.className = value;
    } else if (key === 'dataset') {
      Object.assign(el.dataset, value);
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
  append(el, children);
  return el;
}

/** Adds children to an element, nested lists opened and what is null left out, which the DOM's own append would write as a word. */
export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Text with its line breaks kept as `<br>`. */
export function withBreaks(text) {
  const parts = String(text).split('\n');
  return parts.flatMap((part, i) => (i ? [document.createElement('br'), part] : [part]));
}

/** Folds text the way search does, remembering where each folded character came from. */
export function foldWithMap(text, language) {
  let folded = '';
  const map = [];
  const latin = language === 'la';
  for (let i = 0; i < text.length; i++) {
    const decomposed = text[i].normalize('NFD').replace(/\p{M}/gu, '');
    for (const ch of decomposed) {
      let c = ch.toLowerCase();
      if (c === 'ς') c = 'σ';
      if (latin && c === 'j') c = 'i';
      if (latin && c === 'v') c = 'u';
      if (c === 'æ') c = 'ae';
      if (c === 'œ') c = 'oe';
      if (c === '’' || c === '‘' || c === 'ʼ') c = "'";
      if (c === '\u05be' || c === '\u05c0') c = ' ';
      for (const piece of c) {
        folded += piece;
        map.push(i);
      }
    }
  }
  return { folded, map };
}

/** Where folded terms stand in a text, in order and never overlapping; as search finds them, from the start of a word, unless `anywhere`. */
export function termRanges(text, terms, language, { anywhere = false } = {}) {
  const { folded, map } = foldWithMap(text, language);
  const found = [];
  for (const term of new Set(terms)) {
    if (!term) continue;
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + 1)) {
      if (!anywhere && at > 0 && /[\p{L}\p{N}]/u.test(folded[at - 1])) continue;
      found.push([map[at], (map[at + term.length - 1] ?? text.length - 1) + 1]);
    }
  }
  found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const kept = [];
  for (const range of found) {
    if (!kept.length || range[0] >= kept[kept.length - 1][1]) kept.push(range);
  }
  return kept;
}

/** The text split into plain and matching pieces, for highlighting search terms. */
export function markTerms(text, terms, language, options) {
  if (!terms.length) return [text];
  const out = [];
  let cursor = 0;
  for (const [start, end] of termRanges(text, terms, language, options)) {
    if (start > cursor) out.push(text.slice(cursor, start));
    out.push(h('mark', {}, text.slice(start, end)));
    cursor = end;
  }
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

export function debounce(fn, wait) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, wait);
  };
  wrapped.flush = (...args) => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
      fn(...args);
    }
  };
  return wrapped;
}
