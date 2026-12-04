#!/usr/bin/env python3
"""Super cut-ins: approved Flow takes (green screen, 16:9) -> public/assets/characters/<id>/cutin.png.

Picks live in tools/gen-assets/cutins.json as {"vega": {"src": "raw/vega/cutin_v1.jpg", "despill": "all"}, ...}.
"despill": "all" is for fighters with no green in their outfit: green-heavy pixels anywhere (Flow's pale green
glow rims) fade out and lose their green. Without it only the edges are cleaned, so Roxy's lime, Saki's mint
and Diesel's neon green survive.
Keys out the border-connected green (process.py key), trims to the figure plus effect,
scales to 720 px tall and saves an optimized PNG. The HUD band and the victory screen show it.
    python3 tools/gen-assets/build_cutins.py
"""
import json, subprocess, sys, tempfile
from pathlib import Path
import cv2, numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'public/assets/characters'
H = 720
picks = json.loads((HERE / 'cutins.json').read_text())
for cid, pick in picks.items():
    rel = pick['src']
    src = HERE / rel
    with tempfile.TemporaryDirectory() as t:
        keyed = Path(t) / 'k.png'
        subprocess.run([sys.executable, str(HERE / 'process.py'), 'key', str(src), str(keyed)], check=True, capture_output=True)
        im = Image.open(keyed).convert('RGBA')
    # Despill: glows and soft edges were blended over the green screen, so near transparency (and in the
    # translucent effect itself) green may not exceed the larger of red and blue. Opaque costume greens stay.
    a = np.asarray(im).astype(np.float32)
    al = a[..., 3]
    near = cv2.dilate((al < 250).astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool) & (al > 0)
    # A purple edge anti-aliased into the screen reads teal once green is capped, so edge pixels also fade
    # by how far green rises above the red-blue average.
    d = np.clip(a[..., 1] - (a[..., 0] + a[..., 2]) / 2, 0, 255)
    a[..., 3] = np.where(near, al * np.clip(1 - d / 110, 0, 1), al)
    cap = np.maximum(a[..., 0], a[..., 2])
    if pick.get('despill') == 'all':
        g = np.clip(a[..., 1] - cap, 0, 255)
        a[..., 3] = a[..., 3] * np.clip(1 - g / 110, 0, 1)
        near = a[..., 3] > 0
    a[..., 1] = np.where(near, np.minimum(a[..., 1], cap), a[..., 1])
    im = Image.fromarray(a.astype(np.uint8))
    box = im.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        sys.exit(f'{cid}: nothing left after keying {rel}')
    im = im.crop(box)
    if im.height > H:
        im = im.resize((round(im.width * H / im.height), H), Image.LANCZOS)
    dst = OUT / cid / 'cutin.png'
    im.save(dst, optimize=True)
    print(f'{dst.relative_to(OUT.parents[1])}  {im.width}x{im.height}  {dst.stat().st_size // 1024} KB')
