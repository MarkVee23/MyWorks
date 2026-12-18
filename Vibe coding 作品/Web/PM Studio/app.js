// PM Studio 主程式：專案資料、頁面渲染、AI 生成流程
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const h = window.esc;
  const STORE = "pmstudio.projects.v1", CUR = "pmstudio.current";
  const todayStr = () => Sched.fmt(new Date());
  const twDate = (s) => { const d = Sched.parseDate(s) || new Date(); return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`; };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const money = (n) => "NT$ " + Math.round(+n || 0).toLocaleString("zh-TW");

  let projects = [];
  try { projects = JSON.parse(localStorage.getItem(STORE) || "[]"); } catch { projects = []; }
  let current = localStorage.getItem(CUR);
  let page = localStorage.getItem("pmstudio.page") || "interview";
  let aiInfo = {};
  // 使用者自己的 Claude API 金鑰：只存在這台電腦的這個瀏覽器，生成時才送到本機伺服器轉給 Claude
  const KEY_STORE = "pmstudio.apiKey";
  const getKey = () => localStorage.getItem(KEY_STORE) || "";
  const hasKey = () => !!getKey();
  let forceOffline = localStorage.getItem("pmstudio.offline") === "1";
  const ui = { charterEdit: {}, scopeEdit: {}, ittoEdit: false, ganttZoom: 18, ganttFit: true, ganttW: 0, arrows: true, showFloat: true, burnSprint: "all", burnX: "auto", burnY: "auto", wbsView: "table", mindZoom: 1, mindFit: false };

  function newProject(data = {}) {
    return { id: uid(), name: "未命名專案", client: "", industry: "", startDate: todayStr(), budget: "", interviews: [{ id: uid(), date: todayStr(), who: "", content: "" }],
      charter: null, wbs: null, schedule: null, scope: null, risks: null, stakeholders: null, createdAt: Date.now(), updatedAt: Date.now(), ...data };
  }
  if (!projects.length) projects.push(newProject({ name: "我的第一個專案" }));
  const P = () => projects.find((p) => p.id === current) || projects[0];
  if (!projects.some((p) => p.id === current)) current = projects[0].id;

  // ── 存檔：瀏覽器（localStorage）＋ 專案資料夾 projects/*.json（伺服器有開時自動寫入） ──
  let saveTimer, fileTimer;
  const fileSync = { on: false, base: {}, files: {}, dirty: new Set(), busy: false, state: "" };
  // 內容沒變（例如只是切換專案）就不更新時間、不寫檔，避免 git 出現無意義的變更
  const snapOf = (p) => JSON.stringify({ ...p, updatedAt: 0 });
  const snaps = {};
  projects.forEach((p) => (snaps[p.id] = snapOf(p)));
  function save(immediate) {
    const p = P();
    if (p) { const sn = snapOf(p); if (snaps[p.id] !== sn) { snaps[p.id] = sn; p.updatedAt = Date.now(); fileSync.dirty.add(p.id); } }
    clearTimeout(saveTimer);
    const doSave = () => { localStorage.setItem(STORE, JSON.stringify(projects)); localStorage.setItem(CUR, current); };
    immediate ? doSave() : (saveTimer = setTimeout(doSave, 300));
    if (fileSync.on) { clearTimeout(fileTimer); fileTimer = setTimeout(flushFiles, immediate ? 0 : 800); setSaveState("pending"); }
  }
  function setSaveState(st, extra) {
    fileSync.state = st; const el = $("#saveStatus"); if (!el) return;
    const f = fileSync.files[current];
    el.className = "save-status " + st;
    el.textContent = st === "ok" ? `已存到 projects/${f || ""}` : st === "pending" ? "存檔中…" : st === "error" ? "存檔失敗：" + (extra || "請確認伺服器有開") : st === "off" ? "只存在這個瀏覽器" : "";
    el.title = st === "ok" ? "每次修改都會自動存成專案資料夾裡的 JSON 檔；換電腦前記得 git commit／push" : "";
  }
  async function putProject(p, base) {
    const r = await fetch(`/api/projects/${encodeURIComponent(p.id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: p, base }) });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ...j };
  }
  async function flushFiles() {
    if (!fileSync.on || fileSync.busy) return;
    fileSync.busy = true;
    try {
      for (const id of [...fileSync.dirty]) {
        const p = projects.find((x) => x.id === id); fileSync.dirty.delete(id); if (!p) continue;
        let r = await putProject(p, fileSync.base[id]);
        if (r.status === 409) {
          const useFile = await ask(`專案「${p.name}」的檔案 projects/${r.file} 在別處被更新過（例如剛 git pull 下來）。\n\n要改用檔案裡的新版本嗎？\n・載入檔案版本：放棄這個瀏覽器剛才的修改\n・保留我的修改：用目前畫面的內容覆蓋檔案`, { ok: "載入檔案版本", cancel: "保留我的修改" });
          if (useFile) { Object.keys(p).forEach((k) => delete p[k]); Object.assign(p, r.project); snaps[id] = snapOf(p); fileSync.base[id] = r.project.updatedAt; fileSync.files[id] = r.file; localStorage.setItem(STORE, JSON.stringify(projects)); render(); continue; }
          r = await putProject(p, "force");
        }
        if (r.status !== 200) throw new Error(r.error || "HTTP " + r.status);
        fileSync.base[id] = r.updatedAt; fileSync.files[id] = r.file;
      }
      setSaveState("ok");
    } catch (err) { setSaveState("error", err.message); }
    finally { fileSync.busy = false; if (fileSync.dirty.size) { clearTimeout(fileTimer); fileTimer = setTimeout(flushFiles, 500); } }
  }
  // 開網頁時：讀取 projects 資料夾，和瀏覽器裡的資料比對，較新的為準
  async function loadFromFiles() {
    let list;
    try { const r = await fetch("/api/projects"); if (!r.ok) throw 0; list = await r.json(); } catch { setSaveState("off"); return; }
    fileSync.on = true;
    projects.forEach((p) => (snaps[p.id] = snapOf(p)));
    const isEmpty = (p) => !p.charter && !p.wbs && !(p.interviews || []).some((i) => (i.content || "").trim());
    for (const { file, project: fp } of list) {
      fileSync.base[fp.id] = fp.updatedAt; fileSync.files[fp.id] = file;
      const i = projects.findIndex((x) => x.id === fp.id);
      if (i < 0) projects.push(fp);
      else if ((projects[i].updatedAt || 0) < (fp.updatedAt || 0)) projects[i] = fp;
      else if ((projects[i].updatedAt || 0) > (fp.updatedAt || 0)) fileSync.dirty.add(fp.id); // 瀏覽器裡的較新 → 寫回檔案
      snaps[fp.id] = snapOf(projects.find((x) => x.id === fp.id));
    }
    // 只存在瀏覽器、還沒有檔案的專案：有內容就建立檔案；空白的預設專案在已有檔案時拿掉
    projects = projects.filter((p) => fileSync.files[p.id] || !isEmpty(p) || !list.length);
    projects.forEach((p) => { if (!fileSync.files[p.id] && !isEmpty(p)) fileSync.dirty.add(p.id); });
    if (!projects.length) projects.push(newProject({ name: "我的第一個專案" }));
    if (!projects.some((p) => p.id === current)) current = projects[0].id;
    localStorage.setItem(STORE, JSON.stringify(projects)); localStorage.setItem(CUR, current);
    setSaveState("ok");
    if (fileSync.dirty.size) await flushFiles();
  }

  // ── 網頁內對話框（取代 confirm／prompt／alert：部分內嵌瀏覽器會自動取消原生對話框） ──
  function dialog({ msg, input = null, ok = "確定", cancel = "取消", secret = false, placeholder = "" }) {
    return new Promise((resolve) => {
      const wrap = document.createElement("div"); wrap.className = "dlg-mask";
      wrap.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><p class="dlg-msg"></p>${input != null ? `<input class="dlg-input" ${secret ? 'type="password" autocomplete="off" spellcheck="false"' : ""}>` : ""}
        <div class="dlg-btns">${cancel ? `<button class="btn ghost" data-dlg="0">${cancel}</button>` : ""}<button class="btn primary" data-dlg="1">${ok}</button></div></div>`;
      wrap.querySelector(".dlg-msg").textContent = msg;
      const inp = wrap.querySelector(".dlg-input"); if (inp) { inp.value = input; inp.placeholder = placeholder; }
      const done = (v) => { wrap.remove(); document.removeEventListener("keydown", key, true); resolve(v); };
      const yes = () => done(inp ? inp.value : true), no = () => done(inp ? null : false);
      const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); no(); } else if (e.key === "Enter" && (inp || document.activeElement?.dataset?.dlg == null)) { e.preventDefault(); e.stopPropagation(); yes(); } };
      wrap.addEventListener("click", (e) => { e.stopPropagation(); const b = e.target.closest("[data-dlg]"); if (b) (b.dataset.dlg === "1" ? yes : no)(); else if (e.target === wrap) no(); });
      document.addEventListener("keydown", key, true);
      document.body.appendChild(wrap); (inp || wrap.querySelector('[data-dlg="1"]')).focus(); inp?.select();
    });
  }
  const ask = (msg, o = {}) => dialog({ msg, ...o });
  const askText = (msg, def = "") => dialog({ msg, input: def });
  const say = (msg) => dialog({ msg, cancel: null });
  function toast(msg, ms = 2600) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("show"), ms); }

  // ───────────── 導覽 ─────────────
  const PAGES = [
    { id: "interview", no: "0", name: "需求訪談", has: (p) => p.interviews.some((i) => i.content.trim()) },
    { id: "charter", no: "1", name: "專案企劃書", sub: "5W2H1E", has: (p) => !!p.charter },
    { id: "stakeholders", no: "2", name: "利害關係人", sub: "識別與分析", has: (p) => !!p.stakeholders },
    { id: "wbs", no: "3", name: "WBS 工作分解", has: (p) => !!p.wbs },
    { id: "gantt", no: "4", name: "甘特圖", sub: "關鍵路徑", has: (p) => !!p.schedule },
    { id: "burndown", no: "5", name: "燃盡圖", sub: "敏捷 Sprint", has: (p) => !!p.schedule },
    { id: "scope", no: "6", name: "範疇說明書", sub: "產品規格書", has: (p) => !!p.scope },
    { id: "itto", no: "7", name: "ITTO", sub: "工作流程拆解", has: (p) => !!p.scope?.itto?.length },
    { id: "risks", no: "8", name: "風險管理", sub: "定性／定量", has: (p) => !!p.risks },
  ];
  function renderSidebar() {
    const p = P();
    $("#sidebar").innerHTML = `<div class="nav-title">專案流程</div>` + PAGES.map((pg) => `
      <button class="nav-item ${page === pg.id ? "active" : ""}" data-nav="${pg.id}">
        <span class="nav-no ${pg.has(p) ? "ok" : ""}">${pg.has(p) ? "✓" : pg.no}</span>
        <span><span class="nav-name">${pg.name}</span>${pg.sub ? `<small>${pg.sub}</small>` : ""}</span>
      </button>`).join("") + `
      <div class="nav-mode">
        <div class="nav-title">生成模式</div>
        <label class="radio"><input type="radio" name="mode" value="ai" ${!forceOffline && hasKey() ? "checked" : ""} ${hasKey() ? "" : "disabled"}> AI 生成（Claude）</label>
        <label class="radio"><input type="radio" name="mode" value="offline" ${forceOffline || !hasKey() ? "checked" : ""}> 離線範本</label>
        ${hasKey() ? `<p class="muted small">使用你自己的 API 金鑰，費用由你的 Claude 帳戶支付。<button class="linkbtn" data-setkey>變更或移除金鑰</button></p>`
          : `<p class="muted small">AI 生成為選配：輸入你自己的 Claude API 金鑰才能使用，費用由金鑰所屬帳戶支付。<button class="linkbtn" data-setkey>設定 API 金鑰</button></p>`}
      </div>`;
  }
  function renderProjectSelect() {
    $("#projectSelect").innerHTML = projects.map((p) => `<option value="${p.id}" ${p.id === current ? "selected" : ""}>${h(p.name)}</option>`).join("");
  }
  // 「回到上一步」按鈕（頁首與頁尾各一個；需求訪談是第一步，不顯示）
  function backBar(pos) {
    const i = PAGES.findIndex((pg) => pg.id === page); if (i <= 0) return "";
    const prev = PAGES[i - 1];
    return `<div class="back-bar ${pos}"><button class="btn ghost small" data-nav="${prev.id}">← 回到上一步：${prev.no}｜${prev.name}</button></div>`;
  }
  function go(id) { page = id; localStorage.setItem("pmstudio.page", id); render(); $("#main").scrollTop = 0; window.scrollTo(0, 0); }
  function render() {
    renderProjectSelect(); renderSidebar();
    const sy = window.scrollY;
    $("#main").innerHTML = backBar("top") + (VIEWS[page] || VIEWS.interview)(P()) + backBar("bottom") + exportBar(page);
    afterRender[page]?.(P());
    const mw = $("#main").querySelector(".mindmap-wrap");
    if (mw) { mw.scrollLeft = (mw.scrollWidth - mw.clientWidth) / 2; mw.scrollTop = (mw.scrollHeight - mw.clientHeight) / 2; }
    window.scrollTo(0, sy);
  }

  // ───────────── AI 生成 ─────────────
  const useAI = () => hasKey() && !forceOffline;
  function renderAiStatus() {
    $("#aiStatus").innerHTML = hasKey()
      ? `<button class="ai-key-btn" data-setkey title="變更或移除你的 API 金鑰"><span class="dot ${forceOffline ? "" : "on"}"></span>${forceOffline ? "離線範本模式（已設定金鑰）" : `AI：使用你的金鑰${aiInfo.model ? `（${h(aiInfo.model)}）` : ""}`}</button>`
      : `<button class="ai-key-btn" data-setkey title="輸入你自己的 Claude API 金鑰以啟用 AI 生成"><span class="dot"></span>離線範本模式｜設定 API 金鑰</button>`;
  }
  async function setupKey() {
    const had = hasKey();
    const v = await dialog({
      msg: (had ? "目前已設定 API 金鑰（只存在這台電腦的瀏覽器）。輸入新金鑰可更換；清空後按確定即移除，改回離線範本。" : "輸入你自己的 Claude API 金鑰（sk-ant- 開頭，可到 Claude Console 申請）。")
        + "\n\n金鑰只存在這個瀏覽器，不會寫進專案檔或 git；每次 AI 生成的費用由這組金鑰的帳戶支付。",
      input: "", secret: true, placeholder: had ? "留空＝移除目前的金鑰" : "sk-ant-…", ok: had ? "儲存" : "啟用 AI",
    });
    if (v == null) return;
    const k = v.trim();
    if (!k) { if (had) { localStorage.removeItem(KEY_STORE); toast("已移除 API 金鑰，改用離線範本。"); } }
    else if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) { return say("金鑰格式不對：應以 sk-ant- 開頭，請確認後再試。"); }
    else { localStorage.setItem(KEY_STORE, k); forceOffline = false; localStorage.setItem("pmstudio.offline", "0"); toast("已設定你的 API 金鑰，生成時會使用 AI。"); }
    renderAiStatus(); render();
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-setkey]")) { e.preventDefault(); setupKey(); } });
  async function generate(module, label) {
    const p = P();
    const payload = { ...p, today: twDate(todayStr()) };
    if (!useAI()) return Offline[module](payload);
    const ov = $("#overlay"); ov.classList.remove("hidden");
    $("#overlayTitle").textContent = `AI 正在${label}…`;
    const t0 = Date.now(); let chars = 0;
    const tick = setInterval(() => { $("#overlayDetail").textContent = `已經過 ${Math.round((Date.now() - t0) / 1000)} 秒，已產生約 ${chars.toLocaleString()} 字元（大型文件約需 1～4 分鐘）`; }, 500);
    try {
      const res = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": getKey() }, body: JSON.stringify({ module, project: payload }) });
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "", result = null, error = null;
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx; while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx); buf = buf.slice(idx + 1); if (!line.trim()) continue;
          const msg = JSON.parse(line);
          if (msg.type === "progress") chars = msg.chars; else if (msg.type === "done") result = msg.data; else if (msg.type === "error") error = msg.message;
        }
      }
      if (error) throw new Error(error);
      if (!result) throw new Error("沒有收到生成結果");
      return result;
    } finally { clearInterval(tick); ov.classList.add("hidden"); }
  }
  async function runGen(module, label, apply, existing) {
    if (existing && !await ask(`「${label}」已有內容，重新生成會覆蓋你修改過的內容。確定要繼續嗎？`)) return;
    try {
      const data = await generate(module, label);
      apply(data); save(true); render(); toast(`${label}完成${useAI() ? "" : "（離線範本）"}，可直接在頁面上修改。`);
    } catch (e) { console.error(e); say("生成失敗：" + e.message); }
  }
  const GEN = {
    charter: () => runGen("charter", "撰寫專案企劃書", (d) => { P().charter = { ...d, generatedAt: Date.now() }; go("charter"); }, P().charter),
    wbs: () => runGen("wbs", "拆解 WBS", (d) => { P().wbs = { items: (d.items || []).sort((a, b) => Sched.cmpCode(a.code, b.code)), notes: d.notes || "", generatedAt: Date.now() }; P().charter.confirmedAt = Date.now(); go("wbs"); }, P().wbs),
    schedule: () => runGen("schedule", "估算工期與排程（甘特圖＋燃盡圖）", (d) => {
      const p = P(); const prev = p.schedule || {};
      const list = Array.isArray(d.tasks) ? d.tasks : Object.entries(d.tasks || {}).map(([code, t]) => ({ code, ...t }));
      const tasks = {}; list.forEach((t) => { tasks[t.code] = { duration: +t.duration || 0, predecessors: t.predecessors || [], points: +t.points || 1, reason: t.reason || "", doneDate: prev.tasks?.[t.code]?.doneDate || "" }; });
      p.schedule = { startDate: prev.startDate || p.startDate || todayStr(), skipWeekends: prev.skipWeekends ?? true, holidays: prev.holidays || "", sprintLength: d.sprintLength || prev.sprintLength || 10, tasks, notes: d.notes || "", generatedAt: Date.now() };
      p.wbs.confirmedAt = Date.now(); go("gantt");
    }, P().schedule),
    scope: () => runGen("scope", "撰寫範疇說明書與 ITTO", (d) => { P().scope = { sections: d.sections || [], itto: d.itto || [], generatedAt: Date.now() }; go("scope"); }, P().scope),
    risks: () => runGen("risks", "進行風險分析", (d) => { P().risks = { risks: d.risks || [], summary: d.summary || "", generatedAt: Date.now() }; go("risks"); }, P().risks),
    stakeholders: () => runGen("stakeholders", "分析利害關係人", (d) => { P().stakeholders = { stakeholders: d.stakeholders || [], summary: d.summary || "", generatedAt: Date.now() }; go("stakeholders"); }, P().stakeholders),
  };

  // ───────────── 共用：可編輯表格 ─────────────
  const binds = {};
  function table(id, columns, rows, opts = {}) {
    binds[id] = { columns, rows, ...opts };
    const head = columns.map((c) => `<th style="${c.w ? `width:${c.w}` : ""}">${c.label}</th>`).join("") + (opts.noActions ? "" : `<th class="act-col">操作</th>`);
    const body = rows.map((r, i) => `<tr class="${opts.rowClass ? opts.rowClass(r, i) : ""}">${columns.map((c) => {
      const v = c.get ? c.get(r) : r[c.key];
      if (c.render) return `<td class="${c.cls || ""}">${c.render(r, i)}</td>`;
      const a = `data-t="${id}" data-i="${i}" data-k="${c.key}"`;
      if (c.type === "textarea") return `<td><textarea ${a} rows="${c.rows || 2}" placeholder="${c.ph || ""}">${h(v ?? "")}</textarea></td>`;
      if (c.type === "select") return `<td><select ${a}>${c.options.map((o) => `<option ${String(o) === String(v) ? "selected" : ""}>${o}</option>`).join("")}</select></td>`;
      return `<td><input ${a} type="${c.type || "text"}" value="${h(v ?? "")}" ${c.type === "number" ? `min="${c.min ?? 0}" step="${c.step ?? 1}"` : ""} style="${c.indent ? `padding-left:${c.indent(r)}px` : ""}" placeholder="${c.ph || ""}"></td>`;
    }).join("")}${opts.noActions ? "" : `<td class="act-col">${(opts.extraActs || []).map((x) => `<button class="icon" title="${x.title}" data-tact="${x.act}" data-t="${id}" data-i="${i}">${x.icon}</button>`).join("")}<button class="icon" title="上移" data-tact="up" data-t="${id}" data-i="${i}">↑</button><button class="icon" title="下移" data-tact="down" data-t="${id}" data-i="${i}">↓</button><button class="icon danger" title="刪除" data-tact="del" data-t="${id}" data-i="${i}">✕</button></td>`}</tr>`).join("");
    return `<div class="tbl-wrap"><table class="edit ${opts.cls || ""}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${opts.noAdd ? "" : `<button class="btn ghost small" data-tact="add" data-t="${id}">＋ 新增一列</button>`}`;
  }
  function onTableInput(e, commit) {
    const el = e.target; const b = binds[el.dataset.t]; if (!b || el.dataset.i == null || !el.dataset.k) return;
    const i = +el.dataset.i, k = el.dataset.k, col = b.columns.find((c) => c.key === k);
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (col?.type === "number") v = v === "" ? 0 : +v;
    if (col?.type === "select" && typeof col.options[0] === "number") v = +v;
    if (col?.set) col.set(b.rows[i], v); else b.rows[i][k] = v;
    save();
    if (commit && (b.rerenderOn === "change" || col?.rerender)) { b.onChange?.(); render(); }
  }
  async function onTableAction(btn) {
    const b = binds[btn.dataset.t]; if (!b) return; const i = +btn.dataset.i, act = btn.dataset.tact;
    if (act === "add") { b.add ? b.add() : b.rows.push(b.blank ? b.blank() : {}); }
    else if (act === "del") { if (!await ask("確定刪除這一列？")) return; b.del ? b.del(i) : b.rows.splice(i, 1); }
    else if ((act === "up" || act === "down") && b.move) b.move(i, act === "up" ? -1 : 1);
    else if (act === "up" && i > 0) [b.rows[i - 1], b.rows[i]] = [b.rows[i], b.rows[i - 1]];
    else if (act === "down" && i < b.rows.length - 1) [b.rows[i + 1], b.rows[i]] = [b.rows[i], b.rows[i + 1]];
    else { const x = (b.extraActs || []).find((x) => x.act === act); x?.fn(i); }
    b.onChange?.(); save(true); render();
  }

  // Markdown 章節卡片（企劃書／範疇共用）
  function sectionCards(kind, sections, editState) {
    return sections.map((s, i) => `
      <section class="card sec" id="${kind}-sec-${i}">
        <div class="sec-head">
          ${editState[i] ? `<input class="sec-title-input" data-sec="${kind}" data-i="${i}" data-f="title" value="${h(s.title)}">` : `<h2>${h(s.title)}</h2>`}
          <div class="sec-tools">
            <button class="btn small ${editState[i] ? "primary" : "ghost"}" data-secact="toggle" data-sec="${kind}" data-i="${i}">${editState[i] ? "✓ 完成編輯" : "✎ 修改"}</button>
            <button class="icon" title="上移" data-secact="up" data-sec="${kind}" data-i="${i}">↑</button>
            <button class="icon" title="下移" data-secact="down" data-sec="${kind}" data-i="${i}">↓</button>
            <button class="icon danger" title="刪除章節" data-secact="del" data-sec="${kind}" data-i="${i}">✕</button>
          </div>
        </div>
        ${editState[i] === "raw"
          ? `<textarea class="md-edit" data-sec="${kind}" data-i="${i}" data-f="content" rows="${Math.min(30, Math.max(8, (s.content || "").split("\n").length + 2))}">${h(s.content)}</textarea><p class="muted small">支援 Markdown：### 標題、| 表格 |、- 條列、**粗體**、> 引用　<button class="linkbtn" data-secact="cells" data-sec="${kind}" data-i="${i}">← 回到逐格編輯</button></p>`
          : editState[i] ? blockEditor(kind, i, s.content)
          : `<div class="md-body">${md(s.content)}</div>`}
      </section>`).join("") + `<button class="btn ghost" data-secact="add" data-sec="${kind}">＋ 新增章節</button>`;
  }

  // ── 逐格編輯：把章節 Markdown 拆成「表格」與「文字」區塊，各自編輯後再組回 Markdown ──
  const isRow = (l) => /^\s*\|/.test(l);
  const isSep = (l) => /^\s*\|?\s*:?-{2,}/.test(l) && !/[^\s|:-]/.test(l);
  const splitRow = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  function parseBlocks(text) {
    const lines = String(text || "").split("\n"), out = [];
    for (let k = 0; k < lines.length; ) {
      if (isRow(lines[k])) {
        const rows = []; let sep = null;
        while (k < lines.length && isRow(lines[k])) { if (isSep(lines[k]) && rows.length === 1 && !sep) sep = lines[k].trim(); else rows.push(splitRow(lines[k])); k++; }
        out.push({ type: "table", rows, sep });
      } else {
        const buf = []; while (k < lines.length && !isRow(lines[k])) buf.push(lines[k++]);
        const t = buf.join("\n").replace(/^\n+|\n+$/g, "");
        if (t.trim()) out.push({ type: "text", text: t });
      }
    }
    return out;
  }
  function serializeBlocks(blocks) {
    return blocks.map((b) => {
      if (b.type === "text") return b.text;
      const n = Math.max(...b.rows.map((r) => r.length), 1);
      const line = (r) => "| " + Array.from({ length: n }, (_, c) => String(r[c] ?? "").replace(/\|/g, "｜").replace(/\n/g, " ")).join(" | ") + " |";
      const sep = b.sep && splitRow(b.sep).length === n ? b.sep : "|" + Array(n).fill("---").join("|") + "|";
      return [line(b.rows[0] || []), sep, ...b.rows.slice(1).map(line)].join("\n");
    }).join("\n\n");
  }
  function blockEditor(kind, i, content) {
    const blocks = parseBlocks(content), key = `${kind}|${i}`;
    const body = blocks.map((b, bi) => {
      const tools = `<div class="blk-tools"><button class="icon" title="上移區塊" data-blkact="bup" data-blk="${key}" data-b="${bi}">↑</button><button class="icon" title="下移區塊" data-blkact="bdown" data-blk="${key}" data-b="${bi}">↓</button><button class="icon danger" title="刪除區塊" data-blkact="bdel" data-blk="${key}" data-b="${bi}">✕</button></div>`;
      if (b.type === "text") return `<div class="blk"><div class="blk-head"><span class="blk-tag">文字段落</span>${tools}</div><textarea class="blk-text" data-blk="${key}" data-b="${bi}" rows="${Math.max(2, b.text.split("\n").length)}">${h(b.text)}</textarea></div>`;
      const n = Math.max(...b.rows.map((r) => r.length), 1);
      const row = (r, ri) => `<tr>${Array.from({ length: n }, (_, c) => `<${ri ? "td" : "th"}><textarea class="cell" rows="1" data-blk="${key}" data-b="${bi}" data-r="${ri}" data-c="${c}">${h(r[c] ?? "")}</textarea></${ri ? "td" : "th"}>`).join("")}<td class="row-act">${ri ? `<button class="icon" title="在下方插入一列" data-blkact="radd" data-blk="${key}" data-b="${bi}" data-r="${ri}">＋</button><button class="icon danger" title="刪除此列" data-blkact="rdel" data-blk="${key}" data-b="${bi}" data-r="${ri}">✕</button>` : ""}</td></tr>`;
      return `<div class="blk"><div class="blk-head"><span class="blk-tag">表格</span><span class="blk-mini"><button class="btn small ghost" data-blkact="radd" data-blk="${key}" data-b="${bi}" data-r="${b.rows.length - 1}">＋ 列</button><button class="btn small ghost" data-blkact="cadd" data-blk="${key}" data-b="${bi}">＋ 欄</button><button class="btn small ghost" data-blkact="cdel" data-blk="${key}" data-b="${bi}">－ 最後一欄</button></span>${tools}</div>
        <div class="cell-wrap"><table class="cell-table">${b.rows.map(row).join("")}</table></div></div>`;
    }).join("");
    return `<div class="blk-editor">${body || `<p class="muted">（此章節目前沒有內容）</p>`}
      <div class="blk-add"><button class="btn small ghost" data-blkact="addtext" data-blk="${key}">＋ 文字段落</button><button class="btn small ghost" data-blkact="addtable" data-blk="${key}">＋ 表格</button>
      <button class="linkbtn" data-secact="raw" data-sec="${kind}" data-i="${i}">改用 Markdown 原始碼編輯</button></div></div>`;
  }
  function blkSection(key) { const [kind, i] = key.split("|"); return secStore(kind).list[+i]; }
  const secStore = (kind) => (kind === "charter" ? { list: P().charter.sections, st: ui.charterEdit } : { list: P().scope.sections, st: ui.scopeEdit });

  const emptyState = (title, desc, btn) => `<div class="empty card"><h2>${title}</h2><p class="muted">${desc}</p>${btn || ""}</div>`;
  const pageHead = (title, sub, actions = "") => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div><div class="page-actions">${actions}</div></div>`;
  const genBtn = (mod, label, cls = "primary") => `<button class="btn ${cls}" data-gen="${mod}">${label}${useAI() ? "" : "（離線範本）"}</button>`;

  // ───────────── 頁面 ─────────────
  const VIEWS = {};
  const afterRender = {};

  VIEWS.interview = (p) => `
    ${pageHead("0｜需求訪談", "把客戶需求訪談的內容用文字記錄在這裡，可以有多次訪談。記錄越完整，生成的企劃書越精準。")}
    <div class="card">
      <h2>專案基本資料</h2>
      <div class="form-grid">
        <label>專案名稱<input data-pf="name" value="${h(p.name)}"></label>
        <label>客戶／單位<input data-pf="client" value="${h(p.client)}" placeholder="可用代稱以保護客戶資料"></label>
        <label>產業別<input data-pf="industry" value="${h(p.industry)}"></label>
        <label>預計開始日期<input type="date" data-pf="startDate" value="${h(p.startDate)}"></label>
        <label class="span2">預算範圍（客戶有提到才填）<input data-pf="budget" value="${h(p.budget)}" placeholder="例如：50～80 萬元"></label>
      </div>
    </div>
    ${p.interviews.map((iv, i) => `
      <div class="card">
        <div class="sec-head"><h2>訪談紀錄 ${i + 1}</h2><button class="icon danger" title="刪除此訪談" data-ivdel="${i}">✕</button></div>
        <div class="form-grid">
          <label>訪談日期<input type="date" data-iv="${i}" data-f="date" value="${h(iv.date)}"></label>
          <label>受訪者（角色／部門）<input data-iv="${i}" data-f="who" value="${h(iv.who)}" placeholder="例如：採購主管、工程師"></label>
          <label class="span2">訪談內容<textarea data-iv="${i}" data-f="content" rows="12" placeholder="記錄現況流程、痛點、期望功能、資料來源、限制、時程、預算、驗收方式…">${h(iv.content)}</textarea></label>
        </div>
      </div>`).join("")}
    <div class="row-gap"><button class="btn ghost" id="addInterview">＋ 新增一次訪談</button>
      ${p.interviews.every((i) => !i.content.trim()) ? `<button class="btn ghost" data-act="loadSample">載入印刷產業範例訪談</button>` : ""}</div>
    <div class="cta card">
      <div><h2>下一步：一鍵生成專案企劃書</h2><p class="muted">依訪談內容，以參考案例的寫法加入 5W2H1E（Why、What、Who、When、Where、How、How Much、Effect）撰寫，不含簽名欄。生成後每一節都可以修改。</p></div>
      ${genBtn("charter", p.charter ? "重新生成企劃書" : "一鍵生成專案企劃書 →")}
    </div>`;

  VIEWS.charter = (p) => {
    if (!p.charter) return pageHead("1｜專案企劃書") + emptyState("尚未生成企劃書", "請先到「需求訪談」填寫內容，再按一鍵生成。", genBtn("charter", "一鍵生成專案企劃書"));
    const c = p.charter; c.meta = c.meta || {};
    const anyEdit = Object.values(ui.charterEdit).some(Boolean);
    return `${pageHead("1｜專案企劃書", "每一節都可以按「✎ 修改」直接編輯，確認後再一鍵生成 WBS。",
      `<button class="btn ghost" data-act="charterEditAll">${anyEdit ? "全部預覽" : "全部編輯"}</button>${genBtn("charter", "重新生成", "ghost")}`)}
    ${c.confirmedAt ? `<div class="badge ok">✓ 已確認（${new Date(c.confirmedAt).toLocaleString("zh-TW")}）</div>` : ""}
    <div class="card doc-head">
      <input class="doc-title" data-cm="title" value="${h(c.title || p.name + "專案企劃書")}">
      <div class="form-grid">
        <label>文件性質<input data-cm="nature" value="${h(c.meta.nature || "")}"></label>
        <label>版本<input data-cm="version" value="${h(c.meta.version || "V1.0")}"></label>
        <label>日期<input data-cm="date" value="${h(c.meta.date || twDate(todayStr()))}"></label>
        <label>規劃方式<input data-cm="approach" value="${h(c.meta.approach || "")}"></label>
      </div>
    </div>
    <div class="toc card"><strong>目錄</strong>${c.sections.map((s, i) => `<a href="#charter-sec-${i}" data-jump="charter-sec-${i}">${h(s.title)}</a>`).join("")}</div>
    ${sectionCards("charter", c.sections, ui.charterEdit)}
    <div class="cta card">
      <div><h2>下一步：識別利害關係人</h2><p class="muted">依需求訪談與企劃書建立利害關係人登錄表；之後 WBS 的負責／當責角色、風險負責人都從這份名冊選。</p></div>
      ${p.stakeholders ? `<div class="row-gap"><button class="btn" data-nav="stakeholders">查看利害關係人 →</button>${genBtn("wbs", p.wbs ? "確認並重新生成 WBS" : "確認企劃書，一鍵生成 WBS →", "ghost")}</div>` : genBtn("stakeholders", "確認企劃書，生成利害關係人 →")}
    </div>`;
  };

  // 心智圖：專案名稱在中央，第一層分到左右兩側（依葉節點數平衡），每條分支一個顏色
  function wbsMindmap(items, title) {
    const cs = document.createElement("canvas").getContext("2d");
    const font = (lvl) => lvl === 0 ? "600 17px -apple-system, 'PingFang TC', sans-serif" : lvl === 1 ? "600 14px -apple-system, 'PingFang TC', sans-serif" : lvl === 2 ? "600 13px -apple-system, 'PingFang TC', sans-serif" : "13px -apple-system, 'PingFang TC', sans-serif";
    const tw = (t, lvl) => { cs.font = font(lvl); return Math.ceil(cs.measureText(t).width); };
    const COLORS = ["#2f5bea", "#0e9f6e", "#d97706", "#db2777", "#7c3aed", "#0891b2", "#dc2626", "#65a30d"];
    const sorted = [...items].sort((a, b) => Sched.cmpCode(a.code, b.code));
    const node = (w) => ({ w, lvl: Sched.levelOf(w.code), label: `${w.code} ${w.name}`, kids: [] });
    const root = { lvl: 0, label: title, kids: [] }, byCode = {};
    sorted.forEach((w) => { const n = node(w); byCode[w.code] = n; const par = w.code.split(".").slice(0, -1).join("."); (byCode[par] || root).kids.push(n); });
    const leaves = (n) => n.kids.length ? n.kids.reduce((s, k) => s + leaves(k), 0) : 1;
    // 左右分配：依序填右邊，直到右邊葉數過半
    const total = leaves(root); let acc = 0; const right = [], left = [];
    root.kids.forEach((k, i) => { k.color = COLORS[i % COLORS.length]; (acc < total / 2 ? right : left).push(k); acc += leaves(k); });
    const ROW = 30, PADX = 14, GAP = 46;
    const boxW = (n) => tw(n.label, n.lvl) + (n.lvl <= 2 ? PADX * 2 : 8);
    // 每層欄寬（左右各自計算）
    const colW = (side) => { const w = []; const walk = (n) => { w[n.lvl] = Math.max(w[n.lvl] || 0, boxW(n)); n.kids.forEach(walk); }; side.forEach(walk); return w; };
    const wr = colW(right), wl = colW(left);
    const rootW = boxW(root), rootH = 44;
    const sideH = (side) => side.reduce((s, k) => s + leaves(k), 0) * ROW;
    const H = Math.max(sideH(right), sideH(left), rootH) + 40;
    // x 座標：從中心往外
    const xs = (w) => { const x = [0, rootW / 2 + GAP]; for (let l = 2; l < w.length + 1; l++) x[l] = x[l - 1] + (w[l - 1] || 0) + GAP; return x; };
    const xr = xs(wr), xl = xs(wl);
    const extR = wr.length ? xr[wr.length - 1] + wr[wr.length - 1] : rootW / 2, extL = wl.length ? xl[wl.length - 1] + wl[wl.length - 1] : rootW / 2;
    const cx = extL + 20, W = cx + extR + 20, cy = H / 2;
    let out = "";
    const place = (side, dir, x) => {
      let y = (H - sideH(side)) / 2;
      const lay = (n) => {
        if (!n.kids.length) { n.y = y + ROW / 2; y += ROW; } else { n.kids.forEach(lay); n.y = (n.kids[0].y + n.kids[n.kids.length - 1].y) / 2; }
        const bw = boxW(n); n.x0 = dir > 0 ? cx + x[n.lvl] : cx - x[n.lvl] - bw; n.x1 = n.x0 + bw;
      };
      side.forEach(lay);
    };
    place(right, 1, xr); place(left, -1, xl);
    root.y = cy; root.x0 = cx - rootW / 2; root.x1 = cx + rootW / 2;
    const draw = (n, parent, dir, color) => {
      const c = n.color || color;
      const px = dir > 0 ? parent.x1 : parent.x0, nx = dir > 0 ? n.x0 : n.x1, mx = (px + nx) / 2;
      const sw = n.lvl === 1 ? 3 : n.lvl === 2 ? 2 : 1.4;
      out += `<path d="M${px},${parent.y} C${mx},${parent.y} ${mx},${n.y} ${nx},${n.y}" fill="none" stroke="${c}" stroke-width="${sw}" opacity=".75"/>`;
      const bw = n.x1 - n.x0;
      if (n.lvl === 1) out += `<rect x="${n.x0}" y="${n.y - 14}" width="${bw}" height="28" rx="14" fill="${c}"/><text x="${n.x0 + bw / 2}" y="${n.y + 5}" text-anchor="middle" fill="#fff" style="font:${font(1)}">${h(n.label)}</text>`;
      else if (n.lvl === 2) out += `<rect x="${n.x0}" y="${n.y - 12}" width="${bw}" height="24" rx="12" fill="#fff" stroke="${c}" stroke-width="1.5"/><text x="${n.x0 + bw / 2}" y="${n.y + 4.5}" text-anchor="middle" fill="${c}" style="font:${font(2)}">${h(n.label)}</text>`;
      else out += `<line x1="${n.x0}" x2="${n.x1}" y1="${n.y + 6}" y2="${n.y + 6}" stroke="${c}" stroke-width="1.2" opacity=".6"/><text x="${dir > 0 ? n.x0 + 4 : n.x1 - 4}" y="${n.y + 2}" text-anchor="${dir > 0 ? "start" : "end"}" fill="#1e293b" style="font:${font(3)}">${h(n.label)}</text>`;
      n.kids.forEach((k) => draw(k, n, dir, c));
    };
    right.forEach((k) => draw(k, root, 1)); left.forEach((k) => draw(k, root, -1));
    out += `<rect x="${root.x0}" y="${cy - rootH / 2}" width="${rootW}" height="${rootH}" rx="12" fill="#0f172a"/><text x="${cx}" y="${cy + 6}" text-anchor="middle" fill="#fff" style="font:${font(0)}">${h(title)}</text>`;
    const z = ui.mindFit ? null : ui.mindZoom, sz = z ? `width="${Math.ceil(W * z)}" height="${Math.ceil(H * z)}"` : `width="100%"`;
    return `<div class="mind-tools"><span class="muted">縮放 ${ui.mindFit ? "填滿" : Math.round(ui.mindZoom * 100) + "%"}</span><button class="icon" data-mindzoom="-">－</button><button class="icon" data-mindzoom="+">＋</button><button class="btn small ${ui.mindFit ? "primary" : "ghost"}" data-mindzoom="fit" title="整張縮到畫面寬度">填滿</button><button class="btn small ghost" data-mindzoom="1">100%</button><span class="mind-sep"></span><button class="btn small primary" data-minddl="png" title="下載高解析度 PNG 圖片">⬇ 下載 PNG</button><button class="btn small ghost" data-minddl="svg" title="下載 SVG 向量檔（可無限放大）">⬇ SVG</button></div>
    <div class="mindmap-wrap"><svg class="mindmap" xmlns="http://www.w3.org/2000/svg" ${sz} viewBox="0 0 ${Math.ceil(W)} ${Math.ceil(H)}">${out}</svg></div>`;
  }

  function wbsTree(items) {
    const sorted = [...items].sort((a, b) => Sched.cmpCode(a.code, b.code));
    const lines = [];
    sorted.forEach((w, idx) => {
      const lvl = Sched.levelOf(w.code);
      if (lvl === 1) { lines.push(`${w.code} ${w.name}`); return; }
      let prefix = "";
      for (let l = 2; l <= lvl; l++) {
        const anc = w.code.split(".").slice(0, l).join(".");
        const parent = w.code.split(".").slice(0, l - 1).join(".");
        const sibs = sorted.filter((x) => Sched.levelOf(x.code) === l && x.code.startsWith(parent + "."));
        const isLast = sibs[sibs.length - 1]?.code === anc;
        prefix += l === lvl ? (isLast ? "└─ " : "├─ ") : (isLast ? "   " : "│  ");
      }
      lines.push(prefix + `${w.code} ${w.name}`);
    });
    return lines.join("\n");
  }

  // 刪除後重新編號：同一層的兄弟依序改為 1、2、3…，子項跟著父項改；
  // 排程（工期、前置工作）、ITTO、風險裡引用的 WBS 編碼一併更新，被刪除的引用則清掉。
  function renumberWbs(p, before) {
    const oldCodes = new Set(before.map((w) => w.code));
    const items = [...p.wbs.items].sort((a, b) => Sched.cmpCode(a.code, b.code));
    const map = {}, count = {};
    items.forEach((w) => {
      const parts = w.code.split("."), parent = parts.slice(0, -1).join(".");
      const np = parent ? (map[parent] ?? parent) : "";
      count[np] = (count[np] || 0) + 1;
      map[w.code] = (np ? np + "." : "") + count[np];
    });
    applyWbsCodeMap(p, map, oldCodes);
  }

  // 依 map（舊編碼 → 新編碼）改寫 WBS、排程、ITTO、風險；oldCodes 中不在 map 的視為已刪除
  function applyWbsCodeMap(p, map, oldCodes) {
    const conv = (c) => (c in map ? map[c] : oldCodes.has(c) ? "" : c); // 已刪除 → 空白；非 WBS 編碼（如 PM-1）不動
    p.wbs.items.forEach((w) => { w.code = map[w.code]; });
    p.wbs.items.sort((a, b) => Sched.cmpCode(a.code, b.code));
    if (p.schedule?.tasks) {
      const tasks = {};
      Object.entries(p.schedule.tasks).forEach(([c, t]) => {
        if (!(c in map)) return;
        t.predecessors = (t.predecessors || []).map((s) => {
          const m = String(s).trim().match(/^([\w.\-]+)(.*)$/); if (!m) return s;
          const n = conv(m[1]); return n ? n + m[2] : null;
        }).filter(Boolean);
        tasks[map[c]] = t;
      });
      p.schedule.tasks = tasks;
    }
    p.scope?.itto?.forEach((x) => { if (x.code) x.code = conv(x.code); });
    p.risks?.risks?.forEach((r) => { if (r.wbs) r.wbs = String(r.wbs).split(/\s*[,，、]\s*/).map(conv).filter(Boolean).join(", "); });
  }

  // 上移／下移：只和同一層（同一個父項）相鄰的兄弟對調，子項跟著一起搬，然後重新編號
  function moveWbs(p, code, dir) {
    const items = p.wbs.items, parts = code.split("."), parent = parts.slice(0, -1).join(".");
    const lvl = parts.length;
    const sibs = items.filter((w) => Sched.levelOf(w.code) === lvl && (lvl === 1 || w.code.startsWith(parent + ".")))
      .sort((a, b) => Sched.cmpCode(a.code, b.code));
    const k = sibs.findIndex((w) => w.code === code), other = sibs[k + dir];
    if (!other) { toast(dir < 0 ? "已經是同一層的第一個" : "已經是同一層的最後一個"); return; }
    const a = code, b = other.code, map = {};
    const re = (c, from, to) => (c === from ? to : c.startsWith(from + ".") ? to + c.slice(from.length) : null);
    items.forEach((w) => { map[w.code] = re(w.code, a, b) ?? re(w.code, b, a) ?? w.code; });
    applyWbsCodeMap(p, map, new Set(items.map((w) => w.code)));
  }

  VIEWS.wbs = (p) => {
    if (!p.wbs) return pageHead("3｜WBS 工作分解結構") + emptyState("尚未生成 WBS", "請先確認專案企劃書，再一鍵生成 WBS。", p.charter ? genBtn("wbs", "一鍵生成 WBS") : `<button class="btn" data-nav="charter">前往企劃書</button>`);
    const items = p.wbs.items;
    const leaves = items.filter((w) => Sched.isLeaf(items, w.code));
    return `${pageHead("3｜WBS 工作分解結構", "表格中的每一格都可以直接修改；編碼決定階層（例如 2.3.1 是 2.3 的子項）。沒有子項的就是最底層工作包。",
      `<div class="seg"><button class="${ui.wbsView === "table" ? "on" : ""}" data-wbsview="table">表格編輯</button><button class="${ui.wbsView === "tree" ? "on" : ""}" data-wbsview="tree">樹狀圖</button><button class="${ui.wbsView === "mind" ? "on" : ""}" data-wbsview="mind">心智圖</button></div>${genBtn("wbs", "重新生成", "ghost")}`)}
    <div class="stats">
      <div class="stat"><b>${items.filter((w) => Sched.levelOf(w.code) === 1).length}</b><span>第一層（專案／階段）</span></div>
      <div class="stat"><b>${items.filter((w) => Sched.levelOf(w.code) === 2).length}</b><span>第二層（主任務）</span></div>
      <div class="stat"><b>${leaves.length}</b><span>最底層工作包</span></div>
      <div class="stat"><b>${Math.max(...items.map((w) => Sched.levelOf(w.code)))}</b><span>最深層級</span></div>
    </div>
    ${ui.wbsView === "mind" ? `<div class="card">${wbsMindmap(items, p.name || "專案")}</div>` : ui.wbsView === "tree" ? `<div class="card"><pre class="tree">${h(wbsTree(items))}</pre></div>` : `<div class="card">
      ${table("wbs", [
        { key: "code", label: "WBS 編碼", indent: (r) => 6 + (Sched.levelOf(r.code) - 1) * 12, rerender: true },
        { key: "name", label: "名稱（主任務／工作包）" },
        { key: "deliverable", label: "交付物" },
        { key: "owner", label: "負責角色（R）" },
        { key: "accountable", label: "當責角色（A）" },
        { key: "acceptance", label: "完成判定" },
        { key: "description", label: "工作說明" },
      ], items, {
        cls: "nowrap",
        rowClass: (r) => `lvl${Math.min(4, Sched.levelOf(r.code))} ${Sched.isLeaf(items, r.code) ? "leaf" : "parent"}`,
        extraActs: [{ act: "child", icon: "＋子", title: "新增子項", fn: (i) => {
          const par = items[i].code; const kids = items.filter((x) => x.code.startsWith(par + ".") && Sched.levelOf(x.code) === Sched.levelOf(par) + 1);
          const n = Math.max(0, ...kids.map((k) => +k.code.split(".").pop() || 0)) + 1;
          items.push({ code: `${par}.${n}`, name: "新工作包", deliverable: "", owner: "", accountable: "", acceptance: "", description: "" });
        } }],
        add: () => { const n = Math.max(0, ...items.map((w) => +w.code.split(".")[0] || 0)) + 1; items.push({ code: String(n), name: "新階段", deliverable: "", owner: "", accountable: "", acceptance: "", description: "" }); },
        del: (i) => { const c = items[i].code; p.wbs.items = items.filter((w) => w.code !== c && !w.code.startsWith(c + ".")); renumberWbs(p, items); },
        move: (i, dir) => moveWbs(p, items[i].code, dir),
        onChange: () => { (p.wbs.items).sort((a, b) => Sched.cmpCode(a.code, b.code)); },
      })}</div>`}
    ${p.wbs.notes ? `<div class="card"><h2>拆解說明</h2><div class="md-body">${md(p.wbs.notes)}</div></div>` : ""}
    <div class="cta card">
      <div><h2>確認 WBS → 一鍵生成甘特圖與燃盡圖</h2><p class="muted">由 AI 以專業判斷估算每個工作包的工期、故事點與前後相依關係（哪些可並行、哪些需前一項完成），系統再用關鍵路徑法（CPM）自動排程。</p></div>
      ${genBtn("schedule", p.schedule ? "確認並重新排程" : "確認 WBS，一鍵生成甘特圖＋燃盡圖 →")}
    </div>`;
  };

  function scheduleSettings(s) {
    return `<div class="card settings">
      <label>專案開始日<input type="date" data-sch="startDate" value="${h(s.startDate)}"></label>
      <label class="chk"><input type="checkbox" data-sch="skipWeekends" ${s.skipWeekends !== false ? "checked" : ""}> 週末不排工</label>
      <label class="grow">國定假日／不排工日（YYYY-MM-DD，用逗號或換行分隔）<input data-sch="holidays" value="${h(s.holidays || "")}" placeholder="例如 2027-02-05, 2027-02-08"></label>
      <label>目標完工日<input type="date" data-sch="targetDate" value="${h(s.targetDate || "")}"></label>
      <button class="btn primary" data-act="fitTarget" ${s.targetDate ? "" : "disabled"} title="依比例縮短工作包工期，讓完工日落在目標日之前">依目標完工日壓縮工期</button>
      ${s.durationBackup ? `<button class="btn ghost" data-act="restoreDurations">還原壓縮前工期</button>` : ""}
    </div>`;
  }

  VIEWS.gantt = (p) => {
    if (!p.schedule) return pageHead("4｜甘特圖") + emptyState("尚未排程", "請先確認 WBS，再一鍵生成甘特圖與燃盡圖。", p.wbs ? genBtn("schedule", "一鍵生成甘特圖＋燃盡圖") : `<button class="btn" data-nav="wbs">前往 WBS</button>`);
    const res = Sched.compute(p);
    const crit = res.leaves.filter((r) => r.critical && r.duration > 0);
    const g = Sched.ganttSVG(res, { pxPerDay: ui.ganttZoom, fitWidth: ui.ganttFit ? ui.ganttW : 0, showArrows: ui.arrows, showFloat: ui.showFloat });
    ui._ganttPx = g.px;
    return `${pageHead("4｜甘特圖", "工期與前置關係可在下方表格修改，圖表會即時以關鍵路徑法重新排程。紅色為關鍵路徑（浮時 0，延誤會直接延後完工）。",
      `${genBtn("schedule", "重新估算排程", "ghost")}`)}
    ${scheduleSettings(p.schedule)}
    <div class="stats">
      <div class="stat"><b>${Sched.fmt(res.startDate)}</b><span>開始日</span></div>
      <div class="stat"><b>${Sched.fmt(res.finishDate)}</b><span>預計完工日</span></div>
      <div class="stat"><b>${res.end}</b><span>總工期（工作天）</span></div>
      <div class="stat"><b>${res.leaves.length}</b><span>工作包</span></div>
      <div class="stat crit"><b>${crit.length}</b><span>關鍵路徑工作</span></div>
      ${p.schedule.targetDate ? (() => { const tgt = Sched.parseDate(p.schedule.targetDate); const diff = Math.round((res.finishDate - tgt) / 86400000); return `<div class="stat ${diff > 0 ? "crit" : "low"}"><b>${diff > 0 ? `落後 ${diff} 天` : diff < 0 ? `提前 ${-diff} 天` : "準時"}</b><span>對照目標完工日 ${h(p.schedule.targetDate)}</span></div>`; })() : ""}
    </div>
    ${res.errors.length ? `<div class="card warn">${res.errors.map((e) => `<div>⚠ ${h(e)}</div>`).join("")}</div>` : ""}
    <div class="card">
      <div class="gantt-tools">
        <span class="legend"><i class="lg bar"></i>一般工作 <i class="lg crit"></i>關鍵路徑 <i class="lg done"></i>已完成 <i class="lg float"></i>浮時 <i class="lg sum"></i>摘要任務</span>
        <span>縮放 <button class="icon" data-zoom="-">－</button><button class="icon" data-zoom="+">＋</button><button class="btn small ${ui.ganttFit ? "primary" : "ghost"}" data-zoom="fit" title="依畫面寬度自動填滿">填滿</button>
        <label class="chk"><input type="checkbox" id="optArrows" ${ui.arrows ? "checked" : ""}> 相依箭頭</label>
        <label class="chk"><input type="checkbox" id="optFloat" ${ui.showFloat ? "checked" : ""}> 浮時</label><button class="btn small primary gantt-dl" data-ganttdl="png" title="下載整張甘特圖（含左側 WBS 清單、所有列）">⬇ 下載 PNG</button></span>
      </div>
      <div class="gantt" style="--rowH:${g.rowH}px;--headH:${g.headH}px">
        <div class="gantt-left"><div class="gl-head"><span>WBS</span><span>名稱</span><span>天</span><span>開始</span><span>結束</span></div>
          ${res.rows.map((r) => `<div class="gl-row lvl${Math.min(4, r.level)} ${r.leaf ? "" : "sum"} ${r.critical && r.leaf ? "crit" : ""}" title="${h(r.code + " " + r.name)}"><span>${h(r.code)}</span><span style="padding-left:${(r.level - 1) * 10}px">${h(r.name)}</span><span>${r.duration}</span><span>${Sched.fmtShort(r.start)}</span><span>${Sched.fmtShort(r.end)}</span></div>`).join("")}
        </div>
        <div class="gantt-right">${g.svg}</div>
      </div>
    </div>
    <div class="card">
      <h2>工期與相依關係設定</h2>
      <p class="muted small">前置工作填 WBS 編碼，多個用逗號分隔；可加延遲天數，例如「2.1.3+2」代表 2.1.3 完成後 2 個工作天才開始。工期填 0 代表里程碑。</p>
      ${table("sched", [
        { key: "code", label: "WBS", w: "80px", render: (r) => `<b>${h(r.code)}</b>` },
        { key: "name", label: "工作包", w: "24%", render: (r) => h(r.name) },
        { key: "duration", label: "工期(天)", type: "number", w: "80px", rerender: true },
        { key: "predecessors", label: "前置工作", w: "14%", get: (r) => (r.predecessors || []).join(", "), set: (r, v) => { r.predecessors = v.split(/[,，、\s]+/).filter(Boolean); }, rerender: true },
        { key: "points", label: "故事點", type: "number", w: "70px", rerender: true },
        { key: "_d", label: "開始 → 結束", w: "150px", render: (r) => `${Sched.fmt(r._r.start)} → ${Sched.fmt(r._r.end)}` },
        { key: "_f", label: "浮時", w: "56px", render: (r) => r._r.critical ? `<span class="tag high">關鍵</span>` : `${r._r.float} 天` },
        { key: "reason", label: "估算依據", type: "textarea", rows: 1 },
      ], res.leaves.map((r) => { const t = p.schedule.tasks[r.code] || (p.schedule.tasks[r.code] = { duration: 1, predecessors: [], points: 1 }); return new Proxy(t, { get: (o, k) => (k === "code" ? r.code : k === "name" ? r.name : k === "_r" ? r : o[k]), set: (o, k, v) => { o[k] = v; return true; } }); }), { noActions: true, noAdd: true })}
    </div>
    ${p.schedule.notes ? `<div class="card"><h2>排程說明</h2><div class="md-body">${md(p.schedule.notes)}</div></div>` : ""}
    <div class="cta card"><div><h2>下一步</h2><p class="muted">燃盡圖已同步產生；接著可生成範疇說明書與 ITTO，再做風險管理。</p></div>
      <div class="row-gap"><button class="btn" data-nav="burndown">查看燃盡圖 →</button>${genBtn("scope", p.scope ? "重新生成範疇" : "生成範疇說明書與 ITTO →")}</div></div>`;
  };
  afterRender.gantt = () => {
    const l = $(".gantt-left"), r = $(".gantt-right");
    if (r) { r.scrollLeft = ui._ganttScroll || 0; r.addEventListener("scroll", () => (ui._ganttScroll = r.scrollLeft)); }
    // 自動填滿：量到實際可用寬度後重畫一次
    if (r && ui.ganttFit && Math.abs(r.clientWidth - ui.ganttW) > 2) { ui.ganttW = r.clientWidth; render(); }
  };
  window.addEventListener("resize", () => { clearTimeout(ui._rz); ui._rz = setTimeout(() => { if (page === "gantt" && ui.ganttFit) render(); }, 150); });

  VIEWS.burndown = (p) => {
    if (!p.schedule) return pageHead("5｜燃盡圖") + emptyState("尚未排程", "燃盡圖會與甘特圖同時產生。", p.wbs ? genBtn("schedule", "一鍵生成甘特圖＋燃盡圖") : `<button class="btn" data-nav="wbs">前往 WBS</button>`);
    const res = Sched.compute(p);
    const L = p.schedule.sprintLength || 10;
    const all = Sched.burndown(res, L, null);
    const si = ui.burnSprint === "all" ? null : +ui.burnSprint;
    const bd = si == null ? all : Sched.burndown(res, L, si);
    const doneP = res.leaves.filter((r) => r.doneDate).reduce((s, r) => s + (r.points || 0), 0);
    const scopeTasks = si == null ? res.leaves : all.sprints[si]?.tasks || [];
    return `${pageHead("5｜燃盡圖（敏捷）", "依甘特圖排程把工作包分配到各 Sprint。勾選完成並填完成日，實際燃盡線就會更新。")}
    <div class="card settings">
      <label>Sprint 長度（工作天）<input type="number" min="1" data-sch="sprintLength" value="${L}"></label>
      <label>檢視範圍<select id="burnSprint"><option value="all">整個專案（Release Burndown）</option>${all.sprints.map((s, i) => `<option value="${i}" ${si === i ? "selected" : ""}>Sprint ${s.n}（${Sched.fmtShort(s.from)}～${Sched.fmtShort(s.to)}）</option>`).join("")}</select></label>
    </div>
    <div class="stats">
      <div class="stat"><b>${all.total}</b><span>總故事點</span></div>
      <div class="stat"><b>${doneP}</b><span>已完成點數</span></div>
      <div class="stat"><b>${all.total - doneP}</b><span>剩餘點數</span></div>
      <div class="stat"><b>${all.sprints.length}</b><span>Sprint 數</span></div>
      <div class="stat"><b>${all.sprints.length ? Math.round(all.total / all.sprints.length) : 0}</b><span>計畫平均速度（點/Sprint）</span></div>
    </div>
    <div class="card">
      <div class="burn-tools">
        <span class="legend"><i class="lg ideal"></i>理想燃盡線 <i class="lg plan"></i>依排程預計剩餘 <i class="lg actual"></i>實際剩餘（至今天）</span>
        <span class="burn-axes">
          <span class="muted">橫軸日期</span><span class="seg sm"><button class="${ui.burnX === "auto" ? "on" : ""}" data-burnx="auto">精簡</button><button class="${ui.burnX === "1" ? "on" : ""}" data-burnx="1">每天</button></span>
          <span class="muted">縱軸故事點</span><span class="seg sm"><button class="${ui.burnY === "auto" ? "on" : ""}" data-burny="auto">精簡</button><button class="${ui.burnY === "1" ? "on" : ""}" data-burny="1">每點</button></span>
          <button class="btn small primary gantt-dl" data-burndl="png" title="下載燃盡圖（依目前的座標軸設定）">⬇ 下載 PNG</button>
        </span>
      </div>
      <div class="burn-wrap">${Sched.burndownSVG(bd, res.cal, { xDaily: ui.burnX === "1", yEvery: ui.burnY === "1" })}</div>
    </div>
    <div class="grid2">
      <div class="card"><h2>Sprint 規劃</h2>
        <table class="md"><thead><tr><th>Sprint</th><th>期間</th><th>工作包</th><th>計畫點數</th><th>已完成</th></tr></thead><tbody>
        ${all.sprints.map((s) => `<tr><td>S${s.n}</td><td>${Sched.fmtShort(s.from)}～${Sched.fmtShort(s.to)}</td><td>${s.tasks.length}</td><td>${s.pts}</td><td>${s.done}</td></tr>`).join("")}</tbody></table>
      </div>
      <div class="card"><h2>${si == null ? "產品待辦清單（全部工作包）" : `Sprint ${si + 1} 待辦清單`}</h2>
        <div class="backlog">${scopeTasks.map((r) => `<div class="bl-row ${r.doneDate ? "done" : ""}">
          <label class="chk"><input type="checkbox" data-done="${r.code}" ${r.doneDate ? "checked" : ""}> <b>${h(r.code)}</b> ${h(r.name)}</label>
          <span class="tag">${r.points} 點</span>
          <input type="date" data-donedate="${r.code}" value="${h(r.doneDate)}" title="實際完成日">
        </div>`).join("") || `<p class="muted">此 Sprint 沒有工作包</p>`}</div>
      </div>
    </div>`;
  };

  VIEWS.scope = (p) => {
    if (!p.scope) return pageHead("6｜範疇說明書（產品規格書）") + emptyState("尚未生成範疇說明書", "依企劃書與 WBS 撰寫範疇說明書（產品規格書），同時產生 ITTO 工作流程拆解。", p.wbs ? genBtn("scope", "一鍵生成範疇說明書與 ITTO") : `<button class="btn" data-nav="wbs">請先完成 WBS</button>`);
    return `${pageHead("6｜範疇說明書（產品規格書）", "說明系統要做什麼、做到什麼程度才算完成。每一節都可以按「✎ 修改」直接編輯。", genBtn("scope", "重新生成（含 ITTO）", "ghost"))}
    ${sectionCards("scope", p.scope.sections, ui.scopeEdit)}
    <div class="cta card"><div><h2>下一步：ITTO 工作流程拆解</h2><p class="muted">把每個主任務與範疇管理流程拆成輸入、工具與技術、輸出。</p></div><button class="btn primary" data-nav="itto">前往 ITTO →</button></div>`;
  };

  VIEWS.itto = (p) => {
    if (!p.scope?.itto?.length) return pageHead("7｜ITTO 工作流程拆解") + emptyState("尚未產生 ITTO", "ITTO 會和範疇說明書一起生成，並依 WBS 第二層對應每個主任務。", p.wbs ? genBtn("scope", "一鍵生成範疇說明書與 ITTO") : `<button class="btn" data-nav="wbs">請先完成 WBS</button>`);
    const it = p.scope.itto;
    return `${pageHead("7｜ITTO 工作流程拆解", "Inputs 輸入 → Tools &amp; Techniques 工具與技術 → Outputs 輸出。PM- 開頭為範疇管理流程，其餘對應 WBS 第二層主任務。",
      `<button class="btn ${ui.ittoEdit ? "primary" : "ghost"}" data-act="ittoEdit">${ui.ittoEdit ? "✓ 完成編輯" : "✎ 修改 ITTO"}</button>`)}
    <div class="itto-grid">${it.map((x, i) => `
      <div class="card itto">
        ${ui.ittoEdit ? `<div class="itto-head"><input data-itto="${i}" data-f="code" value="${h(x.code)}" class="w80"><input data-itto="${i}" data-f="process" value="${h(x.process)}"><button class="icon danger" data-ittodel="${i}">✕</button></div>
          <input data-itto="${i}" data-f="description" value="${h(x.description || "")}" placeholder="說明">`
          : `<div class="itto-head"><span class="tag">${h(x.code)}</span><h3>${h(x.process)}</h3></div>${x.description ? `<p class="muted small">${h(x.description)}</p>` : ""}`}
        <div class="itto-cols">
          ${[["inputs", "輸入 Inputs", "in"], ["tools", "工具與技術 T&T", "tt"], ["outputs", "輸出 Outputs", "out"]].map(([k, lab, cls]) => `<div class="itto-col ${cls}"><div class="itto-lab">${lab}</div>
            ${ui.ittoEdit ? `<textarea data-itto="${i}" data-f="${k}" rows="6" placeholder="一行一項">${h((x[k] || []).join("\n"))}</textarea>` : `<ul>${(x[k] || []).map((v) => `<li>${h(v)}</li>`).join("")}</ul>`}</div>`).join(`<div class="itto-arrow">→</div>`)}
        </div>
      </div>`).join("")}</div>
    ${ui.ittoEdit ? `<button class="btn ghost" data-act="ittoAdd">＋ 新增工作流程</button>` : ""}
    <div class="cta card"><div><h2>下一步：風險管理</h2><p class="muted">依企劃書、WBS 與排程辨識風險，做定性（P×I）與定量（EMV）分析。</p></div>${genBtn("risks", p.risks ? "重新生成風險" : "生成風險管理 →")}</div>`;
  };

  const urgency = (r) => { const s = (+r.probability || 0) * (+r.impact || 0); return s >= 12 ? "高" : s >= 5 ? "中" : "低"; };
  const URG = {
    高: { cls: "high", advice: "立即處理：指派風險負責人、本週內啟動應對行動、每週追蹤，並納入應變準備金與管理階層報告。" },
    中: { cls: "mid", advice: "擬定應對計畫：設定預警指標與負責人，每兩週於專案會議檢視，必要時升級處理。" },
    低: { cls: "low", advice: "列入觀察清單：每月檢視一次，若可能性或影響上升再重新評估。" },
  };

  VIEWS.risks = (p) => {
    if (!p.risks) return pageHead("8｜風險管理") + emptyState("尚未生成風險", "依專案企劃書與 WBS 辨識風險，進行定性與定量分析。", p.charter ? genBtn("risks", "一鍵生成風險管理") : "");
    const rs = p.risks.risks;
    rs.forEach((r) => { r.score = (+r.probability || 0) * (+r.impact || 0); });
    const sorted = [...rs].sort((a, b) => b.score - a.score || b.impact - a.impact);
    const emv = (r) => ((+r.probPct || 0) / 100) * (+r.costImpact || 0);
    const totalEmv = rs.reduce((s, r) => s + emv(r), 0);
    const schedExp = rs.reduce((s, r) => s + ((+r.probPct || 0) / 100) * (+r.scheduleImpact || 0), 0);
    const maxEmv = Math.max(1, ...rs.map(emv));
    const cnt = (u) => rs.filter((r) => urgency(r) === u).length;
    let heat = `<div class="heat"><div class="heat-y">可能性 P →</div><div class="heat-grid">`;
    for (let P5 = 5; P5 >= 1; P5--) for (let I = 1; I <= 5; I++) {
      const s = P5 * I, cls = s >= 12 ? "high" : s >= 5 ? "mid" : "low";
      const ids = rs.filter((r) => +r.probability === P5 && +r.impact === I).map((r) => r.id);
      heat += `<div class="hc ${cls}" title="P${P5} × I${I} = ${s}"><small>${s}</small>${ids.map((id) => `<span>${h(id)}</span>`).join("")}</div>`;
    }
    heat += `</div><div class="heat-x">影響 I →</div></div>`;
    return `${pageHead("8｜風險管理", "P（可能性）與 I（影響）都是 1～5 分，風險分數 = P × I：12 分以上為高急迫性、5～11 分為中急迫性、4 分以下為低急迫性。修改後會自動重新排序。", genBtn("risks", "重新生成", "ghost"))}
    <div class="stats">
      <div class="stat crit"><b>${cnt("高")}</b><span>高急迫性</span></div>
      <div class="stat mid"><b>${cnt("中")}</b><span>中急迫性</span></div>
      <div class="stat low"><b>${cnt("低")}</b><span>低急迫性</span></div>
      <div class="stat"><b>${money(totalEmv)}</b><span>風險曝險 EMV 合計<br>（建議應變準備金）</span></div>
      <div class="stat"><b>${schedExp.toFixed(1)} 天</b><span>預期時程曝險</span></div>
    </div>
    <div class="grid2">
      <div class="card"><h2>定性分析：機率-影響矩陣</h2>${heat}</div>
      <div class="card"><h2>定量分析：預期貨幣價值（EMV）</h2>
        <p class="muted small">EMV = 發生機率 × 成本影響。依 EMV 由高到低排列，作為應變準備金估算依據。</p>
        <div class="emv">${[...rs].sort((a, b) => emv(b) - emv(a)).map((r) => `<div class="emv-row"><span class="emv-id">${h(r.id)}</span><span class="emv-name" title="${h(r.title)}">${h(r.title)}</span><span class="emv-bar"><i style="width:${(emv(r) / maxEmv) * 100}%"></i></span><span class="emv-v">${money(emv(r))}</span></div>`).join("")}</div>
      </div>
    </div>
    <div class="card"><h2>依急迫性排序與應對建議</h2>
      ${["高", "中", "低"].map((u) => { const list = sorted.filter((r) => urgency(r) === u); return `
        <div class="urg ${URG[u].cls}"><div class="urg-head"><span class="tag ${URG[u].cls}">${u}急迫性</span> ${list.length} 項　<span class="muted small">${URG[u].advice}</span></div>
        ${list.map((r) => `<div class="urg-item"><b>${h(r.id)}｜${h(r.title)}</b>　<span class="muted">P${r.probability} × I${r.impact} = ${r.score}｜${h(r.strategy || "")}｜負責：${h(r.owner || "")}</span><div>➤ ${h(r.response || "")}${r.contingency ? `<br>應變計畫：${h(r.contingency)}` : ""}${r.trigger ? `<br><span class="muted">預警指標：${h(r.trigger)}</span>` : ""}</div></div>`).join("") || `<div class="muted small">無</div>`}</div>`; }).join("")}
    </div>
    <div class="card"><h2>風險登錄冊（可編輯）</h2>
      ${table("risks", [
        { key: "id", label: "編號", w: "56px" },
        { key: "category", label: "類別", w: "72px" },
        { key: "title", label: "風險名稱", w: "12%" },
        { key: "description", label: "風險敘述／成因", type: "textarea", w: "15%" },
        { key: "probability", label: "P", type: "select", options: [1, 2, 3, 4, 5], w: "48px", rerender: true },
        { key: "impact", label: "I", type: "select", options: [1, 2, 3, 4, 5], w: "48px", rerender: true },
        { key: "_s", label: "分數", w: "64px", render: (r) => `<span class="tag ${URG[urgency(r)].cls}">${r.score} ${urgency(r)}</span>` },
        { key: "probPct", label: "機率%", type: "number", w: "64px", rerender: true },
        { key: "costImpact", label: "成本影響", type: "number", w: "92px", step: 1000, rerender: true },
        { key: "scheduleImpact", label: "時程影響(天)", type: "number", w: "64px", rerender: true },
        { key: "strategy", label: "策略", type: "select", options: ["規避", "轉移", "減輕", "接受", "上報", "利用", "分享", "提高"], w: "72px" },
        { key: "response", label: "應對行動", type: "textarea", w: "15%" },
        { key: "owner", label: "負責", w: "80px" },
      ], rs, { blank: () => ({ id: "R" + String(rs.length + 1).padStart(2, "0"), category: "", title: "新風險", probability: 3, impact: 3, probPct: 50, costImpact: 0, scheduleImpact: 0, strategy: "減輕", response: "", owner: "" }) })}
    </div>
    ${p.risks.summary ? `<div class="card"><h2>整體風險評估</h2><div class="md-body">${md(p.risks.summary)}</div></div>` : ""}
    <div class="cta card"><div><h2>流程完成</h2><p class="muted">所有項目都已建立。可回到「利害關係人」補上風險負責人等新角色，或用「更多 → 匯出完整文件」下載整份專案文件。</p></div><button class="btn" data-nav="stakeholders">回到利害關係人</button></div>`;
  };

  const inflLevel = (s) => (+s.influence >= 4 ? "高" : +s.influence === 3 ? "中" : "低");
  const quadrant = (s) => (+s.influence >= 3 ? (+s.interest >= 3 ? "重點管理" : "令其滿意") : (+s.interest >= 3 ? "隨時告知" : "監督"));
  VIEWS.stakeholders = (p) => {
    if (!p.stakeholders) return pageHead("2｜利害關係人") + emptyState("尚未生成利害關係人", "依需求訪談與企劃書辨識利害關係人，並依影響力分級。", p.charter ? genBtn("stakeholders", "一鍵生成利害關係人") : "");
    const ss = p.stakeholders.stakeholders;
    const W = 420, Hh = 360, pad = 36;
    const X = (v) => pad + ((v - 0.5) / 5) * (W - pad - 10), Y = (v) => Hh - pad - ((v - 0.5) / 5) * (Hh - pad - 10);
    const occupied = {};
    const dots = ss.map((s, i) => { const k = s.influence + "-" + s.interest; const n = (occupied[k] = (occupied[k] || 0) + 1) - 1; const cx = X(+s.interest) + (n % 3) * 20 - 10, cy = Y(+s.influence) + Math.floor(n / 3) * 20 - 8; return `<g><circle cx="${cx}" cy="${cy}" r="9" class="sh-dot ${inflLevel(s) === "高" ? "high" : inflLevel(s) === "中" ? "mid" : "low"}"><title>${h(s.name)}｜影響力 ${s.influence}／關注度 ${s.interest}</title></circle><text x="${cx}" y="${cy + 4}" class="sh-num">${i + 1}</text></g>`; }).join("");
    const mx = X(2.5), my = Y(2.5), top = 10, right = W - 10, bottom = Hh - pad;
    const grid = `<svg viewBox="0 0 ${W} ${Hh}" class="sh-svg">
      <rect x="${pad}" y="${top}" width="${mx - pad}" height="${my - top}" class="q q2"/><rect x="${mx}" y="${top}" width="${right - mx}" height="${my - top}" class="q q1"/>
      <rect x="${pad}" y="${my}" width="${mx - pad}" height="${bottom - my}" class="q q4"/><rect x="${mx}" y="${my}" width="${right - mx}" height="${bottom - my}" class="q q3"/>
      <text x="${pad + 8}" y="28" class="q-lab">令其滿意</text><text x="${W - 18}" y="28" class="q-lab" text-anchor="end">重點管理</text>
      <text x="${pad + 8}" y="${Hh - pad - 8}" class="q-lab">監督</text><text x="${W - 18}" y="${Hh - pad - 8}" class="q-lab" text-anchor="end">隨時告知</text>
      ${dots}
      <text x="${(W + pad) / 2}" y="${Hh - 8}" class="b-axis" text-anchor="middle">關注度（利益）→</text>
      <text x="12" y="${Hh / 2}" class="b-axis" text-anchor="middle" transform="rotate(-90 12 ${Hh / 2})">影響力（權力）→</text></svg>`;
    return `${pageHead("2｜利害關係人", "記錄專案相關利害關係人的角色，依影響力高低列表。影響力 4～5 為高、3 為中、1～2 為低。", genBtn("stakeholders", "重新生成", "ghost"))}
    <div class="grid2">
      <div class="card"><h2>權力／利益方格</h2>${grid}<div class="sh-legend">${ss.map((s, i) => `<span>${i + 1}. ${h(s.name)}</span>`).join("")}</div></div>
      <div class="card"><h2>依影響力高低列表</h2>
        ${["高", "中", "低"].map((lv) => { const list = ss.filter((s) => inflLevel(s) === lv).sort((a, b) => b.influence - a.influence || b.interest - a.interest); return `
          <div class="urg ${lv === "高" ? "high" : lv === "中" ? "mid" : "low"}"><div class="urg-head"><span class="tag ${lv === "高" ? "high" : lv === "中" ? "mid" : "low"}">影響力 ${lv}</span> ${list.length} 位</div>
          ${list.map((s) => `<div class="urg-item"><b>${h(s.name)}</b> <span class="muted">（${h(s.org || "")}）影響力 ${s.influence}｜關注度 ${s.interest}｜${h(s.attitude || "")}｜${quadrant(s)}</span><div class="small">${h(s.role || "")}</div></div>`).join("") || `<div class="muted small">無</div>`}</div>`; }).join("")}
      </div>
    </div>
    <div class="card"><h2>利害關係人登錄冊（可編輯）</h2>
      ${table("sh", [
        { key: "name", label: "利害關係人（角色）", w: "13%" },
        { key: "org", label: "所屬", w: "80px" },
        { key: "role", label: "角色與權責", type: "textarea", w: "14%" },
        { key: "influence", label: "影響力", type: "select", options: [1, 2, 3, 4, 5], w: "56px", rerender: true },
        { key: "interest", label: "關注度", type: "select", options: [1, 2, 3, 4, 5], w: "56px", rerender: true },
        { key: "_q", label: "方格策略", w: "80px", render: (s) => `<span class="tag">${quadrant(s)}</span>` },
        { key: "attitude", label: "態度", type: "select", options: ["支持", "中立", "抗拒"], w: "64px" },
        { key: "current", label: "目前參與", type: "select", options: ["不知情", "抗拒", "中立", "支持", "領導"], w: "72px" },
        { key: "desired", label: "期望參與", type: "select", options: ["不知情", "抗拒", "中立", "支持", "領導"], w: "72px" },
        { key: "expectations", label: "期望與關注", type: "textarea" },
        { key: "strategy", label: "管理策略", type: "textarea" },
        { key: "communication", label: "溝通方式／頻率", type: "textarea", w: "11%" },
      ], ss, { blank: () => ({ name: "新利害關係人", org: "", role: "", influence: 3, interest: 3, attitude: "中立", current: "中立", desired: "支持", expectations: "", strategy: "", communication: "" }) })}
    </div>
    ${p.stakeholders.summary ? `<div class="card"><h2>分析摘要</h2><div class="md-body">${md(p.stakeholders.summary)}</div></div>` : ""}
    <div class="cta card"><div><h2>下一步：WBS 工作分解</h2><p class="muted">依企劃書拆到最底層工作包；負責角色（R）與當責角色（A）請對照這份利害關係人名冊。</p></div>${p.wbs ? `<div class="row-gap"><button class="btn" data-nav="wbs">查看 WBS →</button>${genBtn("wbs", "重新生成 WBS", "ghost")}</div>` : genBtn("wbs", "一鍵生成 WBS →")}</div>`;
  };

  // ───────────── 匯出 ─────────────
  // ───────────── 匯出（每個流程項目可單獨下載 md／PDF） ─────────────
  const mdTable = (head, rows) => `| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n` + rows.map((r) => `| ${r.map((c) => String(c ?? "").replace(/\n/g, "<br>").replace(/\|/g, "／")).join(" | ")} |`).join("\n");
  const MOD_MD = {
    interview: (p) => {
      const o = [`# ${p.name}｜需求訪談紀錄`, mdTable(["項目", "內容"], [["專案名稱", p.name], ["客戶／單位", p.client], ["產業別", p.industry], ["預計開始日期", p.startDate], ["預算範圍", p.budget]])];
      p.interviews.forEach((iv, i) => o.push(`## 訪談紀錄 ${i + 1}${iv.who ? `｜${iv.who}` : ""}\n\n${iv.date ? `- 訪談日期：${iv.date}\n\n` : ""}${iv.content || "（尚無內容）"}`));
      return o.join("\n\n");
    },
    charter: (p) => {
      if (!p.charter) return null; const m = p.charter.meta || {};
      return [`# ${p.charter.title || `${p.name}｜專案企劃書`}`, `> 文件性質：${m.nature || ""}  \n> 版本：${m.version || ""}  \n> 日期：${m.date || ""}  \n> 規劃方式：${m.approach || ""}`,
        ...p.charter.sections.map((s) => `## ${s.title}\n\n${s.content}`)].join("\n\n");
    },
    wbs: (p) => {
      if (!p.wbs) return null;
      return [`# ${p.name}｜WBS 工作分解結構`, "## WBS 樹狀圖\n\n```text\n" + wbsTree(p.wbs.items) + "\n```",
        "## WBS 明細\n\n" + mdTable(["WBS", "名稱", "交付物", "負責角色（R）", "當責角色（A）", "完成判定", "工作說明"], p.wbs.items.map((w) => [w.code, w.name, w.deliverable, w.owner, w.accountable || "", w.acceptance, w.description])),
        p.wbs.notes ? "## 拆解說明\n\n" + p.wbs.notes : ""].filter(Boolean).join("\n\n");
    },
    gantt: (p) => {
      if (!p.schedule) return null; const res = Sched.compute(p);
      return [`# ${p.name}｜甘特圖與時程`,
        `- 開始日：${Sched.fmt(res.startDate)}\n- 預計完工日：${Sched.fmt(res.finishDate)}${p.schedule.targetDate ? `\n- 目標完工日：${p.schedule.targetDate}` : ""}\n- 總工期：${res.end} 個工作天\n- 關鍵路徑：${res.leaves.filter((r) => r.critical && r.duration > 0).map((r) => r.code).join(" → ")}`,
        "## 工作包排程\n\n" + mdTable(["WBS", "工作包", "工期（天）", "前置", "開始", "結束", "浮時", "排程理由"], res.leaves.map((r) => [r.code, r.name, r.duration, (r.predecessors || []).join(", "), Sched.fmt(r.start), Sched.fmt(r.end), r.critical ? "關鍵" : r.float, r.reason]))].join("\n\n");
    },
    burndown: (p) => {
      if (!p.schedule) return null; const res = Sched.compute(p), bd = Sched.burndown(res, p.schedule.sprintLength || 10, null);
      const done = res.leaves.filter((r) => r.doneDate).reduce((a, r) => a + (+r.points || 0), 0);
      return [`# ${p.name}｜燃盡圖與 Sprint 規劃`, `- Sprint 長度：${p.schedule.sprintLength || 10} 個工作天\n- 總故事點：${bd.total}\n- 已完成點數：${done}\n- 剩餘點數：${bd.total - done}\n- Sprint 數：${bd.sprints.length}`,
        "## Sprint 規劃\n\n" + mdTable(["Sprint", "期間", "工作包數", "計畫點數", "已完成"], bd.sprints.map((s) => ["S" + s.n, `${Sched.fmt(s.from)}～${Sched.fmt(s.to)}`, s.tasks.length, s.pts, s.done])),
        ...bd.sprints.map((s) => `## Sprint ${s.n} 待辦清單（${Sched.fmt(s.from)}～${Sched.fmt(s.to)}）\n\n` + mdTable(["WBS", "工作包", "故事點", "完成日"], s.tasks.map((r) => [r.code, r.name, r.points, r.doneDate || ""])))].join("\n\n");
    },
    scope: (p) => {
      if (!p.scope) return null;
      return [`# ${p.name}｜範疇說明書（產品規格書）`, ...p.scope.sections.map((s) => `## ${s.title}\n\n${s.content}`)].join("\n\n");
    },
    itto: (p) => {
      if (!p.scope?.itto?.length) return null;
      return [`# ${p.name}｜ITTO 工作流程拆解`, "> Inputs 輸入 → Tools & Techniques 工具與技術 → Outputs 輸出", mdTable(["編碼", "工作流程", "輸入", "工具與技術", "輸出"], p.scope.itto.map((x) => [x.code, x.process, (x.inputs || []).join("、"), (x.tools || []).join("、"), (x.outputs || []).join("、")]))].join("\n\n");
    },
    risks: (p) => {
      if (!p.risks) return null;
      const rs = [...p.risks.risks].sort((a, b) => b.probability * b.impact - a.probability * a.impact);
      const o = [`# ${p.name}｜風險管理`, "> 分數 = P（可能性）× I（影響），高急迫性 ≥ 12、中 5～11、低 ≤ 4；EMV = 發生機率 × 成本影響。"];
      ["高", "中", "低"].forEach((lv) => { const g = rs.filter((r) => urgency(r).startsWith(lv)); if (g.length) o.push(`## ${lv}急迫性（${g.length} 項）\n\n` + g.map((r) => `- **${r.id} ${r.title}**（P${r.probability}×I${r.impact}=${r.probability * r.impact}）：${r.strategy || ""}｜${r.response || ""}`).join("\n")); });
      o.push("## 風險登記冊\n\n" + mdTable(["編號", "風險", "P", "I", "分數", "急迫性", "機率%", "成本影響", "EMV", "策略", "應對行動", "負責"], rs.map((r) => [r.id, r.title, r.probability, r.impact, r.probability * r.impact, urgency(r), r.probPct, r.costImpact, Math.round((r.probPct / 100) * r.costImpact), r.strategy, r.response, r.owner])));
      if (p.risks.summary) o.push("## 總結\n\n" + p.risks.summary);
      return o.join("\n\n");
    },
    stakeholders: (p) => {
      if (!p.stakeholders) return null;
      const ss = [...p.stakeholders.stakeholders].sort((a, b) => b.influence - a.influence);
      return [`# ${p.name}｜利害關係人`, ...["高", "中", "低"].map((lv) => { const g = ss.filter((s) => inflLevel(s).startsWith(lv)); return g.length ? `## 影響力${lv}（${g.length} 位）\n\n` + g.map((s) => `- **${s.name}**（${s.org || ""}）：${quadrant(s)}｜${s.strategy || ""}`).join("\n") : ""; }).filter(Boolean),
        "## 利害關係人登記冊\n\n" + mdTable(["利害關係人", "所屬", "影響力", "關注度", "等級", "方格策略", "態度", "目前→期望", "管理策略", "溝通"], ss.map((s) => [s.name, s.org, s.influence, s.interest, inflLevel(s), quadrant(s), s.attitude, `${s.current}→${s.desired}`, s.strategy, s.communication]))].join("\n\n");
    },
  };
  const APP_TITLE = document.title;
  const MOD_LABEL = { interview: "需求訪談", charter: "專案企劃書", wbs: "WBS工作分解", gantt: "甘特圖", burndown: "燃盡圖", scope: "範疇說明書", itto: "ITTO", risks: "風險管理", stakeholders: "利害關係人" };
  const MOD_CHARTS = { gantt: [".gantt"], burndown: [".burn-svg"], risks: [".heat", ".emv"], stakeholders: [".sh-svg"], wbs: [".mindmap"] };
  const fileBase = (m) => `${P().name}_${MOD_LABEL[m]}`.replace(/[\\/:*?"<>|]/g, "_");
  function exportBar(m) {
    if (!MOD_MD[m] || !MOD_MD[m](P())) return "";
    return `<div class="card export-bar"><div><b>下載「${MOD_LABEL[m]}」</b><span class="muted small">　只包含本頁內容</span></div>
      <div class="export-btns"><button class="btn ghost" data-modexp="md" data-mod="${m}">⬇ Markdown（.md）</button><button class="btn primary" data-modexp="pdf" data-mod="${m}">⬇ PDF</button></div></div>`;
  }
  function exportModuleMd(m) { download(fileBase(m) + ".md", MOD_MD[m](P()), "text/markdown"); }
  // 直接產生 PDF 檔下載（html2pdf.js：把頁面內容轉成 A4 PDF，不經過列印視窗）
  let pdfLib = null;
  const loadPdfLib = () => pdfLib || (pdfLib = new Promise((ok, fail) => {
    const s = document.createElement("script"); s.src = "/vendor/html2pdf.js";
    s.onload = () => ok(window.html2pdf); s.onerror = () => { pdfLib = null; fail(new Error("PDF 套件載入失敗，請在專案資料夾執行 npm install 後重新啟動")); };
    document.head.appendChild(s);
  }));
  // 圖表比 A4 寬時（例如甘特圖）等比例縮小，否則右邊會被裁掉
  function fitChartsToPage(box, pageW) {
    box.querySelectorAll(".pdf-chart").forEach((c) => {
      const inner = c.firstElementChild; if (!inner) return;
      if (inner.classList.contains("mindmap")) { const [, , vw, vh] = inner.getAttribute("viewBox").split(" "); inner.setAttribute("width", vw); inner.setAttribute("height", vh); }
      inner.style.width = "max-content";
      const w = inner.scrollWidth, hgt = inner.scrollHeight;
      if (w <= pageW) { inner.style.width = ""; return; }
      const k = pageW / w;
      inner.style.transformOrigin = "0 0"; inner.style.transform = `scale(${k})`;
      c.style.width = pageW + "px"; c.style.height = Math.ceil(hgt * k) + "px"; c.style.overflow = "hidden";
    });
  }
  let pdfBusy = false;
  async function exportModulePdf(m) {
    const text = MOD_MD[m](P()); if (!text || pdfBusy) return;
    pdfBusy = true; toast("正在產生 PDF…", 8000);
    // 圖表直接取用畫面上已繪製好的元素
    const charts = (MOD_CHARTS[m] || []).map((sel) => { const el = $("#main").querySelector(sel); return el ? `<div class="pdf-chart pdf-${sel.slice(1)}">${el.outerHTML}</div>` : ""; }).join("");
    const landscape = m === "gantt" || m === "wbs" || m === "risks" || m === "stakeholders";
    const pageW = landscape ? 1032 : 703; // A4 扣掉左右 12mm 邊界後的寬度（px）
    const css = `.pdf-doc { background: #fff; font-family: -apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; color: #1e293b; }
      .pdf-doc .md-body { font-size: 12px; } .pdf-doc .md-body table { width: 100%; font-size: 10.5px; }
      .pdf-doc .md-body h1 { font-size: 22px; border-bottom: 2px solid #4f46e5; padding-bottom: 6px; }
      .pdf-doc .md-body pre { white-space: pre-wrap; font-size: 11px; }
      .pdf-doc .pdf-chart { margin: 8px 0 16px; }
      .pdf-doc .pdf-gantt .gantt { max-height: none !important; overflow: visible !important; display: flex; }
      .pdf-doc .pdf-gantt .gantt-left, .pdf-doc .pdf-gantt .gantt-right { overflow: visible !important; max-height: none !important; }
      .pdf-doc .pdf-burn-svg svg, .pdf-doc .pdf-sh-svg svg { width: 100%; height: auto; }`;
    // 外層負責移出畫面；內層（交給 html2pdf 的元素）不能帶定位，否則複製後會畫成空白頁
    const wrap = document.createElement("div"); wrap.style.cssText = "position:fixed;left:-20000px;top:0";
    const box = document.createElement("div");
    box.className = "pdf-doc"; box.style.width = pageW + "px";
    box.innerHTML = `<style>${css}</style><div class="md-body">${md(text.split("\n\n")[0])}</div>${charts}<div class="md-body">${md(text.split("\n\n").slice(1).join("\n\n"))}</div>`;
    wrap.appendChild(box); document.body.appendChild(wrap);
    try {
      const html2pdf = await loadPdfLib();
      fitChartsToPage(box, pageW);
      await html2pdf().set({
        margin: 12, filename: fileBase(m) + ".pdf",
        image: { type: "jpeg", quality: 0.92 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
        jsPDF: { unit: "mm", format: "a4", orientation: landscape ? "landscape" : "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: ["tr", "h2", "h3", ".pdf-chart"] },
      }).from(box).save();
      toast("PDF 已下載：" + fileBase(m) + ".pdf");
    } catch (e) { console.error(e); say("PDF 產生失敗：" + e.message); }
    finally { wrap.remove(); pdfBusy = false; }
  }
  function exportMarkdown() {
    const p = P();
    const parts = ["charter", "stakeholders", "wbs", "gantt", "burndown", "scope", "itto", "risks"].map((m) => MOD_MD[m](p)).filter(Boolean)
      .map((t) => t.replace(/^# /gm, "## ").replace(/^## (.*)$/m, "# $1")); // 每個項目的標題做為一級標題，其餘降一級
    download(`${p.name}_專案文件.md`, [`# ${p.charter?.title || p.name}`, ...parts].join("\n\n---\n\n"), "text/markdown");
  }

  // 下載心智圖（整張圖、原始尺寸，不受目前縮放影響）
  async function downloadMindmap(kind) {
    const src = $("#main").querySelector("svg.mindmap"); if (!src) return;
    const [, , vw, vh] = src.getAttribute("viewBox").split(" ").map(Number);
    const svg = src.cloneNode(true);
    svg.setAttribute("width", vw); svg.setAttribute("height", vh); svg.removeAttribute("class");
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("width", vw); bg.setAttribute("height", vh); bg.setAttribute("fill", "#ffffff"); svg.insertBefore(bg, svg.firstChild);
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg);
    const name = `${P().name}_WBS心智圖`.replace(/[\\/:*?"<>|]/g, "_");
    if (kind === "svg") return download(name + ".svg", xml, "image/svg+xml");
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    await img.decode();
    const scale = Math.min(2, Math.sqrt(16e6 / (vw * vh))); // 2 倍解析度，總像素上限約 1,600 萬，避免瀏覽器記憶體不足
    const c = document.createElement("canvas"); c.width = Math.round(vw * scale); c.height = Math.round(vh * scale);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name + ".png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast("已下載心智圖 PNG"); }, "image/png");
  }

  // 下載整張甘特圖 PNG：左側 WBS 清單＋右側時間軸組成一張 SVG，再轉成圖片（不受畫面捲動／縮放影響）
  async function downloadGanttPng() {
    const p = P(); if (!p.schedule) return;
    const res = Sched.compute(p);
    const g = Sched.ganttSVG(res, { pxPerDay: 24, showArrows: ui.arrows, showFloat: ui.showFloat });
    const gW = +g.svg.match(/width="(\d+)"/)[1], gH = +g.svg.match(/height="(\d+)"/)[1];
    const inner = g.svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
    const FONT = `-apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
    const cs = document.createElement("canvas").getContext("2d");
    const fit = (t, w, bold) => { cs.font = `${bold ? "700 " : ""}12px ${FONT}`; t = String(t ?? ""); if (cs.measureText(t).width <= w) return t; while (t && cs.measureText(t + "…").width > w) t = t.slice(0, -1); return t + "…"; };
    const TOP = 58, cols = [{ x: 10, w: 60 }, { x: 74, w: 370 }, { x: 452, w: 30 }, { x: 488, w: 46 }, { x: 540, w: 46 }], LW = 596;
    const W = LW + gW, H = TOP + gH;
    let left = `<rect x="0" y="0" width="${LW}" height="${g.headH}" fill="#f8fafc"/>` +
      ["WBS", "名稱", "天", "開始", "結束"].map((t, i) => `<text x="${cols[i].x}" y="${g.headH - 16}" class="lh">${t}</text>`).join("") +
      `<line x1="0" x2="${LW}" y1="${g.headH}" y2="${g.headH}" stroke="#e2e8f0"/>`;
    res.rows.forEach((r, i) => {
      const y = g.headH + i * g.rowH, bold = !r.leaf, crit = r.critical && r.leaf;
      const bg = r.level === 1 ? "#eef2ff" : i % 2 ? "#ffffff" : "#fafbfd";
      const ind = (r.level - 1) * 10;
      left += `<rect x="0" y="${y}" width="${LW}" height="${g.rowH}" fill="${bg}"/><line x1="0" x2="${LW}" y1="${y + g.rowH}" y2="${y + g.rowH}" stroke="#f1f5f9"/>` +
        `<text x="${cols[0].x}" y="${y + 17}" class="${crit ? "lc" : bold ? "lb" : "l"}">${h(r.code)}</text>` +
        `<text x="${cols[1].x + ind}" y="${y + 17}" class="${bold ? "lb" : "l"}">${h(fit(r.name, cols[1].w - ind, bold))}</text>` +
        `<text x="${cols[2].x}" y="${y + 17}" class="${bold ? "lb" : "l"}">${r.duration}</text>` +
        `<text x="${cols[3].x}" y="${y + 17}" class="${bold ? "lb" : "l"}">${Sched.fmtShort(r.start)}</text>` +
        `<text x="${cols[4].x}" y="${y + 17}" class="${bold ? "lb" : "l"}">${Sched.fmtShort(r.end)}</text>`;
    });
    left += `<line x1="${LW - 1}" x2="${LW - 1}" y1="0" y2="${gH}" stroke="#e2e8f0" stroke-width="2"/>`;
    const crit = res.leaves.filter((r) => r.critical && r.duration > 0).length;
    const title = `<text x="12" y="26" class="tt">${h(p.name)}｜甘特圖</text>` +
      `<text x="12" y="46" class="ts">${Sched.fmt(res.startDate)} ～ ${Sched.fmt(res.finishDate)}　總工期 ${res.end} 個工作天　工作包 ${res.leaves.length}　關鍵路徑工作 ${crit}　（紅色＝關鍵路徑、黃色＝浮時）</text>`;
    const css = `text{font-family:${FONT}} .l{font-size:12px;fill:#1e293b} .lb{font-size:12px;font-weight:700;fill:#1e293b} .lc{font-size:12px;font-weight:700;fill:#dc2626} .lh{font-size:12px;font-weight:700;fill:#1e293b}
      .tt{font-size:18px;font-weight:700;fill:#0f172a} .ts{font-size:12px;fill:#475569}
      .g-off{fill:#f1f5f9} .g-zebra{fill:rgba(0,0,0,.015)} .g-week{stroke:#e2e8f0} .g-month{font-size:12px;font-weight:700;fill:#334155} .g-day{font-size:10px;fill:#64748b} .g-day.off{fill:#94a3b8}
      .g-today{stroke:#ef4444;stroke-dasharray:4 3} .g-today-t{font-size:10px;fill:#ef4444} .g-bar{fill:#5b7ff0} .g-bar.crit{fill:#dc2626} .g-bar.done{fill:#94a3b8}
      .g-sum{fill:#334155} .g-sum.l1{fill:#0f1b3d} .g-ms{fill:#7c3aed} .g-float{fill:#fcd34d} .g-arrow{fill:none;stroke:#94a3b8;stroke-width:1} .g-arrow.crit{stroke:#dc2626;stroke-width:1.3}`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>${css}</style>
      <rect width="${W}" height="${H}" fill="#fff"/>${title}<g transform="translate(0,${TOP})">${left}<g transform="translate(${LW},0)">${inner}</g></g></svg>`;
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    try { await img.decode(); } catch { return say("甘特圖轉成圖片失敗，請重新整理後再試一次。"); }
    const scale = Math.min(2, Math.sqrt(16e6 / (W * H)));
    const c = document.createElement("canvas"); c.width = Math.round(W * scale); c.height = Math.round(H * scale);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    const name = `${p.name}_甘特圖`.replace(/[\\/:*?"<>|]/g, "_");
    c.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name + ".png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast("已下載甘特圖 PNG"); }, "image/png");
  }

  // 下載燃盡圖 PNG：依目前檢視範圍與座標軸設定，加上標題與圖例
  async function downloadBurnPng() {
    const src = $("#main").querySelector("svg.burn-svg"); if (!src) return;
    const p = P(), [, , vw, vh] = src.getAttribute("viewBox").split(" ").map(Number);
    const inner = src.innerHTML, TOP = 74, W = vw, H = vh + TOP;
    const FONT = `-apple-system, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
    const sel = $("#burnSprint"), scopeTxt = sel ? sel.selectedOptions[0].textContent : "整個專案";
    const lg = (x, color, dash, t) => `<line x1="${x}" x2="${x + 22}" y1="58" y2="58" stroke="${color}" stroke-width="3" ${dash ? 'stroke-dasharray="6 4"' : ""}/><text x="${x + 28}" y="62" class="ts">${t}</text>`;
    const css = `text{font-family:${FONT}} .tt{font-size:18px;font-weight:700;fill:#0f172a} .ts{font-size:12px;fill:#475569}
      .b-grid{stroke:#eef2f7} .b-grid5{stroke:#dbe3ee} .b-axis{font-size:11px;fill:#64748b} .b-axis5{fill:#334155;font-weight:600} .b-tick{stroke:#cbd5e1}
      .b-sprint{stroke:#cbd5e1;stroke-dasharray:3 3} .b-ideal{fill:none;stroke:#94a3b8;stroke-width:2;stroke-dasharray:6 4}
      .b-plan{fill:none;stroke:#2f5bea;stroke-width:2.2} .b-actual{fill:none;stroke:#dc2626;stroke-width:2.6} .b-dot{fill:#dc2626}`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><style>${css}</style>
      <rect width="${W}" height="${H}" fill="#fff"/><text x="14" y="26" class="tt">${h(p.name)}｜燃盡圖</text><text x="14" y="44" class="ts">檢視範圍：${h(scopeTxt)}　輸出日期：${Sched.fmt(new Date())}</text>
      ${lg(14, "#94a3b8", true, "理想燃盡線")}${lg(120, "#2f5bea", false, "依排程預計剩餘")}${lg(250, "#dc2626", false, "實際剩餘（至今天）")}
      <g transform="translate(0,${TOP})">${inner}</g></svg>`;
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
    try { await img.decode(); } catch { return say("燃盡圖轉成圖片失敗，請重新整理後再試一次。"); }
    const scale = Math.min(2.5, Math.sqrt(16e6 / (W * H)));
    const c = document.createElement("canvas"); c.width = Math.round(W * scale); c.height = Math.round(H * scale);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
    const name = `${p.name}_燃盡圖`.replace(/[\\/:*?"<>|]/g, "_");
    c.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name + ".png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast("已下載燃盡圖 PNG"); }, "image/png");
  }
  function download(name, text, type) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ───────────── 事件 ─────────────
  const ACTIONS = {
    exportMd: exportMarkdown,
    exportJson: () => download(`${P().name}.json`, JSON.stringify(P(), null, 2), "application/json"),
    importJson: () => $("#fileImport").click(),
    print: () => window.print(),
    loadSample: () => {
      const p = P(); const hasContent = p.interviews.some((i) => i.content.trim()) || p.charter;
      const target = hasContent ? (projects.push(newProject()), projects[projects.length - 1]) : p;
      Object.assign(target, JSON.parse(JSON.stringify(window.SAMPLE_PROJECT)));
      target.interviews.forEach((i) => (i.id = uid()));
      current = target.id; save(true); go("interview"); toast("已載入印刷產業範例訪談");
    },
    deleteProject: async () => {
      if (!await ask(`確定刪除專案「${P().name}」？專案檔會移到 projects/.deleted/ 資料夾，需要時可以找回。`)) return;
      const delId = current;
      projects = projects.filter((x) => x.id !== current); if (!projects.length) projects.push(newProject());
      current = projects[0].id; fileSync.dirty.delete(delId); save(true); render();
      if (fileSync.on) { const r = await fetch(`/api/projects/${encodeURIComponent(delId)}`, { method: "DELETE" }).then((x) => x.json()).catch(() => null); delete fileSync.files[delId]; delete fileSync.base[delId];
        if (r?.file) toast(`已刪除，檔案移到 projects/.deleted/（需要時可以找回）`); }
    },
    charterEditAll: () => { const any = Object.values(ui.charterEdit).some(Boolean); P().charter.sections.forEach((_, i) => (ui.charterEdit[i] = !any)); render(); },
    ittoEdit: () => { ui.ittoEdit = !ui.ittoEdit; render(); },
    fitTarget: () => {
      const p = P(), s = p.schedule, cal = Sched.makeCalendar(s.startDate, s.skipWeekends !== false, s.holidays);
      const tgt = Sched.parseDate(s.targetDate); if (!tgt) return;
      const N = cal.indexOf(tgt); // 目標日（含）之前可用的工作天數
      if (N < 1) return say("目標完工日早於或等於開始日，請重新設定。");
      const base = s.durationBackup || Object.fromEntries(Object.entries(s.tasks).map(([k, t]) => [k, +t.duration || 0]));
      const apply = (f) => Object.entries(base).forEach(([k, d]) => { if (s.tasks[k]) s.tasks[k].duration = d > 0 ? Math.max(1, Math.round(d * f)) : 0; });
      apply(1);
      const end0 = Sched.compute(p).end;
      if (end0 <= N) { save(true); render(); return toast("目前排程已能在目標完工日前完成，不需壓縮。"); }
      let f = N / end0, end = end0;
      for (let i = 0; i < 60; i++) { apply(f); end = Sched.compute(p).end; if (end <= N) break; f *= 0.95; }
      if (end <= N) { // 往回微調，讓完工日盡量貼近目標日
        for (let g = f * 1.01; g < 1; g *= 1.01) { apply(g); const e = Sched.compute(p).end; if (e > N) break; f = g; end = e; }
        apply(f);
        // 再把關鍵路徑上被壓最多的工作逐一加回 1 天，直到剛好填滿目標日
        for (let guard = 0; guard < 500 && end < N; guard++) {
          const r = Sched.compute(p);
          const c = r.leaves.filter((x) => x.critical && base[x.code] > s.tasks[x.code].duration).sort((a, b) => (base[b.code] - s.tasks[b.code].duration) - (base[a.code] - s.tasks[a.code].duration))[0];
          if (!c) break;
          s.tasks[c.code].duration++; const e = Sched.compute(p).end;
          if (e > N) { s.tasks[c.code].duration--; break; } end = e;
        }
      }
      s.durationBackup = base; save(true); render();
      if (end > N) say(`即使每個工作包都壓到 1 天，仍需 ${end} 個工作天，超過目標的 ${N} 天。請調整前置關係讓更多工作並行，或延後目標日。`);
      else toast(`已依比例壓縮工期（約原本的 ${Math.round(f * 100)}%），完工日已落在目標日之前。可按「還原壓縮前工期」恢復。`, 4500);
    },
    restoreDurations: () => {
      const s = P().schedule; if (!s.durationBackup) return;
      Object.entries(s.durationBackup).forEach(([k, d]) => { if (s.tasks[k]) s.tasks[k].duration = d; });
      delete s.durationBackup; save(true); render(); toast("已還原壓縮前的工期");
    },
    ittoAdd: () => { P().scope.itto.push({ code: "", process: "新工作流程", description: "", inputs: [], tools: [], outputs: [] }); save(true); render(); },
  };

  document.addEventListener("click", async (e) => {
    const t = e.target.closest("button, a, [data-nav]"); if (!t) { if (!e.target.closest(".menu")) $("#moreMenu").classList.remove("open"); return; }
    if (t.id === "btnMore") { $("#moreMenu").classList.toggle("open"); return; }
    $("#moreMenu").classList.remove("open");
    if (t.dataset.nav) return go(t.dataset.nav);
    if (t.dataset.gen) return GEN[t.dataset.gen]();
    if (t.dataset.act) return ACTIONS[t.dataset.act]?.();
    if (t.dataset.tact) return onTableAction(t);
    if (t.dataset.jump) { e.preventDefault(); document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: "smooth" }); return; }
    if (t.dataset.burndl) return downloadBurnPng();
    if (t.dataset.burnx) { ui.burnX = t.dataset.burnx; return render(); }
    if (t.dataset.burny) { ui.burnY = t.dataset.burny; return render(); }
    if (t.dataset.wbsview) { ui.wbsView = t.dataset.wbsview; return render(); }
    if (t.dataset.minddl) return downloadMindmap(t.dataset.minddl);
    if (t.dataset.ganttdl) return downloadGanttPng();
    if (t.dataset.mindzoom) { const v = t.dataset.mindzoom; if (v === "fit") ui.mindFit = true; else { ui.mindZoom = v === "1" ? 1 : Math.max(0.3, Math.min(2, Math.round(((ui.mindFit ? 0.5 : ui.mindZoom) + (v === "+" ? 0.1 : -0.1)) * 10) / 10)); ui.mindFit = false; } return render(); }
    if (t.dataset.zoom) { if (t.dataset.zoom === "fit") ui.ganttFit = true; else { ui.ganttZoom = Math.max(16, Math.min(48, Math.round(ui._ganttPx || ui.ganttZoom) + (t.dataset.zoom === "+" ? 4 : -4))); ui.ganttFit = false; } return render(); }
    if (t.dataset.ivdel != null) { if (!await ask("刪除這次訪談紀錄？")) return; P().interviews.splice(+t.dataset.ivdel, 1); if (!P().interviews.length) P().interviews.push({ id: uid(), date: todayStr(), who: "", content: "" }); save(true); return render(); }
    if (t.dataset.ittodel != null) { if (!await ask("刪除此工作流程？")) return; P().scope.itto.splice(+t.dataset.ittodel, 1); save(true); return render(); }
    if (t.dataset.blkact) {
      const sec = blkSection(t.dataset.blk), blocks = parseBlocks(sec.content), b = +t.dataset.b, a = t.dataset.blkact, blk = blocks[b];
      const n = blk && blk.type === "table" ? Math.max(...blk.rows.map((r) => r.length), 1) : 0;
      if (a === "radd") blk.rows.splice(+t.dataset.r + 1, 0, Array(n).fill(""));
      else if (a === "rdel") { if (blk.rows[+t.dataset.r].some(Boolean) && !await ask("刪除這一列？")) return; blk.rows.splice(+t.dataset.r, 1); }
      else if (a === "cadd") { blk.rows.forEach((r, ri) => { while (r.length < n) r.push(""); r.push(ri ? "" : "新欄位"); }); blk.sep = null; }
      else if (a === "cdel") { if (n <= 1) return; if (!await ask("刪除最後一欄？")) return; blk.rows.forEach((r) => r.splice(n - 1)); blk.sep = null; }
      else if (a === "bdel") { if (!await ask(`刪除這個${blk.type === "table" ? "表格" : "文字段落"}？`)) return; blocks.splice(b, 1); }
      else if (a === "bup" && b > 0) [blocks[b - 1], blocks[b]] = [blocks[b], blocks[b - 1]];
      else if (a === "bdown" && b < blocks.length - 1) [blocks[b + 1], blocks[b]] = [blocks[b], blocks[b + 1]];
      else if (a === "addtext") blocks.push({ type: "text", text: "新段落" });
      else if (a === "addtable") blocks.push({ type: "table", rows: [["欄位一", "欄位二"], ["", ""]], sep: null });
      sec.content = serializeBlocks(blocks); save(true); return render();
    }
    if (t.dataset.modexp) return t.dataset.modexp === "md" ? exportModuleMd(t.dataset.mod) : exportModulePdf(t.dataset.mod);
    if (t.dataset.secact) {
      const { list, st } = secStore(t.dataset.sec), i = +t.dataset.i, a = t.dataset.secact;
      if (a === "toggle") st[i] = !st[i];
      else if (a === "raw") st[i] = "raw";
      else if (a === "cells") st[i] = true;
      else if (a === "add") { list.push({ key: "custom", title: "新章節", content: "" }); st[list.length - 1] = true; }
      else if (a === "del") { if (!await ask(`刪除章節「${list[i].title}」？`)) return; list.splice(i, 1); Object.keys(st).forEach((k) => delete st[k]); }
      else if (a === "up" && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; [st[i - 1], st[i]] = [st[i], st[i - 1]]; }
      else if (a === "down" && i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; [st[i + 1], st[i]] = [st[i], st[i + 1]]; }
      save(true); render(); return;
    }
    if (t.id === "addInterview") { P().interviews.push({ id: uid(), date: todayStr(), who: "", content: "" }); save(true); return render(); }
    if (t.id === "btnNewProject") { const name = await askText("新專案名稱", "新專案"); if (!name) return; const np = newProject({ name }); projects.push(np); current = np.id; save(true); return go("interview"); }
  });

  document.addEventListener("input", (e) => {
    const el = e.target, p = P(), d = el.dataset;
    if (d.t) return onTableInput(e, false);
    if (d.pf) { p[d.pf] = el.value; if (d.pf === "name") renderProjectSelect(); return save(); }
    if (d.iv != null) { p.interviews[+d.iv][d.f] = el.value; return save(); }
    if (d.cm) { if (d.cm === "title") p.charter.title = el.value; else (p.charter.meta = p.charter.meta || {})[d.cm] = el.value; return save(); }
    if (d.blk) {
      const sec = blkSection(d.blk), blocks = parseBlocks(sec.content), blk = blocks[+d.b];
      if (d.r != null) blk.rows[+d.r][+d.c] = el.value.replace(/\n/g, " ");
      else blk.text = el.value.replace(/^\s*\|/gm, (m) => m.replace("|", "｜")); // 文字段落內不讓 | 開頭被誤判成表格
      sec.content = serializeBlocks(blocks); return save();
    }
    if (d.sec) { secStore(d.sec).list[+d.i][d.f] = el.value; return save(); }
    if (d.itto != null) { const x = p.scope.itto[+d.itto]; x[d.f] = ["inputs", "tools", "outputs"].includes(d.f) ? el.value.split("\n").map((s) => s.trim()).filter(Boolean) : el.value; return save(); }
  });
  document.addEventListener("change", (e) => {
    const el = e.target, p = P(), d = el.dataset;
    if (d.t) return onTableInput(e, true);
    if (el.id === "projectSelect") { current = el.value; save(true); ui.charterEdit = {}; ui.scopeEdit = {}; return render(); }
    if (el.name === "mode") { forceOffline = el.value === "offline"; localStorage.setItem("pmstudio.offline", forceOffline ? "1" : "0"); renderAiStatus(); return render(); }
    if (d.sch) { p.schedule[d.sch] = el.type === "checkbox" ? el.checked : el.type === "number" ? Math.max(1, +el.value || 1) : el.value; save(true); return render(); }
    if (el.id === "optArrows") { ui.arrows = el.checked; return render(); }
    if (el.id === "optFloat") { ui.showFloat = el.checked; return render(); }
    if (el.id === "burnSprint") { ui.burnSprint = el.value; return render(); }
    if (d.done) { const t = p.schedule.tasks[d.done]; t.doneDate = el.checked ? todayStr() : ""; save(true); return render(); }
    if (d.donedate) { p.schedule.tasks[d.donedate].doneDate = el.value; save(true); return render(); }
  });
  $("#fileImport").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const data = JSON.parse(await f.text()); if (!data.interviews) throw new Error("不是有效的專案檔"); data.id = uid(); projects.push(data); current = data.id; save(true); go("interview"); toast("已匯入專案：" + data.name); }
    catch (err) { say("匯入失敗：" + err.message); }
    e.target.value = "";
  });

  renderAiStatus();
  fetch("/api/status").then((r) => r.json()).then((s) => { aiInfo = s; }).catch(() => {}).finally(() => { renderAiStatus(); render(); });
  render();
  loadFromFiles().then(() => { render(); setSaveState(fileSync.state); });
})();
