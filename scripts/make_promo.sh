#!/usr/bin/env bash
# 把 .preview/promo/frame-*.png 合成 15 秒宣传片（含慢推与交叉淡入）。
#
# 不用 AI 视频模型：这类「地图 + 版式文字」的片子用 Ken Burns 位移 + 交叉淡化
# 就够，且每一帧的文字都由 Pillow 精确排版，不会出现模型编出来的错字。
#
# 用法：bash scripts/make_promo.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

FRAMES_DIR=".preview/promo"
OUT="release/promo-15s.mp4"
FPS=30
# 12 帧 × (1.75 - 0.5) 有效时长 → 15.0 秒；每帧仍有 1.25 秒读字时间
HOLD=1.75
XFADE=0.5

if ! ls "$FRAMES_DIR"/frame-*.png >/dev/null 2>&1; then
  echo "找不到分镜：先跑 python scripts/make_promo.py" >&2
  exit 1
fi
mkdir -p release

INPUTS=()
FILTERS=""
i=0
for f in "$FRAMES_DIR"/frame-*.png; do
  INPUTS+=(-loop 1 -t "$HOLD" -i "$f")
  # 奇偶帧用不同运镜：一直同一方向慢推会显得呆板
  if [ $((i % 2)) -eq 0 ]; then
    ZOOM="zoompan=z='min(zoom+0.0007,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=$FPS"
  else
    ZOOM="zoompan=z='min(zoom+0.0005,1.07)':x='iw/2-(iw/zoom/2)+(on/$FPS)*8':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=$FPS"
  fi
  FILTERS+="[$i:v]$ZOOM,format=yuv420p[v$i];"
  i=$((i + 1))
done

prev="v0"
for ((n = 1; n < i; n++)); do
  offset=$(awk "BEGIN{printf \"%.3f\", $n * ($HOLD - $XFADE)}")
  FILTERS+="[$prev][v$n]xfade=transition=fade:duration=$XFADE:offset=$offset[x$n];"
  prev="x$n"
done

OUT_AT=$(awk "BEGIN{printf \"%.3f\", $i * ($HOLD - $XFADE) - 0.6}")
FILTERS+="[$prev]fade=t=out:st=$OUT_AT:d=0.6[out]"

ffmpeg -y -hide_banner -loglevel error \
  "${INPUTS[@]}" \
  -filter_complex "${FILTERS%;}" \
  -map "[out]" -r $FPS -c:v libx264 -preset medium -crf 20 \
  -pix_fmt yuv420p -movflags +faststart \
  "$OUT"

echo "视频 -> $OUT ($(du -h "$OUT" | cut -f1))"
