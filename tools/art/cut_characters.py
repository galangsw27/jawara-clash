"""Potong pose Side-Right tiap karakter menjadi bagian rig.

Koordinat poligon memakai piksel di dalam BOX tiap karakter.
Keluaran: part PNG + rig.json (pivot tiap bagian) di folder kerja.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy import ndimage as nd
from cutlib import biggest, cap, disc, outline, poly_mask, remove_bg, row_fill, trim_fringe

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'art/source/characters/turnarounds'
W = 9999

CHARS = {
    'gatotkaca': dict(
        file='gatotkaca_turnaround_4view.jpg', box=(400, 628, 103, 674), sleeveOver=False,
        head=[(75, 0), (228, 0), (228, 168), (182, 168), (179, 184), (160, 173), (140, 164), (118, 163), (105, 172), (97, 165), (95, 130), (100, 100), (100, 70), (75, 70)],
        back=[(0, 40), (60, 88), (93, 125), (99, 160), (107, 175), (97, 188), (92, 215), (90, 235), (0, 235)],
        upper=[(99, 205), (101, 187), (114, 175), (130, 172), (145, 177), (156, 190), (158, 208), (152, 222), (149, 235), (148, 258), (142, 272), (145, 292), (120, 296), (95, 303), (88, 280), (88, 250), (93, 225)],
        fore=[(91, 300), (96, 289), (115, 280), (130, 278), (143, 284), (146, 300), (149, 322), (153, 332), (160, 345), (173, 362), (178, 370), (169, 376), (171, 396), (160, 402), (150, 400), (140, 396), (125, 381), (119, 360), (117, 346), (112, 336), (108, 322), (97, 309)],
        torso=[(118, 160), (140, 162), (160, 171), (180, 180), (228, 200), (228, 460), (190, 450), (194, 348), (185, 367), (168, 387), (140, 404), (90, 412), (108, 325), (106, 290), (100, 240), (95, 205), (100, 176)],
        thigh=[(117, 406), (140, 400), (168, 386), (186, 376), (188, 390), (185, 425), (170, 440), (150, 455), (113, 452), (108, 432)],
        shin=[(110, 444), (145, 453), (155, 438), (180, 418), (188, 428), (186, 455), (170, 482), (165, 500), (172, 520), (202, 535), (212, 552), (210, 565), (104, 565), (107, 540), (109, 520), (113, 500), (106, 470)],
        joints=dict(neck=(140, 168), shoulder=(126, 200), elbow=(118, 288), hand=(146, 372), hip=(150, 392), knee=(147, 446), waist=(150, 330), back=(100, 195)),
        caps=dict(upper=[('elbow', 24)], thigh=[('hip', 36)]), holes=[], seeds=[(102, 166)]),
    'si_pitung': dict(
        file='si_pitung_turnaround_4view.jpg', box=(450, 620, 50, 727), sleeveOver=True,
        head=[(0, 0), (170, 0), (170, 180), (102, 186), (98, 194), (97, 203), (75, 194), (52, 182), (48, 172), (0, 172)],
        upper=[(29, 214), (42, 204), (58, 203), (70, 215), (78, 231), (81, 246), (75, 270), (72, 290), (75, 312), (72, 331), (60, 327), (42, 327), (30, 341), (24, 346), (16, 340), (9, 315), (10, 290), (16, 262), (18, 235)],
        fore=[(26, 332), (40, 322), (70, 324), (73, 360), (78, 385), (92, 396), (99, 412), (103, 425), (97, 431), (95, 444), (87, 448), (81, 459), (70, 455), (54, 443), (45, 420), (43, 395), (38, 370)],
        torso=[(48, 176), (75, 192), (97, 200), (104, 196), (170, 260), (170, 415), (131, 412), (131, 419), (123, 419), (129, 484), (95, 472), (102, 417), (45, 414), (15, 404), (31, 355), (33, 310), (30, 260), (32, 212)],
        thigh=[(37, 415), (111, 415), (110, 480), (106, 515), (28, 515), (31, 495), (33, 440)],
        shin=[(32, 488), (110, 488), (102, 530), (96, 580), (75, 580), (71, 600), (80, 605), (93, 619), (100, 627), (118, 631), (134, 639), (142, 650), (140, 674), (18, 674), (22, 640), (30, 615), (36, 600), (36, 580), (15, 566)],
        joints=dict(neck=(74, 186), shoulder=(48, 230), elbow=(50, 330), hand=(72, 415), hip=(74, 420), knee=(68, 502), waist=(80, 345)),
        caps=dict(upper=[('shoulder', 24)], fore=[('elbow', 20)], thigh=[('hip', 38), ('knee', 36)], shin=[('knee', 36)]), holes=[], leftFrom=358, thighFlat=485),
    'bu_matic': dict(
        file='bu_matic_turnaround_4view.jpg', box=(412, 640, 62, 712), sleeveOver=True,
        head=[(0, 0), (228, 0), (228, 180), (165, 190), (146, 194), (140, 200), (143, 213), (125, 198), (100, 185), (86, 181), (70, 190), (0, 192)],
        upper=[(60, 222), (74, 205), (95, 201), (112, 210), (122, 230), (125, 255), (122, 275), (121, 299), (108, 295), (88, 286), (72, 286), (62, 294), (52, 286), (53, 268), (59, 255), (59, 235)],
        fore=[(61, 283), (108, 288), (111, 310), (119, 335), (126, 365), (142, 379), (155, 403), (149, 411), (147, 433), (132, 442), (115, 432), (99, 415), (93, 385), (78, 350), (63, 320)],
        torso=[(70, 188), (86, 180), (100, 184), (125, 196), (143, 211), (141, 188), (228, 230), (228, 498), (200, 506), (165, 520), (130, 523), (95, 519), (80, 517), (50, 511), (18, 497), (0, 490), (0, 200)],
        thigh=[(66, 512), (130, 512), (128, 530), (66, 530)],
        shin=[(62, 524), (128, 524), (122, 560), (123, 580), (140, 597), (151, 599), (161, 608), (176, 617), (182, 632), (150, 646), (80, 644), (58, 628), (64, 612), (74, 590), (74, 560), (62, 535)],
        joints=dict(neck=(112, 192), shoulder=(92, 226), elbow=(88, 296), hand=(126, 400), hip=(100, 450), knee=(97, 520), waist=(118, 340)),
        caps=dict(fore=[('elbow', 24)], upper=[('shoulder', 30)], shin=[('knee', 30)]),
        holes=[[(92, 432), (97, 470), (97, 520), (74, 520), (80, 470)]], synthThigh=(31, 29), seeds=[(85, 174)], vblur=25),
    'kang_parkir': dict(
        file='kang_parkir_turnaround_4view_v1.jpg', box=(392, 610, 50, 714), sleeveOver=True,
        head=[(0, 0), (218, 0), (218, 184), (180, 190), (151, 186), (147, 196), (144, 208), (130, 192), (110, 180), (88, 175), (70, 170), (0, 145)],
        upper=[(60, 230), (72, 213), (92, 206), (110, 212), (124, 232), (130, 255), (128, 275), (118, 293), (116, 300), (104, 295), (102, 315), (104, 332), (50, 332), (48, 312), (54, 287), (44, 283), (46, 266), (55, 250)],
        fore=[(48, 312), (102, 312), (105, 352), (111, 370), (112, 385), (126, 397), (140, 430), (131, 436), (129, 457), (115, 467), (100, 457), (79, 443), (71, 420), (70, 397), (58, 365), (50, 335)],
        torso=[(60, 172), (88, 174), (110, 179), (130, 191), (145, 206), (146, 194), (218, 230), (218, 372), (184, 372), (180, 398), (176, 442), (147, 442), (146, 420), (82, 420), (79, 370), (75, 330), (69, 290), (60, 250), (55, 285), (20, 285), (20, 220)],
        thigh=[(82, 408), (169, 408), (172, 430), (165, 490), (166, 515), (150, 535), (68, 535), (80, 490), (80, 450)],
        shin=[(78, 497), (165, 490), (166, 515), (149, 538), (149, 560), (137, 571), (145, 585), (167, 610), (203, 625), (207, 645), (197, 662), (62, 660), (63, 630), (72, 590), (77, 575), (65, 545)],
        joints=dict(neck=(112, 184), shoulder=(92, 238), elbow=(78, 322), hand=(104, 425), hip=(126, 412), knee=(114, 515), waist=(122, 365)),
        caps=dict(upper=[('elbow', 25)], fore=[('elbow', 25)], thigh=[('hip', 44), ('knee', 40)], shin=[('knee', 40)]), holes=[], thighFlat=470),
}


def cut(name, c):
    im = cv2.imread(str(SRC / c['file']))
    x0, x1, y0, y1 = c['box']
    r = biggest(remove_bg(im)[y0:y1, x0:x1])
    for sx, sy in c.get('seeds', []):  # Latar yang terkurung di antara bagian badan
        lum = r[..., :3].min(axis=2) > 200
        lab, _ = nd.label(lum)
        if lab[sy, sx]:
            r[nd.binary_dilation(lab == lab[sy, sx], iterations=1)] = 0
    vis = r[..., 3] > 40
    M = {k: poly_mask(r.shape, c[k]) for k in ('head', 'upper', 'fore', 'torso', 'thigh', 'shin')}
    arm = M['upper'] | M['fore']
    parts = {}

    def take(m):
        p = r.copy()
        p[~m] = 0
        return p

    parts['upper'] = take(M['upper'])
    parts['fore'] = take(M['fore'] & ~(M['upper'] if c['sleeveOver'] else np.zeros_like(arm)))
    if not c['sleeveOver']:
        parts['upper'] = take(M['upper'] & ~M['fore'])
    parts['head'] = take(M['head'])
    back = poly_mask(r.shape, c['back']) if 'back' in c else np.zeros_like(arm)
    if 'back' in c:
        parts['back'] = take(back & ~M['head'])

    # Torso: piksel lengan diisi per baris
    hole = M['torso'] & arm & vis
    hole = nd.binary_dilation(hole, iterations=2) & M['torso'] & vis
    for h in c['holes']:
        hole |= poly_mask(r.shape, h) & vis
    t = take(M['torso'] & ~M['head'] & ~(back & ~poly_mask(r.shape, c['torso'])))
    t = row_fill(t, hole, M['torso'] & vis & ~hole & ~M['head'], left_from=c.get('leftFrom', W), vblur=c.get('vblur', 7))
    parts['torso'] = outline(t, hole)

    for k in ('thigh', 'shin'):
        cover = arm | (M['torso'] if k == 'thigh' and name in ('gatotkaca', 'si_pitung') else np.zeros_like(arm))
        hole = M[k] & cover
        p = take(M[k])
        valid = M[k] & vis & ~cover
        if k == 'thigh' and 'thighFlat' in c:
            flat = M[k].copy()
            flat[c['thighFlat']:] = False
            p[flat, :3] = np.median(r[valid & ~flat][:, :3], axis=0)
            p[flat, 3] = 255
            p = outline(p, flat & ~disc(r.shape, c['joints']['hip'], c['caps']['thigh'][0][1] + 6))
        elif hole.any():
            p = row_fill(p, hole, valid, skip=5)
        parts[k] = p
    if 'synthThigh' in c:  # Paha tertutup daster: kapsul warna kulit
        a, b = c['joints']['hip'], c['joints']['knee']
        p = np.zeros_like(r)
        cv2.line(p, a, b, (*[int(v) for v in OUT], 255), c['synthThigh'][0] * 2)
        cv2.line(p, a, b, (96, 146, 214, 255), c['synthThigh'][1] * 2 - 2)
        parts['thigh'] = p
    for k in ('upper', 'fore', 'shin'):
        keep = np.zeros_like(arm)
        for j, rad in c['caps'].get(k, []):
            keep |= disc(r.shape, c['joints'][j], rad + 4)
        parts[k] = trim_fringe(parts[k], keep=keep)
    for k, lst in c['caps'].items():
        for j, rad in lst:
            parts[k] = cap(parts[k], c['joints'][j], rad)
    return parts, r


OUT = (22, 14, 30)

if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    rig = {}
    for n, c in CHARS.items():
        parts, ref = cut(n, c)
        info = {'joints': c['joints'], 'sleeveOver': c['sleeveOver'], 'height': c['box'][3] - c['box'][2], 'parts': {}}
        for k, p in parts.items():
            ys, xs = np.nonzero(p[..., 3] > 8)
            a, b, d, e = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            cv2.imwrite(str(out / f'{n}_{k}.png'), p[d:e, a:b])
            info['parts'][k] = [int(a), int(d)]
        rig[n] = info
    (out / 'rig.json').write_text(json.dumps(rig))
