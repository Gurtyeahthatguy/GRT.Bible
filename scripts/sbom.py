#!/usr/bin/env python3
"""Writes a CycloneDX 1.5 SBOM of GRT Bible for one target: the Rust crates compiled into it and the modules it carries.

    python3 scripts/sbom.py --target x86_64-unknown-linux-gnu -o grt-bible-linux.cdx.json [--packs]

The same tree gives the same file: no timestamp unless SOURCE_DATE_EPOCH is set, and a serial number made from the content.
"""
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import sqlite3
import subprocess
import uuid

ROOT = pathlib.Path(__file__).resolve().parent.parent


def crates(target):
    """Name, version and licence of every crate the program links on `target`, from cargo tree."""
    out = subprocess.run(
        ['cargo', 'tree', '-p', 'grt-bible', '--target', target, '-e', 'normal', '--prefix', 'none', '-f', '{p}\t{l}'],
        cwd=ROOT, check=True, capture_output=True, text=True).stdout
    found = {}
    for line in out.splitlines():
        head, _, licence = line.partition('\t')
        parts = head.split()
        if len(parts) < 2 or not parts[1].startswith('v'):
            continue
        local = len(parts) > 2 and parts[2].startswith('(/')
        found[(parts[0], parts[1][1:])] = (licence.strip(), local)
    return found


def checksums():
    """Registry checksums from Cargo.lock, by name and version."""
    sums = {}
    package = {}
    for line in (ROOT / 'Cargo.lock').read_text().splitlines() + ['[[package]]']:
        if line == '[[package]]':
            if 'checksum' in package:
                sums[(package['name'], package['version'])] = package['checksum']
            package = {}
        elif ' = ' in line:
            key, _, value = line.partition(' = ')
            package[key] = value.strip('"')
    return sums


def module_meta(path):
    db = sqlite3.connect(f'file:{path}?mode=ro&immutable=1', uri=True)
    try:
        return dict(db.execute('SELECT key, value FROM meta').fetchall())
    finally:
        db.close()


def data_component(path, group):
    meta = module_meta(path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    name = meta.get('abbreviation', path.stem)
    component = {
        'type': 'data',
        'bom-ref': f'{group}:{name}',
        'group': group,
        'name': name,
        'version': meta.get('generated_at', '')[:10] or 'unknown',
        'description': meta.get('title', ''),
        'hashes': [{'alg': 'SHA-256', 'content': digest}],
    }
    if meta.get('license'):
        component['licenses'] = [{'license': {'name': meta['license'][:200]}}]
    if meta.get('source'):
        component['externalReferences'] = [{'type': 'distribution', 'url': meta['source']}] if meta['source'].startswith('http') else []
        if not component['externalReferences']:
            component['properties'] = [{'name': 'grt:source', 'value': meta['source'][:300]}]
    return component


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--target', required=True)
    ap.add_argument('-o', '--output', required=True)
    ap.add_argument('--packs', action='store_true', help='list the study packs published beside the program too')
    args = ap.parse_args()

    version = json.loads((ROOT / 'src-tauri' / 'tauri.conf.json').read_text())['version']
    sums = checksums()
    components = []
    for (name, ver), (licence, local) in sorted(crates(args.target).items()):
        if local:
            continue
        c = {'type': 'library', 'bom-ref': f'pkg:cargo/{name}@{ver}', 'name': name, 'version': ver, 'purl': f'pkg:cargo/{name}@{ver}'}
        if licence:
            c['licenses'] = [{'expression': licence.replace('/', ' OR ')}]
        if (name, ver) in sums:
            c['hashes'] = [{'alg': 'SHA-256', 'content': sums[(name, ver)]}]
        components.append(c)
    components += [data_component(p, 'bundled') for p in sorted((ROOT / 'modules').glob('*.grtb'))]
    if args.packs:
        components += [data_component(p, 'pack') for p in sorted((ROOT / 'packs').glob('*.grtb'))]

    bom = {
        'bomFormat': 'CycloneDX',
        'specVersion': '1.5',
        'version': 1,
        'metadata': {
            'component': {'type': 'application', 'bom-ref': 'grt-bible', 'name': 'GRT Bible', 'version': version, 'licenses': [{'license': {'id': 'MIT'}}]},
            'properties': [{'name': 'grt:target', 'value': args.target}],
        },
        'components': components,
    }
    epoch = os.environ.get('SOURCE_DATE_EPOCH')
    if epoch:
        bom['metadata']['timestamp'] = datetime.datetime.fromtimestamp(int(epoch), datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    body = json.dumps(bom, sort_keys=True, ensure_ascii=False)
    bom['serialNumber'] = f'urn:uuid:{uuid.uuid5(uuid.NAMESPACE_URL, hashlib.sha256(body.encode()).hexdigest())}'
    pathlib.Path(args.output).write_text(json.dumps(bom, indent=1, sort_keys=True, ensure_ascii=False) + '\n')
    print(f'{args.output}: {len(components)} components')


if __name__ == '__main__':
    main()
