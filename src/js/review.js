/** Spaced repetition: verses to learn by heart, and a daily handful of highlights and notes to read again. */

import { api } from './api.js';
import { clear, h, withBreaks } from './dom.js';
import { compareOsis } from './reference.js';
import { dayOf } from './stats.js';

/** How many highlights and notes come back each day. */
export const DAILY = 5;
const NEVER = '9999-12-31';

export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The card after an answer: 0 forgot, 1 hard, 2 right, 3 easy. */
export function schedule(card, grade, today) {
  let { interval = 0, reps = 0 } = card;
  let ease = card.ease || 2500;
  if (grade === 0) {
    reps = 0;
    interval = 1;
    ease = Math.max(1300, ease - 200);
  } else {
    reps += 1;
    if (reps === 1) interval = grade === 3 ? 3 : 1;
    else if (reps === 2) interval = grade === 1 ? 3 : grade === 3 ? 8 : 6;
    else interval = Math.max(interval + 1, Math.round(interval * (ease / 1000) * (grade === 1 ? 0.6 : grade === 3 ? 1.3 : 1)));
    ease = Math.min(3500, Math.max(1300, ease + (grade === 1 ? -150 : grade === 3 ? 150 : 0)));
  }
  return { ...card, interval, reps, ease, due: addDays(today, interval) };
}

/** When a highlight or note comes back: 1 in a few days, 2 in a week or more, 3 in a month or more. */
export function returnIn(card, grade, today) {
  const [least, growth] = { 1: [3, 1], 2: [7, 1.5], 3: [30, 2] }[grade];
  const interval = Math.max(least, Math.round((card.interval || 0) * growth));
  return { ...card, interval, reps: (card.reps || 0) + 1, ease: card.ease || 2500, due: addDays(today, interval) };
}

export const cardId = (kind, target) => `${kind[0]}:${target}`;
const highlightKey = (x) => `${x.start}-${x.end}`;

/** Today's cards: the verses due, then highlights and notes due or new, up to the daily number. */
export function queue(user, today, daily = DAILY) {
  const cards = new Map(user.cards.map((c) => [c.id, c]));
  const verses = user.cards.filter((c) => c.kind === 'verse' && c.due <= today).sort((a, b) => a.due.localeCompare(b.due));
  const items = [
    ...user.highlights.map((x) => ({ kind: 'highlight', target: highlightKey(x), start: x.start })),
    ...user.notes.filter((n) => (n.text || '').trim() || n.quote).map((n) => ({ kind: 'note', target: n.id, start: n.start })),
  ].map((x) => ({ ...x, card: cards.get(cardId(x.kind, x.target)) }));
  const due = items.filter((x) => x.card && x.card.due <= today).sort((a, b) => a.card.due.localeCompare(b.card.due));
  // New ones come in the order of the Bible, a few each day, so the whole store comes round in time.
  const fresh = items.filter((x) => !x.card).sort((a, b) => compareOsis(a.start, b.start));
  // Those answered today count: a card is due its interval after the day it was answered.
  const seen = user.cards.filter((c) => c.kind !== 'verse' && c.due !== NEVER && c.interval > 0 && addDays(c.due, -c.interval) === today).length;
  const reading = [...due, ...fresh].slice(0, Math.max(0, daily - seen)).map((x) => x.card || { id: cardId(x.kind, x.target), kind: x.kind, target: x.target, due: today, interval: 0, ease: 0, reps: 0 });
  return { verses, reading };
}

function saveCard(ctx, card) {
  const user = ctx.user();
  user.cards = [...user.cards.filter((c) => c.id !== card.id), card];
  ctx.saveUser();
}

/** Adds the passage to the verses to learn, due today; says whether it was new. */
export function memorise(user, start, end) {
  const target = start === end ? start : `${start}-${end}`;
  const id = cardId('verse', target);
  if (user.cards.some((c) => c.id === id)) return false;
  user.cards.push({ id, kind: 'verse', target, due: dayOf(), interval: 0, ease: 0, reps: 0 });
  return true;
}

/** "In the beginning" becomes "I t b": a hint that does not give the words away. */
export function initials(text) {
  return text.replace(/([\p{L}\p{N}])[\p{L}\p{N}\p{M}'’]*/gu, '$1');
}

async function passage(ctx, target) {
  const [start, end = start] = target.split('-');
  const module = ctx.module();
  const verses = await api.passage(module.abbreviation, start, end).catch(() => []);
  const [label] = await (await import('./library.js')).rangeLabels(ctx, [{ start, end }]);
  const text = verses.map((v) => v.text).join(' ').trim();
  return { label, text: text || `Not in ${module.abbreviation}: choose another translation in the toolbar.`, module };
}

function grades(labels, onGrade) {
  return h('div', { class: 'row review-grades', role: 'group', 'aria-label': 'How did it go?' },
    labels.map(([grade, label, title]) => h('button', { type: 'button', title, onclick: () => onGrade(grade) }, label)));
}

async function verseCard(ctx, card, next) {
  const { label, text, module } = await passage(ctx, card.target);
  const body = h('p', { class: 'review-text', lang: module.language, dir: module.direction || 'ltr' }, initials(text));
  const answer = grades([[0, 'Again', 'Forgot it: tomorrow'], [1, 'Hard', 'With effort'], [2, 'Good', 'Said it right'], [3, 'Easy', 'Without thinking']], (g) => {
    saveCard(ctx, schedule(card, g, dayOf()));
    next();
  });
  answer.hidden = true;
  const show = h('button', {
    type: 'button',
    onclick: () => {
      clear(body, withBreaks(text));
      show.hidden = true;
      answer.hidden = false;
      answer.querySelector('button:nth-child(3)').focus();
    },
  }, 'Show the verse');
  return h('article', { class: 'card review-card' },
    h('header', {}, h('strong', {}, label), h('span', { class: 'fine' }, card.reps ? `learnt ${card.reps} ${card.reps === 1 ? 'time' : 'times'} in a row` : 'new')),
    h('p', { class: 'fine' }, 'Say the verse; the first letters help.'), body, show, answer);
}

async function readingCard(ctx, card, next) {
  const user = ctx.user();
  let quote = '';
  let words = '';
  let start = '';
  let end = '';
  if (card.kind === 'highlight') {
    const x = user.highlights.find((y) => highlightKey(y) === card.target);
    if (!x) return null;
    ({ start, end } = x);
  } else {
    const n = user.notes.find((y) => y.id === card.target);
    if (!n) return null;
    start = n.start;
    end = n.end || n.start;
    words = n.text || '';
    quote = n.quote || '';
  }
  const { label, text, module } = await passage(ctx, start === end ? start : `${start}-${end}`);
  return h('article', { class: 'card review-card' },
    h('header', {}, h('button', { type: 'button', class: 'link', onclick: () => ctx.openRange?.(start, end) }, label),
      h('span', { class: 'fine' }, card.kind === 'highlight' ? 'Your highlight' : 'Your note')),
    h('p', { class: 'review-text', lang: module.language, dir: module.direction || 'ltr' }, quote ? `“${quote}”` : withBreaks(text)),
    words ? h('p', { class: 'note-text' }, withBreaks(words)) : null,
    grades([[1, 'Soon', 'Show it again in a few days'], [2, 'Later', 'In a week or more'], [3, 'Much later', 'In a month or more'], [-1, 'Not again', 'Leave it out of the review']], (g) => {
      saveCard(ctx, g < 0 ? { ...card, due: NEVER } : returnIn(card, g, dayOf()));
      next();
    }));
}

export async function renderReview(container, ctx) {
  const stage = h('div', { 'aria-live': 'polite' });
  const step = async () => {
    const today = dayOf();
    const { verses, reading } = queue(ctx.user(), today);
    const next = verses[0] || reading[0];
    if (!next) {
      const learning = ctx.user().cards.filter((c) => c.kind === 'verse');
      clear(stage, h('p', { class: 'empty-state' }, learning.length || ctx.user().highlights.length || ctx.user().notes.length
        ? 'Nothing more to review today.' : 'Select a verse and choose Memorise to learn it by heart; highlights and notes come back here a few a day.'));
      return;
    }
    const card = next.kind === 'verse' ? await verseCard(ctx, next, step) : await readingCard(ctx, next, step);
    if (!card) {
      saveCard(ctx, { ...next, due: NEVER });
      step();
      return;
    }
    clear(stage, h('p', { class: 'fine' }, `${verses.length} ${verses.length === 1 ? 'verse' : 'verses'} and ${reading.length} ${reading.length === 1 ? 'highlight or note' : 'highlights and notes'} left today`), card);
  };
  const learning = await learningList(ctx);
  container.append(...[stage, learning].filter(Boolean));
  await step();
}

/** Every verse being learnt, when it comes back, and a way to stop. */
async function learningList(ctx) {
  const cards = ctx.user().cards.filter((c) => c.kind === 'verse').sort((a, b) => a.due.localeCompare(b.due));
  if (!cards.length) return null;
  const { rangeLabels } = await import('./library.js');
  const labels = await rangeLabels(ctx, cards.map((c) => {
    const [start, end = start] = c.target.split('-');
    return { start, end };
  }));
  return h('details', { class: 'learning' }, h('summary', {}, `Verses you are learning (${cards.length})`),
    h('ul', {}, cards.map((c, i) => h('li', {}, labels[i], h('span', { class: 'fine' }, ` · next ${c.due}`), ' ',
      h('button', {
        type: 'button',
        class: 'link',
        onclick: () => {
          ctx.user().cards = ctx.user().cards.filter((x) => x.id !== c.id);
          ctx.saveUser();
          ctx.refresh();
        },
      }, 'Stop')))));
}

/** The line on Today: how much is waiting. */
export function reviewLine(ctx) {
  const { verses, reading } = queue(ctx.user(), dayOf());
  const n = verses.length + reading.length;
  if (!n) return null;
  return h('p', {}, h('button', { type: 'button', class: 'link', onclick: () => ctx.openStudy('review') },
    `To review today: ${verses.length ? `${verses.length} ${verses.length === 1 ? 'verse' : 'verses'}` : ''}${verses.length && reading.length ? ', ' : ''}${reading.length ? `${reading.length} ${reading.length === 1 ? 'highlight or note' : 'highlights and notes'}` : ''}`));
}
