// ============ 存储 ============
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      toast("存储空间不足，照片可能太多了");
      return false;
    }
  },
};

let profile = store.get("dt_profile", null);
let logs = store.get("dt_logs", {}); // { "2026-11-30": [entry, ...] }
let customFoods = store.get("dt_custom", []);

// ============ 工具函数 ============
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const r0 = (n) => Math.round(n);
const r1 = (n) => Math.round(n * 10) / 10;

function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), 2000);
}

function allFoods() {
  return [...customFoods.map((f) => ({ ...f, custom: true })), ...FOOD_DB];
}

// ============ 代谢与目标计算 ============
function calcTargets(pr) {
  const { sex, age, height, weight, bodyFat, activity, goal, deficit } = pr;
  const male = sex === "male";
  const hM = height / 100;

  // 基础代谢：有体脂率用 Katch-McArdle，否则用 Mifflin-St Jeor
  let bmr, formula;
  if (bodyFat) {
    const lean = weight * (1 - bodyFat / 100);
    bmr = 370 + 21.6 * lean;
    formula = "Katch-McArdle（基于瘦体重）";
  } else {
    bmr = 10 * weight + 6.25 * height - 5 * age + (male ? 5 : -161);
    formula = "Mifflin-St Jeor";
  }
  // 公式估计的消耗；有足够的饮食和体重记录后，按实际体重变化校准
  const tdeeFormula = bmr * activity;
  const calib = calibration(tdeeFormula);
  const tdee = calib.status === "ok" && calib.on ? tdeeFormula * calib.factor : tdeeFormula;

  // 热量缺口：设了目标体重 + 日期时按日期倒推，否则按选择的减重速度
  const lose = goal === "lose";
  const tw = lose && pr.targetWeight && pr.targetWeight < weight ? pr.targetWeight : null;
  let wantDeficit = lose ? deficit : 0;
  let byDate = null;
  if (tw && pr.targetDate) {
    const days = daysUntil(pr.targetDate);
    if (days >= 7) {
      const needed = ((weight - tw) * 7700) / days;
      const safeMax = Math.min(1000, (weight * 0.01 * 7700) / 7); // 每周减重不超过体重的 1%
      wantDeficit = Math.min(needed, safeMax);
      byDate = { days, needed: r0(needed), tooFast: needed > safeMax };
    } else {
      byDate = { invalid: true };
    }
  }

  // 每日目标热量，不低于基础代谢和安全下限
  const floor = Math.max(bmr, male ? 1500 : 1200);
  let kcal = tdee - wantDeficit;
  if (kcal < floor) kcal = floor;
  const realDeficit = Math.max(0, tdee - kcal);
  const clamped = wantDeficit - realDeficit > 50; // 缺口被明显压缩时才提示

  // 按实际缺口，预计多少天后达到目标体重
  // 先四舍五入到 0.01 天，避免浮点误差让“刚好 182 天”变成 183 天
  const etaDays = tw && realDeficit > 0 ? Math.ceil(Math.round((((weight - tw) * 7700) / realDeficit) * 100) / 100) : null;

  // 蛋白质：体重偏高时按 BMI 25 对应的体重计算，避免目标过高
  const bmi = weight / (hM * hM);
  const refWeight = bmi > 28 ? 25 * hM * hM : weight;
  const protein = refWeight * (goal === "lose" ? 1.8 : 1.4);
  const fat = (kcal * 0.25) / 9;
  const carb = Math.max(50, (kcal - protein * 4 - fat * 9) / 4);

  return {
    bmr: r0(bmr),
    tdee: r0(tdee),
    tdeeFormula: r0(tdeeFormula),
    calib,
    kcal: r0(kcal),
    p: r0(protein),
    c: r0(carb),
    f: r0(fat),
    bmi: r1(bmi),
    formula,
    clamped,
    realDeficit: r0(realDeficit),
    weeklyLoss: r1((realDeficit * 7) / 7700),
    byDate,
    etaDays,
  };
}

// "2027-03-01" → 本地日期（避免按 UTC 解析差一天）
function parseDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function daysUntil(s) {
  const t = new Date();
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  return Math.round((parseDate(s) - today) / 86400000);
}

function fmtDate(d) {
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${sameYear ? "" : d.getFullYear() + "年"}${d.getMonth() + 1}月${d.getDate()}日`;
}

function dateAfter(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

// ============ 页面切换 ============
function goto(view) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  $$(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.goto === view));
  window.scrollTo(0, 0);
  if (view === "today") renderToday();
  if (view === "add") {
    currentMeal = guessMeal(); // 每次进记录页重新判断是哪一顿
    renderFoods();
    $("#search").focus({ preventScroll: true });
  }
  if (view === "profile") {
    fillProfileForm();
    renderWeight(); // 在页面显示后再画，才能拿到图表宽度
  }
  if (view === "plan") {
    planWeekOffset = 0;
    renderPlan();
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-goto]");
  if (b) goto(b.dataset.goto);
});

// ============ 今日页 ============
let viewDate = new Date();

function dayTotals(entries) {
  return entries.reduce(
    (t, e) => ({ kcal: t.kcal + e.kcal, p: t.p + e.p, c: t.c + e.c, f: t.f + e.f }),
    { kcal: 0, p: 0, c: 0, f: 0 }
  );
}

function renderToday() {
  const key = dateKey(viewDate);
  const todayKey = dateKey(new Date());
  const isToday = key === todayKey;
  const entries = logs[key] || [];
  const tot = dayTotals(entries);

  // 日期标题
  const diff = Math.round((new Date(todayKey) - new Date(key)) / 86400000);
  const md = `${viewDate.getMonth() + 1}月${viewDate.getDate()}日`;
  $("#date-label").textContent = diff === 0 ? `今天 · ${md}` : diff === 1 ? `昨天 · ${md}` : md;
  $("#next-day").disabled = isToday;

  $("#no-profile").classList.toggle("hidden", !!profile);
  // 当天目标：零食日额外加热量，其他日子按原目标
  const dp = profile ? dayPlan(viewDate, calcTargets(profile)) : null;
  const tg = dp ? dp.target : null;

  const badge = $("#day-badge");
  if (dp) {
    const icon = dp.type === "rest" ? "😌" : dp.type === "cardio" ? "🏃" : "🏋️";
    const done = doneMap[key] ? " · 已练 ✓" : "";
    badge.textContent = `${dp.isSnack ? "🍰 零食日 · " : ""}${icon} ${dp.workout.title}${done}`;
    badge.classList.toggle("snack", dp.isSnack);
    badge.classList.remove("hidden");
  } else {
    badge.classList.add("hidden");
  }

  // 随手把这天设为 / 取消零食日（过去的日子就不改了）
  const st = $("#snack-toggle");
  st.classList.toggle("hidden", !dp || key < todayKey);
  if (dp) {
    st.textContent = dp.isSnack ? "取消零食日" : "🍰 设为零食日";
    st.classList.toggle("on", dp.isSnack);
    st.onclick = () => {
      toggleSnack(key);
      renderToday();
    };
  }

  // 热量环
  const C = 2 * Math.PI * 52;
  const ring = $("#ring-fg");
  ring.style.strokeDasharray = C;
  const left = tg ? tg.kcal - tot.kcal : null;
  const pct = tg ? Math.min(1, tot.kcal / tg.kcal) : 0;
  ring.style.strokeDashoffset = C * (1 - pct);
  ring.classList.toggle("over", left !== null && left < 0);

  $("#kcal-left").textContent = left === null ? "--" : Math.abs(r0(left));
  $("#kcal-left").classList.toggle("over", left !== null && left < 0);
  $("#kcal-left-label").textContent = left !== null && left < 0 ? "已超出 (kcal)" : "还可以吃 (kcal)";
  $("#kcal-target").textContent = tg ? tg.kcal : "--";
  $("#kcal-eaten").textContent = r0(tot.kcal);
  $("#kcal-bmr").textContent = tg ? tg.bmr : "--";

  // 三大营养素
  const macros = [
    ["p", "蛋白质"],
    ["c", "碳水"],
    ["f", "脂肪"],
  ];
  $("#macros").innerHTML = macros
    .map(([k, label]) => {
      const target = tg ? tg[k] : 0;
      const ratio = target ? tot[k] / target : 0;
      const over = k !== "p" && ratio > 1.1;
      return `<div class="macro">
        <div class="macro-head"><span>${label}</span><span>${r0(tot[k])} / ${target || "--"} g</span></div>
        <div class="bar"><div class="${over ? "over" : k}" style="width:${Math.min(100, ratio * 100)}%"></div></div>
      </div>`;
    })
    .join("");

  renderTips(entries, tot, tg, isToday, dp, key);
  renderMeals(entries, key, tg);
}

function renderMeals(entries, key, tg) {
  const box = $("#meal-list");
  const planned = mealNames();
  // 每顿正餐的建议量：全天目标平分到正餐（加餐不单独留预算）
  const perMeal = tg ? { kcal: r0(tg.kcal / planned.length), p: r0(tg.p / planned.length) } : null;

  if (!entries.length) {
    box.innerHTML = `<div class="empty">还没有记录，点下面的按钮开始吧${
      perMeal ? `<br><small>一天 ${planned.length} 顿，每顿约 ${perMeal.kcal} kcal、蛋白质约 ${perMeal.p}g</small>` : ""
    }</div>`;
    return;
  }
  // 计划中的正餐 + 加餐 + 以前用别的设置记下的餐次（改了顿数后旧记录也不会消失）
  const extra = [...new Set(entries.map((e) => e.meal))].filter((m) => !planned.includes(m) && m !== "加餐");
  const meals = [...planned, "加餐", ...extra];
  box.innerHTML = meals
    .map((m) => {
      const list = entries.filter((e) => e.meal === m);
      const isPlanned = planned.includes(m);
      if (!list.length && !(isPlanned && perMeal)) return "";
      const sum = r0(list.reduce((s, e) => s + e.kcal, 0));
      const p = r0(list.reduce((s, e) => s + e.p, 0));
      const hint = isPlanned && perMeal ? `<small class="meal-hint">建议约 ${perMeal.kcal} kcal · 蛋白质 ${perMeal.p}g${list.length ? `（已吃 ${p}g）` : ""}</small>` : "";
      if (!list.length) {
        return `<div class="meal-group"><h3><span>${m}</span><span class="muted">还没记录</span></h3>${hint}</div>`;
      }
      return `<div class="meal-group">
        <h3><span>${m}</span><span>${sum} kcal</span></h3>${hint}
        ${list
          .map(
            (e) => `<div class="entry">
              ${e.photo ? `<img src="${e.photo}" alt="" />` : ""}
              <div class="info">
                <div class="name">${escapeHtml(e.name)}</div>
                <div class="sub">${e.amountText} · 蛋白 ${r0(e.p)}g · 碳水 ${r0(e.c)}g · 脂肪 ${r0(e.f)}g</div>
              </div>
              <div class="kcal">${r0(e.kcal)}</div>
              <button class="del" data-del="${e.id}" aria-label="删除">×</button>
            </div>`
          )
          .join("")}
      </div>`;
    })
    .join("");

  box.querySelectorAll("[data-del]").forEach((b) =>
    b.addEventListener("click", () => {
      if (!confirm("删除这条记录？")) return;
      logs[key] = (logs[key] || []).filter((e) => e.id !== b.dataset.del);
      store.set("dt_logs", logs);
      renderToday();
    })
  );
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

// ============ 饮食建议 ============
function topSources(entries, k, n = 2) {
  return [...entries]
    .sort((a, b) => b[k] - a[k])
    .slice(0, n)
    .filter((e) => e[k] > 0)
    .map((e) => `${e.name}（${r0(e[k])}g）`)
    .join("、");
}

function renderTips(entries, tot, tg, isToday, dp, key) {
  const tips = [];
  const add = (type, html) => tips.push({ type, html });

  if (dp && isToday) {
    if (dp.isSnack) add("good", "今天是零食日 🍰，热量目标已经调高了。挑一样真正想吃的，安排在白天吃。");
    if (dp.type !== "rest" && !doneMap[key]) {
      add("info", `今天安排了「${dp.workout.title}」（${dp.workout.min} 分钟），练完到「计划」页记录一下练了什么。`);
    }
  }

  if (!tg) {
    add("info", "填写个人档案后，这里会根据你的目标给出饮食建议。");
  } else if (!entries.length) {
    add("info", `${isToday ? "今天" : "这天"}还没有记录。你的目标是 <b>${tg.kcal} kcal</b>，其中蛋白质 <b>${tg.p}g</b>、碳水 <b>${tg.c}g</b>、脂肪 <b>${tg.f}g</b>。`);
  } else {
    const kcalLeft = tg.kcal - tot.kcal;

    // 热量
    if (kcalLeft < -50) {
      const perMin = 0.0753 * profile.weight; // 快走约 4.3 MET
      const mins = r0(-kcalLeft / perMin);
      add("warn", `热量超出 <b>${r0(-kcalLeft)} kcal</b>。大约需要快走 <b>${mins} 分钟</b>才能抵消，也可以在接下来一两天每天少吃一点。`);
    } else if (isToday && kcalLeft > 0) {
      add("info", `今天还可以吃 <b>${r0(kcalLeft)} kcal</b>。`);
    }

    // 蛋白质
    const pGap = tg.p - tot.p;
    if (pGap > 10) {
      const picks = ["鸡胸肉（熟）", "虾仁（熟）", "无糖希腊酸奶", "鸡蛋", "豆腐", "乳清蛋白粉"]
        .map((n) => FOOD_DB.find((f) => f.name === n))
        .filter(Boolean)
        .sort((a, b) => b.p / b.kcal - a.p / a.kcal) // 优先推荐“每卡路里蛋白质最高”的
        .slice(0, 4)
        .map((f) => {
          const g = f.ug;
          return `${f.name} 1${f.unit}（+${r0((f.p * g) / 100)}g 蛋白，${r0((f.kcal * g) / 100)} kcal）`;
        });
      const lowBudget = isToday && kcalLeft < 200;
      // 还没吃的正餐，把缺口平摊过去（两餐时每顿要扛得更多）
      const left = isToday ? mealNames().filter((m) => !entries.some((e) => e.meal === m)) : [];
      const each = left.length ? r0(pGap / left.length) : 0;
      let spread = "";
      if (left.length === 1) spread = `${left[0]}至少吃 <b>${each}g</b> 蛋白质。`;
      else if (left.length > 1) spread = `接下来的${left.join("、")}，每顿至少吃 <b>${each}g</b> 蛋白质。`;
      // 一顿吃太多蛋白质不现实，建议拆一部分到加餐
      if (each > 60) spread += `一顿很难吃这么多，可以拿一部分放到加餐（比如蛋白粉、无糖酸奶、鸡蛋）。`;
      add(
        "warn",
        `蛋白质还差 <b>${r0(pGap)}g</b>。${spread}${isToday ? "可以补充" : "下次可以多吃"}：<br>${picks.join("<br>")}` +
          (lowBudget ? `<br>今天的热量余额不多了，明天可以把一部分主食和零食换成上面这些。` : "")
      );
    } else if (tot.p >= tg.p * 0.9) {
      add("good", `蛋白质 <b>${r0(tot.p)}g</b>，达标了，有助于减脂时保住肌肉 👍`);
    }

    // 碳水
    if (tot.c > tg.c * 1.1) {
      add(
        "warn",
        `碳水超出 <b>${r0(tot.c - tg.c)}g</b>，主要来自 ${topSources(entries, "c")}。下一餐主食减到半份，用蔬菜和蛋白质填饱肚子。`
      );
    }

    // 脂肪
    if (tot.f > tg.f * 1.1) {
      add(
        "warn",
        `脂肪超出 <b>${r0(tot.f - tg.f)}g</b>，主要来自 ${topSources(entries, "f")}。下一餐优先选蒸、煮、炖，少油炸和重油炒菜。`
      );
    }

    // 含糖饮料、零食
    const sweet = entries.filter((e) => e.cat === "饮料" && e.c > 15);
    if (sweet.length) {
      const s = r0(sweet.reduce((a, e) => a + e.kcal, 0));
      add("warn", `含糖饮料贡献了 <b>${s} kcal</b>，换成无糖茶或美式咖啡，就能轻松减少这部分热量。`);
    }

    // 蔬菜
    const vegG = entries.filter((e) => e.cat === "蔬菜").reduce((a, e) => a + e.grams, 0);
    if (entries.length >= 2 && vegG < 300) {
      add("info", `蔬菜吃了约 <b>${r0(vegG)}g</b>，建议每天 300-500g。蔬菜热量低、饱腹感强，减脂期可以多吃。`);
    }

    // 吃得太少（非今天才判断，今天可能还没吃完）
    if (!isToday && tot.kcal < tg.bmr * 0.8) {
      add("warn", `这天只记录了 ${r0(tot.kcal)} kcal，低于基础代谢。如果不是漏记，长期吃太少会掉肌肉、降代谢，反而更难瘦。`);
    }

    if (!tips.some((t) => t.type === "warn")) {
      add("good", "目前各项都在目标范围内，继续保持！");
    }
  }

  $("#tips").innerHTML = tips.map((t) => `<li class="${t.type}">${t.html}</li>`).join("");
}

$("#prev-day").addEventListener("click", () => {
  viewDate.setDate(viewDate.getDate() - 1);
  renderToday();
});
$("#next-day").addEventListener("click", () => {
  viewDate.setDate(viewDate.getDate() + 1);
  renderToday();
});

// ============ 记录页 ============
// 一天吃几顿（在「我的」里设置）；“加餐”始终可选，不算在正餐里
const MEAL_PLANS = {
  three: { label: "一日三餐（早餐 / 午餐 / 晚餐）", meals: ["早餐", "午餐", "晚餐"] },
  "lunch-dinner": { label: "一日两餐（午餐 / 晚餐）", meals: ["午餐", "晚餐"] },
  "breakfast-dinner": { label: "一日两餐（早餐 / 晚餐）", meals: ["早餐", "晚餐"] },
  "first-second": { label: "一日两餐（第一餐 / 第二餐）", meals: ["第一餐", "第二餐"] },
};

function mealNames() {
  return (MEAL_PLANS[profile && profile.mealPlan] || MEAL_PLANS.three).meals;
}

let currentMeal = null;
let currentCat = "全部";

// 猜这次记的是哪一顿
function guessMeal() {
  const meals = mealNames();
  const h = new Date().getHours();
  if (meals.length === 3) {
    if (h < 10) return "早餐";
    if (h < 15) return "午餐";
    if (h >= 17 && h < 21) return "晚餐";
    return "加餐";
  }
  // 两餐：按正在看的那天，哪顿还没记就是哪顿；下午 4 点后默认第二顿
  const entries = logs[dateKey(viewDate)] || [];
  const has = (m) => entries.some((e) => e.meal === m);
  if (!has(meals[0]) && h < 16) return meals[0];
  if (!has(meals[1])) return meals[1];
  return "加餐";
}

function renderMealSeg() {
  $("#meal-seg").innerHTML = [...mealNames(), "加餐"].map((m) => `<button data-meal="${m}">${m}</button>`).join("");
  setSeg($("#meal-seg"), "meal", currentMeal);
}

function setSeg(seg, attr, value) {
  seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset[attr] === value));
}

$("#meal-seg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  currentMeal = b.dataset.meal;
  setSeg($("#meal-seg"), "meal", currentMeal);
});

function renderChips() {
  const cats = ["全部", ...(customFoods.length ? ["自定义"] : []), ...new Set(FOOD_DB.map((f) => f.cat))];
  $("#cat-chips").innerHTML = cats
    .map((c) => `<button class="${c === currentCat ? "on" : ""}" data-cat="${c}">${c}</button>`)
    .join("");
}
$("#cat-chips").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  currentCat = b.dataset.cat;
  renderFoods();
});

function renderFoods() {
  renderMealSeg();
  renderChips();
  const q = $("#search").value.trim();
  let list = allFoods();
  if (currentCat === "自定义") list = list.filter((f) => f.custom);
  else if (currentCat !== "全部") list = list.filter((f) => f.cat === currentCat);
  let hint = "";
  if (q) {
    const exact = list.filter((f) => f.name.includes(q) || (f.a && f.a.includes(q)));
    // 没有完全匹配时（错别字、叫法不同），按字的重合程度找最接近的
    if (!exact.length && q.length >= 2) {
      const chars = [...new Set(q)];
      const fuzzy = list
        .map((f) => {
          const text = f.name + " " + (f.a || "");
          return { f, score: chars.filter((ch) => text.includes(ch)).length / chars.length };
        })
        .filter((x) => x.score >= 0.5)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10)
        .map((x) => x.f);
      if (fuzzy.length) hint = `<li class="empty">没有「${escapeHtml(q)}」，是不是要找：</li>`;
      list = fuzzy;
    } else list = exact;
  }

  const ul = $("#food-results");
  if (!list.length) {
    ul.innerHTML = `<li class="empty">没找到「${escapeHtml(q)}」，可以添加自定义食物</li>`;
    return;
  }
  ul.innerHTML = hint + list
    .map((f, i) => {
      const unitInfo = f.unit && f.ug ? `1${f.unit}≈${f.ug}g · ` : "";
      return `<li data-i="${i}">
        <div>
          <div>${escapeHtml(f.name)}${f.custom ? '<span class="tag">自定义</span>' : ""}</div>
          <div class="sub">${unitInfo}每100g：蛋白 ${f.p} / 碳水 ${f.c} / 脂肪 ${f.f}</div>
        </div>
        <div><b>${f.kcal}</b><span class="sub"> kcal</span></div>
      </li>`;
    })
    .join("");
  ul.querySelectorAll("li[data-i]").forEach((li) => li.addEventListener("click", () => openSheet(list[+li.dataset.i])));
}
$("#search").addEventListener("input", renderFoods);

// ============ 添加食物弹层 ============
let sheetFood = null;
let sheetUnit = "unit";
let sheetPhoto = null;

function openSheet(food, photo = null) {
  sheetFood = food;
  sheetPhoto = null;
  const hasUnit = food.unit && food.ug;
  sheetUnit = hasUnit ? "unit" : "g";
  $("#sheet-title").textContent = food.name;
  $("#sheet-sub").textContent = `${currentMeal} · 每100g ${food.kcal} kcal`;
  const unitBtn = $('#unit-seg [data-unit="unit"]');
  unitBtn.textContent = hasUnit ? food.unit : "";
  unitBtn.classList.toggle("hidden", !hasUnit);
  $("#amount").value = hasUnit ? 1 : 100;
  $("#photo").value = "";
  $("#photo-preview").classList.add("hidden");
  if (photo) setSheetPhoto(photo); // 拍照识别带过来的照片
  setSeg($("#unit-seg"), "unit", sheetUnit);
  updatePreview();
  $("#sheet").classList.remove("hidden");
}

function sheetGrams() {
  const a = parseFloat($("#amount").value) || 0;
  return sheetUnit === "unit" ? a * sheetFood.ug : a;
}

function updatePreview() {
  const g = sheetGrams();
  const f = sheetFood;
  const k = g / 100;
  $("#sheet-preview").innerHTML = `
    <div><b>${r0(f.kcal * k)}</b><small>kcal</small></div>
    <div><b>${r1(f.p * k)}</b><small>蛋白质 g</small></div>
    <div><b>${r1(f.c * k)}</b><small>碳水 g</small></div>
    <div><b>${r1(f.f * k)}</b><small>脂肪 g</small></div>`;
}

$("#amount").addEventListener("input", updatePreview);
$$(".step").forEach((b) =>
  b.addEventListener("click", () => {
    const step = sheetUnit === "unit" ? 0.5 : 10;
    const v = (parseFloat($("#amount").value) || 0) + step * +b.dataset.step;
    $("#amount").value = Math.max(0, r1(v));
    updatePreview();
  })
);
$("#unit-seg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.dataset.unit === sheetUnit) return;
  const g = sheetGrams();
  sheetUnit = b.dataset.unit;
  $("#amount").value = sheetUnit === "unit" ? r1(g / sheetFood.ug) : r0(g);
  setSeg($("#unit-seg"), "unit", sheetUnit);
  updatePreview();
});

// 拍照：压缩到小图再存，避免占满存储
function compressPhoto(file, max = 320) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = img.width * s;
      cv.height = img.height * s;
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      resolve(cv.toDataURL("image/jpeg", 0.6));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function setSheetPhoto(dataUrl) {
  sheetPhoto = dataUrl;
  $("#photo-preview").src = dataUrl;
  $("#photo-preview").classList.remove("hidden");
}

$("#photo").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (file) setSheetPhoto(await compressPhoto(file));
});

function closeSheet() {
  $("#sheet").classList.add("hidden");
}
$("#sheet-cancel").addEventListener("click", closeSheet);
$("#sheet").addEventListener("click", (e) => {
  if (e.target.id === "sheet") closeSheet();
});

$("#sheet-add").addEventListener("click", () => {
  const g = sheetGrams();
  if (g <= 0) return toast("请输入数量");
  const f = sheetFood;
  const k = g / 100;
  const amount = parseFloat($("#amount").value);
  const entry = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: f.name,
    cat: f.custom ? "自定义" : f.cat,
    meal: currentMeal,
    grams: g,
    amountText: sheetUnit === "unit" ? `${amount}${f.unit}（${r0(g)}g）` : `${r0(g)}g`,
    kcal: f.kcal * k,
    p: f.p * k,
    c: f.c * k,
    f: f.f * k,
    photo: sheetPhoto,
    time: Date.now(),
  };
  // 记到正在查看的那一天（方便补记昨天）
  const key = dateKey(viewDate);
  logs[key] = [...(logs[key] || []), entry];
  if (!store.set("dt_logs", logs)) {
    logs[key].pop();
    return;
  }
  closeSheet();
  toast(`已添加 ${f.name} ${r0(entry.kcal)} kcal`);
});

// ============ 自定义食物 ============
$("#open-custom").addEventListener("click", () => {
  $("#custom-form").reset();
  $("#custom-form [name=name]").value = $("#search").value.trim();
  $("#custom-sheet").classList.remove("hidden");
});
$("#custom-cancel").addEventListener("click", () => $("#custom-sheet").classList.add("hidden"));
$("#custom-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const food = {
    name: d.name.trim(),
    cat: "自定义",
    kcal: +d.kcal,
    p: +d.p,
    c: +d.c,
    f: +d.f,
    unit: d.unit.trim() || null,
    ug: d.unit.trim() && +d.ug > 0 ? +d.ug : null,
  };
  customFoods = [food, ...customFoods.filter((f) => f.name !== food.name)];
  store.set("dt_custom", customFoods);
  $("#custom-sheet").classList.add("hidden");
  currentCat = "自定义";
  $("#search").value = "";
  renderFoods();
  openSheet({ ...food, custom: true });
});

// ============ 个人档案 ============
let formSex = "female";

$("#sex-seg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  formSex = b.dataset.sex;
  setSeg($("#sex-seg"), "sex", formSex);
});

// 减脂时才显示目标相关字段；填了目标体重和日期后，“减重速度”由日期决定，隐藏选择框
function syncGoalFields() {
  const el = $("#profile-form").elements;
  $("#lose-fields").classList.toggle("hidden", el.goal.value !== "lose");
  $("#deficit-wrap").classList.toggle("hidden", !!(el.targetWeight.value && el.targetDate.value));
}
$("#profile-form").addEventListener("input", syncGoalFields);
$("#profile-form").addEventListener("change", syncGoalFields);

function fillProfileForm() {
  const form = $("#profile-form");
  // 目标日期至少一周后
  form.elements.targetDate.min = dateKey(dateAfter(7));
  if (profile) {
    formSex = profile.sex;
    for (const k of ["age", "height", "weight", "bodyFat", "activity", "mealPlan", "goal", "deficit", "targetWeight", "targetDate"]) {
      if (profile[k] != null) form.elements[k].value = profile[k];
    }
    renderProfileResult();
  }
  setSeg($("#sex-seg"), "sex", formSex);
  syncGoalFields();
}

$("#profile-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const el = e.target.elements;
  profile = {
    sex: formSex,
    age: +el.age.value,
    height: +el.height.value,
    weight: +el.weight.value,
    bodyFat: el.bodyFat.value ? +el.bodyFat.value : null,
    activity: +el.activity.value,
    mealPlan: el.mealPlan.value,
    goal: el.goal.value,
    deficit: +el.deficit.value,
    targetWeight: +el.targetWeight.value > 0 ? +el.targetWeight.value : null,
    targetDate: el.targetDate.value || null,
    autoCalib: profile?.autoCalib, // 页面上单独开关，保存档案时保留
  };
  store.set("dt_profile", profile);
  // 档案里改了体重，也记到体重趋势里（今天）
  const latest = weightList().at(-1);
  if (!latest || latest.kg !== profile.weight) saveWeight(dateKey(new Date()), profile.weight);
  renderWeight();
  renderProfileResult();
  toast("已保存");
  $("#profile-result").scrollIntoView({ behavior: "smooth" });
});

// 按顿数说明每顿该吃多少
function mealPlanNote(t) {
  const meals = mealNames();
  const kcal = r0(t.kcal / meals.length);
  const p = r0(t.p / meals.length);
  let txt = `<p class="note">一天 ${meals.length} 顿（${meals.join("、")}），每顿约 <b>${kcal} kcal</b>、蛋白质约 <b>${p}g</b>。`;
  if (meals.length === 2) {
    txt += `两餐每顿的量会比较大，建议每顿先吃蛋白质和蔬菜、再吃主食，更容易吃饱也不容易超。`;
  }
  return txt + "</p>";
}

function renderProfileResult() {
  const t = calcTargets(profile);
  let note = "";
  if (profile.goal === "lose") {
    const { weight, targetWeight: tw, targetDate, height } = profile;
    const bd = t.byDate;
    // 已安排的零食日会把达成时间往后推
    const delay = snackDelayDays(t);
    const nSnack = upcomingSnacks().length;
    const { extra } = snackBudget(t);
    const snackTxt = delay ? `（已算上安排好的 ${nSnack} 个零食日）` : "";
    const eta = t.etaDays ? fmtDate(dateAfter(t.etaDays + delay)) : null;

    if (tw && tw >= weight) {
      note += `<p class="note">目标体重不低于当前体重，如果只是想保持，可以把目标改成「保持体重」。</p>`;
    } else if (bd && bd.invalid) {
      note += `<p class="note warn">期望日期太近了（至少要一周以后），先按下面选的减重速度计算。</p>`;
    } else if (bd) {
      note += `<p class="note">还有 <b>${bd.days} 天</b>，要在 <b>${fmtDate(parseDate(targetDate))}</b> 前从 ${weight} kg 减到 <b>${tw} kg</b>，每天需要少吃约 <b>${bd.needed} kcal</b>。</p>`;
      if (bd.tooFast || t.clamped) {
        const why = bd.tooFast ? "每周会减掉超过体重 1% 的重量，容易掉肌肉、反弹" : "每天吃的会低于基础代谢";
        note += `<p class="note warn">这个速度太快了（${why}）。已按安全的最快速度安排：每天少吃 ${t.realDeficit} kcal，预计 <b>${eta}</b> 前后达到${snackTxt}。想准时达到，可以把日期往后推，或者多加一些运动。</p>`;
      } else {
        note += `<p class="note">已按这个安排每日摄入 <b>${t.kcal} kcal</b>，每周约减 ${t.weeklyLoss} kg。</p>`;
        // 零食日的额外热量不均摊，会把达成时间往后推
        if (delay && t.etaDays + delay > bd.days) {
          note += `<p class="note warn">安排了 ${nSnack} 个零食日（每个 +${extra} kcal），大约在 <b>${eta}</b> 前后达到，比期望晚 ${t.etaDays + delay - bd.days} 天。想准时，可以少安排一两个零食日，或者在锻炼日多练一会儿。</p>`;
        } else if (delay) {
          note += `<p class="note">算上安排好的 ${nSnack} 个零食日，时间也来得及 👍</p>`;
        } else {
          note += `<p class="note">时间上来得及 👍 安排零食日会让进度稍微慢一点，可以在「计划」页看到影响。</p>`;
        }
      }
    } else {
      note += `<p class="note">每天约有 <b>${t.realDeficit} kcal</b> 热量缺口，预计每周减重约 <b>${t.weeklyLoss} kg</b>${eta ? `，大约 <b>${eta}</b> 前后达到 ${tw} kg${snackTxt}` : ""}（实际会受水分等因素波动）。</p>`;
      if (t.clamped) {
        note += `<p class="note warn">你选的减重速度会让每日摄入低于基础代谢或安全下限，已自动调整到 ${t.kcal} kcal。想加快速度，建议增加运动，而不是继续少吃。</p>`;
      }
    }

    const minW = r1(18.5 * (height / 100) ** 2);
    if (tw && tw < minW) {
      note += `<p class="note warn">目标体重对应的 BMI 低于 18.5（${minW} kg 以下算偏瘦），建议设得高一些。</p>`;
    }
    if (tw && tw < weight) {
      note += `<p class="note muted">建议每周称一次体重并在这里更新，剩余天数和每日热量会自动重新计算。</p>`;
    }
  }
  $("#profile-result").innerHTML = `
    <h2>你的每日目标</h2>
    <div class="result-grid">
      <div><small>基础代谢 BMR</small><b>${t.bmr} kcal</b></div>
      <div><small>每日总消耗 TDEE${t.tdee !== t.tdeeFormula ? "（已校准）" : ""}</small><b>${t.tdee} kcal</b></div>
      <div><small>每日摄入目标</small><b>${t.kcal} kcal</b></div>
      <div><small>BMI</small><b>${t.bmi}</b></div>
      <div><small>蛋白质</small><b>${t.p} g</b></div>
      <div><small>碳水</small><b>${t.c} g</b></div>
      <div><small>脂肪</small><b>${t.f} g</b></div>
      <div><small>计算公式</small><b style="font-size:13px">${t.formula}</b></div>
    </div>
    ${calibNote(t)}
    ${mealPlanNote(t)}
    ${note}`;
  $("#profile-result").classList.remove("hidden");
}

// 开关自动校准
$("#profile-result").addEventListener("click", (e) => {
  if (e.target.id !== "calib-toggle") return;
  profile.autoCalib = profile.autoCalib === false;
  store.set("dt_profile", profile);
  renderProfileResult();
  toast(profile.autoCalib ? "已采用校准后的消耗" : "已改回只用公式");
});

// ============ 外观：跟随系统 / 浅色 / 深色 ============
function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  else delete root.dataset.theme;
  // 手机状态栏颜色：手动选了就固定，跟随系统时按系统切换
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const colors = { light: "#2f9e6e", dark: "#111513" };
  const modes = theme === "light" || theme === "dark" ? [theme] : ["light", "dark"];
  for (const mode of modes) {
    const m = document.createElement("meta");
    m.name = "theme-color";
    m.content = colors[mode];
    if (modes.length > 1) m.media = `(prefers-color-scheme: ${mode})`;
    document.head.appendChild(m);
  }
  setSeg($("#theme-seg"), "theme", theme);
}
$("#theme-seg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  store.set("dt_theme", b.dataset.theme);
  applyTheme(b.dataset.theme);
});
applyTheme(store.get("dt_theme", "auto"));

// ============ 备份：导出 / 导入 ============
// 所有数据都存在 dt_ 开头的 localStorage 键里，整体导出、整体导入
const DATA_KEYS = ["dt_profile", "dt_logs", "dt_custom", "dt_plan", "dt_done", "dt_snack", "dt_weights"];

$("#export-data").addEventListener("click", () => {
  const data = {};
  for (const k of DATA_KEYS) {
    const v = localStorage.getItem(k);
    if (v !== null) data[k] = JSON.parse(v);
  }
  const blob = new Blob([JSON.stringify({ app: "轻食记", version: 2, exportedAt: new Date().toISOString(), data }, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `轻食记备份-${dateKey(new Date())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$("#import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let json;
  try {
    json = JSON.parse(await file.text());
  } catch {
    return toast("这不是有效的备份文件");
  }
  // 兼容最早版本的导出格式 { profile, logs, customFoods }
  const data = json.data || {
    ...(json.profile && { dt_profile: json.profile }),
    ...(json.logs && { dt_logs: json.logs }),
    ...(json.customFoods && { dt_custom: json.customFoods }),
  };
  const keys = Object.keys(data).filter((k) => DATA_KEYS.includes(k));
  if (!keys.length) return toast("备份文件里没有找到数据");
  const days = data.dt_logs ? Object.keys(data.dt_logs).length : 0;
  const ws = data.dt_weights ? Object.keys(data.dt_weights).length : 0;
  if (!confirm(`将导入：${days} 天的饮食记录、${ws} 条体重记录${data.dt_profile ? "、个人档案" : ""}。\n这台设备上现有的数据会被替换，确定吗？`)) return;
  for (const k of DATA_KEYS) localStorage.removeItem(k);
  for (const k of keys) localStorage.setItem(k, JSON.stringify(data[k]));
  alert("导入完成，页面将刷新。");
  location.reload();
});

// ============ 启动 ============
// 旧版本把目标体重存在计划里，迁移到档案
{
  const { targetWeight: oldTw, ...rest } = store.get("dt_plan", {});
  if (oldTw !== undefined) {
    if (profile && oldTw && !profile.targetWeight) {
      profile.targetWeight = oldTw;
      store.set("dt_profile", profile);
    }
    store.set("dt_plan", rest); // 迁移一次后就从计划里去掉
  }
}
initPlan();
initWeight();
initRecognize();

// 离线缓存（只在 https 或 localhost 下可用）
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
goto(profile ? "today" : "profile");
