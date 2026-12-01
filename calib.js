// ============ 按实际体重变化校准每日消耗 ============
// 公式算出的 TDEE 只是估计，个人差异常有 ±10~20%。
// 有了一段时间的饮食记录和体重记录，就能反推出真实消耗：
//   实际消耗 ≈ 平均每日摄入 − 体重变化速度(kg/天) × 7700
// 体重用线性回归取趋势，减少每天喝水、排便带来的波动。

const CALIB = {
  window: 28, // 最多看最近 28 天
  minSpan: 14, // 体重记录至少跨 14 天
  minWeighIns: 3, // 至少 3 次称重
  coverage: 0.8, // 这段时间至少 80% 的天记了饮食
  minDayKcal: 500, // 一天记的少于这个数，当作没记全，不算
  skipFirst: 7, // 刚开始记录的头 7 天掉的多是水分，不参与计算
  // 漏记饮食是最常见的误差，会让算出的消耗偏低，所以往下调更保守
  maxHigh: 0.35, // 实测比公式高 35% 以上：多半是体重受水分影响，不采用
  maxLow: 0.2, // 实测比公式低 20% 以上：多半是漏记了，不采用
  adjHigh: 0.2, // 最多上调 20%
  adjLow: 0.1, // 最多下调 10%
};

function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

function calibration(formulaTdee) {
  const on = !profile || profile.autoCalib !== false;
  const today = dateKey(new Date());
  const logKeys = Object.keys(logs)
    .filter((k) => logs[k].length)
    .sort();

  // 起点：最近 28 天，且跳过开始记录后的头一周
  let start = dateKey(dateAfter(-CALIB.window));
  if (logKeys.length) {
    const d = parseDate(logKeys[0]);
    d.setDate(d.getDate() + CALIB.skipFirst);
    if (dateKey(d) > start) start = dateKey(d);
  }

  const ws = weightList().filter((w) => w.key >= start && w.key <= today);
  const first = ws[0]?.key;
  const last = ws.at(-1)?.key;
  const span = ws.length ? daysBetween(first, last) : 0;

  // 两次称重之间每天吃的，决定了体重的变化（最后一次称重当天吃的还没体现出来）
  const intakes = [];
  for (let i = 0; i < span; i++) {
    const d = parseDate(first);
    d.setDate(d.getDate() + i);
    const kcal = dayTotals(logs[dateKey(d)] || []).kcal;
    if (kcal >= CALIB.minDayKcal) intakes.push(kcal);
  }
  const logged = intakes.length;
  const base = { on, span, logged, weighIns: ws.length };

  if (ws.length < CALIB.minWeighIns || span < CALIB.minSpan || logged < span * CALIB.coverage) {
    return { ...base, status: "insufficient" };
  }

  // 体重趋势：最小二乘直线的斜率（kg/天）
  const xs = ws.map((w) => daysBetween(first, w.key));
  const ys = ws.map((w) => w.kg);
  const mx = xs.reduce((a, b) => a + b) / xs.length;
  const my = ys.reduce((a, b) => a + b) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  const slope = num / den;

  const avgIntake = intakes.reduce((a, b) => a + b) / logged;
  const measured = avgIntake - slope * 7700;
  const ratio = measured / formulaTdee;
  const info = { ...base, avgIntake: r0(avgIntake), weeklyChange: r1(slope * 7), measured: r0(measured) };

  if (ratio > 1 + CALIB.maxHigh || ratio < 1 - CALIB.maxLow) return { ...info, status: "outlier", low: ratio < 1 };

  // 数据越久越可信：14 天采用一半差距，28 天全部采用
  const trust = 0.5 + 0.5 * Math.min(1, (span - CALIB.minSpan) / (CALIB.window - CALIB.minSpan));
  const adj = Math.max(-CALIB.adjLow, Math.min(CALIB.adjHigh, (ratio - 1) * trust));
  return { ...info, status: "ok", factor: 1 + adj, trust: r0(trust * 100) };
}

// 我的页里的校准说明
function calibNote(t) {
  const c = t.calib;
  let html = "";
  if (c.status === "insufficient") {
    const need = [];
    if (c.weighIns < CALIB.minWeighIns || c.span < CALIB.minSpan) need.push(`体重记录跨度 ${c.span}/${CALIB.minSpan} 天（每周称 2 次左右就够）`);
    if (c.span && c.logged < c.span * CALIB.coverage) need.push(`这段时间记了饮食的天数 ${c.logged}/${Math.ceil(c.span * CALIB.coverage)} 天`);
    html = `<p class="note muted">📐 <b>自动校准</b>：坚持记录两周饮食和体重后，会按你的实际体重变化算出真实消耗，自动修正每日目标。目前还差：${need.join("；") || "再坚持几天"}。刚开始记录的头一周掉的多是水分，不计入。</p>`;
  } else if (c.status === "outlier") {
    html = `<p class="note warn">📐 <b>自动校准暂停</b>：按最近 ${c.span} 天的记录（平均每天吃 ${c.avgIntake} kcal，体重每周 ${fmtChange(c.weeklyChange)}），实际消耗约 ${c.measured} kcal，和公式估计差太多，${c.low ? "可能有几顿没记上（零食、饮料、油也算）" : "可能体重受水分影响较大"}，先不采用。记录完整一段时间后会自动恢复。</p>`;
  } else {
    const diff = t.tdee - t.tdeeFormula;
    const dir = Math.abs(diff) < 50 ? "和公式估计差不多 👍" : diff > 0 ? `比公式估计<b>多 ${diff} kcal</b>` : `比公式估计<b>少 ${-diff} kcal</b>`;
    html = `<p class="note">📐 <b>${c.on ? "已按实际数据校准" : "实际消耗测算"}</b>：最近 ${c.span} 天平均每天吃 ${c.avgIntake} kcal，体重每周 ${fmtChange(c.weeklyChange)}，推算实际消耗约 ${c.measured} kcal。${
      c.on ? `每日消耗按 <b>${t.tdee} kcal</b> 计算，${dir}${c.trust < 100 ? `（数据还不满 4 周，先采用 ${c.trust}% 的差距）` : ""}${t.tdee < t.tdeeFormula ? "。往下调最多 10%，如果觉得是漏记造成的，可以改回只用公式" : ""}。` : `目前没有采用，仍按公式 ${t.tdeeFormula} kcal 计算。`
    } <button type="button" class="link-btn" id="calib-toggle">${c.on ? "改回只用公式" : "采用校准"}</button></p>`;
  }
  return html;
}

function fmtChange(kgPerWeek) {
  if (kgPerWeek < 0) return `减 ${-kgPerWeek} kg`;
  if (kgPerWeek > 0) return `增 ${kgPerWeek} kg`;
  return "基本不变";
}
