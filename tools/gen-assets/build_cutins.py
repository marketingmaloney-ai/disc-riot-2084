#!/usr/bin/env python3
"""Super cut-ins: approved Flow takes (green screen, 16:9) -> public/assets/characters/<id>/cutin.png.

Picks live in tools/gen-assets/cutins.json as {"vega": "raw/vega/cutin_v1.jpg", ...}.
Keys out the border-connected green (process.py key), trims to the figure plus effect,
scales to 720 px tall and saves an optimized PNG. The HUD band and the victory screen show it.
    python3 tools/gen-assets/build_cutins.py
"""
import json, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'public/assets/characters'
H = 720
picks = json.loads((HERE / 'cutins.json').read_text())
for cid, rel in picks.items():
    src = HERE / rel
    with tempfile.TemporaryDirectory() as t:
        keyed = Path(t) / 'k.png'
        subprocess.run([sys.executable, str(HERE / 'process.py'), 'key', str(src), str(keyed)], check=True, capture_output=True)
        im = Image.open(keyed).convert('RGBA')
    box = im.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        sys.exit(f'{cid}: nothing left after keying {rel}')
    im = im.crop(box)
    if im.height > H:
        im = im.resize((round(im.width * H / im.height), H), Image.LANCZOS)
    dst = OUT / cid / 'cutin.png'
    im.save(dst, optimize=True)
    print(f'{dst.relative_to(OUT.parents[1])}  {im.width}x{im.height}  {dst.stat().st_size // 1024} KB')
