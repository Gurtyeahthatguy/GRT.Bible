/** The settings dialog: reading, copying, videos and the reader's file. */

import { api, ask, onAndroid, pickFile, pickSave } from './api.js';
import { clear, h } from './dom.js';
import { openGuide } from './guide.js';
import { KIND_LABELS } from './library.js';
import { closeOverlay, openOverlay, toast } from './overlay.js';
import { THEMES } from './settings.js';
import { FILTER_COLORS, FILTER_KINDS } from './filters.js';

function field(label, control, note = null) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, note ? h('span', { class: 'fine' }, note) : null);
}

function check(label, value, onchange) {
  const box = h('input', { type: 'checkbox' });
  box.checked = value;
  box.addEventListener('change', () => onchange(box.checked));
  return h('label', { class: 'check' }, box, h('span', {}, label));
}

function choice(name, options, value, onchange) {
  return h('div', { class: 'choice', role: 'radiogroup' },
    options.map(([v, label]) => {
      const radio = h('input', { type: 'radio', name, value: v });
      radio.checked = v === value;
      radio.addEventListener('change', () => radio.checked && onchange(v));
      return h('label', { class: 'check' }, radio, h('span', {}, label));
    }));
}

/** Words of Jesus in red, and the visual filters: each with its colour, on or off, and a way to add one. */
function filtersSection(ctx) {
  const section = h('section', {});
  const draw = () => {
    const list = ctx.settings().filters;
    const save = (next) => {
      ctx.setSetting('filters', next);
      draw();
    };
    const kind = h('select', { 'aria-label': 'Kind of filter' }, Object.entries(FILTER_KINDS).map(([k, label]) => h('option', { value: k }, label)));
    const value = h('input', { type: 'text', placeholder: 'G26, λόγος, aor imv…', 'aria-label': 'What to colour' });
    const searches = h('select', { 'aria-label': 'Saved search', hidden: true }, ctx.user().saved_searches.map((x) => h('option', { value: x.query }, x.label || x.query)));
    kind.addEventListener('change', () => {
      searches.hidden = kind.value !== 'search';
      value.hidden = kind.value === 'search';
    });
    const add = h('button', {
      type: 'button',
      onclick: () => {
        const v = kind.value === 'search' ? searches.value : value.value.trim();
        if (!v) return;
        const used = new Set(list.map((f) => f.color));
        save([...list, { id: `f${Date.now().toString(36)}`, kind: kind.value, value: v, label: v, color: FILTER_COLORS.find((c) => !used.has(c)) || FILTER_COLORS[0], on: true }]);
      },
    }, 'Add');
    section.replaceChildren(
      h('h3', {}, 'Visual filters'),
      check('Words of Jesus in red, where the translation marks them', ctx.settings().redLetters, (v) => ctx.setSetting('redLetters', v)),
      list.length ? h('ul', { class: 'filter-list' }, list.map((f) => {
        const colour = h('select', { 'aria-label': `Colour of ${f.label}` }, FILTER_COLORS.map((c) => h('option', { value: c, selected: c === f.color }, c)));
        colour.addEventListener('change', () => save(list.map((x) => (x === f ? { ...x, color: colour.value } : x))));
        const on = h('input', { type: 'checkbox', 'aria-label': `Show ${f.label}` });
        on.checked = f.on;
        on.addEventListener('change', () => save(list.map((x) => (x === f ? { ...x, on: on.checked } : x))));
        return h('li', {}, on, h('span', { class: `filter-swatch filter-${f.color}` }), h('span', {}, `${f.label} `, h('span', { class: 'fine' }, FILTER_KINDS[f.kind])), colour,
          h('button', { type: 'button', class: 'link', onclick: () => save(list.filter((x) => x !== f)) }, 'Remove'));
      })) : h('p', { class: 'fine' }, 'Colour a word, a grammatical form or the words a saved search finds, wherever they appear in the text. Words and forms need a text with its words, such as SBLGNT or OSHB.'),
      h('div', { class: 'row' }, kind, value, searches, add));
  };
  draw();
  return section;
}

function speedInput(value, onchange) {
  const input = h('input', { type: 'number', min: 80, max: 600, step: 10, value });
  input.addEventListener('change', () => onchange(Number(input.value)));
  return input;
}

/** What the AppArmor or SELinux label says, in words. */
export function confinementText(platform, label) {
  if (!label) return platform === 'windows' ? 'Windows does not confine programs this way; the program relies on having no network code.' : 'The system does not say.';
  if (platform === 'android') return `Android's sandbox for apps (${label.split(':')[2] || label}).`;
  const mode = /\((\w+)\)$/.exec(label)?.[1];
  if (label === 'unconfined' || mode === 'unconfined') return 'No AppArmor profile is loaded for this copy. The .deb and .rpm packages install one; an AppImage runs without it.';
  if (mode === 'enforce') return `AppArmor profile ${label.replace(/ \(\w+\)$/, '')} loaded and enforced: no network, and files only where the program needs them.`;
  if (mode === 'complain') return `AppArmor profile ${label.replace(/ \(\w+\)$/, '')} loaded in complain mode: it logs, it does not block.`;
  return `AppArmor label: ${label}.`;
}

/** The protections in force, read from the system each time the section opens. */
function protectionsSection() {
  const list = h('dl', { class: 'protections', 'aria-live': 'polite' }, h('dt', {}, 'Reading…'));
  const fill = async () => {
    let p;
    try {
      p = await api.protections();
    } catch (error) {
      list.replaceChildren(h('dt', {}, String(error)));
      return;
    }
    if (!p) {
      list.replaceChildren(h('dt', {}, 'The program could not read them.'));
      return;
    }
    const rows = [
      ['Confinement', confinementText(p.platform, p.confinement)],
      ['Internet connections open now', p.internet_sockets === null || p.internet_sockets === undefined
        ? 'This system does not let a program count them.'
        : `${p.internet_sockets}${p.local_sockets ? `; ${p.local_sockets} more stay inside this computer, as a test driver's do` : ''}${p.unreadable ? `; ${p.unreadable} of the window's processes could not be read` : ''}.`],
      ['The window may connect to', p.connect_src === "'self' ipc: http://ipc.localhost" ? 'itself only: no address on the internet.' : p.connect_src || 'nothing'],
      p.platform === 'android' ? ['Android permissions', 'None. Each APK is checked for that before release, internet included.'] : null,
      ['Modules', `${p.bundled} came with the program; of those installed later, ${p.signed} are signed by a key the program knows, ${p.unknown_key} by an unknown key, ${p.unsigned} unsigned.`],
      ['Your data', `In ${p.data_dir}, on this device. Nothing is sent anywhere; videos open in your ${onAndroid() ? 'browser or video app' : 'browser'} only when you ask.`],
    ].filter(Boolean);
    list.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  };
  fill();
  return h('section', {},
    h('h3', {}, 'Protections'),
    list,
    h('div', { class: 'row' }, h('button', { class: 'quiet', onclick: fill }, 'Check again')));
}

/** Fills the Settings page. */
export function renderPreferences(page, ctx) {
  const copies = h('div', { class: 'backup-list', 'aria-live': 'polite' });
  const s = ctx.settings();
  const set = (key, value) => ctx.setSetting(key, value);

  const theme = h('select', {}, THEMES.map((t) => h('option', { value: t.id }, t.label)));
  theme.value = s.theme;
  theme.addEventListener('change', () => set('theme', theme.value));

  const size = h('input', { type: 'range', min: 12, max: 36, value: s.fontSize });
  const sizeValue = h('output', {}, `${s.fontSize} px`);
  size.addEventListener('input', () => {
    sizeValue.textContent = `${size.value} px`;
    set('fontSize', Number(size.value));
  });

  const width = h('input', { type: 'range', min: 60, max: 70, value: s.lineWidth });
  const widthValue = h('output', {}, `${s.lineWidth} characters`);
  width.addEventListener('input', () => {
    widthValue.textContent = `${width.value} characters`;
    set('lineWidth', Number(width.value));
  });

  const counts = Object.entries(KIND_LABELS)
    .map(([kind, [, plural]]) => [plural, ctx.allModules().filter((m) => m.kind === kind).length])
    .filter(([, n]) => n > 0)
    .map(([plural, n]) => `${n} ${plural.toLowerCase()}`);

  const body = h('div', { class: 'preferences' },
    h('section', {},
      h('h3', {}, 'Reading'),
      field('Theme', theme),
      field('Text size', h('span', { class: 'row' }, size, sizeValue)),
      field('Line length', h('span', { class: 'row' }, width, widthValue)),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Layout'),
        choice('layout', [['paragraphs', 'Continuous paragraphs'], ['verses', 'One verse per line']], s.layout, (v) => set('layout', v))),
      check('Verse numbers', s.verseNumbers, (v) => set('verseNumbers', v)),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Reading font'),
        choice('readingfont', [['book', 'Book'], ['dyslexia', 'Easier for dyslexic readers']], s.readingFont, (v) => set('readingFont', v)),
        h('span', { class: 'fine' }, 'Atkinson Hyperlegible, made by the Braille Institute so that letters are not mistaken for one another.')),
      check('A line guide that follows the pointer', s.lineGuide, (v) => set('lineGuide', v)),
      check('Section headings and chapter summaries', s.titles, (v) => set('titles', v)),
      ctx.allModules().some((m) => m.abbreviation === 'MAR')
        ? check('Martini\'s summary beside translations that have none', s.summaries, (v) => set('summaries', v)) : null,
      check('Notes of the edition', s.sourceNotes, (v) => set('sourceNotes', v)),
      h('h3', {}, 'Immersive reading'),
      h('p', { class: 'fine' }, `The text alone on the screen, with the time left in the chapter and the book. ${onAndroid()
        ? 'The ⛶ button beside the chapter title opens it; the ✕ in the corner or Back closes it.' : 'F11 or the ⛶ button beside the chapter title opens it; Esc closes it.'}`),
      check('At the end of a chapter, go on to the next one', s.continuous, (v) => set('continuous', v)),
      field('Reading speed', speedInput(s.readingSpeed, (v) => set('readingSpeed', v)), 'Words a minute, for the time left.')),
    filtersSection(ctx),
    h('section', {},
      h('h3', {}, 'Greek and Hebrew'),
      check('Greek accents and breathings', s.original.greekAccents, (v) => set('original', { ...ctx.settings().original, greekAccents: v })),
      check('Hebrew vowel points', s.original.hebrewPoints, (v) => set('original', { ...ctx.settings().original, hebrewPoints: v })),
      check('Hebrew cantillation marks', s.original.hebrewAccents, (v) => set('original', { ...ctx.settings().original, hebrewAccents: v })),
      check('Syntax under each word of the interlinear', s.syntax, (v) => set('syntax', v)),
      h('p', { class: 'fine' }, 'Greek and Hebrew use the fonts installed on this system. Gentium Plus and SBL Hebrew or Ezra SIL show them best; otherwise the system\'s Noto or DejaVu fonts are used.')),
    h('section', {},
      h('h3', {}, 'Copying'),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Reference'),
        choice('refpos', [['after', 'After the text'], ['before', 'Before the text']], s.copy.refPosition, (v) => set('copy', { ...ctx.settings().copy, refPosition: v }))),
      check('Include the translation abbreviation', s.copy.includeModule, (v) => set('copy', { ...ctx.settings().copy, includeModule: v })),
      check('Include verse numbers', s.copy.includeNumbers, (v) => set('copy', { ...ctx.settings().copy, includeNumbers: v }))),
    h('section', {},
      h('h3', {}, 'Videos'),
      check('Show the video section', s.videos === true, (v) => set('videos', v)),
      h('p', { class: 'fine' }, `Videos are chosen by the author and open in your ${onAndroid() ? 'browser or video app' : 'web browser'}, after checking the site is on the allowed list. Nothing about your reading is sent anywhere, and GRT Bible is not affiliated with the channels it lists.`)),
    h('section', {},
      h('h3', {}, 'Your data'),
      h('p', { class: 'fine' }, 'Reading position, history, notes, highlights, bookmarks, saved videos and your video lists live in one .grt file. A copy of it is kept each day, and before every import, merge or restore; the last ten stay.'),
      h('div', { class: 'row' },
        h('button', {
          onclick: async () => {
            const path = await pickSave('Export your data', 'GRT Bible.grt', [{ name: 'GRT file', extensions: ['grt'] }]);
            if (!path) return;
            try {
              await ctx.flushUser();
              await api.exportUser(path);
              toast('Your data was exported.');
            } catch (error) {
              toast(String(error), 5000);
            }
          },
        }, 'Export…'),
        h('button', {
          onclick: async () => {
            const path = await pickFile('Import your data', [{ name: 'GRT file', extensions: ['grt'] }]);
            if (!path) return;
            if (!(await ask('Replace your notes, highlights, bookmarks and history with the ones in this file?'))) return;
            try {
              await ctx.flushUser();
              ctx.replaceUser(await api.importUser(path));
              toast('Your data was imported.');
            } catch (error) {
              toast(String(error), 5000);
            }
          },
        }, 'Import…'),
        h('button', {
          title: 'Add what another device holds, keeping the later change of each note, highlight and bookmark',
          onclick: async () => {
            const path = await pickFile('Merge data from another device', [{ name: 'GRT file', extensions: ['grt'] }]);
            if (!path) return;
            try {
              await ctx.flushUser();
              const { data, report } = await api.mergeUser(path);
              ctx.replaceUser(data);
              toast(mergeSummary(report), 5000);
            } catch (error) {
              toast(String(error), 5000);
            }
          },
        }, 'Merge…'),
        h('button', { onclick: () => showBackups(ctx, copies) }, 'Earlier copies…')),
      copies),
    h('section', {},
      h('h3', {}, 'Modules'),
      h('p', { class: 'fine' }, `Installed: ${counts.join(', ')}. Translations, commentaries, cross-references, dictionaries and books are listed, installed and removed in the library.`),
      h('div', { class: 'row' },
        h('button', { onclick: () => ctx.openLibrary('installed') }, 'Open the library'),
        h('button', { class: 'quiet', onclick: () => openGuide() }, 'How to install modules'))),
    protectionsSection(),
    h('section', {},
      h('h3', {}, 'About'),
      h('p', { class: 'fine' }, onAndroid()
        ? `GRT Bible ${ctx.version()}. Public domain texts, read on this phone. GRT Bible has no permission to use the internet; only the video section hands links to your browser or video app.`
        : `GRT Bible ${ctx.version()}. Public domain texts, read on this computer. GRT Bible does not connect to the internet; only the video section hands links to your browser.`)),
  );
  clear(page, body);
}

/** Says in one line what a merge changed. */
export function mergeSummary({ added = 0, updated = 0, removed = 0 } = {}) {
  const parts = [[added, 'added'], [updated, 'updated'], [removed, 'removed']].filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
  return parts.length ? `Merged: ${parts.join(', ')}.` : 'Merged: nothing new in that file.';
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Lists the kept copies of the reader's file, each with a button to put it back. */
async function showBackups(ctx, box) {
  box.replaceChildren(h('p', { class: 'fine' }, 'Reading the copies…'));
  let copies = [];
  try {
    await ctx.flushUser();
    copies = await api.backups();
  } catch (error) {
    box.replaceChildren(h('p', { class: 'fine' }, String(error)));
    return;
  }
  if (!copies.length) {
    box.replaceChildren(h('p', { class: 'fine' }, 'No copy yet: the first is kept the next time your data is saved on a new day.'));
    return;
  }
  box.replaceChildren(h('ul', { class: 'backups' }, copies.map((copy) => {
    const taken = new Date(copy.taken.replace(/T(\d\d)(\d\d)(\d\d)Z$/, 'T$1:$2:$3Z'));
    const when = Number.isNaN(taken.getTime()) ? copy.taken : taken.toLocaleString();
    return h('li', {},
      h('span', {}, `${when} · ${plural(copy.notes, 'note')}, ${plural(copy.highlights, 'highlight')}, ${plural(copy.bookmarks, 'bookmark')}`),
      h('button', {
        class: 'quiet',
        onclick: async () => {
          if (!(await ask(`Put back the copy of ${when}? What you have now is kept as a copy first.`))) return;
          try {
            await ctx.flushUser();
            ctx.replaceUser(await api.restoreBackup(copy.name));
            toast('The copy was put back.');
            showBackups(ctx, box);
          } catch (error) {
            toast(String(error), 5000);
          }
        },
      }, 'Restore'));
  })));
}

export function askAboutVideos(ctx) {
  const body = h('div', { class: 'first-run' },
    h('h2', {}, 'Show the video section?'),
    h('p', {}, `GRT Bible can list Catholic videos about the passage you are reading, chosen by the author and not connected with the channels that published them. They open in your ${onAndroid() ? 'browser or video app' : 'web browser'}.`),
    h('p', { class: 'fine' }, 'The Bible itself works entirely offline either way. You can change this later in Settings.'),
    h('div', { class: 'row end' },
      h('button', { onclick: () => { ctx.setSetting('videos', false); closeOverlay(); } }, 'No, thanks'),
      h('button', { class: 'primary', onclick: () => { ctx.setSetting('videos', true); closeOverlay(); } }, 'Show videos')));
  openOverlay(body, { label: 'Video section', onClose: () => { if (ctx.settings().videos === null) ctx.setSetting('videos', false); } });
}
