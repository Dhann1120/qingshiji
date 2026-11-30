// ============ 体重记录 & 趋势图 ============
// 本文件只定义函数，在 app.js 之前加载；由 app.js 调用 initWeight()。
// 数据：dt_weights = { "2026-11-30": 60.2, ... }，每天一条，同一天再记会覆盖

let weights = null;
let weightRange = 30; // 30 / 90 / 0(全部)

function loadWeights() {
  weights = store.get("dt_weights", {});
}

function weightList() {
  return Object.keys(weights)
    .sort()
    .map((k) => ({ key: k, date: parseDate(k), kg: weights[k] }));
}

// 记一条体重；如果是最新的一条，同步到档案体重（每日热量会跟着重新计算）
function saveWeight(key, kg) {
  weights[key] = kg;
  store.set("dt_weights", weights);
  const latest = weightList().at(-1);
  if (profile && latest.key === key && profile.weight !== kg) {
    profile.weight = kg;
    store.set("dt_profile", profile);
  }
}

function deleteWeight(key) {
  delete weights[key];
  store.set("dt_weights", weights);
  const latest = weightList().at(-1);
  if (profile && latest) {
    profile.weight = latest.kg;
    store.set("dt_profile", profile);
  }
}

// ============ 渲染 ============
function renderWeight() {
  loadWeights();
  const list = weightList();
  const box = $("#weight-body");
  $("#weight-date").max = dateKey(new Date());
  if (!$("#weight-date").value) $("#weight-date").value = dateKey(new Date());

  if (!list.length) {
    box.innerHTML = `<p class="empty">还没有体重记录，在上面记下今天的体重吧。</p>`;
    return;
  }

  const first = list[0];
  const last = list.at(-1);
  const change = r1(last.kg - first.kg);
  const tw = profile && profile.goal === "lose" ? profile.targetWeight : null;
  const toGo = tw ? r1(last.kg - tw) : null;

  const stats = `<div class="w-stats">
      <div><small>当前</small><b>${last.kg} kg</b></div>
      <div><small>较第一次记录</small><b>${change > 0 ? "+" : ""}${change} kg</b></div>
      ${tw ? `<div><small>距目标</small><b>${toGo > 0 ? toGo + " kg" : "已达成 🎉"}</b></div>` : ""}
    </div>`;

  const ranges = [[30, "近 30 天"], [90, "近 90 天"], [0, "全部"]]
    .map(([v, t]) => `<button class="${weightRange === v ? "on" : ""}" data-range="${v}">${t}</button>`)
    .join("");

  // 表格视图（最近在上），同时也是删除入口
  const rows = [...list]
    .reverse()
    .map((w, i, arr) => {
      const prev = arr[i + 1];
      const d = prev ? r1(w.kg - prev.kg) : null;
      return `<tr><td>${fmtDate(w.date)}</td><td><b>${w.kg}</b> kg</td>
        <td class="muted">${d === null ? "" : (d > 0 ? "+" : "") + d}</td>
        <td><button class="del" data-wdel="${w.key}" aria-label="删除">×</button></td></tr>`;
    })
    .join("");

  box.innerHTML = `${stats}
    <div class="chips w-range">${ranges}</div>
    <div class="w-chart" id="w-chart"></div>
    <details class="w-table"><summary>全部记录（${list.length} 条）</summary>
      <table><tbody>${rows}</tbody></table>
    </details>`;

  drawWeightChart(list, tw);

  box.querySelectorAll("[data-range]").forEach((b) =>
    b.addEventListener("click", () => {
      weightRange = +b.dataset.range;
      renderWeight();
    })
  );
  box.querySelectorAll("[data-wdel]").forEach((b) =>
    b.addEventListener("click", () => {
      if (!confirm("删除这条体重记录？")) return;
      deleteWeight(b.dataset.wdel);
      afterWeightChange();
    })
  );
}

// 体重变化后，档案和目标都要刷新
function afterWeightChange() {
  renderWeight();
  if (profile) {
    $("#profile-form").elements.weight.value = profile.weight;
    renderProfileResult();
  }
}

// ============ 折线图（SVG） ============
function drawWeightChart(all, tw) {
  const el = $("#w-chart");
  const DAY = 86400000;
  const today = parseDate(dateKey(new Date()));
  const from = weightRange ? new Date(today - (weightRange - 1) * DAY) : all[0].date;
  const data = all.filter((w) => w.date >= from);

  const hint = data.length < 2 ? `<p class="empty">${data.length ? "这段时间只有 1 条记录，" : ""}多记录几天就能看到趋势线。</p>` : "";
  if (!data.length) {
    el.innerHTML = hint;
    return;
  }

  const W = el.clientWidth || 320;
  const H = 210;
  const pad = { l: 38, r: 44, t: 14, b: 26 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;

  // x：从第一条可见记录到今天（至少跨 7 天，避免点挤在一起）
  const x0 = data[0].date.getTime();
  const x1 = Math.max(today.getTime(), data.at(-1).date.getTime(), x0 + 6 * DAY);

  // 计划进度线：从第一条可见记录出发，按当前计划的速度下降，到目标体重为止
  let planPts = null;
  if (tw && profile && profile.goal === "lose" && data[0].kg > tw) {
    const tg = calcTargets(profile);
    const perDay = tg.realDeficit / 7700;
    if (perDay > 0) {
      const at = (t) => Math.max(tw, data[0].kg - perDay * ((t - x0) / DAY));
      planPts = [[x0, at(x0)], [x1, at(x1)]];
      const hitT = x0 + ((data[0].kg - tw) / perDay) * DAY; // 计划线在图内触到目标就拐平
      if (hitT < x1) planPts.splice(1, 0, [hitT, tw]);
    }
  }

  // y：包含数据、目标线和计划线，上下留一点空
  const ys = data.map((d) => d.kg);
  if (tw) ys.push(tw);
  if (planPts) planPts.forEach((p) => ys.push(p[1]));
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const span = Math.max(1, y1 - y0);
  y0 = Math.floor((y0 - span * 0.12) * 2) / 2;
  y1 = Math.ceil((y1 + span * 0.12) * 2) / 2;

  const sx = (t) => pad.l + ((t - x0) / (x1 - x0)) * iw;
  const sy = (kg) => pad.t + (1 - (kg - y0) / (y1 - y0)) * ih;

  // y 轴刻度：约 4 条，步长取 0.5 / 1 / 2 / 5
  const step = [0.5, 1, 2, 5, 10].find((s) => (y1 - y0) / s <= 5) || 10;
  const yTicks = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1 + 1e-9; v += step) yTicks.push(r1(v));

  // x 轴刻度：首、中、尾
  const xTicks = [x0, (x0 + x1) / 2, x1].map((t) => {
    const d = new Date(t);
    return { t, label: `${d.getMonth() + 1}/${d.getDate()}` };
  });

  const linePath = data.map((d, i) => `${i ? "L" : "M"}${sx(d.date.getTime()).toFixed(1)},${sy(d.kg).toFixed(1)}`).join("");
  const last = data.at(-1);

  el.innerHTML = `
    <svg width="${W}" height="${H}" role="img" aria-label="体重趋势图">
      <g class="w-grid">
        ${yTicks.map((v) => `<line x1="${pad.l}" x2="${pad.l + iw}" y1="${sy(v)}" y2="${sy(v)}"/>
          <text x="${pad.l - 6}" y="${sy(v) + 4}" text-anchor="end">${v}</text>`).join("")}
        ${xTicks.map((x, i) => `<text x="${sx(x.t)}" y="${H - 6}" text-anchor="${["start", "middle", "end"][i]}">${x.label}</text>`).join("")}
      </g>
      ${tw ? `<line class="w-target" x1="${pad.l}" x2="${pad.l + iw}" y1="${sy(tw)}" y2="${sy(tw)}"/>
        <text class="w-ref-label" x="${pad.l + iw + 4}" y="${sy(tw) + 4}">目标</text>` : ""}
      ${planPts ? `<polyline class="w-plan" points="${planPts.map((p) => `${sx(p[0])},${sy(p[1])}`).join(" ")}"/>
        <text class="w-ref-label" x="${pad.l + iw + 4}" y="${sy(planPts.at(-1)[1]) + (Math.abs(sy(planPts.at(-1)[1]) - sy(tw)) < 12 ? -8 : 4)}">计划</text>` : ""}
      ${data.length > 1 ? `<path class="w-line" d="${linePath}"/>` : ""}
      ${data.map((d) => `<circle class="w-dot" cx="${sx(d.date.getTime())}" cy="${sy(d.kg)}" r="${data.length > 40 ? 2.5 : 4}"/>`).join("")}
      <text class="w-end-label" x="${sx(last.date.getTime()) + 7}" y="${sy(last.kg) - 8}">${last.kg}</text>
      <line class="w-cross hidden" id="w-cross" y1="${pad.t}" y2="${pad.t + ih}"/>
      <circle class="w-focus hidden" id="w-focus" r="6"/>
      <rect x="${pad.l}" y="0" width="${iw}" height="${H}" fill="transparent" id="w-hit"/>
    </svg>
    <div class="w-tip hidden" id="w-tip"></div>${hint}`;

  // 悬停 / 手指拖动：竖线吸附到最近的一条记录，显示数值
  const hit = $("#w-hit");
  const cross = $("#w-cross");
  const focus = $("#w-focus");
  const tip = $("#w-tip");
  const show = (e) => {
    const rect = el.querySelector("svg").getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best = data[0];
    for (const d of data) if (Math.abs(sx(d.date.getTime()) - px) < Math.abs(sx(best.date.getTime()) - px)) best = d;
    const i = all.indexOf(best);
    const prev = i > 0 ? all[i - 1] : null;
    const cx = sx(best.date.getTime());
    const cy = sy(best.kg);
    cross.setAttribute("x1", cx);
    cross.setAttribute("x2", cx);
    focus.setAttribute("cx", cx);
    focus.setAttribute("cy", cy);
    cross.classList.remove("hidden");
    focus.classList.remove("hidden");
    const diff = prev ? r1(best.kg - prev.kg) : null;
    tip.innerHTML = `<div class="muted">${fmtDate(best.date)}</div><b>${best.kg} kg</b>${
      diff === null ? "" : `<div class="muted">比上次 ${diff > 0 ? "+" : ""}${diff}</div>`
    }`;
    tip.classList.remove("hidden");
    const tw2 = tip.offsetWidth;
    tip.style.left = `${Math.min(W - tw2, Math.max(0, cx - tw2 / 2))}px`;
    // 上方放不下就放到点的下方，别挡住数据点
    const above = cy - tip.offsetHeight - 12;
    tip.style.top = `${above >= 0 ? above : cy + 14}px`;
  };
  const hide = () => [cross, focus, tip].forEach((n) => n.classList.add("hidden"));
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerdown", show);
  hit.addEventListener("pointerleave", hide);
}

function initWeight() {
  loadWeights();
  // 第一次使用：把档案里的体重作为第一条记录
  if (profile && !Object.keys(weights).length) {
    weights[dateKey(new Date())] = profile.weight;
    store.set("dt_weights", weights);
  }
  $("#weight-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const kg = r1(parseFloat($("#weight-input").value));
    const key = $("#weight-date").value || dateKey(new Date());
    if (!(kg >= 30 && kg <= 250)) return toast("请输入合理的体重");
    saveWeight(key, kg);
    $("#weight-input").value = "";
    toast(`已记录 ${kg} kg`);
    afterWeightChange();
  });
  // 屏幕宽度变化（如旋转手机）时重画
  let t;
  window.addEventListener("resize", () => {
    clearTimeout(t);
    t = setTimeout(() => $("#view-profile").classList.contains("active") && renderWeight(), 200);
  });
}
