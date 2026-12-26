/** People of the Bible: who is named in a passage, a page for each, their family and their verses. */

import { api } from './api.js';
import { clear, h } from './dom.js';
import { renderMarkup } from './markup.js';
import { splitOsis } from './reference.js';
import { verseList, yearsLabel } from './atlas.js';

const RELATION_LABELS = { father: 'Father', mother: 'Mother', partner: 'Partner', child: 'Children', sibling: 'Brothers and sisters' };
/** How many fathers back the line of descent goes. */
const ANCESTORS = 12;

function peopleModule(ctx) {
  return ctx.modules().find((m) => m.kind === 'people') || null;
}

function lifeLabel(p) {
  if (p.born == null && p.died == null) return '';
  return yearsLabel(p.born ?? p.died, p.died ?? p.born);
}

function personButton(ctx, p, className = 'link') {
  return h('button', { type: 'button', class: className, onclick: () => ctx.openLibrary('people', { person: p.id }) }, p.title);
}

/** The people named in the chapter, for the passage tab. */
export async function peopleSection(ctx, at) {
  if (!peopleModule(ctx)) return null;
  const s = splitOsis(at);
  if (!s) return null;
  const people = await api.peopleIn(`${s.book}.${s.chapter}.0`, `${s.book}.${s.chapter}.999`).catch(() => []);
  if (!people.length) return null;
  return h('section', { class: 'lib-section' }, h('h3', {}, 'People in this chapter'),
    h('p', { class: 'topic-list' }, people.slice(0, 40).map((p) => [personButton(ctx, p), ' '])));
}

/** Fathers, then their fathers, as far as the list knows them. */
async function ancestors(page) {
  const line = [];
  let father = page.family.find(([k]) => k === 'father')?.[1];
  const seen = new Set([page.person.id]);
  while (father && line.length < ANCESTORS && !seen.has(father.id)) {
    seen.add(father.id);
    line.push(father);
    const next = await api.person(father.id).catch(() => null);
    father = next?.family.find(([k]) => k === 'father')?.[1];
  }
  return line;
}

function familyTree(ctx, page) {
  const of = (kind) => page.family.filter(([k]) => k === kind).map(([, p]) => p);
  const node = (p, me = false) => h('li', { class: me ? 'node me' : 'node' }, me ? h('strong', {}, p.title) : personButton(ctx, p), lifeLabel(p) ? h('span', { class: 'fine' }, ` ${lifeLabel(p)}`) : null);
  const row = (label, list) => (list.length ? h('div', { class: 'tree-row' }, h('span', { class: 'fine tree-label' }, label), h('ul', {}, list.map((p) => node(p)))) : null);
  return h('div', { class: 'family-tree', role: 'group', 'aria-label': `Family of ${page.person.title}` },
    row('Parents', [...of('father'), ...of('mother')]),
    h('div', { class: 'tree-row' }, h('span', { class: 'fine tree-label' }, ''), h('ul', {}, node(page.person, true), of('partner').map((p) => node(p)))),
    row(RELATION_LABELS.sibling, of('sibling')),
    row(RELATION_LABELS.child, of('child')));
}

async function personPage(ctx, module, id) {
  const [page, entry] = await Promise.all([api.person(id).catch(() => null), api.entry(module.abbreviation, id).catch(() => null)]);
  if (!page) return h('p', { class: 'empty-state' }, 'This person is not in the list.');
  const line = await ancestors(page);
  const { preview } = await import('./library.js');
  const facts = [page.person.gender === 'female' ? 'Woman' : page.person.gender === 'male' ? 'Man' : '', lifeLabel(page.person), `named in ${page.person.count} ${page.person.count === 1 ? 'passage' : 'passages'}`].filter(Boolean).join(' · ');
  return h('article', { class: 'person' },
    h('h3', {}, page.person.title),
    h('p', { class: 'fine' }, facts),
    page.family.length ? familyTree(ctx, page) : null,
    line.length ? h('p', { class: 'fine ancestry' }, 'Line of descent: ', line.map((p, i) => [i ? ' ← ' : '', personButton(ctx, p)])) : null,
    entry?.body ? h('div', { class: 'entry-body' }, renderMarkup(entry.body, { onRef: (range, button) => preview(ctx, range, button) })) : null,
    entry?.spans?.length ? [h('h4', {}, 'Verses'), await verseList(ctx, entry.spans, 80)] : null);
}

export async function peopleTab(container, ctx, options = {}) {
  const module = peopleModule(ctx);
  if (!module) return;
  const input = h('input', { type: 'search', placeholder: 'Find a person', 'aria-label': 'Find a person' });
  const results = h('div', { class: 'people-results' });
  const page = h('div', { 'aria-live': 'polite' });
  let asked = 0;
  const search = async () => {
    const ticket = ++asked;
    const text = input.value.trim();
    const found = text ? await api.peopleSearch(text).catch(() => []) : [];
    if (ticket !== asked) return;
    clear(results, found.length ? h('p', { class: 'topic-list' }, found.map((p) => [personButton(ctx, p), h('span', { class: 'fine' }, ` ${p.count} `), ' '])) : text ? h('p', { class: 'empty-state' }, 'Nobody by that name.') : null);
  };
  input.addEventListener('input', search);
  container.append(input, results, page);
  let id = options.person;
  if (!id) {
    const s = splitOsis(ctx.focus() || '');
    if (s) id = (await api.peopleIn(`${s.book}.${s.chapter}.0`, `${s.book}.${s.chapter}.999`).catch(() => []))[0]?.id;
  }
  if (id) page.append(await personPage(ctx, module, id));
  else page.append(h('p', { class: 'empty-state' }, 'Type a name, or open a chapter that names someone.'));
}
