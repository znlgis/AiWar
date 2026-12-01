#!/usr/bin/env python3
"""一次性：把 scripts/asset-src/_raw/ 的千问生成图压成 scripts/asset-src/ 底图。

生成图是 1536x1024 PNG（2.6-3 MB/张），直接入库太重；统一转 JPEG q=90。
之后 build_site_art.py 会 cover 到 960x540 供站点使用。
"""
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
RAW = HERE / "_raw"
OUT = HERE

PICKS = {
    "campaign-changping.png": "campaign-changping.jpg",
    "campaign-ningyuan.png": "campaign-ningyuan.jpg",
    "campaign-tashan.png": "campaign-tashan.jpg",
    "campaign-menglianggu.png": "campaign-menglianggu.jpg",
    "campaign-suiyang.png": "campaign-suiyang.jpg",
}

total = 0
for src_name, dst_name in PICKS.items():
    src = RAW / src_name
    if not src.is_file():
        print("skip (missing):", src_name)
        continue
    img = Image.open(src).convert("RGB")
    dst = OUT / dst_name
    img.save(dst, "JPEG", quality=90, optimize=True, progressive=True)
    kb = dst.stat().st_size // 1024
    total += kb
    print(f"{dst_name:28s} {img.width}x{img.height}  {kb:4d} KB")
print(f"{'total':28s} {'':13s} {total:4d} KB")
