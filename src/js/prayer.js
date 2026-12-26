/** Prayer: the Rosary with its passages, traditional prayers, an examination of conscience and lectio divina. */

import { api } from './api.js';
import { clear, h, withBreaks } from './dom.js';
import { isoDate } from './liturgy.js';
import { preview, rangeLabels } from './library.js';
import { splitRange } from './markup.js';
import { EXAMINATION, LANGUAGES, MYSTERIES, PRAYERS } from './prayers-text.js';

/** The set of mysteries prayed on a day of the week, as Rosarium Virginis Mariae gives them. */
export function mysteriesFor(date = new Date()) {
  const day = date.getDay();
  return MYSTERIES.find((m) => m.days.includes(day));
}

/** The language prayers are shown in: the reader's choice, else the translation's, else English. */
export function prayerLanguage(ctx) {
  const chosen = ctx.settings().prayerLanguage;
  if (LANGUAGES[chosen]) return chosen;
  const own = ctx.module()?.language;
  return LANGUAGES[own] ? own : 'en';
}

function empty(text) {
  return h('p', { class: 'empty-state' }, text);
}

/** A button with a passage's label that opens its verses in place. */
async function passageButton(ctx, osis) {
  const range = splitRange(osis);
  const [label] = range ? await rangeLabels(ctx, [range]).catch(() => [osis]) : [osis];
  const button = h('button', { type: 'button', class: 'link ref', 'aria-expanded': 'false' }, label || osis);
  if (range) button.addEventListener('click', () => preview(ctx, range, button));
  return button;
}

function prayerText(prayer, language) {
  return h('p', { class: 'prayer-text', lang: language }, withBreaks(prayer.text[language] || prayer.text.en));
}

const byId = (id) => PRAYERS.find((p) => p.id === id);

function beads(count, label) {
  const row = h('span', { class: 'beads', role: 'group', 'aria-label': label });
  for (let i = 1; i <= count; i++) {
    row.append(h('button', {
      type: 'button',
      class: 'bead',
      'aria-pressed': 'false',
      'aria-label': `${label}: ${i} of ${count}`,
      onclick: (event) => {
        // A bead marks every bead up to it; pressing the last marked one again steps back.
        const all = [...row.children];
        const at = all.indexOf(event.currentTarget);
        const back = event.currentTarget.getAttribute('aria-pressed') === 'true' && all[at + 1]?.getAttribute('aria-pressed') !== 'true';
        all.forEach((b, j) => b.setAttribute('aria-pressed', String(back ? j < at : j <= at)));
      },
    }));
  }
  return row;
}

let chosenSet = null;

async function rosary(ctx, language) {
  const today = mysteriesFor();
  const set = MYSTERIES.find((m) => m.id === chosenSet) || today;
  const section = h('section', { class: 'rosary', id: 'prayer-rosary' });
  const picker = h('div', { class: 'row', role: 'group', 'aria-label': 'Mysteries' }, MYSTERIES.map((m) => h('button', {
    type: 'button',
    class: m.id === set.id ? null : 'quiet',
    'aria-pressed': String(m.id === set.id),
    onclick: () => {
      chosenSet = m.id;
      ctx.refresh();
    },
  }, m.title[language] || m.title.en, m.id === today.id ? ' · today' : '')));
  const decades = h('ol', { class: 'mysteries' });
  for (const [i, item] of set.items.entries()) {
    decades.append(h('li', {},
      h('p', {}, h('strong', {}, item[language] || item.en), ' ', await passageButton(ctx, item.osis)),
      beads(10, `Decade ${i + 1}`)));
  }
  const order = [
    ['sign', 'credo', 'pater'], ['ave', 'ave', 'ave'], ['gloria'],
  ];
  const how = h('details', {}, h('summary', {}, 'How to pray it'),
    h('p', { class: 'fine' }, 'Begin with the Sign of the Cross, the Creed, an Our Father, three Hail Marys and a Glory Be. For each mystery, name it and read its passage, then pray an Our Father, ten Hail Marys, a Glory Be and the prayer O my Jesus. End with the Hail, Holy Queen.'),
    [...new Set(order.flat().concat(['fatima', 'salve']))].map((id) => h('details', {}, h('summary', {}, byId(id).title[language] || byId(id).title.en), prayerText(byId(id), language))));
  section.append(h('h3', {}, 'Rosary'), picker, decades, how);
  return section;
}

async function prayers(ctx, language) {
  let season = '';
  try {
    season = (await api.liturgy(isoDate(new Date()))).season;
  } catch {
    season = '';
  }
  const easter = season === 'easter';
  const list = PRAYERS.filter((p) => !(p.only === 'easter' && !easter) && !(p.outside === 'easter' && easter));
  return h('section', { id: 'prayer-prayers' }, h('h3', {}, 'Prayers'),
    easter ? h('p', { class: 'fine' }, 'In Easter Time the Queen of Heaven takes the place of the Angelus.') : null,
    list.map((p) => h('details', { class: 'prayer' }, h('summary', {}, p.title[language] || p.title.en), prayerText(p, language))));
}

let examinationStep = 0;

function examination(ctx, language) {
  const section = h('section', { class: 'examination', id: 'prayer-examination' });
  const draw = () => {
    const at = examinationStep;
    const done = at >= EXAMINATION.length;
    const nav = h('div', { class: 'row' },
      h('button', { type: 'button', class: 'quiet', disabled: at === 0, onclick: () => { examinationStep = Math.max(0, at - 1); draw(); } }, '‹ Back'),
      h('span', { class: 'grow fine' }, done ? 'The end' : `${at + 1} of ${EXAMINATION.length}`),
      done
        ? h('button', { type: 'button', class: 'quiet', onclick: () => { examinationStep = 0; draw(); } }, 'Start again')
        : h('button', { type: 'button', onclick: () => { examinationStep = at + 1; draw(); } }, 'Next ›'));
    let body;
    if (done) {
      body = [h('p', {}, 'Thank God for his mercy, and say an act of contrition.'), prayerText(byId('contrition'), language)];
    } else {
      const part = EXAMINATION[at];
      body = h('div', {},
        h('h4', {}, part.title), h('p', { class: 'fine' }, h('span', {}, 'Read '), passageWait(ctx, part.osis)),
        h('ul', { class: 'questions' }, part.questions.map((q) => h('li', {}, h('label', {}, h('input', { type: 'checkbox' }), ' ', q)))));
    }
    clear(section, h('h3', {}, 'Examination of conscience'),
      h('p', { class: 'fine' }, 'One commandment at a time. Nothing you tick here is saved or leaves this page.'),
      body, nav);
  };
  draw();
  return section;
}

/** A passage button drawn as soon as its label is known. */
function passageWait(ctx, osis) {
  const slot = h('span', {}, osis);
  passageButton(ctx, osis).then((b) => slot.replaceChildren(b)).catch(() => {});
  return slot;
}

const STEPS = [
  ['lectio', 'Read', 'Read the Gospel slowly, aloud if you can. Notice the word or phrase that stays with you.'],
  ['meditation', 'Reflect', 'Turn that word over in your mind. What does it say to you today, in your life as it is?'],
  ['prayer', 'Pray', 'Speak to God about it, in your own words.'],
  ['contemplation', 'Rest', 'Stay a few minutes in silence before God, without many words.'],
  ['action', 'Act', 'Choose one thing to do today because of this word.'],
];

/** Today's Gospel, or null on a day without one. */
async function gospelOfDay(iso) {
  const day = await api.liturgy(iso);
  const reading = day.masses.flatMap((m) => m.readings).find((r) => r.slot === 'gospel');
  const ranges = (reading?.osis || []).map((o) => splitRange(o)).filter(Boolean);
  return ranges.length ? { start: ranges[0].start, end: ranges[ranges.length - 1].end } : null;
}

function silence(minutes) {
  const out = h('span', { class: 'fine', 'aria-live': 'polite' });
  let timer = null;
  const button = h('button', {
    type: 'button',
    class: 'quiet',
    onclick: () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
        out.textContent = '';
        button.textContent = `${minutes} minutes of silence`;
        return;
      }
      const end = Date.now() + minutes * 60_000;
      button.textContent = 'Stop';
      const tick = () => {
        const left = Math.max(0, Math.round((end - Date.now()) / 1000));
        out.textContent = left ? ` ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ' The time is over.';
        if (!left) {
          clearInterval(timer);
          timer = null;
          button.textContent = `${minutes} minutes of silence`;
        }
      };
      tick();
      timer = setInterval(tick, 1000);
    },
  }, `${minutes} minutes of silence`);
  return h('span', {}, button, out);
}

async function lectio(ctx) {
  const section = h('section', { class: 'lectio', id: 'prayer-lectio' }, h('h3', {}, 'Lectio divina on the Gospel of the day'));
  const iso = isoDate(new Date());
  let gospel = null;
  try {
    gospel = await gospelOfDay(iso);
  } catch {
    gospel = null;
  }
  if (!gospel) {
    section.append(empty('The calendar gives no Gospel for today.'));
    return section;
  }
  const user = ctx.user();
  const id = `lectio-${iso}`;
  const entry = () => user.journal.find((j) => j.id === id);
  const passage = await passageButton(ctx, `${gospel.start}-${gospel.end}`);
  const steps = h('ol', { class: 'lectio-steps' });
  for (const [key, title, help] of STEPS) {
    const item = h('li', {}, h('h4', {}, title), h('p', { class: 'fine' }, help));
    if (key === 'lectio') item.append(h('p', {}, passage));
    else {
      const area = h('textarea', { rows: 3, 'aria-label': title, dataset: { step: key } });
      area.value = entry()?.[key] || '';
      area.addEventListener('input', () => {
        let e = entry();
        if (!e) {
          e = { id, date: iso, start: gospel.start, end: gospel.end, meditation: '', prayer: '', contemplation: '', action: '' };
          user.journal.push(e);
        }
        e[key] = area.value;
        ctx.saveUser();
      });
      if (key === 'contemplation') item.append(h('p', {}, silence(5)));
      item.append(area);
    }
    steps.append(item);
  }
  section.append(h('p', { class: 'fine' }, 'What you write is kept in your journal, in your data file, and travels with it.'), steps);
  // The passage opens by itself: reading comes first.
  queueMicrotask(() => passage.click());
  return section;
}

function journal(ctx) {
  const entries = [...ctx.user().journal].sort((a, b) => b.date.localeCompare(a.date));
  const section = h('section', { id: 'prayer-journal' }, h('h3', {}, 'Journal'));
  if (!entries.length) {
    section.append(empty('Your lectio divina will be kept here, one day at a time.'));
    return section;
  }
  for (const e of entries) {
    const [y, m, d] = e.date.split('-').map(Number);
    const when = new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    section.append(h('details', { class: 'card' },
      h('summary', {}, `${when} · ${ctx.osisLabel(e.start, e.end)}`),
      STEPS.slice(1).filter(([key]) => e[key]).map(([key, title]) => h('p', {}, h('strong', {}, `${title}. `), withBreaks(e[key]))),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'link', onclick: () => ctx.openRange(e.start, e.end) }, 'Open the passage'),
        h('button', {
          type: 'button',
          class: 'quiet danger',
          onclick: () => {
            ctx.user().journal = ctx.user().journal.filter((x) => x.id !== e.id);
            ctx.saveUser();
            ctx.refresh();
          },
        }, 'Delete'))));
  }
  return section;
}

let wanted = null;

/** Asks the next drawing of the tab to scroll to one of its sections. */
export function openSection(id) {
  wanted = id;
}

export async function renderPrayer(container, ctx) {
  const language = prayerLanguage(ctx);
  const languages = h('div', { class: 'row', role: 'group', 'aria-label': 'Language of the prayers' },
    h('span', { class: 'fine' }, 'Prayers in'),
    Object.entries(LANGUAGES).map(([code, name]) => h('button', {
      type: 'button',
      class: code === language ? null : 'quiet',
      'aria-pressed': String(code === language),
      lang: code,
      onclick: () => {
        ctx.setSetting('prayerLanguage', code);
        ctx.refresh();
      },
    }, name)));
  const jump = h('nav', { class: 'row fine', 'aria-label': 'Sections' }, [
    ['prayer-rosary', 'Rosary'], ['prayer-prayers', 'Prayers'], ['prayer-examination', 'Examination'], ['prayer-lectio', 'Lectio divina'], ['prayer-journal', 'Journal'],
  ].map(([id, label]) => h('button', { type: 'button', class: 'link', onclick: () => container.querySelector(`#${id}`)?.scrollIntoView?.({ block: 'start' }) }, label)));
  container.append(languages, jump, await rosary(ctx, language), await prayers(ctx, language), examination(ctx, language), await lectio(ctx), journal(ctx));
  if (wanted) {
    container.querySelector(`#${wanted}`)?.scrollIntoView?.({ block: 'start' });
    wanted = null;
  }
}

/** The day's mysteries and saint, for the Today tab. */
export async function todayPrayer(ctx) {
  const language = prayerLanguage(ctx);
  const set = mysteriesFor();
  const parts = [];
  const saints = ctx.allModules().find((m) => m.kind === 'book' && m.id === 'eng-butler-saints');
  if (saints) {
    const now = new Date();
    const key = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const entry = await api.entryByKey(saints.abbreviation, key).catch(() => null);
    if (entry) {
      // Titles read `December 20. St. Philogonius, Bishop`.
      const name = entry.title.replace(/^[A-Z][a-z]+ \d+\.\s*/, '');
      parts.push(h('p', {}, h('span', { class: 'fine' }, 'Saint of the day: '),
        h('button', { type: 'button', class: 'link', onclick: () => ctx.openEntry(saints.abbreviation, key) }, name)));
    }
  }
  parts.push(h('p', {}, h('span', { class: 'fine' }, 'Rosary: '),
    h('button', { type: 'button', class: 'link', onclick: () => ctx.openStudy('prayer', 'prayer-rosary') }, set.title[language] || set.title.en),
    h('span', { class: 'fine' }, ' · '),
    h('button', { type: 'button', class: 'link', onclick: () => ctx.openStudy('prayer', 'prayer-lectio') }, 'Lectio divina on the Gospel')));
  return h('section', { class: 'today-prayer' }, parts);
}
