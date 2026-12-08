#!/usr/bin/env python3
"""texqa.py — objective QA for PINNICLE tileable textures.

Usage: python3 tools/texqa.py art/tex/<file>.png [more.png ...]

Measures the ART-MANIFEST §11 acceptance criteria without needing eyes:
  - seam_x : mean |ΔRGB| between left and right edge columns (0–255 scale)
  - seam_y : mean |ΔRGB| between top and bottom edge rows
             < 4  → PASS (likely seamless when tiled)
             4–10 → WARN (borderline)
             > 10 → FAIL (visible seam)
  - tone   : luminance min/mean/max, stddev, %near-black (<30), %near-white (>225)
             mean 70–170 good; %dark ≤ 15; %bright ≤ 5; std ≥ 12 (not flat)
  - detail : stddev of 3×3 neighborhood deltas (is there texture at all)

No third-party libraries: decodes PNG (8-bit gray/RGB/RGBA/palette) via zlib.
"""
import struct, sys, zlib

def decode_png(path):
    data = open(path, "rb").read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    pos, w, h, bitd, ct = 8, 0, 0, 0, 0
    idat, plte = b"", b""
    while pos < len(data):
        ln, typ = struct.unpack(">I4s", data[pos:pos + 8]); pos += 8
        chunk = data[pos:pos + ln]; pos += ln + 4
        if typ == b"IHDR":
            w, h, bitd, ct, comp, filt, inter = struct.unpack(">IIBBBBB", chunk)
        elif typ == b"PLTE":
            plte = chunk
        elif typ == b"IDAT":
            idat += chunk
        elif typ == b"IEND":
            break
    if bitd != 8 or ct not in (0, 2, 3, 6):
        raise ValueError(f"unsupported PNG (bitdepth={bitd}, colortype={ct})")
    if ct == 3 and not plte:
        raise ValueError("palette PNG without PLTE")
    ch = {0: 1, 2: 3, 3: 1, 6: 4}[ct]
    bpp, stride = ch, w * ch
    raw = zlib.decompress(idat)
    out = bytearray(w * h * 3)
    prev = bytearray(stride)
    i = 0
    for y in range(h):
        f = raw[i]; i += 1
        line = bytearray(raw[i:i + stride]); i += stride
        if f == 1:
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif f == 3:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif f == 4:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                b = prev[x]
                c = prev[x - bpp] if x >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        for x in range(w):
            o = y * w + x
            if ct == 0:
                g = line[x]; out[o*3:o*3+3] = bytes((g, g, g))
            elif ct == 2:
                out[o*3:o*3+3] = line[x*3:x*3+3]
            elif ct == 3:
                pi = line[x] * 3
                out[o*3:o*3+3] = plte[pi:pi+3] if pi + 3 <= len(plte) else (0, 0, 0)
            else:
                out[o*3:o*3+3] = line[x*4:x*4+3]
        prev = line
    return w, h, bytes(out)

def px(d, x, y, w):
    o = (y * w + x) * 3
    return d[o], d[o + 1], d[o + 2]

def edge_delta(d, w, h, axis):
    s, n = 0.0, 0
    if axis == "x":
        for y in range(h):
            a, b = px(d, 0, y, w), px(d, w - 1, y, w)
            s += sum(abs(a[k] - b[k]) for k in range(3)); n += 3
    else:
        for x in range(w):
            a, b = px(d, x, 0, w), px(d, x, h - 1, w)
            s += sum(abs(a[k] - b[k]) for k in range(3)); n += 3
    return s / n

def lum_stats(d, w, h):
    n = w * h
    vals = [0.2126*d[i*3] + 0.7152*d[i*3+1] + 0.0722*d[i*3+2] for i in range(n)]
    mean = sum(vals) / n
    var = sum((v - mean) ** 2 for v in vals) / n
    dark = sum(1 for v in vals if v < 30) / n * 100
    bright = sum(1 for v in vals if v > 225) / n * 100
    return min(vals), mean, max(vals), var ** 0.5, dark, bright

def detail(d, w, h):
    s, n = 0.0, 0
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            a, b, c = px(d, x, y, w), px(d, x - 1, y, w), px(d, x, y - 1, w)
            s += sum(abs(a[k] - (b[k] + c[k]) / 2) for k in range(3)); n += 3
    return s / n if n else 0

def verdict(seam, mean, dark, bright, det):
    v = []
    v.append(("SEAM", "PASS" if seam < 4 else ("WARN" if seam < 10 else "FAIL")))
    v.append(("TONE", "PASS" if (70 <= mean <= 170 and dark <= 15 and bright <= 5) else "WARN"))
    v.append(("DETAIL", "PASS" if det >= 12 else "WARN"))
    return v

for path in sys.argv[1:]:
    try:
        w, h, d = decode_png(path)
    except Exception as e:
        print(f"{path}: ERROR {e}")
        continue
    sx, sy = edge_delta(d, w, h, "x"), edge_delta(d, w, h, "y")
    lo, mean, hi, std, dark, bright = lum_stats(d, w, h)
    det = detail(d, w, h)
    name = path.split("/")[-1]
    print(f"{name}: {w}x{h}")
    print(f"  seam_x={sx:.1f}  seam_y={sy:.1f}   (<4 pass, 4-10 warn, >10 fail)")
    print(f"  lum min={lo:.0f} mean={mean:.0f} max={hi:.0f} std={std:.1f}  "
          f"dark%={dark:.1f} bright%={bright:.1f}")
    print(f"  detail={det:.1f}")
    for label, res in verdict(max(sx, sy), mean, dark, bright, det):
        print(f"  {label}: {res}")
    print()
