#!/usr/bin/env python3
"""生成 README 头图与宣传视频的分镜帧（都不是发布包内容）。

- release/aiwar-guiling-cover.jpg：README 与 B 站动态用的 1200×630 头图
- .preview/promo/frame-NN.png：15 秒宣传片的分镜，交给 scripts/make_promo.sh 用 ffmpeg 合成

封面文字同样由 Pillow 画：模型生成中文字形不可靠，排版必须可复现。

用法：python scripts/make_promo.py
"""
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_assets import (  # noqa: E402  复用色板与字体解析，避免两份排版代码漂移
    INK, INK2, INK3, LINE, PAPER, PAPER_WARM, SEAL, SERIF_PATH, SANS_PATH,
    cover, serif, sans, tracked, tracked_width,
)

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "scripts" / "asset-src"
OUT_REL = ROOT / "release"
OUT_FRAME = ROOT / ".preview" / "promo"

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


def wash(size, strength=0.82):
    """纸色蒙版：把底图压到接近纸色，只留下纹理与极淡笔触。"""
    w, h = size
    layer = Image.new("RGBA", size, PAPER + (int(255 * strength),))
    return layer


def make_cover(scale: int = 2) -> Path:
    W, H = 1200 * scale, 630 * scale
    base = Image.open(SRC / "title-base.jpg").convert("RGB")
    img = cover(base, (W, H))
    img = Image.alpha_composite(img.convert("RGBA"), wash((W, H), 0.86)).convert("RGB")

    d = ImageDraw.Draw(img)
    pad = 76 * scale
    mid_x = int(W * 0.56)

    # 左栏：标题区。两栏布局是必须的 —— 第一版把十战清单也摆在左栏，
    # 标题字和清单第一行直接叠在一起，整张图就废了。
    tracked(d, (pad, 86 * scale), "B 站 Toy 互动作品", sans(15 * scale), SEAL,
            tracking=6 * scale, anchor="la")
    # 「AI 战争模拟器」七个字用 100px 会越过 mid_x 压到右栏，所以拆两行、字号 84px；
    # 两行标题占到 ≈270，副标题必须从 290 起，否则第二行「模拟器」会压住它（第一版就压了）。
    d.text((pad - 5 * scale, 100 * scale), "AI 战争", font=serif(84 * scale), fill=INK)
    d.text((pad - 5 * scale, 180 * scale), "模拟器", font=serif(84 * scale), fill=INK)
    tracked(d, (pad + 2 * scale, 300 * scale), "历史战争推演 · 关键节点决策",
            sans(21 * scale), INK2, tracking=3 * scale, anchor="la")
    tracked(d, (pad + 2 * scale, 344 * scale), "只凭前线战报与势力范围，在关键节点做出决策",
            sans(16 * scale), INK3, tracking=0.6 * scale, anchor="la")

    # 右栏：十战清单。单列十行会把印章与底栏挤出画面，改两列五行、行距 34。
    # 左列 x = mid_x，右列 x 由调用处 mid_x 推算出的间距；标题 18px，年代 13px。
    for idx, (title, when) in enumerate(CAMPAIGNS):
        col = 0 if idx < 5 else 1
        row = idx if idx < 5 else idx - 5
        x = mid_x + col * 232 * scale
        y = (92 + row * 34) * scale
        tracked(d, (x, y), title, sans(18 * scale), INK, tracking=1 * scale, anchor="la")
        tw = tracked_width(d, title, sans(18 * scale), 1 * scale)
        d.text((x + tw + 10 * scale, y + 3 * scale), when, font=sans(13 * scale), fill=INK3)

    # 底栏
    d.line((pad, H - 78 * scale, W - pad, H - 78 * scale), fill=LINE, width=max(1, 2 * scale))
    tracked(d, (pad, H - 62 * scale), "aiwar-guiling", sans(14 * scale), INK3,
            tracking=1 * scale, anchor="la")
    tag = "单局约 5–8 分钟"
    tw = tracked_width(d, tag, sans(14 * scale), tracking=1 * scale)
    tracked(d, (W - pad - tw, H - 62 * scale), tag, sans(14 * scale), INK3,
            tracking=1 * scale, anchor="la")

    # 印章：垫不透明票签，位置对齐右栏清单末尾，不压左栏标题
    box = 68 * scale
    cx0, cy0 = mid_x, 92 * scale + 5 * 34 * scale + 10 * scale
    chip = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(chip).rounded_rectangle((cx0, cy0, cx0 + box, cy0 + box),
                                           radius=5 * scale, fill=PAPER_WARM + (255,))
    img = Image.alpha_composite(img.convert("RGBA"), chip).convert("RGB")
    d = ImageDraw.Draw(img)
    inset = 6 * scale
    d.rounded_rectangle((cx0 + inset, cy0 + inset, cx0 + box - inset, cy0 + box - inset),
                        radius=2 * scale, outline=SEAL, width=3 * scale)
    d.text((cx0 + box / 2, cy0 + box / 2 + 2 * scale), "战", font=serif(36 * scale),
           fill=SEAL, anchor="mm")

    if scale != 1:
        img = img.resize((1200, 630), Image.LANCZOS)
    OUT_REL.mkdir(parents=True, exist_ok=True)
    path = OUT_REL / "aiwar-guiling-cover.jpg"
    img.save(path, "JPEG", quality=90, optimize=True, progressive=True)
    return path


# 15 秒分镜：一开场一收尾 + 十场战役各一帧（12 帧 × 1.25 秒有效时长）。
# 每帧都是一个「标题 + 底图 + 说明」，交给 ffmpeg 做慢推与交叉淡入。
FRAMES = [
    ("title-base.jpg", "AI 战争模拟器", "历史战争推演 · 关键节点决策",
     ["只凭前线战报与势力范围", "在关键节点做出决策", "结局不必与史书相同"]),
    ("campaign-guiling.jpg", "围魏救赵", "战国 · 前 354",
     ["魏军围邯郸", "齐军该救赵，还是疾走大梁"]),
    ("campaign-changping.jpg", "长平之战", "战国 · 前 260",
     ["上党降赵，秦军东出", "守丹河，还是赌一场决战"]),
    ("campaign-chibi.jpg", "赤壁之战", "三国 · 208",
     ["五万联军对二十余万南征大军", "在长江与乌林之间赌一场火攻"]),
    ("campaign-feishui.jpg", "淝水之战", "东晋 · 383",
     ["八万北府兵对号称百万", "胜负在淝水一退之间"]),
    ("campaign-suiyang.jpg", "睢阳之战", "唐 · 757",
     ["数千守军对十余万叛军", "城可以失，江淮不能失"]),
    ("campaign-ningyuan.jpg", "宁远之战", "明 · 1626",
     ["孤城当锋，红夷炮上城", "守到后金退兵"]),
    ("campaign-sidu.jpg", "四渡赤水", "1935",
     ["四万对四十万", "用四次渡河撕开合围"]),
    ("campaign-menglianggu.jpg", "孟良崮战役", "1947",
     ["重兵密集推进里的一处突出", "围上去，还要挡住援军"]),
    ("campaign-tashan.jpg", "塔山阻击战", "1948",
     ["无险可守的二十里防线", "守住，锦州才打得下来"]),
    ("campaign-huaihai.jpg", "淮海战役", "1948",
     ["六十万对八十万", "三个阶段吃掉三个重兵集团"]),
    ("title-base.jpg", "单局约 5–8 分钟", "B 站 Toy 互动作品",
     ["拖动地图 · 定策 · 看战报", "每一局结局都不必相同"]),
]


def make_frames(scale: int = 2) -> list[Path]:
    W, H = 1920 * scale, 1080 * scale
    made: list[Path] = []
    OUT_FRAME.mkdir(parents=True, exist_ok=True)
    for i, (src, title, sub, lines) in enumerate(FRAMES):
        base = Image.open(SRC / src).convert("RGB")
        img = cover(base, (W, H))
        # 视频帧比封面更「轻」：0.74 的纸色蒙版把画面洗成一片灰白，
        # 缩到手机上几乎看不到图，这里压到 0.42 保住笔触对比。
        img = Image.alpha_composite(img.convert("RGBA"), wash((W, H), 0.42)).convert("RGB")
        # 左侧再压一层竖向渐变，保证标题区干净
        ramp = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        rd = ImageDraw.Draw(ramp)
        for x in range(int(W * 0.58)):
            a = int(190 * (1 - x / (W * 0.58)) ** 1.5)
            rd.line([(x, 0), (x, H)], fill=PAPER + (a,))
        img = Image.alpha_composite(img.convert("RGBA"), ramp).convert("RGB")

        d = ImageDraw.Draw(img)
        pad = 150 * scale
        mid = H // 2
        tracked(d, (pad, mid - 190 * scale), title, serif(96 * scale), INK, tracking=6 * scale, anchor="la")
        tracked(d, (pad + 4 * scale, mid - 60 * scale), sub, sans(34 * scale), SEAL,
                tracking=4 * scale, anchor="la")
        for j, line in enumerate(lines):
            tracked(d, (pad + 4 * scale, mid + 10 * scale + j * 52 * scale), line,
                    sans(30 * scale), INK2, tracking=1.2 * scale, anchor="la")
        # 页脚统一水印
        tracked(d, (pad, H - 110 * scale), "AI 战争模拟器 · aiwar-guiling", sans(24 * scale),
                INK3, tracking=2 * scale, anchor="la")

        if scale != 1:
            img = img.resize((1920, 1080), Image.LANCZOS)
        path = OUT_FRAME / f"frame-{i:02d}.png"
        img.save(path, "PNG", optimize=True)
        made.append(path)
    return made


def main() -> int:
    if SERIF_PATH is None and SANS_PATH is None:
        print("警告：没有系统中文字体，将用位图字体兜底", file=sys.stderr)
    cov = make_cover()
    frames = make_frames()
    print(f"{cov.relative_to(ROOT)}  {cov.stat().st_size // 1024} KB")
    print(f"分镜 {len(frames)} 张 -> .preview/promo/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
