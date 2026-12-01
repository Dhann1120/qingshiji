// 离线缓存
// - 页面和脚本：优先走网络（保证拿到最新版本），没网时用缓存
// - 识别模型（ml/）：优先用缓存，只下载一次；单独一个缓存，应用更新时不会被清掉
const CACHE = "qsj-202612011410";
const ML_CACHE = "qsj-ml-v1"; // 换模型文件时才改这个
const FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./foods.js",
  "./plan.js",
  "./weight.js",
  "./recognize.js",
  "./calib.js",
  "./app.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  // cache: "reload" 绕过浏览器 HTTP 缓存，确保存进来的是这一版的文件
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== ML_CACHE).map((k) => caches.delete(k))))
      // 旧版本把食物特征文件存在模型缓存里，删掉，以后跟页面一起更新
      .then(() => caches.open(ML_CACHE))
      .then((c) => c.delete("ml/food-embeddings.json", { ignoreSearch: true }))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;

  // 模型和运行库很大且不会变：缓存优先；食物特征文件会随食物库更新，走下面的“先问服务器”
  if (url.pathname.includes("/ml/") && !url.pathname.endsWith("food-embeddings.json")) {
    e.respondWith(
      caches.open(ML_CACHE).then(async (c) => {
        const hit = await c.match(e.request, { ignoreSearch: true });
        if (hit) return hit;
        const res = await fetch(e.request);
        if (res.ok) c.put(e.request, res.clone());
        return res;
      })
    );
    return;
  }

  // no-cache：每次都向服务器确认是否有新版（没变时只回 304，几乎不耗流量），
  // 避免 GitHub Pages 的 10 分钟 HTTP 缓存造成“新页面 + 旧脚本”
  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("./index.html")))
  );
});
