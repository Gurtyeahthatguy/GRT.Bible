/** Search across the translations, the commentaries, dictionaries and books, or the reader's notes. */

import { api } from './api.js';
import { clear, foldWithMap, h, markTerms } from './dom.js';
import { shaper } from './original.js';

const PAGE = 50;

export function renderSearch(container, ctx, initial = '') {
  const settings = ctx.settings();
  const input = h('input', { type: 'search', class: 'search-input', placeholder: 'Words, "a phrase", G25, lemma:…, morph:…', 'aria-label': 'Search text', autocapitalize: 'none', autofocus: true });
  const within = h('input', { type: 'checkbox' });
  const withinLabel = h('label', { class: 'check', hidden: true }, within, h('span', {}, 'Within these results'));
  const saved = h('div', { class: 'saved-searches' });
  const save = h('button', { type: 'button', class: 'quiet', title: 'Keep this search to run it again', hidden: true }, 'Save');
  input.value = initial;
  const scope = h('select', { 'aria-label': 'Where to search' },
    h('option', { value: 'module' }, 'This translation'),
    h('option', { value: 'all' }, 'All translations'),
    h('option', { value: 'library' }, 'Commentaries, dictionaries and books'),
    h('option', { value: 'notes' }, 'My notes'));
  scope.value = settings.searchScope;
  const part = h('select', { 'aria-label': 'Which books' },
    h('option', { value: 'all' }, 'Whole Bible'),
    h('option', { value: 'OT' }, 'Old Testament'),
    h('option', { value: 'NT' }, 'New Testament'),
    h('option', { value: 'book' }, 'This book'));
  const status = h('p', { class: 'search-status', 'aria-live': 'polite' });
  const results = h('ol', { class: 'results' });
  const more = h('button', { class: 'more', hidden: true }, 'More results');
  let offset = 0;
  let last = null;
  let effective = null;
  // Only the latest search draws its results, and a page is asked for once.
  let asked = 0;

  const drawSaved = () => {
    const list = ctx.user().saved_searches;
    clear(saved, list.map((item) => h('span', { class: 'tag' },
      h('button', { type: 'button', class: 'link', onclick: () => { input.value = item.query; within.checked = false; run(); } }, item.label || item.query),
      h('button', {
        type: 'button',
        class: 'link',
        'aria-label': `Colour the words of ${item.query} in the text`,
        title: 'Colour its words in the text',
        onclick: async () => (await import('./library.js')).addFilter(ctx, 'search', item.query, item.label || item.query),
      }, ' ◐'),
      h('button', {
        type: 'button',
        class: 'link',
        'aria-label': `Forget ${item.query}`,
        title: 'Forget this search',
        onclick: () => {
          ctx.user().saved_searches = list.filter((x) => x.id !== item.id);
          ctx.saveUser();
          drawSaved();
        },
      }, ' ×'))));
  };

  const books = () => {
    const module = ctx.module();
    if (part.value === 'book') return [ctx.place().book];
    if (part.value === 'all') return [];
    const books = scope.value === 'all' ? ctx.modules().flatMap((m) => m.books) : module.books;
    return [...new Set(books.map((b) => b.osis))].filter((osis) => ctx.testament(osis) === part.value);
  };

  // Commentaries, dictionaries and books: the first matches of each, and more on request.
  const runLibrary = async (query, ticket) => {
    status.textContent = 'Searching the library… The first search of a module builds its index, once.';
    let groups;
    try {
      groups = await api.librarySearch(query);
    } catch (error) {
      if (ticket === asked) status.textContent = `The search could not run: ${error}`;
      return;
    }
    if (ticket !== asked) return;
    clear(results);
    const total = groups.reduce((n, g) => n + g.total, 0);
    status.textContent = total ? `${total} ${total === 1 ? 'entry' : 'entries'} in ${groups.length} ${groups.length === 1 ? 'module' : 'modules'}` : 'Nothing found in the commentaries, dictionaries and books.';
    for (const group of groups) {
      const module = ctx.allModules().find((m) => m.abbreviation === group.module);
      const terms = foldWithMap(query, module?.language).folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
      const list = h('ol', { class: 'results' });
      const addHits = (hits) => list.append(...hits.map((hit) => h('li', {},
        h('button', {
          class: 'result',
          onclick: () => {
            if (group.kind === 'commentary' && hit.span) {
              const [first, last = first] = hit.span.split('-');
              ctx.openRange(first, last);
              ctx.openLibrary('passage');
            } else {
              ctx.openEntry(group.module, hit.key, hit.id);
            }
          },
        },
        h('span', { class: 'result-ref' }, hit.title || hit.key || (hit.span ? hit.span.replace(/\./g, ' ') : '·')),
        h('span', { class: 'result-text', lang: module?.language }, markTerms(hit.snippet, terms, module?.language))))));
      addHits(group.hits);
      let shown = group.hits.length;
      const moreHere = h('button', { class: 'more', hidden: shown >= group.total }, `More from ${group.module}`);
      moreHere.addEventListener('click', async () => {
        moreHere.disabled = true;
        const [next] = await api.librarySearch(query, group.module, shown, 20).catch(() => []);
        if (next) {
          addHits(next.hits);
          shown += next.hits.length;
        }
        moreHere.disabled = false;
        moreHere.hidden = !next || shown >= group.total;
      });
      results.append(h('li', { class: 'result-group' },
        h('h3', {}, `${group.title} `, h('span', { class: 'muted' }, `· ${group.total}`)), list, moreHere));
    }
  };

  // The reader's own notes, searched here: their words, tags and the words they quote.
  const runNotes = async (query, ticket) => {
    const terms = query.toLowerCase().split(/\s+/).map((w) => w.replace(/"/g, '')).filter(Boolean).map((w) => foldWithMap(w).folded);
    const all = ctx.user().notes;
    const module = ctx.module();
    const spots = all.length ? await api.resolve(module.abbreviation, all.map((n) => n.start)).catch(() => []) : [];
    const kept = all.map((note, i) => [note, spots[i]]).filter(([note, place]) => {
      const name = place ? `${ctx.placeLabel(place)} ${module.books.find((b) => b.osis === place.book)?.name || ''}` : '';
      const text = foldWithMap(`${note.text || ''} ${(note.tags || []).map((t) => `#${t}`).join(' ')} ${note.quote || ''} ${name}`).folded;
      return terms.every((t) => text.includes(t.replace(/^#/, '')));
    });
    const [found, places] = [kept.map(([n]) => n), kept.map(([, p]) => p)];
    if (ticket !== asked) return;
    clear(results, found.map((note, i) => h('li', {},
      h('button', { class: 'result', onclick: () => ctx.openRange(note.start, note.end) },
        h('span', { class: 'result-ref' }, places[i] ? ctx.placeLabel(places[i]) : note.start.replace(/\./g, ' ')),
        h('span', { class: 'result-text' }, markTerms(note.text || '', terms, undefined, { anywhere: true }))))));
    status.textContent = found.length ? `${found.length} ${found.length === 1 ? 'note' : 'notes'}` : 'No note has these words.';
  };

  const run = async (append = false) => {
    const query = input.value.trim();
    if (!query) {
      // A search still running has nothing left to answer.
      asked++;
      more.disabled = false;
      last = null;
      clear(results);
      status.textContent = '';
      more.hidden = true;
      return;
    }
    if (append && more.disabled) return;
    const ticket = ++asked;
    if (scope.value === 'library' || scope.value === 'notes') {
      more.hidden = true;
      withinLabel.hidden = true;
      save.hidden = true;
      last = query;
      if (scope.value === 'notes') await runNotes(query, ticket);
      else await runLibrary(query, ticket);
      return;
    }
    if (!append) offset = 0;
    more.disabled = true;
    const modules = scope.value === 'all' ? [] : [ctx.module().abbreviation];
    const chosen = books();
    // No book at all would mean the whole Bible to the backend.
    if (part.value !== 'all' && !chosen.length) {
      clear(results);
      more.disabled = false;
      more.hidden = true;
      status.textContent = `${ctx.module().abbreviation} has no ${part.value === 'OT' ? 'Old' : 'New'} Testament.`;
      return;
    }
    const full = !append && within.checked && effective ? `(${effective}) AND (${query})` : append ? effective : query;
    status.textContent = 'Searching…';
    let reply;
    try {
      reply = await api.search(full, modules, chosen, offset, PAGE);
    } catch (error) {
      if (ticket !== asked) return;
      status.textContent = `The search could not run: ${error}`;
      more.disabled = false;
      return;
    }
    if (ticket !== asked) return;
    more.disabled = false;
    last = query;
    effective = full;
    withinLabel.hidden = false;
    save.hidden = false;
    if (!append) clear(results);
    const byModule = new Map(ctx.modules().map((m) => [m.abbreviation, m]));
    for (const hit of reply.hits) {
      const module = byModule.get(hit.module);
      const marks = (hit.marks || []).map((m) => foldWithMap(m, module?.language).folded);
      const shape = shaper(module?.language, ctx.settings().original);
      const label = ctx.placeLabel({ book: hit.book, chapter: hit.chapter, verse: hit.verse }, null, module);
      results.append(h('li', {},
        h('button', { class: 'result', onclick: () => ctx.openPlace(hit.module, hit.book, hit.chapter, hit.verse) },
          h('span', { class: 'result-ref' }, label, scope.value === 'all' ? h('span', { class: 'muted' }, ` · ${hit.module}`) : null),
          h('span', { class: 'result-text', lang: module?.language, dir: module?.direction }, markTerms(shape(hit.text.replace(/\n/g, ' ')), [...reply.terms, ...marks], module?.language)))));
    }
    offset += reply.hits.length;
    const count = reply.total === 0 ? 'No verses found.' : `${reply.total} ${reply.total === 1 ? 'verse' : 'verses'}`;
    status.textContent = full !== query ? `${count}, within the earlier results` : count;
    more.hidden = offset >= reply.total;
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') run();
  });
  scope.addEventListener('change', () => {
    ctx.setSetting('searchScope', scope.value);
    if (last) run();
  });
  part.addEventListener('change', () => last && run());
  more.addEventListener('click', () => run(true));
  save.addEventListener('click', () => {
    const query = effective || input.value.trim();
    if (!query) return;
    const list = ctx.user().saved_searches;
    if (!list.some((x) => x.query === query)) {
      list.push({ id: `s${Date.now().toString(36)}`, query, label: query });
      ctx.saveUser();
    }
    drawSaved();
  });
  const help = h('details', { class: 'search-help' }, h('summary', {}, 'How to search'),
    h('ul', {},
      h('li', {}, h('code', {}, 'luce'), ' words, and the beginnings of words'),
      h('li', {}, h('code', {}, '"in principio"'), ' a phrase'),
      h('li', {}, h('code', {}, 'G25'), ' or ', h('code', {}, 'H7225'), ' a Strong\'s number, in modules that carry them'),
      h('li', {}, h('code', {}, 'lemma:ἀγαπάω'), ' every form of a word'),
      h('li', {}, h('code', {}, 'morph:"aorist imperative"'), ', ', h('code', {}, 'morph:qal,perfect'), ' a form'),
      h('li', {}, h('code', {}, 'lemma:ἀγαπάω+morph:imperative'), ' both on one word'),
      h('li', {}, h('code', {}, 'AND'), ', ', h('code', {}, 'OR'), ', ', h('code', {}, 'NOT'), ', parentheses, and ', h('code', {}, 'G25 NEAR/3 G2316'), ' within three words')));

  container.append(
    h('div', { class: 'search-form' }, input, h('div', { class: 'row' }, scope, part), h('div', { class: 'row' }, withinLabel, save)),
    help, saved, status, results, more);
  drawSaved();
  // `ready` ends when the first results are drawn, for a page that scrolls back to them.
  return { input, ready: initial ? run() : Promise.resolve() };
}
