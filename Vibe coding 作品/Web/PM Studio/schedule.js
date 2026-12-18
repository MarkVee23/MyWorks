// 排程引擎：關鍵路徑法（CPM）、工作日曆、甘特圖與燃盡圖 SVG
(function () {
  const DAY = 86400000;
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtShort = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
  const parseDate = (s) => { const m = String(s || "").match(/(\d{4})-(\d{1,2})-(\d{1,2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

  function cmpCode(a, b) {
    const x = String(a).split("."), y = String(b).split(".");
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === undefined) return -1; if (y[i] === undefined) return 1;
      const d = (parseInt(x[i]) || 0) - (parseInt(y[i]) || 0);
      if (d) return d; if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    }
    return 0;
  }
  const levelOf = (code) => String(code).split(".").filter((s) => s !== "" && s !== "0").length || 1;
  const isLeaf = (items, code) => !items.some((o) => o.code !== code && o.code.startsWith(code + "."));

  // 工作日曆：index 0 = 第一個工作天
  function makeCalendar(startStr, skipWeekends, holidaysStr) {
    const start = parseDate(startStr) || new Date(new Date().toDateString());
    const hol = new Set(String(holidaysStr || "").split(/[\s,，]+/).map(parseDate).filter(Boolean).map(fmt));
    const days = [];
    const isWork = (d) => !(skipWeekends && (d.getDay() === 0 || d.getDay() === 6)) && !hol.has(fmt(d));
    let cur = new Date(start);
    function ensure(n) {
      let guard = 0;
      while (days.length <= n && guard++ < 20000) { if (isWork(cur)) days.push(new Date(cur)); cur = new Date(cur.getTime() + DAY); }
    }
    return {
      start, isWork,
      dateOf(i) { ensure(Math.max(0, i)); return days[Math.max(0, i)]; },
      indexOf(date) { // 該日（含）之前完成的工作天數
        if (!date) return null; let n = 0; ensure(0);
        while (true) { ensure(n); if (days[n] > date) return n; n++; if (n > 20000) return n; }
      },
    };
  }

  function parsePred(p) {
    const m = String(p).trim().match(/^([\w.\-]+)\s*(?:([+-])\s*(\d+))?$/);
    if (!m) return null;
    return { code: m[1], lag: m[2] ? (m[2] === "-" ? -1 : 1) * +m[3] : 0 };
  }

  function compute(project) {
    const items = [...(project.wbs?.items || [])].sort((a, b) => cmpCode(a.code, b.code));
    const sch = project.schedule || {};
    const tasks = sch.tasks || {};
    const cal = makeCalendar(sch.startDate || project.startDate, sch.skipWeekends !== false, sch.holidays);
    const errors = [];
    const leaves = items.filter((w) => isLeaf(items, w.code));
    const leafSet = new Set(leaves.map((w) => w.code));
    const node = {};
    leaves.forEach((w) => {
      const t = tasks[w.code] || {};
      const preds = (t.predecessors || []).map(parsePred).filter(Boolean).filter((p) => {
        if (!leafSet.has(p.code)) { errors.push(`${w.code} 的前置「${p.code}」不是有效的工作包編碼，已忽略`); return false; }
        if (p.code === w.code) { errors.push(`${w.code} 不能以自己為前置`); return false; }
        return true;
      });
      node[w.code] = { code: w.code, duration: Math.max(0, Math.round(+t.duration || 0)), preds, succ: [] };
    });
    Object.values(node).forEach((n) => n.preds.forEach((p) => node[p.code].succ.push({ code: n.code, lag: p.lag })));
    // 拓樸排序
    const indeg = {}; Object.values(node).forEach((n) => (indeg[n.code] = n.preds.length));
    const q = Object.keys(indeg).filter((k) => !indeg[k]).sort(cmpCode); const order = [];
    while (q.length) { const c = q.shift(); order.push(c); node[c].succ.forEach((s) => { if (--indeg[s.code] === 0) q.push(s.code); }); }
    if (order.length < leaves.length) {
      const cyc = leaves.map((w) => w.code).filter((c) => !order.includes(c));
      errors.push(`偵測到循環相依：${cyc.join("、")}，這些工作的前置已暫時忽略`);
      cyc.forEach((c) => { node[c].preds = []; });
      cyc.forEach((c) => order.push(c));
    }
    order.forEach((c) => { const n = node[c]; n.es = Math.max(0, ...n.preds.map((p) => (node[p.code].ef ?? 0) + p.lag)); n.ef = n.es + n.duration; });
    const end = Math.max(0, ...Object.values(node).map((n) => n.ef));
    [...order].reverse().forEach((c) => { const n = node[c]; n.lf = n.succ.length ? Math.min(...n.succ.map((s) => node[s.code].ls - s.lag)) : end; n.ls = n.lf - n.duration; n.float = n.ls - n.es; n.critical = n.float <= 0; });

    const rows = items.map((w) => {
      const lvl = levelOf(w.code);
      if (leafSet.has(w.code)) {
        const n = node[w.code], t = tasks[w.code] || {};
        return { ...w, level: lvl, leaf: true, es: n.es, ef: n.ef, ls: n.ls, lf: n.lf, float: n.float, critical: n.critical, duration: n.duration,
          start: cal.dateOf(n.es), end: cal.dateOf(Math.max(n.es, n.ef - 1)), points: +t.points || 0, doneDate: t.doneDate || "", predecessors: t.predecessors || [], reason: t.reason || "" };
      }
      const kids = leaves.filter((l) => l.code.startsWith(w.code + ".")).map((l) => node[l.code]);
      const es = kids.length ? Math.min(...kids.map((k) => k.es)) : 0, ef = kids.length ? Math.max(...kids.map((k) => k.ef)) : 0;
      return { ...w, level: lvl, leaf: false, es, ef, duration: ef - es, start: cal.dateOf(es), end: cal.dateOf(Math.max(es, ef - 1)), critical: kids.some((k) => k.critical) };
    });
    return { rows, leaves: rows.filter((r) => r.leaf), end, cal, errors, startDate: cal.dateOf(0), finishDate: cal.dateOf(Math.max(0, end - 1)) };
  }

  const svgEl = (tag, attrs, inner = "") => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}>${inner}</${tag}>`;

  // 甘特圖：左側名稱、右側時間軸
  function ganttSVG(res, opt = {}) {
    const rowH = 26, headH = 46;
    const start = res.cal.start, last = res.finishDate || start;
    const span = Math.ceil((last - start) / DAY) + 1;
    let px, totalDays;
    if (opt.fitWidth) { totalDays = span + 2; px = Math.max(16, opt.fitWidth / totalDays); } // 自動填滿容器寬度（每天至少 16px，日期才放得下）
    else { px = opt.pxPerDay || 18; totalDays = Math.max(14, span + 7); }
    const W = Math.floor(totalDays * px), H = headH + res.rows.length * rowH + 10;
    const x = (d) => Math.round(((d - start) / DAY) * px);
    let g = "";
    for (let i = 0; i < totalDays; i++) {
      const d = new Date(start.getTime() + i * DAY);
      if (!res.cal.isWork(d)) g += svgEl("rect", { x: i * px, y: headH, width: px, height: H - headH, class: "g-off" });
      if (d.getDate() === 1 || i === 0) g += svgEl("text", { x: i * px + 3, y: 16, class: "g-month" }, `${d.getFullYear()}/${d.getMonth() + 1}`);
      if (d.getDay() === 1) g += svgEl("line", { x1: i * px, x2: i * px, y1: 22, y2: H, class: "g-week" });
      // 每天顯示日期（置中於當天欄位；字級隨縮放調整）
      g += svgEl("text", { x: i * px + px / 2, y: 38, "text-anchor": "middle", style: `font-size:${Math.max(7, Math.min(11, px * 0.72)).toFixed(1)}px`,
        class: "g-day" + (res.cal.isWork(d) ? "" : " off") }, d.getDate());
    }
    const today = new Date(new Date().toDateString());
    if (today >= start && today <= new Date(start.getTime() + totalDays * DAY))
      g += svgEl("line", { x1: x(today), x2: x(today), y1: 22, y2: H, class: "g-today" }) + svgEl("text", { x: x(today) + 3, y: H - 4, class: "g-today-t" }, "今天");
    const ypos = {};
    res.rows.forEach((r, i) => {
      const y = headH + i * rowH; ypos[r.code] = y;
      if (i % 2) g += svgEl("rect", { x: 0, y, width: W, height: rowH, class: "g-zebra" });
      const x1 = x(r.start), x2 = x(r.end) + px;
      if (r.leaf) {
        if (r.duration === 0) g += svgEl("path", { d: `M${x1} ${y + 6} l7 7 l-7 7 l-7 -7z`, class: "g-ms" });
        else {
          const cls = r.doneDate ? "g-bar done" : r.critical ? "g-bar crit" : "g-bar";
          g += svgEl("rect", { x: x1 + 1, y: y + 6, width: Math.max(4, x2 - x1 - 2), height: rowH - 12, rx: 3, class: cls }, `<title>${esc(r.code + " " + r.name)}\n${fmt(r.start)} → ${fmt(r.end)}（${r.duration} 天，浮時 ${r.float} 天）</title>`);
          if (r.float > 0 && opt.showFloat) {
            const fx2 = x(res.cal.dateOf(r.lf - 1)) + px;
            g += svgEl("rect", { x: x2, y: y + 11, width: Math.max(0, fx2 - x2), height: 4, class: "g-float" });
          }
        }
      } else {
        g += svgEl("path", { d: `M${x1} ${y + 8} H${x2} V${y + 18} l-5 -5 H${x1 + 5} l-5 5z`, class: r.level === 1 ? "g-sum l1" : "g-sum" });
      }
    });
    if (opt.showArrows) {
      res.leaves.forEach((r) => (r.predecessors || []).forEach((p) => {
        const code = String(p).split(/[+-]/)[0].trim();
        const pr = res.leaves.find((l) => l.code === code); if (!pr) return;
        const sx = x(pr.end) + px, sy = ypos[pr.code] + rowH / 2, ex = x(r.start), ey = ypos[r.code] + rowH / 2;
        const mx = Math.max(sx + 6, ex - 6);
        g += svgEl("path", { d: `M${sx} ${sy} H${mx} V${ey} H${ex - 2}`, class: r.critical && pr.critical ? "g-arrow crit" : "g-arrow", "marker-end": "url(#arr)" });
      }));
    }
    const defs = `<defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#64748b"/></marker></defs>`;
    return { svg: `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${defs}${g}</svg>`, rowH, headH, H, px };
  }

  // 燃盡資料：以工作天為 x 軸
  function burndown(res, sprintLength, sprintIndex) {
    const L = Math.max(1, +sprintLength || 10);
    const total = res.leaves.reduce((s, r) => s + (r.points || 0), 0);
    const end = Math.max(1, res.end);
    const nSprints = Math.ceil(end / L);
    const today = new Date(new Date().toDateString());
    const todayIdx = today < res.cal.start ? null : res.cal.indexOf(today);
    const sprints = [];
    for (let s = 0; s < nSprints; s++) {
      const a = s * L, b = Math.min(end, (s + 1) * L);
      const tasks = res.leaves.filter((r) => r.ef > a && r.ef <= b);
      const pts = tasks.reduce((t, r) => t + (r.points || 0), 0);
      const done = tasks.filter((r) => r.doneDate).reduce((t, r) => t + (r.points || 0), 0);
      sprints.push({ n: s + 1, a, b, from: res.cal.dateOf(a), to: res.cal.dateOf(b - 1), tasks, pts, done });
    }
    let a = 0, b = end, scopeTasks = res.leaves;
    if (sprintIndex != null && sprints[sprintIndex]) { a = sprints[sprintIndex].a; b = sprints[sprintIndex].b; scopeTasks = sprints[sprintIndex].tasks; }
    const scopeTotal = scopeTasks.reduce((s, r) => s + (r.points || 0), 0);
    const ideal = [], planned = [], actual = [];
    for (let d = a; d <= b; d++) {
      ideal.push({ d, v: scopeTotal * (1 - (d - a) / Math.max(1, b - a)) });
      planned.push({ d, v: scopeTotal - scopeTasks.filter((r) => r.ef <= d).reduce((s, r) => s + (r.points || 0), 0) });
      if (todayIdx != null && d <= todayIdx) {
        const doneBy = scopeTasks.filter((r) => r.doneDate && res.cal.indexOf(parseDate(r.doneDate)) <= d).reduce((s, r) => s + (r.points || 0), 0);
        actual.push({ d, v: scopeTotal - doneBy });
      }
    }
    return { total, scopeTotal, sprints, ideal, planned, actual, a, b, L, todayIdx };
  }

  // opts.xDaily：橫軸每個工作天都標日期；opts.yEvery：縱軸每 1 點一條刻度（圖會自動拉寬／拉高）
  function burndownSVG(bd, cal, opts = {}) {
    const span = Math.max(1, bd.b - bd.a), maxV = Math.max(1, bd.scopeTotal);
    const m = { l: 48, r: 16, t: 16, b: opts.xDaily ? 64 : 44 };
    const W = opts.xDaily ? Math.max(860, m.l + m.r + span * 26) : 860;
    const H = opts.yEvery ? Math.max(340, m.t + m.b + maxV * 12) : 340;
    const X = (d) => m.l + ((d - bd.a) / span) * (W - m.l - m.r), Y = (v) => m.t + (1 - v / maxV) * (H - m.t - m.b);
    let g = "";
    if (opts.yEvery) {
      for (let v = 0; v <= maxV; v++) {
        const major = v % 5 === 0;
        g += svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: major ? "b-grid b-grid5" : "b-grid" }) + svgEl("text", { x: m.l - 6, y: Y(v) + 4, class: major ? "b-axis b-axis5" : "b-axis", "text-anchor": "end" }, v);
      }
    } else {
      for (let i = 0; i <= 5; i++) {
        const v = (maxV * i) / 5;
        g += svgEl("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "b-grid" }) + svgEl("text", { x: m.l - 6, y: Y(v) + 4, class: "b-axis", "text-anchor": "end" }, Math.round(v));
      }
    }
    const ly = H - m.b + 16;
    if (opts.xDaily) {
      for (let d = Math.ceil(bd.a); d < bd.b; d++) { // 最後一個刻度是最後一天的結束，不另標日期
        const dt = cal.dateOf(d), x = X(d), mon = dt.getDay() === 1;
        g += svgEl("line", { x1: x, x2: x, y1: H - m.b, y2: H - m.b + 4, class: "b-tick" }) +
          svgEl("text", { x, y: ly, class: mon ? "b-axis b-axis5" : "b-axis", "text-anchor": "end", transform: `rotate(-50 ${x} ${ly})` }, fmtShort(dt));
      }
    } else {
      const step = Math.max(1, Math.ceil(span / 10));
      for (let d = bd.a; d <= bd.b; d += step) g += svgEl("text", { x: X(d), y: ly, class: "b-axis", "text-anchor": "middle" }, fmtShort(cal.dateOf(d)));
    }
    if (bd.a === 0 && bd.b > bd.L) bd.sprints.forEach((s) => { g += svgEl("line", { x1: X(s.b), x2: X(s.b), y1: m.t, y2: H - m.b, class: "b-sprint" }) + svgEl("text", { x: X((s.a + s.b) / 2), y: H - 8, class: "b-axis", "text-anchor": "middle" }, `S${s.n}`); });
    const path = (arr, cls, stepLine) => arr.length ? svgEl("path", { d: arr.map((p, i) => (i ? (stepLine ? `H${X(p.d)} V${Y(p.v)}` : `L${X(p.d)} ${Y(p.v)}`) : `M${X(p.d)} ${Y(p.v)}`)).join(" "), class: cls }) : "";
    g += path(bd.ideal, "b-ideal") + path(bd.planned, "b-plan", true) + path(bd.actual, "b-actual", true);
    if (bd.actual.length) { const p = bd.actual[bd.actual.length - 1]; g += svgEl("circle", { cx: X(p.d), cy: Y(p.v), r: 4, class: "b-dot" }); }
    g += svgEl("text", { x: 14, y: (H - m.b + m.t) / 2, class: "b-axis", transform: `rotate(-90 14 ${(H - m.b + m.t) / 2})`, "text-anchor": "middle" }, "剩餘故事點");
    // 拉寬時用實際像素寬（可左右捲動）；只拉高時寬度仍填滿卡片
    const wide = W > 860, tall = H > 340;
    return `<svg viewBox="0 0 ${W} ${H}" class="burn-svg${wide || tall ? " big" : ""}" ${wide ? `width="${W}" height="${H}"` : ""} xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
  }
  window.Sched = { compute, ganttSVG, burndown, burndownSVG, cmpCode, isLeaf, levelOf, fmt, fmtShort, parseDate, makeCalendar };
})();
