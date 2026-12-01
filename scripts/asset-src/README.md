# scripts/asset-src/

发布物料与站点配图的**底图**。这里的 JPEG 由图像模型生成后人工挑选、压缩入库，
不是最终成品——文字、印章、版式全部由 Pillow 脚本重新绘制叠加，因为中文排版
必须零错字、可复现，不能交给模型直接生成。

## 文件用途

| 文件 | 用到它的脚本 | 产物 |
|---|---|---|
| `poster-base.jpg` | `make_assets.py` | `release/poster.jpg`（1200×900 封面） |
| `icon-base.jpg` | `make_assets.py` | `release/icon.png`（512×512 图标） |
| `title-base.jpg` | `build_site_art.py`、`make_promo.py` | 标题页抬头纸纹、宣传片首尾帧 |
| `campaign-*.jpg` | `build_site_art.py` | 十场战役的简报横幅（960×540） |

> 十战扩充时补的五张 `campaign-{changping,ningyuan,tashan,menglianggu,suiyang}.jpg` 由
> `_prep_raw.py` 从 `_raw/` 的千问原始 PNG 压成 JPEG q90（`_raw/` 已在 .gitignore 里）；之后仍走 `build_site_art.py` 裁 960×540。

## 重新生成

```bash
python scripts/asset-src/_prepare.py   # 原始大图 → 这里的底图
python scripts/make_assets.py          # → release/poster.jpg、release/icon.png
python scripts/build_site_art.py       # → apps/site/src/assets/art/*.jpg
python scripts/make_promo.py           # → release/aiwar-guiling-cover.jpg + 分镜帧
bash   scripts/make_promo.sh           # → release/promo-15s.mp4
```

原始生成图（1200×900 / 1536×1024 PNG，1.5–3 MB 一张）不入库，放在 `qwen-images/`，
该目录已在 `.gitignore` 里。

## 约束

- **画面里不能有文字**：模型生成的中文十有八九是错字，提示词一律写「没有任何文字、字母、数字、印章」。
- **不出现人物、武器、旗帜、现代国界与行政区划线**：近现代战役（四渡赤水、淮海）尤其严格，
  只画地形、河道与抽象方块阵列。
- **Pillow 在这台机器上没有 WebP 支持**（`features.check('webp') == False`），
  所以底图与站点配图都是 JPEG；需要透明通道时才另想办法。
- 挑图标准：留白足、线条干净、色调贴 `main.css` 的纸色与低饱和势力色，能当背景而不抢文字。
