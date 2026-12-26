#!/usr/bin/env python3
"""Writes sources/syntax-greek.tsv and sources/syntax-hebrew.tsv for `grtb-convert morphgnt|oshb --syntax`.

    python3 -I scripts/build-syntax.py sources

sources/macula holds the lowfat trees of Clear-Bible/macula-greek (SBLGNT/lowfat) at
8423afe47b9e8f24b7772e808af45c7159a6fe7e and Clear-Bible/macula-hebrew (WLC/lowfat) at
47db250bd55d0d8577f2a94fba114ef16c35b23c, both CC BY 4.0, Biblica.

One line per word of the source: book, chapter, verse, word number in the verse, the word,
its role in its clause and the number of the clause's verb in the same verse, 0 for none.
"""

import pathlib
import sys
import xml.etree.ElementTree as ET

SOURCES = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'sources')
OSIS = dict(zip(
    'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN '
    'HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI '
    '2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(),
    'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa '
    'Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor '
    '2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split()))
# Hebrew's prepositional adverbials are Greek's adverbials.
ROLES = {'s': 's', 'v': 'v', 'o': 'o', 'o2': 'o2', 'io': 'io', 'p': 'p', 'adv': 'adv', 'pp': 'adv', 'vc': 'vc',
         'aux': 'aux'}
VERBS = ('v', 'vc')


def place(ref):
    """`GEN 1:1!2` as (osis, chapter, verse, word)."""
    book, rest = ref.split(' ', 1)
    at, word = rest.split('!')
    chapter, verse = at.split(':')
    return OSIS[book], int(chapter), int(verse), int(''.join(c for c in word if c.isdigit()))


def verb_of(clause):
    """The first word of the clause's own verb or copula, looking through groups but not into other clauses."""
    for child in clause:
        if ROLES.get(child.get('role')) in VERBS:
            return child if child.tag == 'w' else next(child.iter('w'), None)
    return None


def walk(root):
    """Every word with its role and its clause's verb."""
    parent = {c: p for p in root.iter() for c in p}
    for w in root.iter('w'):
        role, verb, node = '', None, w
        while node is not None:
            if not role and ROLES.get(node.get('role')):
                role = ROLES[node.get('role')]
                up = parent.get(node)
                while up is not None and up.get('class') != 'cl':
                    up = parent.get(up)
                if up is not None:
                    verb = verb_of(up)
                break
            node = parent.get(node)
        yield w, role, verb


def rows(files):
    out = {}
    for path in files:
        for w, role, verb in walk(ET.parse(path).getroot()):
            book, chapter, verse, number = place(w.get('ref'))
            head = 0
            if verb is not None and verb is not w and role not in VERBS:
                vb, vc, vv, vn = place(verb.get('ref'))
                head = vn if (vb, vc, vv) == (book, chapter, verse) else 0
            key = (book, chapter, verse, number)
            text, old_role, old_head = out.get(key, ('', '', 0))
            # A Hebrew word is several morphemes; the first one with a role speaks for it.
            out[key] = (text + (w.text or '').strip(), old_role or role, old_head if old_role else head)
    return out


def write(name, data):
    order = {b: i for i, b in enumerate(OSIS.values())}
    lines = [f'{b}\t{c}\t{v}\t{n}\t{t}\t{r}\t{h}\n'
             for (b, c, v, n), (t, r, h) in sorted(data.items(), key=lambda kv: (order[kv[0][0]],) + kv[0][1:])]
    (SOURCES / name).write_text(''.join(lines), encoding='utf-8')
    print(f'{name}: {len(lines)} words, {sum(1 for l in lines if l.split(chr(9))[5])} with a role')


def main():
    root = SOURCES / 'macula'
    write('syntax-greek.tsv', rows(sorted((root / 'greek/SBLGNT/lowfat').glob('[0-9]*.xml'))))
    write('syntax-hebrew.tsv', rows(sorted((root / 'hebrew/WLC/lowfat').glob('*-lowfat.xml'))))


if __name__ == '__main__':
    main()
