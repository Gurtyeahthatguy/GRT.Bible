/** On Android, writes the next two weeks for the home-screen widget: verse, celebration and readings. */

import { api } from './api.js';
import { rangeLabels } from './library.js';
import { isoDate, joinLabels } from './liturgy.js';
import { splitRange } from './markup.js';
import { dayOfYear } from './study.js';

const AHEAD = 14;

async function verseOf(ctx, date) {
  const module = ctx.module();
  const [start, end] = await api.votd(dayOfYear(date));
  const [first, last] = await api.resolve(module.abbreviation, [start, end]);
  if (!first) return { verse: '', ref: '' };
  const chapter = await api.chapter(module.abbreviation, first.book, first.chapter);
  const lastVerse = last && last.chapter === first.chapter ? last.verse : first.verse;
  const verse = chapter.verses.filter((v) => v.verse >= first.verse && v.verse <= lastVerse).map((v) => v.text.replace(/\n/g, ' ')).join(' ');
  return { verse, ref: `${ctx.placeLabel(first, lastVerse)} (${module.abbreviation})` };
}

async function dayOf(ctx, date) {
  const iso = isoDate(date);
  const italian = ctx.module().language === 'it';
  let title = '';
  let readings = '';
  try {
    const day = await api.liturgy(iso);
    title = italian ? day.celebration.it : day.celebration.en;
    const mass = day.masses[0];
    const ranges = (mass?.readings || []).map((r) => (r.osis || []).map((o) => splitRange(o)).filter(Boolean)).filter((r) => r.length);
    const labels = await Promise.all(ranges.map((r) => rangeLabels(ctx, r).then(joinLabels)));
    readings = labels.join(' · ');
  } catch {
    // A day the calendar cannot give still shows its verse.
  }
  const verse = await verseOf(ctx, date).catch(() => ({ verse: '', ref: '' }));
  return { date: iso, title, readings, ...verse };
}

/** Sends the days to the phone; does nothing elsewhere. */
export async function feedWidget(ctx, from = new Date()) {
  if (!window.grtWidget) return;
  const days = [];
  for (let i = 0; i < AHEAD; i++) {
    days.push(await dayOf(ctx, new Date(from.getFullYear(), from.getMonth(), from.getDate() + i)));
  }
  window.grtWidget.update(JSON.stringify(days));
}
