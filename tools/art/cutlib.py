"""Alat potong bersama: hapus latar polos, isi bagian tertutup, tambah tutup sendi."""
import cv2
import numpy as np
from scipy import ndimage as nd

OUTLINE = np.array([22, 14, 30], float)  # BGR


def remove_bg(im, thr=26, rim_div=110):
    """Hapus latar polos yang tersambung ke tepi gambar. Hasil BGRA."""
    im = im.astype(float)
    bg = np.median(im[:20].reshape(-1, 3), axis=0)
    d = np.abs(im - bg).max(axis=2)
    lab, _ = nd.label(d <= thr)
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
    out = np.isin(lab, list(edge))
    rim = nd.binary_dilation(out, iterations=2) & ~out
    al = np.where(out, 0, 1.0)
    al[rim] = np.clip(d[rim] / rim_div, 0, 1)
    a = np.maximum(al, .05)[..., None]
    col = np.where(rim[..., None], np.clip((im - bg * (1 - a)) / a, 0, 255), im)
    return np.dstack([col, al * 255]).astype(np.uint8)


def biggest(r):
    lab, k = nd.label(r[..., 3] > 0)
    s = nd.sum(np.ones_like(lab), lab, range(1, k + 1))
    r = r.copy()
    r[lab != 1 + int(np.argmax(s))] = 0
    return r


def poly_mask(shape, pts):
    m = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
    return m > 0


def row_fill(img, hole, valid, skip=7, left_from=9999, vblur=7):
    """Isi lubang per baris dari piksel terdekat (kanan dulu), supaya pita horizontal baju tetap nyambung."""
    out = img.copy()
    h, w = hole.shape
    for y in range(h):
        xs = np.flatnonzero(hole[y])
        if not len(xs):
            continue
        x1 = xs.max()
        right = [x for x in range(x1 + skip, min(w, x1 + skip + 14)) if valid[y, x]]
        left = [x for x in range(max(0, xs.min() - skip - 14), max(0, xs.min() - skip)) if valid[y, x]]
        src = (left or right) if y >= left_from else (right or left)
        if src:
            out[y, xs, :3] = np.median(img[y, src, :3], axis=0)
        elif y > 0:
            out[y, xs, :3] = out[y - 1, xs, :3]
        out[y, xs, 3] = 255
    blur = cv2.GaussianBlur(out[..., :3], (1, vblur), 0)
    out[hole, :3] = blur[hole]
    return out


def outline(part, region, width=3):
    """Garis gelap di tepi baru (region) yang berbatasan dengan transparan."""
    solid = part[..., 3] > 40
    inner = nd.binary_erosion(solid, iterations=width)
    e = solid & ~inner & region
    part[e, :3] = OUTLINE
    return part


def cap(part, c, r):
    """Tutup sendi bulat: disk di sekitar sendi diisi warna sekitarnya."""
    h, w = part.shape[:2]
    yy, xx = np.mgrid[:h, :w]
    disk = (xx - c[0]) ** 2 + (yy - c[1]) ** 2 <= r * r
    need = disk & (part[..., 3] < 200)
    if not need.any():
        return part
    # Warna diambil dari bagian dalam, bukan dari garis tepi gelap
    solid = part[..., 3] > 200
    lum = part[..., :3].max(axis=2)
    core = nd.binary_erosion(solid, iterations=4)
    near = core & ((xx - c[0]) ** 2 + (yy - c[1]) ** 2 <= (r * 1.7) ** 2)
    if near.sum() > 20:
        thr = np.percentile(lum[near], 35)
        near = near & (lum >= thr)
        src = near
    else:
        src = solid
    idx = nd.distance_transform_edt(~src, return_distances=False, return_indices=True)
    fill = part[idx[0], idx[1], :3]
    fill = cv2.GaussianBlur(fill, (0, 0), 3)
    part[need, :3] = fill[need]
    part[need, 3] = 255
    return outline(part, need)


def trim_fringe(part, depth=5, keep=None):
    """Buang sisa warna tetangga di luar garis tepi gelap, paling dalam `depth` piksel dari tepi potongan."""
    solid = part[..., 3] > 0
    light = solid & (part[..., :3].max(axis=2) > 95)
    if keep is not None:
        light = light & ~keep
    front = ~solid
    for _ in range(depth):
        front = front | (nd.binary_dilation(front) & light)
    part = part.copy()
    cut = front & solid
    part[cut] = 0
    outline(part, nd.binary_dilation(cut, iterations=3), 2)
    # Serpihan kecil yang terlepas ikut dibuang
    lab, k = nd.label(part[..., 3] > 0)
    if k > 1:
        s = nd.sum(np.ones_like(lab), lab, range(1, k + 1))
        part[lab != 1 + int(np.argmax(s))] = 0
    return part


def disc(shape, c, r):
    yy, xx = np.mgrid[:shape[0], :shape[1]]
    return (xx - c[0]) ** 2 + (yy - c[1]) ** 2 <= r * r
