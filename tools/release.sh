#!/bin/bash
# 发布新版本：给页面引用的 css/js 打上同一个版本号、更新离线缓存版本，然后提交并推送。
# 用法：tools/release.sh "提交说明"
set -euo pipefail
cd "$(dirname "$0")/.."

msg="${1:?请写一句提交说明}"
ver=$(date +%Y%m%d%H%M)

# index.html 里的 style.css / *.js 引用统一加 ?v=版本号（已有的就替换）
sed -E -i '' "s#(href=\"style\.css)(\?v=[0-9]+)?\"#\1?v=${ver}\"#; s#(src=\"(foods|plan|weight|recognize|calib|app)\.js)(\?v=[0-9]+)?\"#\1?v=${ver}\"#g" index.html
# 页面离线缓存版本（模型缓存 ML_CACHE 不动）
sed -E -i '' "s#const CACHE = \"qsj-[^\"]+\";#const CACHE = \"qsj-${ver}\";#" sw.js

git add -A
git commit -q -m "$msg"
git push -q
echo "已发布版本 ${ver}：$(git rev-parse --short HEAD)"
