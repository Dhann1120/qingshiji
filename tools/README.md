# 重新生成识别用的食物特征

在 foods.js 里新增或改名食物后，需要：

1. 在 `food_en.json` 里给新食物写一句英文描述（模型只懂英文）。
2. 在一个临时目录安装依赖并运行：

```bash
mkdir -p /tmp/qsj-ml && cd /tmp/qsj-ml && npm init -y && npm i @huggingface/transformers@3
cp <项目>/tools/embed_text.mjs <项目>/tools/food_en.json /tmp/qsj-ml/
node embed_text.mjs <项目>/foods.js <项目>/ml/food-embeddings.json
```

3. 把 sw.js 里的 `ML_CACHE` 版本号加一，让手机重新下载新的特征文件。

# 发布新版本

改完代码后运行：

```bash
tools/release.sh "提交说明"
```

它会给页面引用的 css/js 打上同一个版本号（避免手机上出现“新页面 + 旧脚本”），更新离线缓存版本，然后提交并推送。GitHub Pages 一两分钟后生效。
