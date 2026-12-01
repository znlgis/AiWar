#!/usr/bin/env python3
"""把 scripts/asset-src/ 的底图变成站点用的图（apps/site/src/assets/art/）。

为什么走 import 而不是 public/：vite 的 base 是 './'，public/ 下的资源要手写
相对路径且不会参与哈希；import 进来的图会被 Vite 改写成带哈希的相对 URL，
Toy 的 /toy/<slug>/ 子路径下也不会白屏。

本机 Pillow 没有 WebP 支持，所以统一输出 JPEG；横幅是满幅画面，不需要透明。
体积预算：标题背景一张 + 十张战役横幅，控制在 1200 KB 以内。
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / "asset-src"
OUT = ROOT / "apps" / "site" / "src" / "assets" / "art"

# 战役 id 必须与 packages/content/src/packs.ts 的 pack.id 一致
CAMPAIGNS = {
    "guiling-353bc": "campaign-guiling.jpg",
    "chibi-208": "campaign-chibi.jpg",
    "feishui-383": "campaign-feishui.jpg",
    "siduchishui-1935": "campaign-sidu.jpg",
    "huaihai-1948": "campaign-huaihai.jpg",
    "changping-260bc": "campaign-changping.jpg",
    "ningyuan-1626": "campaign-ningyuan.jpg",
    "tashan-1948": "campaign-tashan.jpg",
    "menglianggu-1947": "campaign-menglianggu.jpg",
    "suiyang-757": "campaign-suiyang.jpg",
}


def cover(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    """等比缩放 + 居中裁切（同 CSS object-fit: cover）。"""
    tw, th = size
    sw, sh = img.size
    scale = max(tw / sw, th / sh)
    nw, nh = max(tw, round(sw * scale)), max(th, round(sh * scale))
    out = img.resize((nw, nh), Image.LANCZOS)
    left, top = (nw - tw) // 2, (nh - th) // 2
    return out.crop((left, top, left + tw, top + th))


def build_campaigns() -> list[Path]:
    made: list[Path] = []
    for pack_id, src_name in CAMPAIGNS.items():
        src = SRC / src_name
        if not src.is_file():
            print(f"skip (missing): {src_name}")
            continue
        img = cover(Image.open(src).convert("RGB"), (960, 540))
        dst = OUT / f"{pack_id}.jpg"
        img.save(dst, "JPEG", quality=82, optimize=True, progressive=True)
        made.append(dst)
        print(f"  {dst.name:24s} 960x540  {dst.stat().st_size // 1024:3d} KB")
    return made


def build_title() -> Path | None:
    src = SRC / "title-base.jpg"
    if not src.is_file():
        print("skip (missing): title-base.jpg")
        return None
    # 标题页是竖长的滚动页面，背景图只露顶部一条，所以做宽幅、低对比
    img = cover(Image.open(src).convert("RGB"), (1400, 760))
    dst = OUT / "title-hero.jpg"
    img.save(dst, "JPEG", quality=78, optimize=True, progressive=True)
    print(f"  {dst.name:24s} 1400x760  {dst.stat().st_size // 1024:3d} KB")
    return dst


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    print("站点配图 -> apps/site/src/assets/art/")
    made = build_campaigns()
    t = build_title()
    total = sum(p.stat().st_size for p in made + ([t] if t else [])) // 1024
    print(f"合计 {total} KB（预算 1200 KB）")
    return 0 if total <= 1200 else 1


if __name__ == "__main__":
    raise SystemExit(main())
