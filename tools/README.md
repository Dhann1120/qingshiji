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
