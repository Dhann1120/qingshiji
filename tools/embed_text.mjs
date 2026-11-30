// 预计算食物库的文本特征（MobileCLIP-S0 文本塔），输出 food-embeddings.json
import { AutoTokenizer, CLIPTextModelWithProjection, env } from "@huggingface/transformers";
import fs from "node:fs";
import vm from "node:vm";

env.cacheDir = "/tmp/qsj-hf-cache";
const MODEL = "Xenova/mobileclip_s0";

// 读食物库（foods.js 是浏览器脚本，用 vm 取出 FOOD_DB）
const src = fs.readFileSync(process.argv[2], "utf8");
const ctx = {};
vm.runInNewContext(src + "\nthis.FOOD_DB = FOOD_DB;", ctx);
const en = JSON.parse(fs.readFileSync(new URL("./food_en.json", import.meta.url), "utf8"));

const missing = ctx.FOOD_DB.filter((f) => !en[f.name]).map((f) => f.name);
if (missing.length) throw new Error("缺少英文描述: " + missing.join(", "));

const tokenizer = await AutoTokenizer.from_pretrained(MODEL);
const model = await CLIPTextModelWithProjection.from_pretrained(MODEL, { dtype: "fp32" });

// 多个提示模板取平均，识别更稳
const templates = ["a photo of {}, a type of food.", "a close-up photo of {}.", "{}"];
const norm = (v) => { const n = Math.hypot(...v); return v.map((x) => x / n); };

const out = {};
for (const f of ctx.FOOD_DB) {
  const texts = templates.map((t) => t.replace("{}", en[f.name]));
  const inputs = tokenizer(texts, { padding: "max_length", truncation: true });
  const { text_embeds } = await model(inputs);
  const dim = text_embeds.dims[1];
  const rows = [...Array(texts.length)].map((_, i) => norm(Array.from(text_embeds.data.slice(i * dim, (i + 1) * dim))));
  const avg = norm(rows[0].map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length));
  out[f.name] = avg.map((x) => Math.round(x * 1e4) / 1e4); // 4 位小数足够，文件更小
}
fs.writeFileSync(process.argv[3], JSON.stringify({ model: MODEL, dim: Object.values(out)[0].length, foods: out }));
console.log("done", Object.keys(out).length, "foods, dim", Object.values(out)[0].length);
