import { MODELS, START_KEYS, analyzeSubject, generateUseCases, generateVariations, gradeAnswer } from "./ai.js";

// ================= Penyimpanan lokal =================
const LS_KEY = "explainbystart.v1";
const defaultState = () => ({
  settings: { apiKey: "", model: MODELS[0].id, passScore: 70 },
  topics: {}, // id -> topic
  order: [], // id topik, terbaru di depan
});

let state = load();
function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    return { ...defaultState(), ...s, settings: { ...defaultState().settings, ...s.settings } };
  } catch {
    return defaultState();
  }
}
function save() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (e) {
    toast("Gagal menyimpan ke penyimpanan lokal: " + e.message, "error");
  }
}
let saveTimer;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// ================= Utilitas =================
const LABELS = {
  situation: { short: "S", name: "Situation", hint: "Konteks/keadaan awal: siapa, di mana, sedang apa?" },
  threat: { short: "T", name: "Threat", hint: "Masalah atau risiko apa yang muncul kalau tidak ditangani?" },
  action: { short: "A", name: "Action", hint: "Tindakan apa yang dilakukan dengan subjek ini? Fitur apa yang dipakai?" },
  result: { short: "R", name: "Result", hint: "Apa hasilnya setelah tindakan dilakukan?" },
  lesson: { short: "T", name: "Taken Lesson", hint: "Pelajaran apa yang bisa diambil dan diterapkan di tempat lain?" },
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const $ = (sel, root = document) => root.querySelector(sel);

function toast(msg, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), type === "error" ? 7000 : 3500);
}

// Kemiripan berbasis pasangan kata (bigram): seberapa banyak jawaban yang menyalin teks asli.
function wordBigrams(text) {
  const w = String(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < w.length - 1; i++) out.push(w[i] + " " + w[i + 1]);
  return out;
}
function similarity(answer, variation) {
  const a = wordBigrams(START_KEYS.map((k) => answer[k] || "").join(" "));
  if (!a.length) return 0;
  const orig = new Set(wordBigrams(START_KEYS.map((k) => variation[k]).join(" ")));
  return a.filter((b) => orig.has(b)).length / a.length;
}

function passed(grade) {
  return grade && grade.total >= state.settings.passScore;
}

function useCaseProgress(uc) {
  const n = (uc.variations || []).filter((_, i) => passed(uc.answers?.[i]?.grade)).length;
  return { done: n, total: 5 };
}
function topicProgress(t) {
  const total = t.useCases.length * 5;
  const done = t.useCases.reduce((s, uc) => s + useCaseProgress(uc).done, 0);
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

function requireKey() {
  if (!state.settings.apiKey) {
    toast("Isi API key Claude terlebih dahulu.", "error");
    openSettings();
    return false;
  }
  return true;
}
const ai = () => ({ apiKey: state.settings.apiKey, model: state.settings.model });

// Status proses yang sedang berjalan (agar tombol tidak diklik dua kali).
const busy = new Set();
async function run(key, fn) {
  if (busy.has(key)) return;
  busy.add(key);
  render();
  try {
    await fn();
  } catch (e) {
    toast(e.message || String(e), "error");
  } finally {
    busy.delete(key);
    render();
  }
}

// ================= Routing =================
function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] === "t" && state.topics[parts[1]]) {
    const topic = state.topics[parts[1]];
    if (parts[2] === "u" && topic.useCases[+parts[3]]) {
      return { view: "usecase", topic, ucIndex: +parts[3], varIndex: Math.min(4, Math.max(0, +(parts[5] ?? 0) || 0)) };
    }
    return { view: "topic", topic };
  }
  return { view: "home" };
}
window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
});

// Draf analisis di beranda (belum disimpan sebagai topik).
let pending = null; // { subject, analysis, count }

// ================= Render =================
function render() {
  renderSidebar();
  const r = route();
  const main = $("#main");
  if (r.view === "home") main.innerHTML = homeView();
  else if (r.view === "topic") main.innerHTML = topicView(r.topic);
  else main.innerHTML = useCaseView(r.topic, r.ucIndex, r.varIndex);
  $("#modelBadge").textContent = MODELS.find((m) => m.id === state.settings.model)?.label.split(" (")[0] || state.settings.model;
}

function renderSidebar() {
  const r = route();
  const activeId = r.topic?.id;
  const items = state.order
    .map((id) => state.topics[id])
    .filter(Boolean)
    .map((t) => {
      const p = topicProgress(t);
      return `<li class="${t.id === activeId ? "active" : ""}">
        <a href="#/t/${t.id}"><span class="name">${esc(t.name)}</span>
        <span class="meta">${t.useCases.length} use case · ${p.pct}% lulus</span>
        <span class="bar"><span style="width:${p.pct}%"></span></span></a>
        <button class="icon del" data-action="delete-topic" data-id="${t.id}" title="Hapus">✕</button>
      </li>`;
    })
    .join("");
  $("#history").innerHTML = items || `<li class="empty">Belum ada riwayat.</li>`;
}

function homeView() {
  const loading = busy.has("analyze");
  const making = busy.has("usecases");
  let rec = "";
  if (pending?.analysis) {
    const a = pending.analysis;
    rec = `<section class="card rec">
      ${a.recognized ? "" : `<p class="warn">⚠ Claude kurang mengenali subjek ini. Hasilnya mungkin kurang akurat; coba tulis nama yang lebih spesifik.</p>`}
      <h2>${esc(a.canonical_name)}</h2>
      <p class="muted">${esc(a.description)}</p>
      <div class="rec-box">
        <div><span class="big">${a.recommended_count}</span><span>use case direkomendasikan</span></div>
        <p>${esc(a.reason)}</p>
      </div>
      <label class="count-row">Jumlah use case yang ingin dibuat
        <input type="number" id="ucCount" min="1" max="${a.max_count}" value="${pending.count}">
        <span class="muted">maks. ${a.max_count}</span>
      </label>
      <div class="row">
        <button class="primary" data-action="make-usecases" ${making ? "disabled" : ""}>${making ? spinner("Membuat use case…") : "Buat daftar use case"}</button>
        <button class="ghost" data-action="reset-pending">Batal</button>
      </div>
    </section>`;
  }
  return `<section class="hero">
      <h1>Apa yang ingin Anda pahami?</h1>
      <p class="muted">Ketik nama tool, teknologi, konsep, atau benda. Aplikasi akan menyusun use case-nya, menjelaskan tiap use case dengan metode <b>START</b>, lalu menguji pemahaman Anda.</p>
      <form id="subjectForm" class="subject-form">
        <input id="subject" placeholder="Contoh: GitLab, Excel, Docker, Drone, Kompos…" autocomplete="off" value="${esc(pending?.subject || "")}" ${loading ? "disabled" : ""}>
        <button class="primary" ${loading ? "disabled" : ""}>${loading ? spinner("Menganalisis…") : "Analisis"}</button>
      </form>
      ${startLegend()}
    </section>
    ${rec}`;
}

function startLegend() {
  return `<div class="legend">${START_KEYS.map(
    (k) => `<span class="chip k-${k}"><b>${LABELS[k].short}</b> ${LABELS[k].name}</span>`
  ).join("")}</div>`;
}

function topicView(t) {
  const p = topicProgress(t);
  const cards = t.useCases
    .map((uc, i) => {
      const up = useCaseProgress(uc);
      const status = !uc.variations ? "Belum dibuka" : up.done === 5 ? "Selesai" : `${up.done}/5 variasi lulus`;
      return `<a class="card uc ${up.done === 5 ? "done" : ""}" href="#/t/${t.id}/u/${i}">
        <span class="num">${i + 1}</span>
        <div>
          <span class="cat">${esc(uc.category)}</span>
          <h3>${esc(uc.title)}</h3>
          <p><b>Masalah:</b> ${esc(uc.problem)}</p>
          <p class="muted">${esc(uc.summary)}</p>
        </div>
        <span class="status">${status}</span>
      </a>`;
    })
    .join("");
  return `<nav class="crumb"><a href="#/">Beranda</a> / ${esc(t.name)}</nav>
    <header class="page-head">
      <h1>${esc(t.name)}</h1>
      <p class="muted">${esc(t.description)}</p>
      <div class="progress"><span style="width:${p.pct}%"></span></div>
      <p class="muted small">${p.done} dari ${p.total} variasi lulus (ambang lulus ≥ ${state.settings.passScore})</p>
    </header>
    <div class="uc-list">${cards}</div>`;
}

function useCaseView(t, ucIndex, varIndex) {
  const uc = t.useCases[ucIndex];
  const head = `<nav class="crumb"><a href="#/">Beranda</a> / <a href="#/t/${t.id}">${esc(t.name)}</a> / Use case ${ucIndex + 1}</nav>
    <header class="page-head">
      <span class="cat">${esc(uc.category)}</span>
      <h1>${esc(uc.title)}</h1>
      <p><b>Masalah:</b> ${esc(uc.problem)}</p>
    </header>`;
  const genKey = `var:${t.id}:${ucIndex}`;
  if (!uc.variations) {
    const loading = busy.has(genKey);
    return `${head}<section class="card center">
      <p>Penjelasan START untuk use case ini belum dibuat.</p>
      <button class="primary" data-action="gen-variations" ${loading ? "disabled" : ""}>${loading ? spinner("Membuat 5 variasi paragraf…") : "Buat 5 variasi penjelasan"}</button>
    </section>`;
  }

  const tabs = uc.variations
    .map((v, i) => {
      const g = uc.answers?.[i]?.grade;
      const badge = g ? `<span class="badge ${passed(g) ? "ok" : "no"}">${g.total}</span>` : "";
      return `<a class="tab ${i === varIndex ? "active" : ""}" href="#/t/${t.id}/u/${ucIndex}/v/${i}">Variasi ${i + 1}${badge}<small>${esc(v.scenario)}</small></a>`;
    })
    .join("");

  const v = uc.variations[varIndex];
  const ans = uc.answers?.[varIndex] || {};
  const draft = ans.draft || {};
  const hidden = !!ans.hideParagraph;
  const gradeKey = `grade:${t.id}:${ucIndex}:${varIndex}`;
  const grading = busy.has(gradeKey);

  const paragraph = `<p class="paragraph ${state.showLabels ? "labeled" : ""}">${START_KEYS.map(
    (k) => `<span class="seg k-${k}"><b class="tag">${LABELS[k].name}</b>${esc(v[k])}</span>`
  ).join(" ")}</p>`;

  const fields = START_KEYS.map(
    (k) => `<label class="field k-${k}">
      <span class="flabel"><b>${LABELS[k].short}</b> ${LABELS[k].name}</span>
      <textarea data-field="${k}" rows="3" placeholder="${esc(LABELS[k].hint)}" ${grading ? "disabled" : ""}>${esc(draft[k] || "")}</textarea>
    </label>`
  ).join("");

  return `${head}
    <div class="tabs">${tabs}</div>
    <section class="card">
      <div class="row between">
        <h2>Skenario: ${esc(v.scenario)}</h2>
        <div class="row">
          <label class="toggle"><input type="checkbox" data-action="toggle-labels" ${state.showLabels ? "checked" : ""}> Tampilkan label START</label>
          <label class="toggle"><input type="checkbox" data-action="toggle-hide" ${hidden ? "checked" : ""}> Sembunyikan paragraf (mode uji)</label>
        </div>
      </div>
      ${hidden ? `<p class="hidden-note">Paragraf disembunyikan. Tulis ulang dari ingatan Anda untuk menguji pemahaman.</p>` : paragraph}
    </section>
    <section class="card">
      <h2>Jelaskan ulang dengan kata-kata Anda sendiri</h2>
      <p class="muted small">Isi kelima elemen START. Jangan menyalin paragraf: jawaban yang disalin akan dikurangi nilainya.</p>
      <div class="fields">${fields}</div>
      <div class="row">
        <button class="primary" data-action="grade" ${grading ? "disabled" : ""}>${grading ? spinner("Menilai…") : "Nilai jawaban saya"}</button>
        <button class="ghost" data-action="clear-draft" ${grading ? "disabled" : ""}>Kosongkan</button>
      </div>
    </section>
    ${ans.grade ? gradeView(ans.grade, ans.history || []) : ""}
    <div class="row between nav-vars">
      ${varIndex > 0 ? `<a class="ghost btn" href="#/t/${t.id}/u/${ucIndex}/v/${varIndex - 1}">← Variasi ${varIndex}</a>` : "<span></span>"}
      ${varIndex < 4 ? `<a class="ghost btn" href="#/t/${t.id}/u/${ucIndex}/v/${varIndex + 1}">Variasi ${varIndex + 2} →</a>` : `<a class="ghost btn" href="#/t/${t.id}">Kembali ke daftar use case</a>`}
    </div>`;
}

function gradeView(g, history) {
  const ok = passed(g);
  const rows = START_KEYS.map(
    (k) => `<div class="grow k-${k}">
      <div class="gtop"><span><b>${LABELS[k].short}</b> ${LABELS[k].name}</span><span>${g[k].score}/20</span></div>
      <div class="gbar"><span style="width:${g[k].score * 5}%"></span></div>
      <p>${esc(g[k].feedback)}</p>
    </div>`
  ).join("");
  const hist =
    history.length > 1
      ? `<p class="muted small">Riwayat skor: ${history.map((h) => `<span class="hist ${h >= state.settings.passScore ? "ok" : "no"}">${h}</span>`).join(" → ")}</p>`
      : "";
  return `<section class="card grade ${ok ? "pass" : "fail"}">
    <div class="score-head">
      <div class="score"><span>${g.total}</span><small>/100</small></div>
      <div>
        <h2>${ok ? "✅ Paham" : "❌ Belum Paham"}</h2>
        <p class="muted small">Ambang lulus ≥ ${state.settings.passScore}</p>
      </div>
    </div>
    ${g.copied ? `<p class="warn">⚠ Jawaban Anda terdeteksi banyak menyalin paragraf asli. Coba jelaskan dengan kata-kata Anda sendiri.</p>` : ""}
    <p>${esc(g.overall_feedback)}</p>
    ${g.missing_concepts?.length ? `<p><b>Konsep yang belum disebut:</b> ${g.missing_concepts.map(esc).join(", ")}</p>` : ""}
    <div class="grows">${rows}</div>
    ${hist}
  </section>`;
}

function spinner(text) {
  return `<span class="spin"></span>${esc(text)}`;
}

// ================= Aksi =================
document.addEventListener("submit", (e) => {
  if (e.target.id === "subjectForm") {
    e.preventDefault();
    const subject = $("#subject").value.trim();
    if (!subject) return toast("Ketik nama subjek terlebih dahulu.", "error");
    if (!requireKey()) return;
    pending = { subject };
    run("analyze", async () => {
      const analysis = await analyzeSubject({ ...ai(), subject });
      pending = { subject, analysis, count: analysis.recommended_count };
    });
  }
  if (e.target.id === "settingsForm") {
    e.preventDefault();
    const f = e.target;
    state.settings.apiKey = f.apiKey.value.trim();
    state.settings.model = f.model.value;
    state.settings.passScore = Math.min(100, Math.max(1, parseInt(f.passScore.value, 10) || 70));
    save();
    closeSettings();
    toast("Pengaturan disimpan.");
    render();
  }
});

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.tagName === "INPUT") return;
  const action = el.dataset.action;
  const r = route();

  if (action === "settings") openSettings();
  else if (action === "close-settings") closeSettings();
  else if (action === "reset-pending") {
    pending = null;
    render();
  } else if (action === "make-usecases") {
    if (!requireKey() || !pending?.analysis) return;
    const max = pending.analysis.max_count;
    const count = Math.min(max, Math.max(1, parseInt($("#ucCount").value, 10) || pending.analysis.recommended_count));
    pending.count = count;
    run("usecases", async () => {
      const a = pending.analysis;
      const list = await generateUseCases({ ...ai(), subject: a.canonical_name, description: a.description, count });
      const id = uid();
      state.topics[id] = {
        id,
        name: a.canonical_name,
        input: pending.subject,
        description: a.description,
        recommendation: { count: a.recommended_count, reason: a.reason },
        createdAt: Date.now(),
        useCases: list.map((u) => ({ ...u, variations: null, answers: {} })),
      };
      state.order.unshift(id);
      save();
      pending = null;
      location.hash = `#/t/${id}`;
    });
  } else if (action === "gen-variations" && r.view === "usecase") {
    if (!requireKey()) return;
    const { topic, ucIndex } = r;
    run(`var:${topic.id}:${ucIndex}`, async () => {
      const uc = topic.useCases[ucIndex];
      uc.variations = await generateVariations({ ...ai(), subject: topic.name, useCase: uc });
      uc.answers = {};
      save();
    });
  } else if (action === "grade" && r.view === "usecase") {
    if (!requireKey()) return;
    const { topic, ucIndex, varIndex } = r;
    const uc = topic.useCases[ucIndex];
    const entry = (uc.answers[varIndex] ||= {});
    const draft = entry.draft || {};
    const filled = START_KEYS.filter((k) => (draft[k] || "").trim().length > 0);
    if (filled.length < 5) {
      const missing = START_KEYS.filter((k) => !filled.includes(k)).map((k) => LABELS[k].name);
      return toast("Lengkapi dulu kolom: " + missing.join(", "), "error");
    }
    run(`grade:${topic.id}:${ucIndex}:${varIndex}`, async () => {
      const variation = uc.variations[varIndex];
      const grade = await gradeAnswer({
        ...ai(),
        subject: topic.name,
        useCase: uc,
        variation,
        answer: draft,
        similarity: similarity(draft, variation),
      });
      grade.answer = { ...draft };
      grade.at = Date.now();
      entry.grade = grade;
      entry.history = [...(entry.history || []), grade.total];
      save();
      setTimeout(() => $(".grade")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    });
  } else if (action === "clear-draft" && r.view === "usecase") {
    const entry = (r.topic.useCases[r.ucIndex].answers[r.varIndex] ||= {});
    entry.draft = {};
    save();
    render();
  } else if (action === "delete-topic") {
    e.preventDefault();
    const t = state.topics[el.dataset.id];
    if (!t || !confirm(`Hapus "${t.name}" beserta semua jawaban dan nilainya?`)) return;
    delete state.topics[t.id];
    state.order = state.order.filter((id) => id !== t.id);
    save();
    if (r.topic?.id === t.id) location.hash = "#/";
    render();
  } else if (action === "export") exportData();
  else if (action === "import") $("#importFile").click();
});

document.addEventListener("change", (e) => {
  const el = e.target;
  const r = route();
  if (el.dataset.action === "toggle-labels") {
    state.showLabels = el.checked;
    save();
    render();
  } else if (el.dataset.action === "toggle-hide" && r.view === "usecase") {
    const entry = (r.topic.useCases[r.ucIndex].answers[r.varIndex] ||= {});
    entry.hideParagraph = el.checked;
    save();
    render();
  } else if (el.id === "importFile" && el.files[0]) {
    importData(el.files[0]);
    el.value = "";
  }
});

// Simpan draf jawaban saat mengetik (tanpa render ulang agar kursor tidak hilang).
document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.field) {
    const r = route();
    if (r.view !== "usecase") return;
    const entry = (r.topic.useCases[r.ucIndex].answers[r.varIndex] ||= {});
    (entry.draft ||= {})[el.dataset.field] = el.value;
    saveSoon();
  } else if (el.id === "ucCount" && pending) {
    pending.count = parseInt(el.value, 10) || pending.count;
  }
});

// ================= Pengaturan =================
function openSettings() {
  const s = state.settings;
  $("#settingsForm").innerHTML = `
    <h2>Pengaturan</h2>
    <label>API key Claude
      <input type="password" name="apiKey" value="${esc(s.apiKey)}" placeholder="sk-ant-…" autocomplete="off">
      <span class="muted small">Disimpan hanya di browser ini (localStorage) dan hanya dikirim ke api.anthropic.com. Buat API key di platform.claude.com.</span>
    </label>
    <label>Model
      <select name="model">${MODELS.map((m) => `<option value="${m.id}" ${m.id === s.model ? "selected" : ""}>${esc(m.label)}</option>`).join("")}</select>
    </label>
    <label>Ambang lulus (skor minimal untuk "Paham")
      <input type="number" name="passScore" min="1" max="100" value="${s.passScore}">
    </label>
    <div class="row">
      <button class="primary">Simpan</button>
      <button type="button" class="ghost" data-action="close-settings">Tutup</button>
    </div>`;
  $("#settings").showModal();
}
function closeSettings() {
  $("#settings").close();
}

// ================= Ekspor / impor =================
function exportData() {
  const data = { ...state, settings: { ...state.settings, apiKey: "" } };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `explainbystart-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data.topics || !Array.isArray(data.order)) throw new Error("format tidak dikenali");
    let added = 0;
    for (const id of data.order) {
      if (data.topics[id] && !state.topics[id]) {
        state.topics[id] = data.topics[id];
        state.order.push(id);
        added++;
      }
    }
    save();
    render();
    toast(`${added} topik diimpor.`);
  } catch (e) {
    toast("Gagal mengimpor: " + e.message, "error");
  }
}

// ================= Mulai =================
render();
if (!state.settings.apiKey) setTimeout(openSettings, 300);
