#!/usr/bin/env python3
"""一次性：把 qwen-images/ 里的原始生成图压成 scripts/asset-src/ 的可用底图。

原始图是生成时的 PNG（1.5-3 MB/张），直接入库会让仓库膨胀到 17 MB；
这里统一转成 JPEG q=90 并记录尺寸，之后 make_assets.py / build_site_art.py 都只读这里。

注意：本机 Pillow 未编译 WebP 支持（features.check('webp') == False），
所以底图用 JPEG；这些底图都是满幅纸色画面、不需要透明通道，JPEG 足够。

用法：python scripts/asset-src/_prepare.py
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
SRC = ROOT / "qwen-images"
OUT = Path(__file__).resolve().parent

# 生成图 → 底图名。挑过的才有资格进来，取舍理由见 README.md
PICKS = {
    "poster-bg.png": "poster-base.jpg",
    "icon-bg.png": "icon-base.jpg",
    "title-hero.png": "title-base.jpg",
    "camp-guiling.png": "campaign-guiling.jpg",
    "camp-chibi-v2.png": "campaign-chibi.jpg",
    "camp-feishui-v2.png": "campaign-feishui.jpg",
    "camp-sidu_01.png": "campaign-sidu.jpg",
    "camp-huaihai.png": "campaign-huaihai.jpg",
}

OUT.mkdir(parents=True, exist_ok=True)
total = 0
for src_name, dst_name in PICKS.items():
    src = SRC / src_name
    if not src.is_file():
        print("skip (missing):", src_name)
        continue
    img = Image.open(src).convert("RGB")
    dst = OUT / dst_name
    img.save(dst, "JPEG", quality=90, optimize=True, progressive=True)
    kb = dst.stat().st_size // 1024
    total += kb
    print(f"{dst_name:26s} {img.width}x{img.height}  {kb:4d} KB")
print(f"{'total':26s} {'':13s} {total:4d} KB")
