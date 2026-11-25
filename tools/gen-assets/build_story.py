#!/usr/bin/env python3
"""Story panels: approved 2K Flow stills -> public/assets/story/<id>/<panel>.jpg (1920 wide, 400 KB or less).

The 2K originals are too big for the repo; they live on the Mac:
    python3 tools/gen-assets/build_story.py ~/Documents/antigravity/story-art/originals-2k
File names are <id>_<panel>.jpg, for example vega_intro.jpg, jett_reveal1.jpg (queue/batch08.md).
"""
import io, sys
from pathlib import Path
from PIL import Image

LIMIT = 400 * 1024
src, out = Path(sys.argv[1]).expanduser(), Path(__file__).resolve().parents[2] / 'public/assets/story'
for f in sorted(src.glob('*_*.jpg')):
    who, panel = f.stem.split('_')
    im = Image.open(f).convert('RGB')
    w, h = im.size
    if h * 16 > w * 9:  # trim to exact 16:9
        n = w * 9 // 16; im = im.crop((0, (h - n) // 2, w, (h - n) // 2 + n))
    else:
        n = h * 16 // 9; im = im.crop(((w - n) // 2, 0, (w - n) // 2 + n, h))
    im = im.resize((1920, 1080), Image.LANCZOS)
    for q in range(90, 49, -2):
        b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True, progressive=True)
        if b.tell() <= LIMIT: break
    else:
        sys.exit(f'{f.name}: {b.tell()} bytes even at quality {q}')
    p = out / who / f'{panel}.jpg'; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b.getvalue())
    print(f'{p.relative_to(out.parent)}  q{q}  {b.tell() // 1024} KB')
