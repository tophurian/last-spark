#!/usr/bin/env python3
"""Check sprite sheets before they go in the game.

Usage:  python3 tools/check_sheet.py sprites/sheet_foo.png [more.png ...]
        python3 tools/check_sheet.py --contact out.png sprites/sheet_*.png

A sheet must be a 4x4 grid of square cells on a transparent background:
rows face down, left, right, up; columns are 4 animation frames.
Cells are 64 px (bosses 128 px). Reports empty cells, art touching a cell
edge, feet that move off a shared baseline, and size jumps between walk
frames (attack sheets may change height as the character strikes).
Exit code is 1 if any sheet fails.
"""
import sys
from PIL import Image, ImageDraw

ROWS = ['down', 'left', 'right', 'up']

def check(path):
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    problems = []
    if w != h or w % 4:
        return [f'size {w}x{h} is not a square divisible by 4']
    c = w // 4
    if c not in (64, 128):
        problems.append(f'cell size {c}px (expected 64 or 128)')
    a = im.getchannel('A')
    for r in range(4):
        boxes = []
        for col in range(4):
            bb = a.crop((col * c, r * c, col * c + c, r * c + c)).getbbox()
            if not bb:
                problems.append(f'{ROWS[r]} frame {col + 1} is empty')
                continue
            if bb[0] == 0 or bb[1] == 0 or bb[2] == c or bb[3] == c:
                problems.append(f'{ROWS[r]} frame {col + 1} touches the cell edge')
            boxes.append(bb)
        if len(boxes) > 1:
            bottoms = [b[3] for b in boxes]
            if max(bottoms) - min(bottoms) > max(3, c // 20):
                problems.append(f'{ROWS[r]} row baseline drifts by {max(bottoms) - min(bottoms)}px')
            hs = [b[3] - b[1] for b in boxes]
            if '_attack' not in path and max(hs) > min(hs) * 1.25:
                problems.append(f'{ROWS[r]} row character height varies {min(hs)}-{max(hs)}px')
    return problems

def contact(paths, out):
    tiles = [Image.open(p).convert('RGBA') for p in paths]
    size = 256
    sheet = Image.new('RGBA', (size * len(tiles) + 8 * (len(tiles) + 1), size + 30), (24, 28, 36, 255))
    d = ImageDraw.Draw(sheet)
    for i, (p, t) in enumerate(zip(paths, tiles)):
        t = t.resize((size, size), Image.NEAREST)
        x = 8 + i * (size + 8)
        sheet.alpha_composite(t, (x, 4))
        d.text((x, size + 10), p.split('/')[-1], fill=(220, 225, 235, 255))
    sheet.save(out)

if __name__ == '__main__':
    args = sys.argv[1:]
    if args[:1] == ['--contact']:
        contact(args[2:], args[1])
        print('contact sheet written to', args[1])
        sys.exit(0)
    bad = 0
    for p in args:
        probs = check(p)
        print(('FAIL ' if probs else 'ok   ') + p + (': ' + '; '.join(probs) if probs else ''))
        bad += bool(probs)
    sys.exit(1 if bad else 0)
