"""Pisahkan gambar arena v1 menjadi lapisan: langit + kota, taman + Monas, api, pelataran, platform."""
import sys
from pathlib import Path

import cv2
import numpy as np
from cutlib import poly_mask, trim_fringe
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
A = ROOT / 'art/source/arena'
DECK = [(236, 488), (1108, 488), (1260, 551), (1261, 577), (1241, 592), (1241, 756), (105, 756), (105, 592), (83, 577), (84, 551)]
PLAT = [(234, 284), (517, 284), (521, 300), (488, 331), (392, 331), (363, 346), (338, 331), (252, 333), (221, 305), (220, 298)]
MONAS = [(660, 166), (686, 166), (697, 179), (698, 191), (688, 200), (695, 414), (758, 416), (758, 428), (722, 456), (740, 470), (604, 470), (622, 456), (584, 428), (584, 416), (649, 414), (658, 200), (646, 191), (647, 179)]
FLAME = [(672, 124), (680, 138), (687, 150), (685, 167), (660, 167), (657, 150), (664, 138)]


def alpha(img, m, soft=0.8):
    a = cv2.GaussianBlur(m.astype(np.float32) * 255, (0, 0), soft)
    return np.dstack([img, a.clip(0, 255).astype(np.uint8)])


def crop(p):
    ys, xs = np.nonzero(p[..., 3] > 4)
    return p[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def canopy(img, y0, rng, top=(40, 52, 34), low=(38, 20, 24), rows=12):
    """Gambar rimbun pohon kartun di bawah garis y0 (bagian yang tadinya tertutup pelataran)."""
    h, w = img.shape[:2]
    for i, y in enumerate(range(y0, h + 60, 22)):
        k = min(1, i / rows)
        base = np.array(top) * (1 - k) + np.array(low) * k
        for x in range(-40, w + 40, 46):
            cx, cy, r = x + int(rng.integers(-18, 18)), y + 34 + int(rng.integers(-8, 8)), int(rng.integers(34, 52))
            c = base * (0.9 + 0.2 * rng.random())
            cv2.circle(img, (cx, cy), r, tuple(c * 0.72), -1, cv2.LINE_AA)
            cv2.circle(img, (cx - 4, cy - 5), r - 6, tuple(c), -1, cv2.LINE_AA)
            for _ in range(5):
                a, d = rng.random() * 3.1 + 3.1, r * .55
                cv2.ellipse(img, (int(cx + np.cos(a) * d), int(cy + np.sin(a) * d)), (9, 5), 0, 180, 360, tuple(c * 1.22), 2, cv2.LINE_AA)
    return img


def mid_mask(im):
    b, g, r = [im[..., i].astype(int) for i in range(3)]
    tree = (g > r * 0.86) & (g > b * 0.95) & (np.maximum(r, g) < 135)
    m = np.zeros(im.shape[:2], bool)
    m[448:] = True
    m[412:448] = tree[412:448]
    m = nd.binary_closing(m, iterations=4) | m
    m = nd.binary_opening(m, iterations=2)
    lab, _ = nd.label(m)
    m = lab == lab[470, 20]
    return nd.binary_fill_holes(m)


def split(name):
    im = cv2.imread(str(A / name))
    s = im.shape
    plat = poly_mask(s, PLAT)
    platR = poly_mask(s, [(1342 - x, y) for x, y in PLAT])
    monas, flame, deck = (poly_mask(s, p) for p in (MONAS, FLAME, DECK))
    mid = mid_mask(im) & ~plat & ~platR
    # Langit + kota
    hole = nd.binary_dilation(plat | platR, iterations=11) | nd.binary_dilation(monas, iterations=5) | nd.binary_dilation(flame, iterations=22)
    back = im.copy()
    for y in range(424, s[0]):  # kota diteruskan ke bawah, nanti tertutup taman
        row = mid[y] | (y > 448)
        back[y, row] = back[y - 1, row]
    back = cv2.inpaint(back, (hole & (np.arange(s[0])[:, None] < 470)).astype(np.uint8) * 255, 9, cv2.INPAINT_TELEA)
    sm = cv2.GaussianBlur(back, (0, 0), 5)
    w = cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 3)[..., None]
    back = (back * (1 - w) + sm * w).astype(np.uint8)
    return im, back, mid, plat, monas, flame, deck


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    im, back, mid, plat, monas, flame, deck = split('pelataran_monas_senja_v1.jpg')
    cv2.imwrite(str(out / 'back.png'), canopy(back, 442, np.random.default_rng(3), (62, 92, 100), (44, 58, 52), 5)[:560])
    tw = split('pelataran_monas_last_stock_twilight.jpg')[1]
    cv2.imwrite(str(out / 'back_twilight.png'), canopy(tw, 442, np.random.default_rng(3), (72, 54, 70), (52, 34, 42), 5)[:560])
    # Tepi atas rimbun ikut bentuk daun, kecuali di depan anak tangga Monas
    m = canopy(im.copy(), 484, np.random.default_rng(7), (48, 66, 58))
    m[:462] = im[:462]
    m[:478, 500:845] = im[:478, 500:845]
    cv2.imwrite(str(out / 'mid.png'), alpha(m, mid | (np.arange(m.shape[0])[:, None] > 478) & np.ones_like(mid)))
    cv2.imwrite(str(out / 'monas.png'), crop(alpha(im, nd.binary_erosion(monas, iterations=2))))
    cv2.imwrite(str(out / 'flame.png'), crop(alpha(im, flame, 1.2)))
    p = np.dstack([im, plat.astype(np.uint8) * 255])
    p = crop(trim_fringe(p, 9, keep=(np.arange(p.shape[0])[:, None] < 298) & np.ones_like(plat)))
    cv2.imwrite(str(out / 'platform.png'), p)
    # Pelataran diperpanjang ke bawah: cermin panel, makin gelap
    d = alpha(im, deck)
    d[752:, :, 3] = d[752, :, 3]
    ext = d[600:752][::-1].copy()
    d = np.vstack([d[:752], ext])[486:, 78:1267]
    h = d.shape[0]
    k = np.clip((np.arange(h) - 190) / (h - 190), 0, 1)[:, None, None]
    d[..., :3] = (d[..., :3] * (1 - k * .82) + np.array([38, 16, 26]) * k * .82).astype(np.uint8)
    cv2.imwrite(str(out / 'deck.png'), d)
    print('deck', d.shape, 'platform', p.shape)
