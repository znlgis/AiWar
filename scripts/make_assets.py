#!/usr/bin/env python3
"""生成 Toy 发布物料：封面 4:3 与图标（风格 B：纸底 + 深墨 + 朱砂）。

底图来自 scripts/asset-src/（生成后人工挑选、压成 JPEG 入库），文字与印章
仍由 Pillow 绘制 —— 中文排版必须零错字，这部分不交给模型。

底图缺失时自动退回纯矢量绘制（旧行为），脚本不会因为少一张图就直接崩。

用法：
  python scripts/make_assets.py                # 写入 release/
  python scripts/make_assets.py --preview .preview   # 写到别处，便于对比迭代
  python scripts/make_assets.py --scale 2      # 2 倍超采样后缩回，抗锯齿更好
"""
from pathlib import Path
import argparse
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSET_SRC = ROOT / "scripts" / "asset-src"
DEFAULT_OUT = ROOT / "release"

# ---------- 风格 B 色板：纸白略暖、墨色加深、朱砂提纯 ----------
PAPER = (245, 244, 239)
PAPER_WARM = (250, 249, 245)
INK = (24, 26, 28)
INK2 = (62, 67, 72)
INK3 = (118, 124, 130)
LINE = (198, 195, 184)
SEAL = (176, 54, 42)
QI = (42, 104, 133)
WEI = (140, 56, 52)
ZHAO = (118, 100, 52)
WEI_STATE = (134, 100, 68)

# 字体优先级：先宋体（标题有金石气），再黑体（数字与说明）
FONT_CANDIDATES = {
    "serif": [
        "C:/Windows/Fonts/simsun.ttc", "C:/Windows/Fonts/songti.ttc",
        "C:/Windows/Fonts/NotoSerifSC-VF.ttf",
        "/System/Library/Fonts/Songti.ttc",
        "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
        "/usr/share/fonts/truetype/arphic/uming.ttc",
    ],
    "sans": [
        "C:/Windows/Fonts/msyhbd.ttc", "C:/Windows/Fonts/msyh.ttc",
        "C:/Windows/Fonts/NotoSansSC-VF.ttf",
        "/System/Library/Fonts/PingFang.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
    ],
}


def _resolve(kind: str) -> str | None:
    for path in FONT_CANDIDATES[kind]:
        if Path(path).is_file():
            return path
    return None


SERIF_PATH = _resolve("serif")
SANS_PATH = _resolve("sans")


def font(kind: str, size: int):
    path = SERIF_PATH if kind == "serif" else SANS_PATH
    if path:
        return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def serif(size: int):
    return font("serif", size)


def sans(size: int):
    return font("sans", size)


# ---------- 底图装载 ----------

def load_base(name: str, size: tuple[int, int] | None = None) -> Image.Image | None:
    """读 scripts/asset-src/<name>，可选按 cover 规则缩放到 size。"""
    path = ASSET_SRC / name
    if not path.is_file():
        return None
    img = Image.open(path).convert("RGB")
    if size:
        img = cover(img, size)
    return img


def cover(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    """等比缩放并居中裁切到目标尺寸（同 CSS object-fit: cover）。"""
    tw, th = size
    sw, sh = img.size
    scale = max(tw / sw, th / sh)
    nw, nh = max(tw, round(sw * scale)), max(th, round(sh * scale))
    out = img.resize((nw, nh), Image.LANCZOS)
    left, top = (nw - tw) // 2, (nh - th) // 2
    return out.crop((left, top, left + tw, top + th))


def fade_from_left(art: Image.Image, ramp: int) -> Image.Image:
    """返回一张左侧逐渐透明到纸色的图（alpha 渐变），用于把底图并进纸底。"""
    mask = Image.new("L", art.size, 255)
    d = ImageDraw.Draw(mask)
    for x in range(min(ramp, art.width)):
        # 平方缓入：前段几乎全透明，靠右才迅速实心，避免出现可见的斜带
        v = int(255 * (x / ramp) ** 1.6)
        d.line([(x, 0), (x, art.height)], fill=v)
    rgba = art.convert("RGBA")
    rgba.putalpha(mask)
    return rgba


def paper_scrim(size: tuple[int, int], solid_to: int, ramp_to: int,
                band_from: int | None = None, band_ramp: int = 0) -> Image.Image:
    """纸色遮罩：左侧实心向右渐隐，可叠加底部纸带，给文字腾出干净区域。

    左侧竖带管标题与清单，底部横带管页脚元信息 —— 底图的下半部分有大量
    道路与城郭线条，不压一层的话 21px 的页脚字会跟线条糊在一起。
    """
    w, h = size
    col = Image.new("L", (w, 1), 0)
    px = col.load()
    span = max(1, ramp_to - solid_to)
    for x in range(w):
        if x <= solid_to:
            px[x, 0] = 255
        elif x < ramp_to:
            v = 1 - (x - solid_to) / span
            px[x, 0] = int(255 * (v**1.5))
        else:
            px[x, 0] = 0
    alpha = col.resize((w, h), Image.BILINEAR)

    if band_from is not None and band_from < h:
        row = Image.new("L", (1, h), 0)
        ry = row.load()
        ramp = max(1, band_ramp)
        for y in range(h):
            if y >= band_from:
                ry[0, y] = 255
            elif y >= band_from - ramp:
                v = (y - (band_from - ramp)) / ramp
                ry[0, y] = int(255 * (v**1.4))
            else:
                ry[0, y] = 0
        band = row.resize((w, h), Image.BILINEAR)
        # 两条遮罩取最大值，别让重叠区叠成两次 255
        alpha = Image.composite(alpha, band, alpha) if False else Image.frombytes(
            "L", (w, h), bytes(max(a, b) for a, b in zip(alpha.tobytes(), band.tobytes())))

    scrim = Image.new("RGBA", (w, h), PAPER + (0,))
    scrim.putalpha(alpha)
    return scrim


def tracked(draw: ImageDraw.ImageDraw, xy, text: str, fnt, fill, tracking: float = 0, anchor: str = "la"):
    """逐字绘制以模拟 letter-spacing（Pillow 没有原生 tracking）。"""
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill, anchor=anchor)
        x += draw.textlength(ch, font=fnt) + tracking
    return x


def tracked_width(draw: ImageDraw.ImageDraw, text: str, fnt, tracking: float = 0) -> float:
    return sum(draw.textlength(ch, font=fnt) for ch in text) + tracking * max(0, len(text) - 1)


# ---------- 封面 ----------

CAMPAIGNS = [
    ("围魏救赵", "战国 · 前 354"),
    ("长平之战", "战国 · 前 260"),
    ("赤壁之战", "三国 · 208"),
    ("淝水之战", "东晋 · 383"),
    ("睢阳之战", "唐 · 757"),
    ("宁远之战", "明 · 1626"),
    ("四渡赤水", "1935"),
    ("孟良崮战役", "1947"),
    ("塔山阻击战", "1948"),
    ("淮海战役", "1948"),
]

# 旧矢量兜底用的城邑（底图缺失时才会走到）
POSTER_CITIES = {
    "邯郸": (252, 118, ZHAO),
    "大梁": (390, 320, WEI),
    "临淄": (700, 130, QI),
    "桂陵": (420, 238, WEI),
    "平陵": (520, 238, WEI),
    "濮阳": (448, 176, WEI_STATE),
    "襄陵": (470, 330, WEI_STATE),
}
POSTER_ROADS = [
    ("临淄", "邯郸"), ("临淄", "大梁"), ("邯郸", "大梁"),
    ("邯郸", "濮阳"), ("濮阳", "大梁"), ("大梁", "平陵"), ("大梁", "襄陵"),
]


def draw_fallback_map(img: Image.Image, scale: int) -> None:
    """底图缺失时的矢量兜底：原来的点线示意，保留可用性。"""
    d = ImageDraw.Draw(img)
    ox, oy, k = 700 * scale, 300 * scale, 0.62 * scale
    for a, b in POSTER_ROADS:
        ax, ay, _ = POSTER_CITIES[a]
        bx, by, _ = POSTER_CITIES[b]
        d.line((ox + ax * k, oy + ay * k, ox + bx * k, oy + by * k), fill=LINE, width=max(1, 2 * scale))
    for name, (x, y, color) in POSTER_CITIES.items():
        cx, cy = ox + x * k, oy + y * k
        r = 8 * scale
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color, outline=PAPER_WARM, width=3 * scale)
        d.text((cx, cy + 12 * scale), name, font=sans(18 * scale), fill=INK2, anchor="ma")


def make_poster(out_dir: Path, scale: int = 1) -> Path:
    W, H = 1200 * scale, 900 * scale
    img = Image.new("RGB", (W, H), PAPER)

    base = load_base("poster-base.jpg", (W, H))
    if base is not None:
        img.paste(base, (0, 0))
        # 左半压纸色：文字区必须接近纯纸，否则 24px 的小字在墨色上读不清
        scrim = paper_scrim((W, H), solid_to=int(430 * scale), ramp_to=int(760 * scale),
                            band_from=int(762 * scale), band_ramp=int(96 * scale))
        img = Image.alpha_composite(img.convert("RGBA"), scrim).convert("RGB")
    else:
        draw_fallback_map(img, scale)

    d = ImageDraw.Draw(img)
    pad = 88 * scale

    # 顶部小标。这里不能写「AI 战争模拟器」——底部页脚已经有一句，
    # 同一张封面出现两次同样的字，读起来像没排版。
    tracked(d, (pad, 78 * scale), "B 站 Toy 互动作品", sans(17 * scale), SEAL, tracking=7 * scale, anchor="la")

    # 主标题：十战之后标题从「五战」改成「AI 战争模拟器」。七个字用 104px 排成一行刚好，
    # 152px 会冲出左栏；副标题与正文整体上移一行，给下面两列十战清单腾出空间。
    d.text((pad - 6 * scale, 92 * scale), "AI 战争模拟器", font=serif(104 * scale), fill=INK)

    # 副标题
    tracked(d, (pad + 2 * scale, 224 * scale), "历史战争推演 · 关键节点决策",
            sans(29 * scale), INK2, tracking=4 * scale, anchor="la")

    # 朱砂竖标 + 三句话
    bar_top, bar_bot = 282 * scale, 402 * scale
    d.rectangle((pad + 8 * scale, bar_top, pad + 14 * scale, bar_bot), fill=SEAL)
    lines = ["只凭前线战报与势力范围", "在关键节点做出决策", "推演走向不必与史书相同"]
    for i, line in enumerate(lines):
        tracked(d, (pad + 36 * scale, (284 + i * 45) * scale), line,
                sans(24 * scale), INK2, tracking=1.5 * scale, anchor="la")

    # 十战清单：单列排不下十行（会顶到底部标线），改两列、每列五行。
    # 左列从 486 起、右列从 800 起，行距 44，列宽 300（标题 + 年代）。
    for idx, (title, when) in enumerate(CAMPAIGNS):
        col = 0 if idx < 5 else 1
        row = idx if idx < 5 else idx - 5
        x = pad + col * 314 * scale
        y = (486 + row * 44) * scale
        tracked(d, (x, y), title, sans(23 * scale), INK, tracking=1.5 * scale, anchor="la")
        d.text((x + 178 * scale, y + 4 * scale), when, font=sans(17 * scale), fill=INK3)

    # 底部标线 + 元信息
    rule_y = 806 * scale
    d.line((pad, rule_y, W - pad, rule_y), fill=LINE, width=max(1, 2 * scale))
    tracked(d, (pad, rule_y + 14 * scale), "AI 战争模拟器", sans(21 * scale), INK2,
            tracking=2 * scale, anchor="la")
    tag = "单局约 5–8 分钟"
    tw = tracked_width(d, tag, sans(21 * scale), tracking=2 * scale)
    tracked(d, (W - pad - tw, rule_y + 14 * scale), tag, sans(21 * scale), INK2,
            tracking=2 * scale, anchor="la")

    # 朱砂印章：垫一张不透明的纸色票签，而不是模糊光晕 ——
    # 高斯晕在深青色山体上会变成一团灰雾，看着像脏点；
    # 硬边票签才是「贴在封面上的印」，在缩略图里也更像一枚红章。
    chip = 96 * scale
    # 锚左上角而不是右下角：写 cy1 = 84 时票签会顶出画布被裁掉半个印
    cx0, cy0 = W - 76 * scale - chip, 78 * scale
    cx1, cy1 = cx0 + chip, cy0 + chip
    rounded = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(rounded).rounded_rectangle(
        (cx0, cy0, cx1, cy1), radius=7 * scale, fill=PAPER_WARM + (255,))
    img = Image.alpha_composite(img.convert("RGBA"), rounded).convert("RGB")
    d = ImageDraw.Draw(img)
    inset = 9 * scale
    d.rounded_rectangle((cx0 + inset, cy0 + inset, cx1 - inset, cy1 - inset),
                        radius=3 * scale, outline=SEAL, width=4 * scale)
    d.text(((cx0 + cx1) // 2, (cy0 + cy1) // 2 + 3 * scale), "战",
           font=serif(52 * scale), fill=SEAL, anchor="mm")

    if scale != 1:
        img = img.resize((1200, 900), Image.LANCZOS)

    out_dir.mkdir(parents=True, exist_ok=True)
    # 封面存 JPEG：1200×900 的水彩底图上 PNG 是 860 KB，JPEG q=92 只要 150 KB 左右，
    # 而这就一张静态图、没有透明通道，PNG 那点无损优势看不出来。
    # 平台三种格式（.png/.jpg/.jpeg）都收，见 toy_doctor 的 poster 校验。
    path = out_dir / "poster.jpg"
    img.save(path, "JPEG", quality=92, optimize=True, progressive=True)
    return path


# ---------- 图标 ----------

def make_icon(out_dir: Path, scale: int = 4) -> Path:
    """512×512 图标。缩到 32px 还要认得出，所以只留一个粗笔画主体。"""
    S = 512 * scale
    img = Image.new("RGB", (S, S), PAPER)

    base = load_base("icon-base.jpg")
    if base is not None:
        # 原图 1200×900，主体（山 + 河 + 城点）大致居中偏左；
        # 取 900×900 方形窗口再放大，让毛笔笔画在 32px 下仍然成块。
        side = min(base.size)
        left = (base.width - side) // 2
        crop = base.crop((left, 0, left + side, side))
        img.paste(cover(crop, (S, S)), (0, 0))
        # 边缘压一圈纸色，避免图形顶到边
        vignette = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        vd = ImageDraw.Draw(vignette)
        ring = int(S * 0.055)
        vd.rectangle((0, 0, S, S), outline=PAPER + (255,), width=ring)
        img = Image.alpha_composite(img.convert("RGBA"), vignette).convert("RGB")
    else:
        # 兜底：原来的三点 + 朱砂印
        d = ImageDraw.Draw(img)
        d.rounded_rectangle((64 * scale // 4, 64 * scale // 4, S - 64 * scale // 4, S - 64 * scale // 4),
                            radius=28 * scale // 4, outline=LINE, width=3 * scale // 4)
        d.line([(160 * scale // 4, 352 * scale // 4), (256 * scale // 4, 168 * scale // 4)],
               fill=LINE, width=7 * scale // 4)

    d = ImageDraw.Draw(img)
    # 细边框：让图标在深色列表里也有清晰的方形轮廓
    inset = int(S * 0.045)
    d.rounded_rectangle((inset, inset, S - inset, S - inset), radius=int(S * 0.055),
                        outline=LINE, width=max(1, int(S * 0.006)))

    # 印章压在右下角的纸白处：图标底图那里本来就是空的，不需要垫底，
    # 之前那层模糊垫底反而糊出一块灰斑。
    box = int(S * 0.132)
    pad = int(S * 0.736)
    d.rectangle((pad, pad, pad + box, pad + box), outline=SEAL, width=max(2, int(S * 0.0085)))
    d.text((pad + box / 2, pad + box / 2 + S * 0.003), "战",
           font=serif(int(box * 0.78)), fill=SEAL, anchor="mm")

    if scale != 1:
        img = img.resize((512, 512), Image.LANCZOS)

    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / "icon.png"
    img.save(path, "PNG", optimize=True)
    return path


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", help="输出目录（默认 release/）")
    ap.add_argument("--scale", type=int, default=2, help="超采样倍数，默认 2")
    args = ap.parse_args()

    out = Path(args.preview).resolve() if args.preview else DEFAULT_OUT
    if SERIF_PATH is None and SANS_PATH is None:
        print("警告：没有找到系统中文字体，将用内置位图字体（中文可能显示为方块）", file=sys.stderr)

    p = make_poster(out, scale=max(1, args.scale))
    i = make_icon(out, scale=4 if args.scale >= 2 else 1)
    from PIL import Image as _I
    for f in (p, i):
        w, h = _I.open(f).size
        print(f"{f.relative_to(ROOT) if f.is_relative_to(ROOT) else f}  {w}x{h}  {f.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
