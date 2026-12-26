#!/usr/bin/env python3
"""Writes the books for `grtb-convert book`: sources/saints.json and sources/fathers-*.json.

    python3 -I scripts/build-books.py sources

sources/saints/lives-1894.txt is livesofsaintswit00butl_djvu.txt from archive.org: Butler's Lives of the
Saints, abridged by John Gilmary Shea, Benziger Brothers 1894, public domain. Only the calendar is taken,
January 1 to December 31; the lives printed before it were added in a later printing.

sources/catechism/donovan-1829_djvu.xml is thecatechismofth00donouoft_djvu.xml from archive.org: the Catechism of
the Council of Trent translated by J. Donovan, Lucas Brothers, Baltimore, public domain. Its words carry their
place on the page, which tells the text from the notes in the margin, the running heads and the footnotes.

sources/fathers holds the volumes of the Ante-Nicene and Nicene and Post-Nicene Fathers as tertullian.org
mirrors CCEL's HTML of 2004 (www.tertullian.org/fathers2/), public domain; ANF volume 9 is not in the mirror.

A paragraph is a list of parts: a string, or [label, OSIS range] for a reference in the book's own
numbering, named by "numbering", which grtb-convert maps to the internal one. A paragraph may instead be
{"heading": text}, a small heading such as a note of the margin.
"""

import collections
import difflib
import html
import html.parser
import unicodedata
import json
import pathlib
import re
import sys

SOURCES = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'sources')
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
          'November', 'December']
DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

# Book names as Catholic books of the nineteenth century print them, in the Douay and Vulgate order of names.
BOOKS = {
    'gen': 'Gen', 'genesis': 'Gen', 'exod': 'Exod', 'ex': 'Exod', 'exodus': 'Exod', 'lev': 'Lev', 'levit': 'Lev',
    'num': 'Num', 'numb': 'Num', 'deut': 'Deut', 'jos': 'Josh', 'josh': 'Josh', 'judg': 'Judg', 'judges': 'Judg',
    'ruth': 'Ruth', '1 kings': '1Sam', '2 kings': '2Sam', '3 kings': '1Kgs', '4 kings': '2Kgs', '1 reg': '1Sam',
    '2 reg': '2Sam', '3 reg': '1Kgs', '4 reg': '2Kgs', '1 paral': '1Chr', '2 paral': '2Chr', '1 esd': 'Ezra',
    '2 esd': 'Neh', 'esd': 'Ezra', 'neh': 'Neh', 'tob': 'Tob', 'tobias': 'Tob', 'judith': 'Jdt', 'jud': 'Jdt',
    'esth': 'Esth', 'job': 'Job', 'ps': 'Ps', 'psal': 'Ps', 'psalm': 'Ps', 'prov': 'Prov', 'eccles': 'Eccl',
    'eccl': 'Eccl', 'cant': 'Song', 'wisd': 'Wis', 'wis': 'Wis', 'sap': 'Wis', 'ecclus': 'Sir', 'eccli': 'Sir',
    'isa': 'Isa', 'is': 'Isa', 'isai': 'Isa', 'jer': 'Jer', 'lam': 'Lam', 'bar': 'Bar', 'ezech': 'Ezek',
    'ezek': 'Ezek', 'dan': 'Dan', 'osee': 'Hos', 'hos': 'Hos', 'joel': 'Joel', 'amos': 'Amos', 'abd': 'Obad',
    'jon': 'Jonah', 'jonas': 'Jonah', 'mich': 'Mic', 'nah': 'Nah', 'hab': 'Hab', 'soph': 'Zeph', 'agg': 'Hag',
    'zach': 'Zech', 'mal': 'Mal', '1 mach': '1Macc', '2 mach': '2Macc', 'matt': 'Matt', 'mat': 'Matt',
    'mark': 'Mark', 'marc': 'Mark', 'luke': 'Luke', 'luc': 'Luke', 'john': 'John', 'joan': 'John', 'acts': 'Acts',
    'rom': 'Rom', '1 cor': '1Cor', '2 cor': '2Cor', 'gal': 'Gal', 'eph': 'Eph', 'ephes': 'Eph', 'phil': 'Phil',
    'philip': 'Phil', 'col': 'Col', 'coloss': 'Col', '1 thess': '1Thess', '2 thess': '2Thess', '1 tim': '1Tim',
    '2 tim': '2Tim', 'tit': 'Titus', 'philem': 'Phlm', 'heb': 'Heb', 'hebr': 'Heb', 'james': 'Jas', 'jas': 'Jas',
    'jac': 'Jas', '1 pet': '1Pet', '2 pet': '2Pet', '1 john': '1John', '2 john': '2John', '3 john': '3John',
    'jude': 'Jude', 'apoc': 'Rev', 'rev': 'Rev',
}
# The English Bible names Samuel and Kings as the Douay names the four books of Kings.
KJV = dict(BOOKS, **{
    '1 sam': '1Sam', '2 sam': '2Sam', '1 kings': '1Kgs', '2 kings': '2Kgs', '1 kgs': '1Kgs', '2 kgs': '2Kgs',
    '1 chron': '1Chr', '2 chron': '2Chr', '1 chr': '1Chr', '2 chr': '2Chr', 'ezra': 'Ezra', 'neh': 'Neh',
    'song': 'Song', 'hos': 'Hos', 'obad': 'Obad', 'mic': 'Mic', 'zeph': 'Zeph', 'hag': 'Hag', 'zech': 'Zech',
    'jonah': 'Jonah', 'ecclesiasticus': 'Sir', 'sir': 'Sir', 'rev': 'Rev', 'phm': 'Phlm', 'jam': 'Jas',
})
ROMAN = re.compile(r'^[ivxlc]+$')
NAMES = '|'.join(sorted({re.escape(k.split(' ')[-1]) for k in KJV}, key=len, reverse=True))
REFERENCE = re.compile(
    r'\b(?:([1-4])\s*)?(' + NAMES + r'|Ibid)\.?,?\s+([ivxlcIVXLC]+|\d+)[.,:]\s*(\d+)(?:\s*(?:—|–|-|\.\s*—)\s*(\d+))?',
    re.IGNORECASE)


def roman(text):
    values = {'i': 1, 'v': 5, 'x': 10, 'l': 50, 'c': 100}
    text = text.lower()
    if text.isdigit():
        return int(text)
    if not ROMAN.match(text):
        return None
    total = 0
    for a, b in zip(text, text[1:] + ' '):
        total += -values[a] if values.get(b, 0) > values[a] else values[a]
    return total


def references(text, last=None, books=BOOKS):
    """Splits text into strings and [label, OSIS range]; "Ibid." takes the book before it."""
    parts, at = [], 0
    for m in REFERENCE.finditer(text):
        number, name, chapter, verse, end = m.groups()
        # Eusebius's Church History is cited as Hist. Eccl., not Ecclesiastes.
        if re.search(r'Hist\.?\s*$', text[:m.start()]):
            continue
        if name.lower() == 'ibid':
            book = last
        else:
            key = (f'{number} ' if number else '') + name.lower()
            book = books.get(key)
        c = roman(chapter)
        if not book or not c or not verse.isdigit():
            continue
        last = book
        first = f'{book}.{c}.{int(verse)}'
        osis = first if not end or int(end) <= int(verse) else f'{first}-{book}.{c}.{int(end)}'
        if m.start() > at:
            parts.append(text[at:m.start()])
        parts.append([m.group(0), osis])
        at = m.end()
    if at < len(text):
        parts.append(text[at:])
    return parts, last


DICTIONARY = {w.strip() for w in open('/usr/share/dict/words', encoding='utf-8') if w.strip()}


def known(word):
    return word in DICTIONARY or word.lower() in DICTIONARY


def ocr_fixes(text):
    """A capital R read as E: "Eome" for Rome, where only the second is a word."""
    def fix(m):
        w = m.group(0)
        return 'R' + w[1:] if not known(w) and known('R' + w[1:]) else w
    return re.sub(r'\bE[a-z]{2,}\b', fix, text)


def tidy(text):
    text = re.sub(r'[\^«»™£|•■]', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return re.sub(r' ([;:!?,.])', r'\1', text)


def joined(lines, words):
    """Lines of one paragraph as one string, words broken at the end of a line made whole again."""
    out = ''
    for line in lines:
        line = line.strip()
        if not out:
            out = line
            continue
        if out.endswith('-') and line[:1].islower():
            head = re.search(r'(\w+)-$', out)
            tail = re.match(r'\w+', line)
            whole = (head.group(1) + tail.group(0)).lower() if head and tail else ''
            broken = (head.group(1) + '-' + tail.group(0)).lower() if head and tail else ''
            # A compound keeps its hyphen when the book prints it so elsewhere, or when both halves are words.
            halves = head and tail and len(head.group(1)) > 2 and len(tail.group(0)) > 2 and known(head.group(1)) and known(tail.group(0)) and not known(whole)
            out = out + line if words[broken] > words[whole] or (words[broken] == words[whole] and halves) else out[:-1] + line
        else:
            out += ' ' + line
    return ocr_fixes(tidy(out))


def title_case(text):
    small = {'and', 'of', 'the', 'in', 'at', 'de', 'la', 'to', 'with', 'his', 'her', 'a'}
    words = []
    for i, w in enumerate(text.split()):
        core = re.sub(r'\W', '', w)
        if core.isupper() and len(core) > 1 and not ROMAN.match(core.lower()):
            w = w.lower() if i and core.lower() in small else w[:1] + w[1:].lower()
        words.append(w)
    return ' '.join(words).replace('Sts.', 'Sts.').replace('Ss.', 'SS.')


COMMON = collections.Counter()


def first_line(line, title):
    """The large first letter of a life is often read as something else, or not at all."""
    line = re.sub(r'^[^A-Za-z]+', '', line)
    token, _, rest = line.partition(' ')
    letters = re.sub(r'[^A-Za-z]', '', token)
    names = re.findall(r'[A-Z][a-z]{3,}', title)
    saint = re.match(r'(Sts?|SS)\. (\w+)', title.split('. ', 1)[-1])
    next_word = re.match(r'\w+', rest.lstrip())
    if not letters:
        return line
    if saint and len(letters) <= 3 and next_word and difflib.SequenceMatcher(None, next_word.group(0).lower(), saint.group(2).lower()).ratio() >= 0.7:
        return f'{saint.group(1)}. {rest.lstrip()}'
    if re.match(r'^[A-Za-z]{1,2}[.,]$', token) and next_word and next_word.group(0)[:1].isupper():
        return f'{saint.group(1) if saint else "St"}. {rest.lstrip()}'
    if len(token) == 1 and token.islower() and next_word and next_word.group(0).isupper() and known(token + next_word.group(0).lower()):
        rest = rest.lstrip()[len(next_word.group(0)):]
        return (token + next_word.group(0).lower()).capitalize() + rest
    if token[:1].islower() and token.isalpha():
        # A lost capital: the one that makes the commonest word.
        whole = [c + token for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' if known(c + token) and c + token not in ('St', 'Mt', 'Ft')]
        if whole:
            return f"{max(whole, key=lambda w: COMMON.get(w.lower(), 0))} {rest}"
    if letters.upper().endswith('HE') and len(letters) <= 4:
        return f'The {rest}'
    word = letters
    for name in names:
        lower = name.lower()
        if (len(name) == len(word) + 1 and lower.endswith(word.lower())) or (
                len(name) == len(word) and difflib.SequenceMatcher(None, lower, word.lower()).ratio() >= 0.75):
            word = name
            break
    else:
        if not known(word):
            whole = [c + word.lower() for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' if known(c + word.lower())]
            if len(whole) == 1:
                word = whole[0]
        if not word.isupper() and any(c.isupper() for c in word[1:]):
            word = word[0].upper() + word[1:].lower()
    tail = re.sub(r'^[A-Za-z]*', '', re.sub(r'^[^A-Za-z]*', '', token))
    return f'{word}{tail} {rest}'.rstrip()


def saints():
    lines = (SOURCES / 'saints' / 'lives-1894.txt').read_text(encoding='utf-8').split('\n')
    words = collections.Counter(w.lower() for line in lines for w in re.findall(r"\w+(?:-\w+)?", line[:-1]))
    COMMON.update(words)
    heading = re.compile(r'^\W*(\w{3,10})\s+(\S{1,3}?)\s*[.,]?\s*(?:—|--|~|–|-|\.-)\s*\W?([A-Z].*)$')
    running = re.compile(r'[A-Z0-9]{4,}\s+OF\s+T[A-Z]{2}\s+S[A-Z0-9]{5}')
    start = next(i for i, l in enumerate(lines) if l.startswith('January') and heading.match(l.strip()))
    days = [(m, d) for m in range(12) for d in range(1, DAYS[m] + 1)]
    sections = [{'key': f'{m + 1:02}', 'title': name, 'parent': None, 'paragraphs': []} for m, name in enumerate(MONTHS)]
    current, paragraph, page_break = None, [], False

    def close():
        if current is not None and paragraph:
            text = joined(paragraph, words)
            if text:
                current['paragraphs'].append(text)
        paragraph.clear()

    i = start
    while i < len(lines):
        raw = lines[i]
        line = raw.strip()
        i += 1
        m = heading.match(line)
        if m and len(sections) - 12 < len(days):
            month = max(MONTHS, key=lambda x: difflib.SequenceMatcher(None, x.lower(), re.sub('^[^A-Z]*', '', m.group(1)).lower()).ratio())
            if difflib.SequenceMatcher(None, month.lower(), re.sub('^[^A-Z]*', '', m.group(1)).lower()).ratio() >= 0.7:
                close()
                mo, day = days[len(sections) - 12]
                title = m.group(3).strip()
                # A heading broken over two lines goes on in the next line, or after a blank one.
                while not re.search(r'[.!]\s*$', title):
                    at = i if lines[i].strip() else i + 1
                    next_line = lines[at].strip() if at < len(lines) else ''
                    tail = title.endswith('-') or (len(next_line) < 30 and next_line.endswith('.'))
                    if not 0 < len(next_line) < 52 or (next_line[:1].islower() and not tail):
                        break
                    title = (title[:-1] if title.endswith('-') else title + ' ') + lines[at].strip()
                    i = at + 1
                current = {'key': f'{mo + 1:02}-{day:02}', 'title': f'{MONTHS[mo]} {day}. {title_case(tidy(title)).rstrip(".,-")}',
                           'parent': mo, 'paragraphs': []}
                sections.append(current)
                page_break = False
                continue
        if running.search(line) or (line and len(re.sub(r'[^A-Za-z]', '', line)) <= 2 and len(line) <= 6):
            page_break = True
            continue
        if not line:
            if not page_break:
                close()
            continue
        if page_break:
            # A paragraph goes on across the page when the sentence was not over.
            ended = paragraph and re.search(r'[.!?:"”\']\s*$', paragraph[-1])
            if ended and not line[:1].islower():
                close()
            page_break = False
        if current is not None and not current['paragraphs'] and not paragraph:
            line = first_line(line, current['title'])
        elif current is not None and not current['paragraphs'] and len(paragraph) == 1:
            # What is left of the large first letter starts the second line.
            first = line.split(' ', 1)
            if len(first) == 2 and len(first[0]) <= 3 and not first[0].isalpha() or first[0] in ('V', 'Jl', 'J', 'Y', 'S', 'T', 'Ti', 'L', 'I'):
                line = first[1].lstrip()
        paragraph.append(line)
        if i >= len(lines) or (current and current['key'] == '12-31' and re.match(r'^\s*Printed', line)):
            break
    close()
    # The pages after the last life hold nothing of the book.
    last = sections[-1]['paragraphs']
    while last and len(re.sub(r'[^a-z]', '', last[-1])) < 20:
        last.pop()
    for s in sections:
        book = None
        out = []
        for p in s['paragraphs']:
            parts, book = references(p, book)
            out.append(parts)
        s['paragraphs'] = out
    return {'numbering': 'vulgate', 'sections': sections}


GREEK = dict(zip('abgdezhqiklmncoprsjtufxywABGDEZHQIKLMNCOPRSTUFXYW', 'αβγδεζηθικλμνξοπρσςτυφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'))
MARKS = {'/': '\u0301', '\\': '\u0300', '=': '\u0342', ')': '\u0313', '(': '\u0314', '|': '\u0345', '+': '\u0308'}


def greek(text):
    """Greek typed in the SPIonic font, as Unicode; signs the font alone gives meaning to are left out."""
    out = []
    for c in text:
        if c in GREEK:
            out.append(GREEK[c])
        elif c in MARKS:
            if out and out[-1].isalpha():
                out.append(MARKS[c])
        elif c in ' ,.;:-\'"' or not c.isascii():
            out.append(c)
    return unicodedata.normalize('NFC', ''.join(out))


class Flow(html.parser.HTMLParser):
    """A page as anchors, breaks, notes and text, in reading order."""

    BLOCKS = {'p', 'h1', 'h2', 'h3', 'h4', 'div', 'blockquote', 'li', 'br', 'hr', 'table', 'tr'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.events, self.fonts, self.skip, self.note, self.depth = [], [], 0, None, 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('head', 'script', 'style', 'title'):
            self.skip += 1
        elif tag == 'a':
            if a.get('name'):
                self.events.append(('anchor', a['name']))
            href = a.get('href') or ''
            if '#' in href and not href.startswith('#'):
                self.events.append(('link', href, self.depth))
                if href.startswith('footnote/'):
                    self.note = href.split('#', 1)[1]
        elif tag == 'font':
            face = (a.get('face') or '').lower()
            self.fonts.append('greek' if face == 'spionic' else 'hebrew' if face in ('sptiberian', 'semitica dict') else None)
        elif tag == 'ul':
            self.depth += 1
        if tag in self.BLOCKS:
            self.events.append(('break',))

    def handle_endtag(self, tag):
        if tag in ('head', 'script', 'style', 'title'):
            self.skip = max(0, self.skip - 1)
        elif tag == 'font' and self.fonts:
            self.fonts.pop()
        elif tag == 'a':
            self.note = None
        elif tag == 'ul':
            self.depth = max(0, self.depth - 1)
        if tag in self.BLOCKS:
            self.events.append(('break',))

    def handle_data(self, data):
        if self.skip:
            return
        if self.note:
            self.events.append(('note', self.note, data.strip()))
            return
        font = next((f for f in reversed(self.fonts) if f), None)
        if font == 'greek':
            data = greek(data)
        elif font == 'hebrew':
            if self.events and self.events[-1] == ('text', '[Hebrew]'):
                return
            data = '[Hebrew]'
        self.events.append(('text', data))


def flow(path):
    parser = Flow()
    parser.feed(path.read_text(encoding='utf-8', errors='replace'))
    return parser.events


def paragraphs(events, notes):
    """Text between breaks as paragraphs; a footnote mark becomes [n] and its note is kept."""
    out, current = [], []
    for e in events:
        if e[0] == 'text':
            current.append(e[1])
        elif e[0] == 'note':
            current.append(f'[{e[2]}]')
            notes.append((e[2], e[1]))
        elif e[0] == 'break':
            text = re.sub(r'\s+', ' ', ''.join(current)).strip()
            if text:
                out.append(text)
            current = []
    text = re.sub(r'\s+', ' ', ''.join(current)).strip()
    if text:
        out.append(text)
    return out


def footnotes(folder):
    """Every note of a volume by its anchor."""
    found = {}
    for path in sorted((folder / 'footnote').glob('*.htm')):
        events = flow(path)
        at = None
        for i, e in enumerate(events):
            if e[0] == 'anchor':
                at = e[1]
                found[at] = []
            elif at:
                found[at].append(e)
    out = {}
    for anchor, events in found.items():
        text = ' '.join(paragraphs(events, []))
        out[anchor] = re.sub(r'^\d+\s*', '', text)
    return out


HEADING = re.compile(r'^(LETTER|EPISTLE|HOMILY|SERMON|BOOK|CHAPTER|TRACTATE|PSALM)\s+[CLXVI]+\b[^a-z]{0,80}$')


def split_big(section):
    """A long section the table of contents does not cut is cut at its own headings in capitals."""
    if sum(len(p) for p in section['paragraphs']) < 100_000:
        return [section]
    pieces = [dict(section, paragraphs=[])]
    for p in section['paragraphs']:
        if HEADING.match(p):
            pieces.append({'title': title_case(p.rstrip('. ')), 'depth': section['depth'], 'paragraphs': []})
        else:
            pieces[-1]['paragraphs'].append(p)
    return pieces


def volume(folder):
    """A volume as sections: its table of contents, each work cut at its chapters."""
    toc = flow(folder / 'TOC.htm')
    found = re.search(r'<title>\s*(.*?)\s*</title>', (folder / 'TOC.htm').read_text(encoding='utf-8', errors='replace'), re.I | re.S)
    title = re.sub(r'\s+', ' ', found.group(1)) if found else folder.name
    entries = []
    for i, e in enumerate(toc):
        if e[0] == 'link' and '#' in e[1] and not e[1].startswith('http'):
            text = ''
            for f in toc[i + 1:]:
                if f[0] == 'text':
                    text += f[1]
                elif f[0] in ('link', 'anchor') or (f[0] == 'break' and text.strip()):
                    break
            file, anchor = e[1].split('#', 1)
            name = re.sub(r'(?<=[A-Za-z.])\d+$', '', re.sub(r'\s+', ' ', text).strip()).strip()
            entries.append({'depth': e[2], 'title': name, 'file': file, 'anchor': anchor})
    notes = footnotes(folder)
    sections = [{'title': title, 'depth': -1, 'paragraphs': []}]
    cache = {}
    by_file = collections.defaultdict(list)
    for entry in entries:
        by_file[entry['file']].append(entry)
    seen_files = set()
    for entry in entries:
        file = entry['file']
        if file in seen_files:
            continue
        seen_files.add(file)
        if not (folder / file).exists():
            continue
        events = cache.setdefault(file, flow(folder / file))
        position = {e[1]: i for i, e in enumerate(events) if e[0] == 'anchor'}
        chapters = [(e[1][4:]) for e in events if e[0] == 'anchor' and e[1].startswith('LOC_')]
        cuts = []
        for own in by_file[file]:
            if own['anchor'] in position:
                cuts.append((position[own['anchor']], 'toc', own))
        tops = {c[2]['anchor'] for c in cuts}
        chapter_titles = {}
        for i, e in enumerate(events):
            if e[0] == 'anchor' and e[1].startswith('LOC_'):
                text = ''.join(f[1] for f in events[i + 1:i + 40] if f[0] == 'text' and True)
                chapter_titles[e[1][4:]] = text
        for anchor in chapters:
            if anchor in position and anchor not in tops:
                cuts.append((position[anchor], 'chapter', anchor))
        cuts.sort(key=lambda c: c[0])
        owner_depth = None
        for k, (at, kind, what) in enumerate(cuts):
            end = cuts[k + 1][0] if k + 1 < len(cuts) else len(events)
            found = []
            body = paragraphs(events[at + 1:end], found)
            if kind == 'toc':
                section = {'title': what['title'], 'depth': what['depth'], 'paragraphs': body}
                owner_depth = what['depth']
            else:
                head = re.sub(r'\s+', ' ', body[0]).strip() if body else what
                section = {'title': head, 'depth': (owner_depth if owner_depth is not None else 0) + 1, 'paragraphs': body}
            # The heading of a section is its title, not a paragraph of it, and a rule is no paragraph.
            bare = lambda t: re.sub(r'\[\d+\]|\d+$', '', t).strip().rstrip('. ')
            section['paragraphs'] = [p for p in section['paragraphs'] if not re.fullmatch(r'[-_\s]+', p)]
            while section['paragraphs'] and bare(section['paragraphs'][0]) == bare(section['title']):
                section['paragraphs'].pop(0)
            for piece in split_big(section):
                for mark, anchor in found:
                    if anchor in notes and notes[anchor] and any(f'[{mark}]' in p for p in piece['paragraphs']):
                        piece['paragraphs'].append(f'[{mark}] {notes[anchor]}')
                sections.append(piece)
    return sections


def fathers(series):
    out = []
    for folder in sorted((SOURCES / 'fathers').glob(f'{series}-*')):
        if not (folder / 'TOC.htm').exists():
            continue
        found = volume(folder)
        base = len(out)
        parents = []
        for section in found:
            depth = section['depth']
            while parents and parents[-1][0] >= depth:
                parents.pop()
            parent = parents[-1][1] if parents else None
            index = len(out)
            book = None
            paras = []
            for p in section['paragraphs']:
                parts, book = references(p, book, KJV)
                paras.append(parts)
            out.append({'key': '', 'title': section['title'] or '(untitled)', 'parent': parent, 'paragraphs': paras})
            parents.append((depth, index))
        assert out[base]['parent'] is None
    return {'numbering': 'english', 'sections': out}


def write(name, data):
    out = SOURCES / name
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    refs = sum(1 for s in data['sections'] for p in s['paragraphs'] if isinstance(p, list) for x in p if isinstance(x, list))
    print(f'{out}: {len(data["sections"])} sections, {refs} references, {out.stat().st_size} bytes')


CATECHISM_PARTS = [
    (re.compile(r"^TRANSLATOR.S PREFACE"), 0, "The Translator's Preface"),
    (re.compile(r'^P[ER]{2}FACE\.?$'), 0, 'Preface to the Catechism'),
    (re.compile(r'^PART\s+([IV]+)\.?$'), 0, None),
    (re.compile(r'^ARTICLE\s+([IVXL]+)\.?$'), 1, None),
    (re.compile(r'^O[NX]\s+THE\s+SACRAMENT\s+OF'), 1, None),
    (re.compile(r'^THE\s+\w+\s+(AND\s+\w+\s+)?COMMANDMENTS?\.?$'), 1, None),
    (re.compile(r'^O[NX]\s+THE\s+HONOUR\s+AND\s+INVOCATION'), 2, None),
    (re.compile(r"^THE\s+LORD.S\s+PRAYER\.?$"), 1, None),
    (re.compile(r'^\W*(OUR\s+FATHER|HALLOWED|THY\s+KINGDOM|THY\s+WILL|GIVE\s+US|AND\s+FORGIVE|AND\s+LEAD|BUT\s+DELIVER|AMEN)\b'), 2, None),
]


def page_lines(xml):
    """Each page as its body lines, its notes in the margin and its footnotes, with their places."""
    for n, page in enumerate(re.split(r'<OBJECT ', xml)[1:], 1):
        size = re.search(r'width="(\d+)" height="(\d+)"', page)
        height = int(size.group(2))
        lines = []
        for line in re.findall(r'<LINE>(.*?)</LINE>', page, re.S):
            words = []
            for c, t in re.findall(r'coords="([^"]+)"[^>]*>([^<]*)</WORD>', line):
                x0, y1, x1, y0 = map(int, c.split(','))
                t = html.unescape(t).strip()
                if t:
                    words.append((x0, y0, x1, y1, t))
            if words:
                lines.append(words)
        full = [l for l in lines if len(l) >= 4]
        if not full:
            continue
        mode = lambda values: collections.Counter(round(v / 15) for v in values).most_common(1)[0][0] * 15
        left, right = mode([l[0][0] for l in full]), mode([l[-1][2] for l in full])
        body, margin = [], []
        for l in lines:
            # No word of the text starts past its right edge or ends before its left one.
            inside = [w for w in l if not (w[0] > right + 10 or w[2] < left - 10)]
            outside = [w for w in l if w not in inside]
            if outside:
                margin.append((min(w[1] for w in outside), max(w[3] for w in outside), ' '.join(w[4] for w in outside)))
            if inside:
                heights = sorted(w[3] - w[1] for w in inside)
                body.append({'x0': inside[0][0], 'x1': inside[-1][2], 'y': min(w[1] for w in inside),
                             'h': heights[len(heights) // 2], 'words': [w[4] for w in inside]})
        # The running head is at the top of the page, the page number alone at the bottom.
        body = [b for b in body if b['y'] > 0.075 * height and not (b['y'] > 0.85 * height and re.fullmatch(r'[\d\W]+', ' '.join(b['words'])))]
        if not body:
            continue
        normal = sorted(b['h'] for b in body)[len(body) // 2]
        last_tall = max((b['y'] for b in body if b['h'] >= 0.82 * normal), default=0)
        notes = [b for b in body if b['h'] < 0.82 * normal and b['y'] > last_tall]
        text = [b for b in body if b not in notes]
        for b in text:
            b['indent'] = b['x0'] > left + 25
            b['centered'] = b['x0'] > left + 80 and b['x1'] < right - 80
        yield n, text, sorted(margin), notes


def note_starts(words):
    """The footnotes of one line by their numbers: 1 Rom. iv. 18. 2 2 Cor. iv. 6."""
    found, current = {}, None
    for i, w in enumerate(words):
        number = {"'": '1', 'l': '1', 'I': '1', 'i': '1', '‘': '1', '’': '1'}.get(w, w) if i == 0 else w
        starts = re.fullmatch(r'\d{1,2}', number) and i + 1 < len(words) and (i == 0 or re.search(r'[.\])]$', words[i - 1]))
        if starts and int(number) not in found:
            current = int(number)
            found[current] = []
        elif current is not None:
            found[current].append(w)
    return {k: ' '.join(v) for k, v in found.items()}


def join_words(lines, counts, pairs):
    """Lines as one text; a word broken at the end of a line, often without its hyphen, is made whole."""
    out = []
    for words in lines:
        words = list(words)
        if out and words:
            a, b = out[-1], words[0]
            core_a, core_b = re.sub(r'\W', '', a), re.match(r'[A-Za-z]+', b)
            if a.endswith('-') and core_b and b[:1].islower():
                out[-1] = a[:-1] + b
                words = words[1:]
            elif core_a.isalpha() and core_b and b[:1].islower() and a[-1].isalpha():
                whole = (core_a + core_b.group(0)).lower()
                both = known(core_a) and known(core_b.group(0))
                if known(whole) and (not both or counts[whole] > pairs[(core_a.lower(), core_b.group(0).lower())]):
                    out[-1] = a + b
                    words = words[1:]
        out.extend(words)
    return ' '.join(out)


def catechism():
    xml = (SOURCES / 'catechism' / 'donovan-1829_djvu.xml').read_text(encoding='utf-8')
    pages = list(page_lines(xml))
    counts, pairs = collections.Counter(), collections.Counter()
    for _, text, _, _ in pages:
        for b in text:
            ws = [re.sub(r'\W', '', w).lower() for w in b['words'][1:-1]]
            counts.update(ws)
            pairs.update(zip(ws, ws[1:]))
    sections, current, paragraph, heads = [], None, [], []
    numbering = {'next': 1, 'notes': []}
    started = ended = False

    def close():
        if current is not None and (paragraph or heads):
            for h in heads:
                current['paragraphs'].append({'heading': h})
            if paragraph:
                text = tidy(join_words(paragraph, counts, pairs))
                if text:
                    current['paragraphs'].append(text)
        paragraph.clear()
        heads.clear()

    def finish_notes():
        if current is not None:
            for k, text in numbering['notes']:
                current['paragraphs'].append(f'[{k}] {tidy(text)}')
        numbering['notes'] = []
        numbering['next'] = 1

    for n, text, margin, notes in pages:
        if ended:
            break
        page_notes = {}
        for b in notes:
            page_notes.update(note_starts(b['words']))
        numbered = {}
        # Notes in the margin, gathered into blocks that start near one another.
        blocks = []
        for top, bottom, words in margin:
            if blocks and top - blocks[-1][1] < 25:
                blocks[-1] = (blocks[-1][0], bottom, blocks[-1][2] + [words.split()])
            else:
                blocks.append((top, bottom, [words.split()]))
        pending = [(top, tidy(join_words(lines, counts, pairs))) for top, _, lines in blocks]
        # A note the scan read badly is left out: most of its words must be words.
        def readable(h):
            words = [re.sub(r'[^A-Za-z]', '', w) for w in h.split()]
            good = [w for w in words if len(w) > 1 and known(w)]
            whole = h.endswith('.') and h[:1].isupper() and len(words) >= 2 and re.fullmatch(r"[A-Za-z ,;:.'\-]+", h)
            return whole and len(good) >= 0.75 * len(words) and sum(len(w) for w in good) >= 6
        pending = [(top, h) for top, h in pending if readable(h)]
        for i, b in enumerate(text):
            line = ' '.join(b['words'])
            match = next(((rx, depth, name) for rx, depth, name in CATECHISM_PARTS if rx.search(line) and (b['centered'] or depth == 0 or len(line) < 50)), None)
            if line.startswith('THE END'):
                ended = True
                break
            if match and (started or match[1] == 0 and match[2] == "The Translator's Preface"):
                rx, depth, name = match
                if rx.pattern.startswith('^P[ER]') and not started:
                    pass
                close()
                finish_notes()
                started = True
                title = name or title_case(line).rstrip('.')
                # The words of the Creed or of the prayer under a heading are part of its title.
                follow = []
                for c in text[i + 1:i + 4]:
                    words = ' '.join(c['words'])
                    if c['centered'] or (c['h'] < 0.9 * b['h'] and words.isupper()) or (follow and words.isupper() and len(words) < 70):
                        if any(rx.search(words) for rx, _, _ in CATECHISM_PARTS):
                            break
                        follow.append(c)
                    else:
                        break
                if follow:
                    extra = title_case(tidy(' '.join(' '.join(c['words']) for c in follow)))
                    extra = re.sub(r'\b\d+\b|["*\u201c\u201d]', '', extra).strip(" .'")
                    # A commandment is named by its first sentence.
                    extra = re.split(r'[.:;]', extra)[0].strip(' ,-')
                    if not name and depth < 2 and extra and not title.endswith(extra):
                        title = f'{title}. {extra[0].upper()}{extra[1:]}'
                    for c in follow:
                        c['skip'] = True
                title = re.sub(r'\b\d+\b|["*\u201c\u201d]', '', title).strip(" .'")
                title = re.sub(r"\s+", ' ', title).replace('Sixs', 'Sins').replace('Ox the', 'On the').replace('Peeface', 'Preface')
                parent = None
                for k in range(len(sections) - 1, -1, -1):
                    if sections[k]['depth'] < depth:
                        parent = k
                        break
                current = {'key': '', 'title': title[0].upper() + title[1:], 'parent': parent, 'depth': depth, 'paragraphs': []}
                sections.append(current)
                continue
            if not started or b.get('skip'):
                continue
            if b['indent'] and paragraph:
                close()
            while pending and pending[0][0] <= b['y'] + 20:
                heads.append(pending.pop(0)[1])
            # A footnote mark: digits after a word or a quotation, or alone after one.
            words = []
            for w in b['words']:
                m = re.fullmatch(r'(.*?[A-Za-z;:,.!?"\'”)\]])(\d{1,2})', w)
                alone = re.fullmatch(r'\d{1,2}', w) and words and re.search(r'[;:,.!?"\'”)]$', words[-1])
                number = int(m.group(2) if m else w) if (m or alone) else None
                if number is not None and number in page_notes and number not in numbered:
                    k = numbering['next']
                    numbering['next'] += 1
                    numbered[number] = k
                    numbering['notes'].append((k, page_notes[number]))
                    words.append((m.group(1) if m else '') + f'[{k}]')
                    if not m and len(words) > 1:
                        words[-2:] = [words[-2] + words[-1]]
                else:
                    words.append(w)
            paragraph.append(words)
        for top, head in pending:
            heads.append(head)
        for number, note in sorted(page_notes.items()):
            if number not in numbered:
                k = numbering['next']
                numbering['next'] += 1
                numbering['notes'].append((k, note))
    close()
    finish_notes()
    out = []
    for s in sections:
        book = None
        paras = []
        for p in s['paragraphs']:
            if isinstance(p, dict):
                paras.append(p)
            else:
                parts, book = references(p, book)
                paras.append(parts)
        out.append({'key': '', 'title': s['title'], 'parent': s['parent'], 'paragraphs': paras})
    return {'numbering': 'vulgate', 'sections': out}


def main():
    which = sys.argv[2:] or ['saints', 'catechism', 'ANF', 'NPNF1', 'NPNF2']
    if 'catechism' in which:
        write('catechism.json', catechism())
    if 'saints' in which:
        write('saints.json', saints())
    for series in ('ANF', 'NPNF1', 'NPNF2'):
        if series in which:
            write(f'fathers-{series.lower()}.json', fathers(series))


if __name__ == '__main__':
    main()
