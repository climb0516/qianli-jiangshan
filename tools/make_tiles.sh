#!/bin/zsh
# 用法：make_tiles.sh <原图> <输出目录> <高度1> [高度2 ...]
# 每档高度切成宽 TILE_W 的竖条瓦片，右侧多带 OVERLAP 像素，用来盖住拼缝。
set -e
SRC=$1; OUT=$2; shift 2
TILE_W=${TILE_W:-1024}; OVERLAP=${OVERLAP:-2}; Q=${Q:-84}
for H in "$@"; do
  D="$OUT/h$H"; mkdir -p "$D"
  TMP=$(mktemp -d)
  magick "$SRC" -resize "x$H" "$TMP/l.mpc"
  W=$(magick identify -format '%w' "$TMP/l.mpc")
  N=$(( (W + TILE_W - 1) / TILE_W ))
  for (( i=0; i<N; i++ )); do
    X=$(( i * TILE_W ))
    magick "$TMP/l.mpc" -crop "$((TILE_W+OVERLAP))x$H+$X+0" +repage -strip -interlace JPEG -sampling-factor 4:2:0 -quality $Q "$D/$(printf %03d $i).jpg"
  done
  echo "h$H width=$W tiles=$N"
  rm -rf "$TMP"
done
