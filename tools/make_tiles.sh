#!/bin/zsh
# 切瓦片 + 缩略图。用法：
#   tools/make_tiles.sh <原图> <id> [档位1 档位2 ...]
# 横幅（宽 >= 高）：档位是高度，切成宽 TILE 的竖条，目录 tiles/<id>/h<高度>/NNN.jpg，默认 1600 800
# 竖幅（宽 <  高）：档位是宽度，切成高 TILE 的横条，目录 tiles/<id>/w<宽度>/NNN.jpg，默认 3200 1600
# 每条瓦片沿移动方向多带 OVERLAP 像素，用来盖住拼缝。
# 同时生成选择页用的小缩略图 tiles/<id>/thumb.jpg（720x480），取景位置用 THUMB_AT=0~1 调（沿长边的比例，默认 0.5），
# 以及展示页小地图用的整卷缩影 tiles/<id>/mini.jpg。
# 最后打印一行清单模板，粘到 paintings.js 里补上中文信息即可。
# 依赖：macOS 自带的 sips（先缩小，省内存）和 ImageMagick 7（magick）。
set -e
SRC=$1; ID=$2; shift 2 || { echo "用法：$0 <原图> <id> [档位...]"; exit 1; }
ROOT=${0:A:h:h}
OUT="$ROOT/tiles/$ID"
TILE=${TILE:-1024}; OVERLAP=${OVERLAP:-2}; Q=${Q:-84}; THUMB_AT=${THUMB_AT:-0.5}
MAGICK=(magick -limit memory 1GiB -limit map 2GiB)

read SW SH <<< "$(sips -g pixelWidth -g pixelHeight "$SRC" | tail -2 | awk '{print $2}' | xargs)"
if (( SW >= SH )); then ORIENT=h; NATIVE=$SH; DEF=(1600 800); else ORIENT=v; NATIVE=$SW; DEF=(3200 1600); fi
LEVELS=("$@"); (( ${#LEVELS} )) || LEVELS=($DEF)
# 不放大：超过原图的档位改成原图尺寸，去重
typeset -U FIX; for L in $LEVELS; do (( L > NATIVE )) && L=$NATIVE; FIX+=($L); done; LEVELS=($FIX)
# CMYK 或带非 sRGB 色彩配置的原图先转成 sRGB（浏览器对 CMYK JPEG 的显示会偏色），无配置的按 sRGB 原样处理
SPACE=$(sips -g space "$SRC" | awk '/space:/{print $2}'); PROF=$(sips -g profile "$SRC" | sed -n 's/^ *profile: //p')
MATCH=(); if [[ $SPACE != RGB || ( $PROF != '<nil>' && $PROF != *sRGB* ) ]]; then MATCH=(--matchTo "/System/Library/ColorSync/Profiles/sRGB Profile.icc"); echo "色彩：$SPACE / $PROF → 转为 sRGB"; fi
echo "原图 ${SW}x${SH}，$( [[ $ORIENT == h ]] && echo 横幅 || echo 竖幅 )，档位 $LEVELS"

TMP=$(mktemp -d); trap 'rm -rf $TMP' EXIT
SMALLEST=
for L in $LEVELS; do
  D="$OUT/$( [[ $ORIENT == h ]] && echo h || echo w )$L"
  rm -rf "$D"; mkdir -p "$D"
  LV="$TMP/l$L.jpg"
  if [[ $ORIENT == h ]]; then sips -s format jpeg -s formatOptions 95 $MATCH --resampleHeight $L "$SRC" --out "$LV" >/dev/null
  else sips -s format jpeg -s formatOptions 95 $MATCH --resampleWidth $L "$SRC" --out "$LV" >/dev/null; fi
  read LW LH <<< "$(sips -g pixelWidth -g pixelHeight "$LV" | tail -2 | awk '{print $2}' | xargs)"
  $MAGICK "$LV" "$TMP/l.mpc"
  if [[ $ORIENT == h ]]; then LEN=$LW; else LEN=$LH; fi
  N=$(( (LEN + TILE - 1) / TILE ))
  for (( i=0; i<N; i++ )); do
    P=$(( i * TILE ))
    if [[ $ORIENT == h ]]; then G="$((TILE+OVERLAP))x$LH+$P+0"; else G="${LW}x$((TILE+OVERLAP))+0+$P"; fi
    $MAGICK "$TMP/l.mpc" -crop "$G" +repage -strip -interlace JPEG -sampling-factor 4:2:0 -quality $Q "$D/$(printf %03d $i).jpg"
  done
  rm -f "$TMP"/l.mpc "$TMP"/l.cache
  echo "  ${D:t}：${LW}x${LH}，$N 块，$(du -sh "$D" | cut -f1)"
  SMALLEST=$LV
done

# 缩略图：在最小一档上按 3:2 取景
read LW LH <<< "$(sips -g pixelWidth -g pixelHeight "$SMALLEST" | tail -2 | awk '{print $2}' | xargs)"
if [[ $ORIENT == h ]]; then
  CW=$(( LH * 3 / 2 )); CH=$LH; CX=$(printf '%.0f' $(( LW * THUMB_AT - CW / 2.0 ))); (( CX < 0 )) && CX=0; (( CX > LW - CW )) && CX=$(( LW - CW )); CY=0
else
  CW=$LW; CH=$(( LW * 2 / 3 )); CY=$(printf '%.0f' $(( LH * THUMB_AT - CH / 2.0 ))); (( CY < 0 )) && CY=0; (( CY > LH - CH )) && CY=$(( LH - CH )); CX=0
fi
$MAGICK "$SMALLEST" -crop "${CW}x${CH}+$CX+$CY" +repage -resize 720x480^ -gravity center -extent 720x480 -strip -interlace JPEG -quality 80 "$OUT/thumb.jpg"
echo "  thumb.jpg：$(du -h "$OUT/thumb.jpg" | cut -f1)"

# 小地图：整卷缩影，展示页底部（手卷，高 72）或右侧（立轴，宽 200）用来显示看到哪里、点选跳转
if [[ $ORIENT == h ]]; then MR=x72; else MR=200x; fi
$MAGICK "$SMALLEST" -resize $MR -strip -interlace JPEG -quality 78 "$OUT/mini.jpg"
echo "  mini.jpg：$(du -h "$OUT/mini.jpg" | cut -f1)"

echo
echo "把下面这一行加到 paintings.js（补上 title / artist / note / intro / source / license）；想要导览、对白和问答，再到 guides.js 里按 id 登记："
echo "  { type: 'painting', group: 'painting', id: '$ID', title: '', artist: '', note: '', intro: '', orient: '$ORIENT', w: $SW, h: $SH, levels: [${(j:, :)LEVELS}], source: '', license: '' },"
