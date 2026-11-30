// ============ 拍照识别食物（完全在手机本地运行，不调用任何 API） ============
// 原理：MobileCLIP-S0 图像模型把照片变成特征向量，与食物库预先算好的文字特征
// （ml/food-embeddings.json）逐一比较相似度，给出最像的几个候选。
// 本文件只定义函数，在 app.js 之前加载；由 app.js 调用 initRecognize()。

const ML_DIR = "ml/";
const MODEL_FILE = "mobileclip_s0_vision_fp16.onnx";
const MODEL_MB = 23; // 首次下载提示用（另有约 15MB 运行库，压缩传输约 4MB）

let mlSession = null;
let mlEmbeds = null;
let mlLoading = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("加载失败：" + src));
    document.head.appendChild(s);
  });
}

// 带进度地下载模型
async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("模型下载失败（" + res.status + "）");
  const total = +res.headers.get("content-length") || MODEL_MB * 1e6;
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(1, got / total));
  }
  const buf = new Uint8Array(got);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.length;
  }
  return buf;
}

// 只在第一次识别时加载（之后由 Service Worker 缓存，离线也能用）
function ensureModel(onProgress) {
  if (mlSession) return Promise.resolve();
  if (!mlLoading) {
    mlLoading = (async () => {
      if (!window.ort) await loadScript(ML_DIR + "ort.wasm.min.js");
      ort.env.wasm.wasmPaths = new URL(ML_DIR, location.href).href;
      ort.env.wasm.numThreads = 1; // 静态网站无法开启跨源隔离，用单线程
      const [model, embeds] = await Promise.all([
        fetchWithProgress(ML_DIR + MODEL_FILE, onProgress),
        fetch(ML_DIR + "food-embeddings.json").then((r) => r.json()),
      ]);
      mlEmbeds = embeds.foods;
      mlSession = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    })().catch((err) => {
      mlLoading = null; // 失败了允许重试
      throw err;
    });
  }
  return mlLoading;
}

// 照片 → [1,3,256,256]：短边缩放到 256，居中裁剪，像素 /255（与模型的预处理一致）
async function photoToTensor(file) {
  const S = 256;
  const bmp = await createImageBitmap(file);
  const s = S / Math.min(bmp.width, bmp.height);
  const w = Math.round(bmp.width * s);
  const h = Math.round(bmp.height * s);
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, (S - w) / 2, (S - h) / 2, w, h);
  bmp.close && bmp.close();
  const px = g.getImageData(0, 0, S, S).data;
  const x = new Float32Array(3 * S * S);
  for (let i = 0; i < S * S; i++) {
    x[i] = px[i * 4] / 255;
    x[i + S * S] = px[i * 4 + 1] / 255;
    x[i + 2 * S * S] = px[i * 4 + 2] / 255;
  }
  return new ort.Tensor("float32", x, [1, 3, S, S]);
}

// 返回按相似度排序的 [{ food, score }]
async function classifyPhoto(file) {
  const out = await mlSession.run({ pixel_values: await photoToTensor(file) });
  const v = out.image_embeds.data;
  const n = Math.hypot(...v);
  return FOOD_DB.filter((f) => mlEmbeds[f.name])
    .map((f) => ({ food: f, score: mlEmbeds[f.name].reduce((s, x, i) => s + x * v[i], 0) / n }))
    .sort((a, b) => b.score - a.score);
}

// ============ 界面 ============
let snapPhoto = null; // 压缩后的照片，选中候选时一起带进记录

function renderSnapResults(results) {
  const top = results.slice(0, 5);
  const best = top[0].score;
  // 分数绝对值没有直观意义；只用来判断“是否有把握”
  const unsure = best < 0.2 || best - top[1].score < 0.01;
  $("#snap-status").innerHTML = unsure
    ? "不太确定是什么，看看下面有没有，没有就在下面搜索"
    : "识别结果（点一下选择，再调整份量）";
  $("#snap-results").innerHTML = top
    .map(({ food }, i) => {
      const unitInfo = food.unit && food.ug ? `1${food.unit}≈${food.ug}g · ` : "";
      return `<li data-snap="${i}">
        <div>
          <div>${escapeHtml(food.name)}${i === 0 && !unsure ? '<span class="tag">最像</span>' : ""}</div>
          <div class="sub">${unitInfo}每100g ${food.kcal} kcal</div>
        </div>
        <div class="snap-add">＋</div>
      </li>`;
    })
    .join("");
  $("#snap-results").querySelectorAll("[data-snap]").forEach((li) =>
    li.addEventListener("click", () => openSheet(top[+li.dataset.snap].food, snapPhoto))
  );
  $("#snap-hint").classList.remove("hidden");
}

async function handleSnap(file) {
  const panel = $("#snap-panel");
  panel.classList.remove("hidden");
  $("#snap-results").innerHTML = "";
  $("#snap-hint").classList.add("hidden");
  $("#snap-bar-wrap").classList.add("hidden");
  snapPhoto = await compressPhoto(file);
  $("#snap-img").src = snapPhoto;

  try {
    if (!mlSession) {
      $("#snap-status").textContent = `第一次使用，正在下载识别模型（约 ${MODEL_MB}MB，只需下载一次）…`;
      $("#snap-bar-wrap").classList.remove("hidden");
      await ensureModel((p) => ($("#snap-bar").style.width = `${Math.round(p * 100)}%`));
      $("#snap-bar-wrap").classList.add("hidden");
    }
    $("#snap-status").textContent = "识别中…";
    const t0 = performance.now();
    const results = await classifyPhoto(file);
    console.log("识别耗时", Math.round(performance.now() - t0), "ms");
    renderSnapResults(results);
  } catch (err) {
    console.error(err);
    $("#snap-bar-wrap").classList.add("hidden");
    $("#snap-status").textContent = "识别失败：" + (err.message || "未知错误") + "。可以检查网络后重试，或者直接在下面搜索。";
  }
}

function initRecognize() {
  $("#snap-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = ""; // 允许连续选同一张
    if (file) handleSnap(file);
  });
  $("#snap-close").addEventListener("click", () => {
    $("#snap-panel").classList.add("hidden");
    snapPhoto = null;
  });
}
