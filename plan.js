// ============ 一周锻炼日 / 零食日规划 ============
// 本文件只定义函数，在 app.js 之前加载；由 app.js 调用 initPlan()。

const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

// 旧版本按“天数”自动排的方案，只用于把旧设置迁移成具体星期（0 = 周一）
const LEGACY_PATTERNS = { 2: [1, 4], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };

const WORKOUTS = {
  gym: {
    A: { title: "力量训练 A", min: 45, met: 5, items: ["杠铃/高脚杯深蹲 3×10", "哑铃卧推 3×10", "坐姿划船 3×12", "平板支撑 3×30秒"] },
    B: { title: "力量训练 B", min: 45, met: 5, items: ["罗马尼亚硬拉 3×10", "哑铃肩推 3×10", "高位下拉 3×12", "臀桥 3×15"] },
  },
  home: {
    A: { title: "居家力量 A", min: 35, met: 4.5, items: ["徒手深蹲 3×15", "俯卧撑（可跪姿）3×8-12", "臀桥 3×15", "平板支撑 3×30秒"] },
    B: { title: "居家力量 B", min: 35, met: 4.5, items: ["交替弓步蹲 3×10/腿", "弹力带/毛巾划船 3×12", "超人式 3×12", "侧平板 3×20秒/侧"] },
  },
  cardio: { title: "有氧训练", min: 40, met: 6, items: ["快走、慢跑、椭圆机或骑车 30-40 分钟", "强度：能说话但唱不了歌", "时间紧可换成 HIIT 20 分钟"] },
  rest: { title: "休息 / 轻活动", min: 0, met: 0, items: ["散步 6000-8000 步", "拉伸放松 10 分钟"] },
};

const DEFAULT_PLAN = { trainDays: [0, 2, 4], location: "home" };

let planCfg = null;
let doneMap = null; // { "2026-11-30": {...} } 记录哪天练了什么
let snackSet = null; // 自己选的零食日（具体日期），不再每周固定
let planWeekOffset = 0; // 计划页正在看第几周（0 = 本周）

function loadPlan() {
  const { days, snackDay, ...saved } = store.get("dt_plan", {}); // 旧版的“每周固定零食日”不再使用
  if (!saved.trainDays && LEGACY_PATTERNS[days]) saved.trainDays = LEGACY_PATTERNS[days]; // 兼容旧设置
  planCfg = { ...DEFAULT_PLAN, ...saved };
  doneMap = store.get("dt_done", {});
  snackSet = new Set(store.get("dt_snack", []));
}

function toggleSnack(key) {
  if (snackSet.has(key)) snackSet.delete(key);
  else snackSet.add(key);
  store.set("dt_snack", [...snackSet].sort());
}

const monIndex = (d) => (d.getDay() + 6) % 7;

function weekStart(d) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - monIndex(s));
  return s;
}

// 生成一周 7 天的类型安排（不含热量）
function weekLayout() {
  const trainIdx = [...planCfg.trainDays].sort((a, b) => a - b);
  const layout = Array(7).fill("rest");
  // 力量 A / 有氧 / 力量 B 交替；只练 1-2 天时都做力量（减脂期保肌肉最重要）
  const n = trainIdx.length;
  const seq = n <= 2 ? ["A", "B"] : ["A", "cardio", "B", "cardio", "A", "cardio", "B"];
  trainIdx.forEach((d, i) => (layout[d] = seq[i]));
  return { layout };
}

function workoutOf(type) {
  if (type === "A" || type === "B") return WORKOUTS[planCfg.location][type];
  return WORKOUTS[type];
}

// 零食日：当天额外加热量，其余日子保持原目标不变（不均摊）
function snackBudget(tg) {
  const extra = Math.min(400, Math.max(200, Math.round((tg.kcal * 0.2) / 50) * 50));
  return { extra, normal: tg.kcal, snackKcal: tg.kcal + extra };
}

// 从今天起已安排的零食日
function upcomingSnacks() {
  const today = dateKey(new Date());
  return [...snackSet].filter((k) => k >= today).sort();
}

// 已安排的零食日会让达成目标推迟几天（每个零食日多吃的热量，需要额外几天的缺口来抵消）
function snackDelayDays(tg) {
  if (!profile || profile.goal !== "lose" || !tg.etaDays || !tg.realDeficit) return 0;
  const n = upcomingSnacks().length;
  return n ? Math.ceil((n * snackBudget(tg).extra) / tg.realDeficit) : 0;
}

// 某一天的计划 + 当天目标（今日页使用）
function dayPlan(date, tg) {
  const { layout } = weekLayout();
  const i = monIndex(date);
  const type = layout[i];
  const isSnack = snackSet.has(dateKey(date));
  let target = tg;
  if (tg) {
    const b = snackBudget(tg);
    const kcal = isSnack ? b.snackKcal : b.normal;
    const delta = kcal - tg.kcal;
    // 热量的增减主要落在碳水和脂肪上，蛋白质目标不变
    target = { ...tg, kcal, c: Math.max(50, r0(tg.c + (delta * 0.6) / 4)), f: r0(tg.f + (delta * 0.4) / 9) };
  }
  return { type, isSnack, workout: workoutOf(type), target };
}

function burnKcal(w) {
  return profile ? r0((w.met * 3.5 * profile.weight * w.min) / 200) : 0;
}

// ============ 计划页渲染 ============
function renderPlan() {
  loadPlan();
  const form = $("#plan-form");
  $$("#train-days button").forEach((b) => b.classList.toggle("on", planCfg.trainDays.includes(+b.dataset.wd)));
  $("#train-count").textContent = planCfg.trainDays.length ? `（每周 ${planCfg.trainDays.length} 天）` : "（还没选）";
  form.elements.location.value = planCfg.location;

  const box = $("#plan-week");
  if (!profile) {
    box.innerHTML = `<div class="card"><p>先在「我的」里填写档案，才能生成计划。</p><button class="primary" data-goto="profile">去填写</button></div>`;
    return;
  }

  const tg = calcTargets(profile);
  const b = snackBudget(tg);
  const start = weekStart(new Date());
  start.setDate(start.getDate() + planWeekOffset * 7);
  const todayKey = dateKey(new Date());

  // 目标体重 / 日期（在「我的」里设置）
  let goalHtml = "";
  const tw = profile.targetWeight;
  if (profile.goal === "lose" && tw && tw < profile.weight && tg.etaDays) {
    const toLose = profile.weight - tw;
    const eta = fmtDate(dateAfter(tg.etaDays + snackDelayDays(tg))); // 与「我的」页同一算法
    const dateTxt = profile.targetDate && tg.byDate && !tg.byDate.invalid ? `，期望 ${fmtDate(parseDate(profile.targetDate))}` : "";
    goalHtml = `<p class="note">目标 <b>${tw} kg</b>${dateTxt}：还需减 ${r1(toLose)} kg，按每周约 ${tg.weeklyLoss} kg，预计 <b>${eta}</b> 前后达到${
      snackDelayDays(tg) ? "（已算上安排好的零食日）" : ""
    }。</p>`;
  } else if (profile.goal === "lose" && !tw) {
    goalHtml =`<p class="note">在「我的」里填上目标体重和期望日期，会按日期帮你安排每天吃多少。</p>`;
  }

  // 活动量与锻炼天数是否匹配
  const nDays = planCfg.trainDays.length;
  const suggestAct = nDays >= 6 ? 1.725 : nDays >= 3 ? 1.55 : nDays >= 1 ? 1.375 : 1.2;
  let actNote = "";
  if (nDays && Math.abs(profile.activity - suggestAct) > 0.01) {
    const names = { 1.2: "久坐", 1.375: "轻度", 1.55: "中度", 1.725: "高强度" };
    actNote = `<p class="note">你在档案里选的活动量是「${names[profile.activity]}」，按这个计划每周练 ${nDays} 天，更接近「${names[suggestAct]}」。等坚持一两周后再去「我的」里改，每日热量目标会跟着更新。</p>`;
  }

  // 零食日对进度的影响
  const upcoming = upcomingSnacks();
  const delay = snackDelayDays(tg);
  const overNote =
    profile.goal === "lose" && upcoming.length
      ? `<p class="note">接下来安排了 <b>${upcoming.length} 个零食日</b>，每个额外 ${b.extra} kcal（不从其他日子扣），一共约少减 ${r0(
          ((upcoming.length * b.extra) / 7700) * 1000
        )}g${delay ? `，达成目标大约晚 ${delay} 天` : ""}。</p>`
      : "";

  const { layout } = weekLayout();

  // 力量训练连着两天时提醒（同一肌群需要 48 小时左右恢复）
  const isStr = (t) => t === "A" || t === "B";
  const backToBack = layout.some((t, i) => isStr(t) && isStr(layout[(i + 1) % 7]));
  const tipNote = !nDays
    ? `<p class="note">还没选锻炼日，在上面点选你有空的日子。</p>`
    : backToBack
    ? `<p class="note">有两天力量训练挨在一起，第二天如果还酸，可以换成有氧或者降低强度。</p>`
    : "";
  const daysHtml = layout
    .map((type, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = dateKey(d);
      const isToday = key === todayKey;
      const past = key < todayKey;
      const w = workoutOf(type);
      const isSnack = snackSet.has(key);
      const kcal = isSnack ? b.snackKcal : b.normal;
      const training = type !== "rest";
      const done = doneMap[key];
      const eaten = r0(dayTotals(logs[key] || []).kcal);
      const icon = type === "rest" ? "😌" : type === "cardio" ? "🏃" : "🏋️";
      return `<div class="day ${isToday ? "today" : ""} ${isSnack ? "snack" : ""}">
        <div class="day-head">
          <div><b>${WEEKDAYS[i]}</b> <span class="muted">${d.getMonth() + 1}/${d.getDate()}</span>
            ${isToday ? '<span class="tag">今天</span>' : ""}
            ${isSnack ? '<span class="tag snack-tag">🍰 零食日</span>' : ""}</div>
          <div class="muted">${kcal} kcal${eaten ? ` · 已吃 ${eaten}` : ""}</div>
        </div>
        <div class="day-title">${icon} ${training ? "计划：" : ""}${w.title}${training && !done ? ` <span class="muted">· ${w.min} 分钟 · 约消耗 ${burnKcal(w)} kcal</span>` : ""}</div>
        ${done ? logBoxHtml(done) : `<ul class="day-items">${w.items.map((x) => `<li>${x}</li>`).join("")}</ul>`}
        <div class="day-actions">
          ${past || isToday
            ? `<button class="done-btn ${done ? "on" : ""}" data-log="${key}">${
                done ? "✏️ 修改记录" : training ? "记录训练" : "加练了？记录一下"
              }</button>`
            : ""}
          <button class="done-btn snack-btn ${isSnack ? "on" : ""}" data-snack="${key}">${isSnack ? "取消零食日" : "🍰 设为零食日"}</button>
        </div>
      </div>`;
    })
    .join("");

  // 本周完成情况
  const trainKeys = layout
    .map((t, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return [t, dateKey(d)]; })
    .filter(([t]) => t !== "rest");
  const weekKeys = layout.map((_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return dateKey(d); });
  const doneCount = weekKeys.filter((k) => doneMap[k]).length; // 包括休息日加练
  const weekBurn = weekKeys.reduce((s, k) => s + (typeof doneMap[k] === "object" ? logBurn(doneMap[k]) : 0), 0);
  const weekSnacks = weekKeys.filter((k) => snackSet.has(k)).length;

  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const weekName = planWeekOffset === 0 ? "本周" : planWeekOffset === 1 ? "下周" : planWeekOffset === -1 ? "上周" : `${start.getMonth() + 1}/${start.getDate()} 那周`;

  box.innerHTML = `
    <div class="card">
      <div class="week-nav">
        <button data-week="-1" ${planWeekOffset <= -8 ? "disabled" : ""}>‹</button>
        <div><b>${weekName}</b> <span class="muted">${start.getMonth() + 1}/${start.getDate()} - ${end.getMonth() + 1}/${end.getDate()}</span></div>
        <button data-week="1" ${planWeekOffset >= 12 ? "disabled" : ""}>›</button>
      </div>
      <div class="result-grid">
        <div><small>锻炼完成</small><b>${doneCount} / ${trainKeys.length} 次</b>${weekBurn ? `<small>约消耗 ${weekBurn} kcal</small>` : ""}</div>
        <div><small>零食日</small><b>${weekSnacks ? `${weekSnacks} 天 · 每天 +${b.extra}` : "没有安排"}</b></div>
        <div><small>平时每日热量</small><b>${b.normal} kcal</b></div>
        <div><small>零食日热量</small><b>${b.snackKcal} kcal</b></div>
      </div>
      ${tipNote}${goalHtml}${overNote}${actNote}
    </div>
    <div class="card">
      <h2>${weekName}日程</h2>
      <p class="muted">想放松的那天点「设为零食日」，那天的热量目标会多 ${b.extra} kcal。</p>
      ${daysHtml}
    </div>
    <div class="card">
      <h2>零食日怎么吃</h2>
      <ul class="tips">
        <li class="info">额外的 <b>${b.extra} kcal</b> 大约是：一块奶油蛋糕（350），或一支冰淇淋 + 一小把坚果（${r0(207 * 0.8 + 150)}），或一杯全糖奶茶（275）。</li>
        <li class="info">不用每周都安排，嘴馋、聚餐、过节的时候再用。</li>
        <li class="info">放在锻炼日、白天吃，提前想好吃什么，吃完就结束，别变成一整天的放纵。</li>
        <li class="info">蛋白质目标照常完成，零食是额外加的，不是拿来替代正餐的。</li>
      </ul>
    </div>`;

  box.querySelectorAll("[data-log]").forEach((btn) => btn.addEventListener("click", () => openWorkout(btn.dataset.log)));
  box.querySelectorAll("[data-snack]").forEach((btn) =>
    btn.addEventListener("click", () => {
      toggleSnack(btn.dataset.snack);
      renderPlan();
    })
  );
  box.querySelectorAll("[data-week]").forEach((btn) =>
    btn.addEventListener("click", () => {
      planWeekOffset += +btn.dataset.week;
      renderPlan();
    })
  );
}

// ============ 训练记录 ============
// doneMap[日期] = { strength: 分钟, cardio: 分钟, intensity: "low"|"mid"|"high", note: "..." }
// 旧版本只存 true（只标记了完成，没有细节）
const CARDIO_MET = { low: 3.5, mid: 6, high: 8.5 };
const INTENSITY_NAME = { low: "低强度", mid: "中强度", high: "高强度" };
const STRENGTH_MET = 5;
const EXERCISE_CHIPS = ["深蹲", "硬拉", "卧推", "划船", "高位下拉", "肩推", "臀桥", "腿举", "卷腹", "平板支撑", "跑步机", "椭圆机", "动感单车", "爬坡走", "跳绳", "游泳"];

function logBurn(log) {
  if (!profile || typeof log !== "object") return 0;
  const perMin = (met) => (met * 3.5 * profile.weight) / 200;
  return r0((log.strength || 0) * perMin(STRENGTH_MET) + (log.cardio || 0) * perMin(CARDIO_MET[log.intensity] || 6));
}

function logBoxHtml(log) {
  if (typeof log !== "object") return `<div class="log-box">✓ 已完成（没有详细记录）</div>`;
  const parts = [];
  if (log.strength) parts.push(`🏋️ 无氧 ${log.strength} 分钟`);
  if (log.cardio) parts.push(`🏃 有氧 ${log.cardio} 分钟（${INTENSITY_NAME[log.intensity]}）`);
  const burn = logBurn(log);
  return `<div class="log-box">
    <div>✅ ${parts.join(" + ") || "已完成"}${burn ? ` · 约消耗 ${burn} kcal` : ""}</div>
    ${log.note ? `<div class="log-note">${escapeHtml(log.note)}</div>` : ""}
  </div>`;
}

let workoutKey = null;

function openWorkout(key) {
  workoutKey = key;
  const f = $("#workout-form");
  f.reset();
  const log = doneMap[key];
  if (typeof log === "object") {
    f.strength.value = log.strength || "";
    f.cardio.value = log.cardio || "";
    f.intensity.value = log.intensity || "mid";
    f.note.value = log.note || "";
  }
  const [, m, d] = key.split("-");
  $("#workout-title").textContent = `记录训练 · ${+m}月${+d}日`;
  $("#workout-delete").classList.toggle("hidden", !log);
  updateWorkoutBurn();
  $("#workout-sheet").classList.remove("hidden");
}

function readWorkoutForm() {
  const f = $("#workout-form");
  const num = (v) => Math.max(0, Math.round(parseFloat(v) || 0));
  return { strength: num(f.strength.value), cardio: num(f.cardio.value), intensity: f.intensity.value, note: f.note.value.trim() };
}

function updateWorkoutBurn() {
  const burn = logBurn(readWorkoutForm());
  $("#workout-burn").textContent = burn ? `估算消耗约 ${burn} kcal（只做参考，不会加到每日热量目标里）` : "";
}

function closeWorkout() {
  $("#workout-sheet").classList.add("hidden");
}

function initWorkoutSheet() {
  $("#exercise-chips").innerHTML = EXERCISE_CHIPS.map((x) => `<button type="button">${x}</button>`).join("");
  $("#exercise-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const ta = $("#workout-form").note;
    ta.value = (ta.value && !ta.value.endsWith("\n") ? ta.value + "\n" : ta.value) + b.textContent + " ";
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  $("#workout-form").addEventListener("input", updateWorkoutBurn);
  $("#workout-form").addEventListener("change", updateWorkoutBurn);
  $("#workout-cancel").addEventListener("click", closeWorkout);
  $("#workout-sheet").addEventListener("click", (e) => {
    if (e.target.id === "workout-sheet") closeWorkout();
  });
  $("#workout-delete").addEventListener("click", () => {
    if (!confirm("删除这天的训练记录？")) return;
    delete doneMap[workoutKey];
    store.set("dt_done", doneMap);
    closeWorkout();
    renderPlan();
  });
  $("#workout-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const log = readWorkoutForm();
    if (!log.strength && !log.cardio && !log.note) return toast("填一下练了多久或练了什么");
    doneMap[workoutKey] = log;
    store.set("dt_done", doneMap);
    closeWorkout();
    toast("训练已记录 💪");
    renderPlan();
  });
}

function initPlan() {
  loadPlan();
  initWorkoutSheet();
  $("#plan-form").addEventListener("change", (e) => {
    const el = e.currentTarget.elements;
    planCfg = {
      trainDays: planCfg.trainDays,
      location: el.location.value,
    };
    store.set("dt_plan", planCfg);
    renderPlan();
  });
  $("#plan-form").addEventListener("submit", (e) => e.preventDefault());
  $("#train-days").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const wd = +b.dataset.wd;
    const set = new Set(planCfg.trainDays);
    if (set.has(wd)) set.delete(wd);
    else set.add(wd);
    planCfg = { ...planCfg, trainDays: [...set].sort((a, c) => a - c) };
    store.set("dt_plan", planCfg);
    renderPlan();
  });
}
