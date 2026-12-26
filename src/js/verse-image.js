/** A picture of a verse: background, font and shape chosen by the reader, saved as PNG where the reader says. Nothing is sent anywhere. */

import { api, pickSave } from './api.js';
import { h } from './dom.js';
import { openOverlay } from './overlay.js';

export const BACKGROUNDS = {
  dawn: ['Dawn', ['#f6d365', '#fda085'], '#3b2412'],
  sea: ['Sea', ['#2b5876', '#4e4376'], '#ffffff'],
  olive: ['Olive', ['#55633a', '#a3a36b'], '#fffdf3'],
  night: ['Night', ['#0f2027', '#2c5364'], '#f0f0f0'],
  parchment: ['Parchment', ['#f3e9d2', '#e2d1a8'], '#3b2f20'],
  rose: ['Rose', ['#b24592', '#f15f79'], '#ffffff'],
  stone: ['Stone', ['#e6e6e6', '#bdbdbd'], '#1c1b1f'],
  wine: ['Wine', ['#5b0e18', '#7a1e26'], '#fbeff0'],
};

export const FONTS = {
  serif: ['Book', '"Iowan Old Style", "Palatino Linotype", Palatino, "URW Palladio L", Georgia, "Noto Serif", "DejaVu Serif", serif'],
  sans: ['Plain', 'system-ui, "Noto Sans", Ubuntu, Cantarell, "DejaVu Sans", sans-serif'],
  display: ['Titling', '"Cinzel", "Trajan Pro", "Noto Serif Display", "Noto Serif", Georgia, serif'],
  hand: ['Handwritten', '"Comic Neue", "Patrick Hand", "Segoe Print", "URW Chancery L", cursive'],
};

export const SHAPES = { square: ['Square', 1080, 1080], story: ['Tall', 1080, 1920], wide: ['Wide', 1920, 1080] };

/** Lines of the text that fit the width, word by word; a word wider than the line stands alone. */
export function wrap(measure, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const tried = line ? `${line} ${word}` : word;
      if (line && measure(tried) > width) {
        lines.push(line);
        line = word;
      } else {
        line = tried;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Draws the picture; the text shrinks until it fits. */
export function draw(canvas, { text, reference, background, font, shape, rtl = false }) {
  const [, w, ht] = SHAPES[shape];
  canvas.width = w;
  canvas.height = ht;
  const g = canvas.getContext('2d');
  if (!g) return;
  const [, [a, b], ink] = BACKGROUNDS[background];
  const fill = g.createLinearGradient(0, 0, w, ht);
  fill.addColorStop(0, a);
  fill.addColorStop(1, b);
  g.fillStyle = fill;
  g.fillRect(0, 0, w, ht);
  const family = FONTS[font][1];
  const margin = Math.round(w * 0.1);
  const box = { width: w - margin * 2, height: ht - margin * 2 - 120 };
  let size = 84;
  let lines = [];
  for (; size >= 22; size -= 2) {
    g.font = `${size}px ${family}`;
    lines = wrap((t) => g.measureText(t).width, text, box.width);
    if (lines.length * size * 1.35 <= box.height) break;
  }
  size = Math.max(size, 22);
  // Text too long for the smallest size is cut, and says so.
  const room = Math.max(1, Math.floor(box.height / (size * 1.35)));
  if (lines.length > room) lines = [...lines.slice(0, room - 1), `${lines[room - 1]} …`];
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = rtl ? 'rtl' : 'ltr';
  const lead = size * 1.35;
  const top = (ht - 120 - lines.length * lead) / 2 + lead / 2;
  lines.forEach((line, i) => g.fillText(line, w / 2, top + i * lead));
  g.font = `${Math.round(size * 0.55) + 6}px ${FONTS.sans[1]}`;
  g.globalAlpha = 0.85;
  g.fillText(reference, w / 2, ht - margin - 20);
  g.globalAlpha = 1;
}

function choices(label, table, value, onchange) {
  return h('div', { class: 'field' }, h('span', { class: 'field-label' }, label),
    h('div', { class: 'choice image-choices', role: 'radiogroup', 'aria-label': label },
      Object.entries(table).map(([id, [name]]) => {
        const radio = h('input', { type: 'radio', name: `image-${label}`, value: id });
        radio.checked = id === value;
        radio.addEventListener('change', () => radio.checked && onchange(id));
        return h('label', { class: 'check' }, radio, h('span', {}, name));
      })));
}

/** Opens the editor for the selected verses. */
export function openVerseImage({ text, reference, rtl, lastChoice, remember }) {
  const known = (table, value, fallback) => (Object.hasOwn(table, value) ? value : fallback);
  const options = {
    background: known(BACKGROUNDS, lastChoice?.background, 'dawn'),
    font: known(FONTS, lastChoice?.font, 'serif'),
    shape: known(SHAPES, lastChoice?.shape, 'square'),
    text,
    reference,
    rtl,
  };
  const canvas = h('canvas', { class: 'verse-image', role: 'img', 'aria-label': `${reference}: ${text}` });
  const status = h('p', { class: 'fine', 'aria-live': 'polite' }, 'The picture stays on this device until you save it, and goes only where you save it.');
  const redraw = () => {
    draw(canvas, options);
    remember({ background: options.background, font: options.font, shape: options.shape });
  };
  const set = (key) => (value) => {
    options[key] = value;
    redraw();
  };
  const words = h('textarea', { rows: 3, 'aria-label': 'Text of the picture' });
  words.value = text;
  words.addEventListener('input', () => {
    options.text = words.value;
    redraw();
  });
  const save = h('button', {
    type: 'button',
    class: 'primary',
    onclick: async () => {
      const path = await pickSave('Save the picture', `${reference.replace(/[\\/:*?"<>|]/g, '').trim()}.png`, [{ name: 'PNG picture', extensions: ['png'] }]);
      if (!path) return;
      // Base64 text: Android turns raw bytes into a JSON list of numbers, which took a minute.
      const url = canvas.toDataURL('image/png');
      if (!url.startsWith('data:image/png;base64,')) {
        status.textContent = 'The picture could not be made on this system.';
        return;
      }
      status.textContent = 'Saving…';
      try {
        await api.savePng(path, url.slice(url.indexOf(',') + 1));
        status.textContent = 'Saved.';
      } catch (error) {
        status.textContent = String(error);
      }
    },
  }, 'Save as PNG…');
  openOverlay(h('div', { class: 'image-editor' },
    h('h2', {}, `Picture of ${reference}`),
    h('div', { class: 'image-layout' },
      h('div', { class: 'image-preview' }, canvas),
      h('div', { class: 'image-controls' },
        choices('Background', BACKGROUNDS, options.background, set('background')),
        choices('Font', FONTS, options.font, set('font')),
        choices('Shape', SHAPES, options.shape, set('shape')),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Text'), words),
        h('div', { class: 'row' }, save), status))), { label: `Picture of ${reference}`, wide: true });
  redraw();
}
