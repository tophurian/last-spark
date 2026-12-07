#!/usr/bin/env python3
"""Stamp a new version so every open game picks up the change mid-run.

Usage:  python3 tools/deploy.py "short note players will see"

Writes version.json with a hash of game.js and of every file in sprites/.
Open games poll version.json and swap in whatever changed. Run this after
editing game.js or adding sprites, then commit and push everything.
"""
import hashlib, json, os, sys, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def h(path):
    with open(path, 'rb') as f:
        return hashlib.sha1(f.read()).hexdigest()[:10]

def main():
    note = ' '.join(sys.argv[1:]).strip() or 'Game updated'
    assets = {}
    sdir = os.path.join(ROOT, 'sprites')
    for name in sorted(os.listdir(sdir)):
        if name.lower().endswith('.png'):
            assets['sprites/' + name] = h(os.path.join(sdir, name))
    game = h(os.path.join(ROOT, 'game.js'))
    old = {}
    vpath = os.path.join(ROOT, 'version.json')
    if os.path.exists(vpath):
        with open(vpath) as f:
            old = json.load(f)
    if old.get('game') == game and old.get('assets') == assets:
        print('Nothing changed since the last stamp; version.json left alone.')
        return
    v = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%d-%H%M%S')
    # content hash in the name so two stamps in the same second still differ
    v += '-' + hashlib.sha1((game + json.dumps(assets, sort_keys=True)).encode()).hexdigest()[:6]
    out = {'v': v, 'note': note, 'game': game, 'assets': assets}
    with open(vpath, 'w') as f:
        json.dump(out, f, indent=1)
        f.write('\n')
    changed = [p for p in assets if old.get('assets', {}).get(p) != assets[p]]
    print('version', v, '| game.js', 'changed' if old.get('game') != game else 'same',
          '|', len(changed), 'sprite(s) changed' + (': ' + ', '.join(changed[:8]) if changed else ''))

if __name__ == '__main__':
    main()
