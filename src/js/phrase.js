/** Finding the words a note is about inside a verse, whatever their case and accents. */

/** The text without accents and case, with the place in the original of each of its characters. */
function folded(text) {
  let out = '';
  const at = [];
  for (let i = 0; i < text.length; i++) {
    const plain = text[i].normalize('NFD').replace(/[̀-֑ͯ-ׇ]/g, '').toLowerCase();
    for (const ch of plain) {
      out += /\s/.test(ch) ? ' ' : ch;
      at.push(i);
    }
  }
  return { out, at };
}

/** Where the quote is in the text, as [start, end) of the text, or null. */
export function findPhrase(text, quote) {
  const q = folded((quote || '').replace(/\s+/g, ' ').trim()).out;
  if (!q || !text) return null;
  const t = folded(text);
  const squeezed = t.out.replace(/ +/g, ' ');
  // Runs of spaces in the text count once, as in the quote.
  const map = [];
  let prevSpace = false;
  for (let i = 0; i < t.out.length; i++) {
    const space = t.out[i] === ' ';
    if (space && prevSpace) continue;
    map.push(t.at[i]);
    prevSpace = space;
  }
  const found = squeezed.indexOf(q);
  if (found < 0) return null;
  return [map[found], map[found + q.length - 1] + 1];
}

/** The text of an element as a selection reads it, with each text node and where it starts. */
function textNodes(element) {
  const nodes = [];
  const walker = element.ownerDocument.createTreeWalker(element, 1 | 4);
  let text = '';
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    // A line break reads as a space, as it does in a selection.
    if (n.nodeType === 1) {
      if (n.nodeName === 'BR') text += ' ';
      continue;
    }
    nodes.push({ node: n, start: text.length });
    text += n.nodeValue;
  }
  return { text, nodes };
}

/** Wraps [from, to) of an element's text in marks of a class, across line breaks and earlier marks. */
export function markRange(element, from, to, className, nodes = textNodes(element).nodes) {
  for (const { node, start } of nodes) {
    const end = start + node.nodeValue.length;
    if (end <= from || start >= to) continue;
    const range = element.ownerDocument.createRange();
    range.setStart(node, Math.max(from, start) - start);
    range.setEnd(node, Math.min(to, end) - start);
    const mark = element.ownerDocument.createElement('mark');
    mark.className = className;
    range.surroundContents(mark);
  }
}

/** Wraps several ranges, the last first, so the earlier offsets still hold. */
export function markRanges(element, ranges, className) {
  for (const [from, to] of [...ranges].sort((a, b) => b[0] - a[0])) markRange(element, from, to, className);
}

/** The text of an element, as markRange counts it. */
export function textOf(element) {
  return textNodes(element).text;
}

/** Wraps the quoted words of an element in a mark, across line breaks; returns whether they were found. */
export function markPhrase(element, quote, className = 'note-phrase') {
  const { text, nodes } = textNodes(element);
  const span = findPhrase(text, quote);
  if (!span) return false;
  markRange(element, span[0], span[1], className, nodes);
  return true;
}
