#!/bin/zsh
# 重新打包两个第三方场景：拉取固定版本的上游源码 + 本目录的适配层 → scenes/koipond.js、scenes/nagomi.js
# 用法：tools/scenes/build.sh   需要 git、node；临时文件放系统临时目录，结束后删除。
set -e
HERE=${0:A:h}; OUT=$HERE/../../scenes; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
KP=bb87225288fbecf56be0c9c39c66fb87e29f30c4; NG=01e93a410c0a317ee0a2b81e84a71e54a6db81d0
get() { git init -q "$T/$1"; git -C "$T/$1" fetch -q --depth 1 "https://github.com/$2" "$3"; git -C "$T/$1" checkout -q FETCH_HEAD; }
get koipond Himanshu-Sangshetti/koipond $KP & get nagomi msk1039/nagomi $NG & wait
# koipond 用低功耗显卡、不保留绘制缓冲、多重采样 4 倍降到 2 倍，荷叶贴图 1024 降到 512
sed -i '' 's/powerPreference: "high-performance", preserveDrawingBuffer: true/powerPreference: "low-power"/' "$T/koipond/src/stage.ts"
sed -i '' 's/samples: 4/samples: 2/' "$T/koipond/src/fish3d.ts" "$T/koipond/src/props3d.ts"
sed -i '' 's/const S = 1024, c = document/const S = 512, c = document/' "$T/koipond/src/props3d.ts"
for d in "koipond three@0.170.0" "nagomi three@0.186.0"; do set -- ${=d}; rm -f "$T/$1/package.json" "$T/$1/pnpm-workspace.yaml" "$T/$1/package-lock.json"; (cd "$T/$1" && npm init -y >/dev/null && npm i --silent --ignore-scripts --no-audit --no-fund "$2" esbuild@0.25) & done; wait
cp "$HERE"/*.ts "$T/koipond/"; cp "$HERE"/*.ts "$T/nagomi/"
(cd "$T/koipond" && npx esbuild koipond.ts --bundle --minify --format=iife --target=es2022 --alias:@koipond=./src --legal-comments=inline --banner:js="/*! koipond — MIT License — Copyright (c) 2026 koipond contributors — https://github.com/Himanshu-Sangshetti/koipond — 协议全文见 scenes/licenses/koipond-LICENSE.txt；含 three.js（MIT，见 scenes/licenses/three-LICENSE.txt） */" --outfile="$OUT/koipond.js")
(cd "$T/nagomi" && npx esbuild nagomi.ts --bundle --minify --format=iife --target=es2022 --alias:@nagomi=./src --legal-comments=inline --banner:js="/*! nagomi — PolyForm Noncommercial License 1.0.0（仅限非商用） — Required Notice: Copyright 2026 Mayank Kadam (https://github.com/msk1039) — https://github.com/msk1039/nagomi — https://polyformproject.org/licenses/noncommercial/1.0.0 — 协议全文见 scenes/licenses/nagomi-LICENSE.txt；本站改动：去掉界面和声音、按窗口比例铺满、限 30 帧；含 three.js（MIT） */" --outfile="$OUT/nagomi.js")
mkdir -p "$OUT/licenses"; cp "$T/koipond/LICENSE" "$OUT/licenses/koipond-LICENSE.txt"; cp "$T/nagomi/LICENSE" "$OUT/licenses/nagomi-LICENSE.txt"; cp "$T/nagomi/node_modules/three/LICENSE" "$OUT/licenses/three-LICENSE.txt"
ls -la "$OUT"
