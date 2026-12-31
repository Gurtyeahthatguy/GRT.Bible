/** Immersive reading: the text alone on the screen, a line guide, the time left, and one chapter after another. */

import { api, onAndroid } from './api.js';
import { h } from './dom.js';

/** The font for dyslexic readers: Atkinson Hyperlegible, carried by the program under the SIL Open Font License. */
export const DYSLEXIA_FONTS = '"Atkinson Hyperlegible", sans-serif';

const wordCount = (text) => (text.match(/\S+/g) || []).length;

/** `4 min`, `1 h 05 min`; under a minute reads as one. */
export function minutes(words, perMinute) {
  const total = Math.max(1, Math.round(words / Math.max(60, perMinute)));
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} min`;
}

/** Words still to read: those of the verses from the first one whose bottom is below the top of the view. */
export function wordsLeft(reader, verses) {
  const top = reader.getBoundingClientRect().top;
  let from = verses.length;
  for (const [i, v] of verses.entries()) {
    const el = reader.querySelector(`.verse[data-verse="${v.verse}"]`);
    if (el && el.getBoundingClientRect().bottom > top + 4) {
      from = i;
      break;
    }
  }
  return verses.slice(from).reduce((n, v) => n + wordCount(v.text), 0);
}

async function setFullscreen(on) {
  try {
    const win = window.__TAURI__?.window?.getCurrentWindow?.();
    if (win) {
      await win.setFullscreen(on);
      return;
    }
  } catch {
    // Not allowed or not supported: the page alone fills what it can.
  }
  try {
    if (on) await document.documentElement.requestFullscreen?.();
    else if (document.fullscreenElement) await document.exitFullscreen?.();
  } catch {
    // A webview without the Fullscreen API keeps its window as it is.
  }
}

/** Sets the reader up once; `state` gives the chapter, `go` opens the next one. */
export function setupImmersive({ reader, settings, data, module, next, changed }) {
  const guide = h('div', { class: 'line-guide', 'aria-hidden': 'true', hidden: true });
  const left = h('div', { class: 'time-left', 'aria-live': 'off', hidden: true });
  const exit = h('button', { type: 'button', class: 'immersive-exit quiet', 'aria-label': 'Leave immersive reading', title: 'Leave immersive reading' }, '✕');
  document.body.append(guide, left, exit);
  let on = false;
  let bookWords = { key: '', counts: [] };
  let push = 0;

  const showGuide = (y) => {
    if (!settings().lineGuide) {
      guide.hidden = true;
      return;
    }
    const line = parseFloat(getComputedStyle(reader.querySelector('.chapter') || reader).lineHeight) || 30;
    guide.style.top = `${y - line / 2}px`;
    guide.style.height = `${line}px`;
    const box = reader.getBoundingClientRect();
    guide.style.left = `${box.left}px`;
    guide.style.width = `${box.width}px`;
    guide.hidden = false;
  };
  reader.addEventListener('pointermove', (e) => showGuide(e.clientY));
  reader.addEventListener('pointerleave', () => { guide.hidden = true; });
  reader.addEventListener('scroll', () => {
    if (on) update();
  }, { passive: true });

  const update = async () => {
    const d = data();
    const m = module();
    if (!on || !d || !m) return;
    const key = `${m.abbreviation}|${d.book}`;
    if (bookWords.key !== key) {
      // Kept apart, so a late answer for another book fills only its own entry.
      const asked = { key, counts: [] };
      bookWords = asked;
      try {
        const counts = await api.bookWords(m.abbreviation, d.book);
        asked.counts = Array.isArray(counts) ? counts : [];
      } catch {
        asked.counts = [];
      }
      if (bookWords !== asked) return;
    }
    const speed = settings().readingSpeed;
    const chapter = wordsLeft(reader, d.verses);
    const rest = bookWords.counts.slice(d.chapter).reduce((n, c) => n + c, 0);
    left.textContent = `${minutes(chapter, speed)} left in the chapter${rest ? ` · ${minutes(chapter + rest, speed)} in the book` : ''}`;
  };

  const atEnd = () => reader.scrollTop + reader.clientHeight >= reader.scrollHeight - 2;
  // Past the end of a chapter, a few more turns of the wheel open the next one at its top.
  reader.addEventListener('wheel', (e) => {
    if (!on || !settings().continuous || e.deltaY <= 0 || !atEnd()) {
      push = 0;
      return;
    }
    if (++push >= 4) {
      push = 0;
      next();
    }
  }, { passive: true });

  const toggle = async (want = !on) => {
    on = want;
    document.body.classList.toggle('immersive', on);
    left.hidden = !on;
    exit.hidden = !on;
    exit.title = onAndroid() ? 'Leave immersive reading' : 'Leave immersive reading (Esc or F11)';
    changed?.();
    await setFullscreen(on);
    if (on) update();
    reader.focus?.();
  };
  exit.addEventListener('click', () => toggle(false));
  exit.hidden = true;

  return {
    toggle,
    active: () => on,
    refresh: () => update(),
    /** Space or Page Down at the end of a chapter goes on to the next one. */
    key: (event) => {
      if (!on || !settings().continuous || !atEnd() || !(event.key === ' ' || event.key === 'PageDown')) return false;
      next();
      return true;
    },
    pointerAt: (y) => showGuide(y),
  };
}
