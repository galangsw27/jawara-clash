"""Bangun semua aset game dari art/source. Jalankan: python3 tools/art/build_atlas.py

Butuh: pip install opencv-python-headless scipy numpy
Keluaran: apps/web/src/assets/*.webp dan atlas.json
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np
from cutlib import biggest, remove_bg

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = ROOT / 'art/source'
OUT = ROOT / 'apps/web/src/assets'

# nama: (sheet, x0, x1, y0, y1, skala)
LIGHT = {
    'golok_gatotkaca': ('weapons/weapon_sheet_golok_archetype', 83, 238, 76, 680, .5),
    'golok_si_pitung': ('weapons/weapon_sheet_golok_archetype', 338, 494, 81, 681, .5),
    'golok_bu_matic': ('weapons/weapon_sheet_golok_archetype', 562, 715, 115, 673, .5),
    'golok_kang_parkir': ('weapons/weapon_sheet_golok_archetype', 761, 1022, 132, 665, .5),
    'orb': ('weapons/weapon_sheet_golok_archetype', 1045, 1298, 268, 454, .6),
    'bambu_gatotkaca': ('weapons/weapon_sheet_bambu_archetype', 187, 338, 32, 726, .6),
    'bambu_si_pitung': ('weapons/weapon_sheet_bambu_archetype', 499, 640, 46, 725, .6),
    'bambu_bu_matic': ('weapons/weapon_sheet_bambu_archetype', 711, 917, 35, 725, .6),
    'bambu_kang_parkir': ('weapons/weapon_sheet_bambu_archetype', 1044, 1138, 50, 726, .6),
    'sandal': ('props/signature_props_sheet', 155, 462, 94, 342, .45),
    'cone': ('props/signature_props_sheet', 533, 811, 68, 388, .5),
    'crack': ('props/signature_props_sheet', 152, 633, 401, 696, .8),
    'arrow': ('props/signature_props_sheet', 865, 1250, 73, 378, .5),
    'sign': ('props/signature_props_sheet', 960, 1160, 423, 695, .5),
}
GLOW = {
    'slash_blue': (79, 426, 46, 253, .8), 'slash_fire': (495, 854, 38, 258, .8), 'slash_green': (914, 1270, 50, 255, .8),
    'spark': (142, 369, 274, 488, .8), 'ring_fire': (477, 868, 282, 481, .8), 'burst': (970, 1211, 269, 494, .8),
    'bolt': (586, 761, 503, 724, 1), 'boom': (942, 1236, 496, 739, 1),
}
FACES = {'gatotkaca': ('gatotkaca_turnaround_4view', 215, 205, 105), 'si_pitung': ('si_pitung_turnaround_4view', 220, 160, 112),
         'bu_matic': ('bu_matic_turnaround_4view', 217, 165, 112), 'kang_parkir': ('kang_parkir_turnaround_4view_v1', 206, 155, 112)}


def trim(p):
    ys, xs = np.nonzero(p[..., 3] > 8)
    return p[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def scale(p, s):
    if s == 1:
        return p
    a = p[..., 3:].astype(np.float32) / 255
    pre = np.dstack([p[..., :3] * a, p[..., 3]]).astype(np.float32)
    q = cv2.resize(pre, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    al = np.maximum(q[..., 3:] / 255, 1e-3)
    return np.dstack([(q[..., :3] / al).clip(0, 255), q[..., 3]]).astype(np.uint8)


def glow(im, bg):
    """Efek cahaya di latar navy: kurangi latar, simpan sebagai warna + alpha untuk blend additive."""
    d = (im.astype(float) - bg - 10).clip(0, 255)
    a = d.max(axis=2)
    col = d / np.maximum(a, 1)[..., None] * 255
    return np.dstack([col, (a * 1.15).clip(0, 255)]).astype(np.uint8)


def pack(items, width=2048, pad=10):
    order = sorted(items, key=lambda k: -items[k].shape[0])
    x = y = pad
    row = 0
    pos = {}
    for k in order:
        h, w = items[k].shape[:2]
        if x + w + pad > width:
            x, y, row = pad, y + row + pad, 0
        pos[k] = (x, y, w, h)
        x += w + pad
        row = max(row, h)
    sheet = np.zeros((y + row + pad, width, 4), np.uint8)
    for k, (px, py, w, h) in pos.items():
        sheet[py:py + h, px:px + w] = items[k]
    return sheet, pos


def save(name, img, q):
    OUT.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(OUT / f'{name}.webp'), img, [cv2.IMWRITE_WEBP_QUALITY, q])


if __name__ == '__main__':
    tmp = Path(tempfile.mkdtemp())
    for s in ('cut_characters', 'cut_arena'):
        subprocess.run([sys.executable, str(HERE / f'{s}.py'), str(tmp)], check=True)
    rig = json.loads((tmp / 'rig.json').read_text())
    items = {p.stem: cv2.imread(str(p), -1) for n in rig for p in tmp.glob(f'{n}_*.png')}
    cache = {}
    for k, (f, x0, x1, y0, y1, s) in LIGHT.items():
        if f not in cache:
            cache[f] = remove_bg(cv2.imread(str(SRC / f'{f}.jpg')))
        c = cache[f][y0:y1, x0:x1]
        items[k] = scale(trim(c if k in ('orb', 'crack', 'arrow') else biggest(c)), s)
    v = cv2.imread(str(SRC / 'vfx/combat_vfx_sheet.jpg'))
    bg = np.median(v[:20].reshape(-1, 3), axis=0)
    for k, (x0, x1, y0, y1, s) in GLOW.items():
        items[k] = scale(trim(glow(v[y0:y1, x0:x1], bg)), s)
    items['smoke'] = scale(trim(remove_bg(v, 30)[567:708, 270:456]), .7)
    for k in ('platform', 'monas', 'flame'):
        items[k] = cv2.imread(str(tmp / f'{k}.png'), -1)
    sheet, pos = pack(items)
    save('atlas', sheet, 88)
    (OUT / 'atlas.json').write_text(json.dumps({'frames': pos, 'rig': rig}, separators=(',', ':')))
    save('deck', cv2.imread(str(tmp / 'deck.png'), -1), 84)
    save('back', cv2.imread(str(tmp / 'back.png')), 82)
    save('back_twilight', cv2.imread(str(tmp / 'back_twilight.png')), 82)
    save('mid', cv2.imread(str(tmp / 'mid.png'), -1)[400:], 80)
    for k, (f, cx, cy, r) in FACES.items():
        t = biggest(remove_bg(cv2.imread(str(SRC / f'characters/turnarounds/{f}.jpg')))[:, :395])
        save(f'face_{k}', cv2.resize(t[cy - r:cy + r, cx - r:cx + r], (160, 160), interpolation=cv2.INTER_AREA), 85)
        p = trim(biggest(remove_bg(cv2.imread(str(SRC / f'characters/portraits/{k}_portrait.jpg')))))
        save(f'portrait_{k}', scale(p, 560 / p.shape[0]), 82)
    print('atlas', sheet.shape, 'total KB', sum(p.stat().st_size for p in OUT.glob('*.webp')) // 1024)
