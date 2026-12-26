#!/usr/bin/env python3
"""Writes sources/people.json for `grtb-convert people` from Theographic.

    python3 -I scripts/build-people.py sources

sources/theographic holds People.csv and Places.csv of robertrouse/theographic-bible-metadata (CC BY-SA 4.0)
at 014222af2416edffb8ae10be783e68b009692b49. dictText is Easton's Bible Dictionary of 1897, public domain,
in Markdown with links such as [Gen. 11:27](/gen#Gen.11.27); grtb-convert turns them into references.
"""

import csv
import json
import pathlib
import sys

SOURCES = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'sources')
OUT = SOURCES / 'people.json'
LISTS = [('father', 'father'), ('mother', 'mother'), ('partners', 'partner'), ('children', 'child'),
         ('siblings', 'sibling'), ('halfSiblingsSameMother', 'sibling'), ('halfSiblingsSameFather', 'sibling')]


def rows(name):
    with open(SOURCES / 'theographic' / f'{name}.csv', encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def year(text):
    try:
        return int(text)
    except ValueError:
        return None


def era(y):
    """Theographic counts years astronomically: 0 is 1 BC."""
    return f'{1 - y} BC' if y <= 0 else f'AD {y}'


def main():
    places = {p['placeLookup']: p['displayTitle'] for p in rows('Places')}
    found = rows('People')
    index = {p['personLookup']: i for i, p in enumerate(found)}
    people, relations = [], set()
    for i, p in enumerate(found):
        title = p['displayTitle']
        # A lowercase alias is a word of the verse, such as "mother", not a name.
        aliases = sorted({a.strip() for a in [p['name']] + p['alsoCalled'].split(',')
                          if a.strip() and a.strip()[0].isupper() and a.strip() != title})
        born, died = year(p['birthYear']), year(p['deathYear'])
        lines = []
        if aliases:
            lines.append('Also called ' + ', '.join(aliases) + '.')
        if born is not None or p['birthPlace'] in places:
            lines.append('Born' + (f' {era(born)}' if born is not None else '') + (f' in {places[p["birthPlace"]]}' if p['birthPlace'] in places else '') + '.')
        if died is not None or p['deathPlace'] in places:
            lines.append('Died' + (f' {era(died)}' if died is not None else '') + (f' in {places[p["deathPlace"]]}' if p['deathPlace'] in places else '') + '.')
        if p['memberOf']:
            lines.append('Groups: ' + ', '.join(p['memberOf'].split(',')) + '.')
        people.append({
            'key': title,
            'title': title,
            'lines': lines,
            'dictionary': p['dictText'],
            'verses': [v for v in p['verses'].split(',') if v],
            'aliases': aliases,
            'gender': p['gender'].lower(),
            'born': born,
            'died': died,
        })
        for column, relation in LISTS:
            for other in p[column].split(','):
                j = index.get(other.strip())
                if j is not None and j != i:
                    relations.add((i, relation, j))
    # Each tie is written both ways, so a family reads the same from either side.
    for i, relation, j in list(relations):
        if relation in ('partner', 'sibling'):
            relations.add((j, relation, i))
        elif relation == 'child':
            relations.add((j, 'mother' if people[i]['gender'] == 'female' else 'father', i))
        else:
            relations.add((j, 'child', i))
    data = {'people': people, 'relations': sorted(relations)}
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{OUT}: {len(people)} people, {len(relations)} ties, {OUT.stat().st_size} bytes')


if __name__ == '__main__':
    main()
