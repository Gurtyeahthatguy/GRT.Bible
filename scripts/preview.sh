#!/usr/bin/env bash
# Serves the interface in an ordinary browser with the backend stubbed.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${1:-8741}"
# Study packs to show beside the translations: packs/ and, if given, a folder of converted modules.
EXTRA="${2:-}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

for entry in "$ROOT"/src/*; do
  name="$(basename "$entry")"
  case "$name" in
    *.html) cp "$entry" "$STAGE/$name" ;;
    *) ln -s "$entry" "$STAGE/$name" ;;
  esac
done
cp "$ROOT/scripts/preview-stub.js" "$STAGE/backend-stub.js"

python3 - "$ROOT/modules" "$STAGE/preview-data.js" "$ROOT/packs" "$EXTRA" <<'EXPORT'
import json, sqlite3, sys, pathlib
modules_dir, out = pathlib.Path(sys.argv[1]), sys.argv[2]
pack_dirs = [pathlib.Path(p) for p in sys.argv[3:] if p]
wanted = {'Gen': [1, 2, 3], 'Ps': [22, 23, 50, 51], 'Isa': [53], 'Matt': [5], 'John': [1, 3], 'Rom': [8]}
data = []
bible_paths = sorted(modules_dir.glob('*.grtb'))
for folder in pack_dirs:
    for path in sorted(folder.glob('*.grtb')) if folder.is_dir() else []:
        if dict(sqlite3.connect(f'file:{path}?mode=ro', uri=True).execute('select key, value from meta')).get('kind', 'bible') == 'bible':
            bible_paths.append(path)
for path in bible_paths:
    db = sqlite3.connect(f'file:{path}?mode=ro', uri=True)
    meta = dict(db.execute('select key, value from meta'))
    books = [dict(index=i, osis=o, name=n, abbrev=a, chapters=c) for i, o, n, a, c in db.execute('select id, osis, name, abbrev, chapters from books order by position')]
    chapters = {}
    for b in books:
        for c in wanted.get(b['osis'], []):
            if c > b['chapters']:
                continue
            verses = [dict(verse=v, text=t, paragraph=bool(p)) for v, t, p in db.execute('select verse, text, paragraph from verses where book_id=? and chapter=? order by verse', (b['index'], c))]
            if db.execute("select 1 from sqlite_master where name='red'").fetchone():
                for v in verses:
                    red = [[a, e] for a, e in db.execute('select start, end from red where book_id=? and chapter=? and verse=? order by start', (b['index'], c, v['verse']))]
                    if red:
                        v['red'] = red
            titles = [dict(chapter=c, verse=v, kind=k, text=t) for v, k, t in db.execute('select verse, kind, text from titles where book_id=? and chapter=?', (b['index'], c))]
            notes = [dict(chapter=c, verse=v, marker=m or '', text=t) for v, m, t in db.execute('select verse, marker, text from notes where book_id=? and chapter=?', (b['index'], c))]
            has_words = db.execute("select 1 from sqlite_master where name='words'").fetchone()
            has_syntax = db.execute("select 1 from sqlite_master where name='syntax'").fetchone()
            join = 'left join syntax x on x.book_id = w.book_id and x.chapter = w.chapter and x.verse = w.verse and x.position = w.position' if has_syntax else 'left join (select 0 as head, null as role) x on 0'
            words = [dict(verse=v, position=p, text=t, lemma=l or '', strong=g or '', gloss=gl or '', xlit=x or '', features=f or '', parsing='', original=False, head=hd or 0, role=r or '')
                     for v, p, t, l, g, gl, x, f, hd, r in db.execute(f"""select w.verse, w.position, w.text, l.lemma, l.strong, l.gloss, l.xlit, m.features, x.head, x.role
                        from words w left join lemmas l on l.id = w.lemma left join morphs m on m.id = w.morph {join}
                        where w.book_id=? and w.chapter=? order by w.verse, w.position""", (b['index'], c))] if has_words else []
            chapters[f"{b['osis']}.{c}"] = dict(verses=verses, titles=titles, notes=notes, words=words)
    data.append(dict(meta=meta, books=books, chapters=chapters))
catalog = json.loads((modules_dir.parent / 'catalog' / 'catalog.json').read_text())
videos = [dict(id=v['id'], title=v['title'], host='www.youtube.com', channel=v.get('channel', ''), category=v.get('category', ''),
               source=v.get('source', ''), language=v.get('language', ''), durationS=v.get('duration_s'), description='',
               thumb=None, refs=v.get('refs', []), tags=v.get('tags', [])) for v in catalog['videos']]
channels = [dict(c, videos=sum(1 for v in videos if v['channel'] == c['id'])) for c in catalog.get('channels', [])]
index = {b['osis']: b['index'] for m in data for b in m['books']}
spans = [(index[o] * 1_000_000 + c * 1000, index[o] * 1_000_000 + c * 1000 + 999) for o, cs in wanted.items() if o in index for c in cs]
spans += [(index[o] * 1_000_000, index[o] * 1_000_000) for o in wanted if o in index]
inside = lambda n: any(a <= n <= b for a, b in spans)
packs = []
for folder in pack_dirs:
    for path in sorted(folder.glob('*.grtb')) if folder.is_dir() else []:
        db = sqlite3.connect(f'file:{path}?mode=ro', uri=True)
        meta = dict(db.execute('select key, value from meta'))
        kind = meta.get('kind', 'bible')
        if kind == 'bible':
            continue
        pack = dict(meta=meta, file=path.name, entries=[], spans=[], links=[])
        if kind == 'crossrefs':
            pack['links'] = [dict(first=a, last=b, label=l, targets=t) for a, b, l, t in db.execute('select first, last, label, targets from links order by position') if inside(a)]
        else:
            rows = db.execute('select id, parent, key, title, body from entries order by id').fetchall()
            all_spans = db.execute('select entry, first, last from spans').fetchall()
            keep = {e for e, a, b in all_spans if inside(a)} if kind == 'commentary' else {r[0] for r in rows[:400]} | {e for e, a, b in all_spans if inside(a)}
            pack['entries'] = [dict(id=i, parent=p, key=k, title=t, body=b) for i, p, k, t, b in rows if i in keep]
            pack['spans'] = [dict(entry=e, first=a, last=b) for e, a, b in all_spans if e in keep]
        packs.append(pack)
with open(out, 'w') as f:
    f.write('window.__PREVIEW_DATA__ = ' + json.dumps(data, ensure_ascii=False) + ';\n')
    f.write('window.__PREVIEW_PACKS__ = ' + json.dumps(packs, ensure_ascii=False) + ';\n')
    f.write('window.__PREVIEW_GUIDE__ = ' + json.dumps((modules_dir.parent / 'MODULES.md').read_text(), ensure_ascii=False) + ';\n')
    f.write('window.__PREVIEW_VIDEOS__ = ' + json.dumps(dict(channels=channels, videos=videos), ensure_ascii=False) + ';\n')
EXPORT

# The calendar and the plans are computed by the converter, when it is built.
CONVERT="$ROOT/target/release/grtb-convert"
if [[ -x "$CONVERT" ]]; then
  {
    printf 'window.__PREVIEW_LITURGY__ = {'
    "$CONVERT" liturgy "$(date -d '-30 days' +%F)" --to "$(date -d '+60 days' +%F)" | python3 -c 'import sys, json; print(",".join(json.dumps(json.loads(l)["date"]) + ":" + l.strip() for l in sys.stdin))'
    printf '};\nwindow.__PREVIEW_PLANS__ = '
    "$CONVERT" plans plans
    printf ';\n'
  } >> "$STAGE/preview-data.js"
fi

python3 - "$STAGE/index.html" <<'PATCH'
import sys, pathlib, re
page = pathlib.Path(sys.argv[1])
text = page.read_text()
page.write_text(re.sub(r'(<script type="module" src="[^"]+"></script>)',
                       r'<script src="preview-data.js"></script>\n    <script src="backend-stub.js"></script>\n    \1', text, count=1))
PATCH

echo "Serving on http://localhost:$PORT with a stubbed backend. Ctrl+C to stop."
python3 -m http.server "$PORT" --directory "$STAGE" >/dev/null
