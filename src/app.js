import {
  PROVIDERS,
  MODELS,
  GEMINI_MODELS,
  CUSTOM_PRESETS,
  START_KEYS,
  analyzeSubject,
  generateUseCases,
  generateVariations,
  gradeAnswer,
  gradeTranslation,
} from "./ai.js";
import { t, setLang, getLang, detectLang, LANGS } from "./i18n.js";
import { APPS_SCRIPT_CODE, validateSheetUrl, syncNow, pushState } from "./sync.js";
// Alias penerjemah untuk fungsi yang memakai nama variabel `t` untuk topik.
const tr = t;

// ================= Penyimpanan lokal =================
const LS_KEY = "explainbystart.v1";
const defaultState = () => ({
  settings: {
    provider: "claude",
    apiKey: "",
    model: MODELS[0].id,
    geminiApiKey: "",
    geminiModel: GEMINI_MODELS[0].id,
    customBaseUrl: "",
    customApiKey: "",
    customModel: "",
    passScore: 70,
    lang: detectLang(),
    sheetUrl: "",
    sheetToken: "",
  },
  testMode: "retell", // "translate" | "retell"
  topics: {}, // id -> topic
  order: [], // id topik, terbaru di depan
  deleted: {}, // id -> timestamp hapus (untuk sinkronisasi lintas perangkat)
  syncRevision: 0,
});

let state = load();
function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    return {
      ...defaultState(),
      ...s,
      settings: { ...defaultState().settings, ...s.settings },
      deleted: s.deleted && typeof s.deleted === "object" ? s.deleted : {},
    };
  } catch {
    return defaultState();
  }
}
function save() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (e) {
    toast(t("saveFailed", { msg: e.message }), "error");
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
  situation: { short: "S", name: "Situation" },
  threat: { short: "T", name: "Threat" },
  action: { short: "A", name: "Action" },
  result: { short: "R", name: "Result" },
  lesson: { short: "T", name: "Taken Lesson" },
};
const hint = (k) => t("hint_" + k);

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

function currentMode() {
  return state.testMode === "translate" ? "translate" : "retell";
}
function variationLangs(topic, uc) {
  const src = uc?.lang && LANGS[uc.lang] ? uc.lang : topic?.lang && LANGS[topic.lang] ? topic.lang : state.settings.lang;
  const target = src === "en" ? "id" : "en";
  return { src, target };
}
function getModeStore(entry, mode, create = false) {
  if (mode === "translate") {
    if (create) return (entry.translate ||= {});
    return entry?.translate || {};
  }
  return entry || {};
}

function passed(grade) {
  return grade && grade.total >= state.settings.passScore;
}
function variationPassed(ans) {
  return passed(ans?.grade) || passed(ans?.translate?.grade);
}
function variationBestGrade(ans) {
  const g1 = ans?.grade;
  const g2 = ans?.translate?.grade;
  if (g1 && g2) return g1.total >= g2.total ? g1 : g2;
  return g1 || g2 || null;
}

function useCaseProgress(uc) {
  const n = (uc.variations || []).filter((_, i) => variationPassed(uc.answers?.[i])).length;
  return { done: n, total: 5 };
}
function topicProgress(t) {
  const total = t.useCases.length * 5;
  const done = t.useCases.reduce((s, uc) => s + useCaseProgress(uc).done, 0);
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
}

function activeProvider() {
  const p = state.settings.provider;
  return PROVIDERS.some((x) => x.id === p) ? p : "claude";
}
function hasActiveConfig() {
  const p = activeProvider();
  if (p === "gemini") return !!state.settings.geminiApiKey;
  if (p === "custom") return !!(state.settings.customBaseUrl && state.settings.customModel);
  return !!state.settings.apiKey;
}
function requireKey() {
  const p = activeProvider();
  if (p === "gemini" && !state.settings.geminiApiKey) {
    toast(t("needGeminiKey"), "error");
    openSettings();
    return false;
  }
  if (p === "custom" && (!state.settings.customBaseUrl || !state.settings.customModel)) {
    toast(t("needCustomConfig"), "error");
    openSettings();
    return false;
  }
  if (p === "claude" && !state.settings.apiKey) {
    toast(t("needKey"), "error");
    openSettings();
    return false;
  }
  return true;
}
function ai() {
  const p = activeProvider();
  const lang = state.settings.lang;
  if (p === "gemini") {
    return {
      provider: "gemini",
      apiKey: state.settings.geminiApiKey,
      model: state.settings.geminiModel || GEMINI_MODELS[0].id,
      lang,
    };
  }
  if (p === "custom") {
    return {
      provider: "custom",
      apiKey: state.settings.customApiKey || "",
      model: state.settings.customModel || "",
      baseUrl: state.settings.customBaseUrl || "",
      lang,
    };
  }
  return {
    provider: "claude",
    apiKey: state.settings.apiKey,
    model: state.settings.model || MODELS[0].id,
    lang,
  };
}
function activeModelLabel() {
  const p = activeProvider();
  if (p === "gemini") {
    const id = state.settings.geminiModel || GEMINI_MODELS[0].id;
    return GEMINI_MODELS.find((m) => m.id === id)?.name || id;
  }
  if (p === "custom") {
    return state.settings.customModel || "Custom API";
  }
  const id = state.settings.model || MODELS[0].id;
  return MODELS.find((m) => m.id === id)?.name || id;
}
const langBadge = (lang) => (lang && LANGS[lang] ? `<span class="lang-badge">${LANGS[lang].short}</span>` : "");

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
let historyQuery = "";

// ================= Render =================
function render() {
  setLang(state.settings.lang);
  renderChrome();
  renderSidebar();
  renderSyncBar();
  const r = route();
  const main = $("#main");
  if (r.view === "home") main.innerHTML = homeView();
  else if (r.view === "topic") main.innerHTML = topicView(r.topic);
  else main.innerHTML = useCaseView(r.topic, r.ucIndex, r.varIndex);
  $("#modelBadge").textContent = activeModelLabel();
}

// Teks statis di kerangka halaman (header & sidebar).
function renderChrome() {
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.querySelectorAll("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle)));
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => (el.placeholder = t(el.dataset.i18nPlaceholder)));
  document.querySelectorAll("[data-action=set-lang]").forEach((el) => el.classList.toggle("active", el.dataset.lang === getLang()));
}

function renderSidebar() {
  const r = route();
  const activeId = r.topic?.id;
  const allTopics = state.order.map((id) => state.topics[id]).filter(Boolean);
  const q = historyQuery.trim().toLowerCase();
  const filtered = q
    ? allTopics.filter((topic) =>
        `${topic.name || ""} ${topic.input || ""} ${topic.description || ""}`.toLowerCase().includes(q)
      )
    : allTopics;

  const countEl = $("#historyCount");
  if (countEl) {
    countEl.textContent = allTopics.length ? (q ? `${filtered.length}/${allTopics.length}` : `${allTopics.length}`) : "";
  }
  const clearBtn = $("#clearHistorySearch");
  if (clearBtn) clearBtn.hidden = !historyQuery;

  const items = filtered
    .map((topic) => {
      const p = topicProgress(topic);
      return `<li class="${topic.id === activeId ? "active" : ""}">
        <a href="#/t/${topic.id}"><span class="name">${esc(topic.name)} ${langBadge(topic.lang)}</span>
        <span class="meta">${tr("topicMeta", { n: topic.useCases.length, pct: p.pct })}</span>
        <span class="bar"><span style="width:${p.pct}%"></span></span></a>
        <button class="icon del" data-action="delete-topic" data-id="${topic.id}" title="${tr("delete")}">✕</button>
      </li>`;
    })
    .join("");
  const emptyText = allTopics.length && q ? esc(t("noSearchMatch", { q: historyQuery.trim() })) : t("noHistory");
  $("#history").innerHTML = items || `<li class="empty">${emptyText}</li>`;
}

// ================= Sinkronisasi Google Sheets =================
let syncState = { status: "idle", time: "", error: "" };
let syncTimer;
let syncInFlight = false;
let syncQueued = false;

function formatNow() {
  const d = new Date();
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

function renderSyncBar() {
  const box = $("#syncBar");
  if (!box) return;
  if (!state.settings.sheetUrl) {
    box.innerHTML = "";
    return;
  }
  let label = t("syncIdle");
  if (syncState.status === "syncing") label = t("syncing");
  else if (syncState.status === "pending") label = t("syncPending");
  else if (syncState.status === "ok") label = t("syncOk", { time: syncState.time });
  else if (syncState.status === "error") label = t("syncErr");

  box.innerHTML = `<div class="sync-bar ${syncState.status}" title="${esc(syncState.error || label)}">
    <span class="sync-status"><span class="sync-dot"></span><span>${esc(label)}</span></span>
    <button type="button" data-action="sync-now" ${syncState.status === "syncing" ? "disabled" : ""}>${t("syncNow")}</button>
  </div>`;
}

function applyMerged(merged, revision) {
  state.topics = merged.topics;
  state.order = merged.order;
  state.deleted = merged.deleted;
  state.syncRevision = revision;
  save();
}

function schedulePush(delay = 1200) {
  if (!state.settings.sheetUrl) return;
  clearTimeout(syncTimer);
  if (!syncInFlight) {
    syncState.status = "pending";
    syncState.error = "";
    renderSyncBar();
  }
  syncTimer = setTimeout(doPush, delay);
}

async function doPush() {
  const url = state.settings.sheetUrl;
  if (!url) return;
  if (syncInFlight) {
    syncQueued = true;
    return;
  }
  syncInFlight = true;
  syncState = { status: "syncing", time: syncState.time, error: "" };
  renderSyncBar();
  try {
    const res = await pushState({
      url,
      token: state.settings.sheetToken,
      localState: state,
      baseRevision: state.syncRevision,
      passScore: state.settings.passScore,
    });
    applyMerged(res.merged, res.revision);
    syncState = { status: "ok", time: formatNow(), error: "" };
    if (res.hadConflict) render();
    else renderSyncBar();
  } catch (e) {
    syncState = { status: "error", time: "", error: e.message || String(e) };
    renderSyncBar();
  } finally {
    syncInFlight = false;
    if (syncQueued) {
      syncQueued = false;
      schedulePush(500);
    }
  }
}

async function doFullSync({ silent = false } = {}) {
  const url = state.settings.sheetUrl;
  if (!url || syncInFlight) return;
  clearTimeout(syncTimer);
  syncInFlight = true;
  syncState = { status: "syncing", time: syncState.time, error: "" };
  renderSyncBar();
  try {
    const res = await syncNow({
      url,
      token: state.settings.sheetToken,
      localState: state,
      passScore: state.settings.passScore,
    });
    applyMerged(res.merged, res.revision);
    syncState = { status: "ok", time: formatNow(), error: "" };
    if (res.changedLocal || !silent) render();
    else renderSyncBar();
    if (!silent) toast(t("syncSuccessToast", { n: state.order.length }));
  } catch (e) {
    const msg = e.message || String(e);
    syncState = { status: "error", time: "", error: msg };
    renderSyncBar();
    if (!silent) toast(msg, "error");
  } finally {
    syncInFlight = false;
    if (syncQueued) {
      syncQueued = false;
      schedulePush(500);
    }
  }
}

async function copyAppsScript() {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      toast(t("scriptCopied"));
      return;
    }
  } catch {}
  const box = $("#scriptBox");
  if (box) {
    box.focus();
    box.select();
    try {
      if (document.execCommand("copy")) {
        toast(t("scriptCopied"));
        return;
      }
    } catch {}
  }
  toast(t("scriptCopyFailed"), "error");
}

function homeView() {
  const loading = busy.has("analyze");
  const making = busy.has("usecases");
  let rec = "";
  if (pending?.analysis) {
    const a = pending.analysis;
    rec = `<section class="card rec">
      ${a.recognized ? "" : `<p class="warn">${t("notRecognized")}</p>`}
      <h2>${esc(a.canonical_name)}</h2>
      <p class="muted">${esc(a.description)}</p>
      <div class="rec-box">
        <div><span class="big">${a.recommended_count}</span><span>${t("recommended")}</span></div>
        <p>${esc(a.reason)}</p>
      </div>
      <label class="count-row">${t("countLabel")}
        <input type="number" id="ucCount" min="1" max="${a.max_count}" value="${pending.count}">
        <span class="muted">${t("max", { n: a.max_count })}</span>
      </label>
      <div class="row">
        <button class="primary" data-action="make-usecases" ${making ? "disabled" : ""}>${making ? spinner(t("makingUseCases")) : t("makeUseCases")}</button>
        <button class="ghost" data-action="reset-pending">${t("cancel")}</button>
      </div>
    </section>`;
  }
  return `<section class="hero">
      <h1>${t("heroTitle")}</h1>
      <p class="muted">${t("heroText")}</p>
      <form id="subjectForm" class="subject-form">
        <input id="subject" placeholder="${esc(t("subjectPlaceholder"))}" autocomplete="off" value="${esc(pending?.subject || "")}" ${loading ? "disabled" : ""}>
        <button class="primary" ${loading ? "disabled" : ""}>${loading ? spinner(t("analyzing")) : t("analyze")}</button>
      </form>
      <p class="muted small">${t("contentLangNote", { lang: LANGS[state.settings.lang].label })}</p>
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
      const status = !uc.variations ? tr("notOpened") : up.done === 5 ? tr("finished") : tr("varsPassed", { n: up.done });
      return `<a class="card uc ${up.done === 5 ? "done" : ""}" href="#/t/${t.id}/u/${i}">
        <span class="num">${i + 1}</span>
        <div>
          <span class="cat">${esc(uc.category)}</span>
          <h3>${esc(uc.title)}</h3>
          <p><b>${tr("problem")}</b> ${esc(uc.problem)}</p>
          <p class="muted">${esc(uc.summary)}</p>
        </div>
        <span class="status">${status}</span>
      </a>`;
    })
    .join("");
  return `<nav class="crumb"><a href="#/">${tr("home")}</a> / ${esc(t.name)}</nav>
    <header class="page-head">
      <h1>${esc(t.name)} ${langBadge(t.lang)}</h1>
      <p class="muted">${esc(t.description)}</p>
      <div class="progress"><span style="width:${p.pct}%"></span></div>
      <p class="muted small">${tr("progressText", { done: p.done, total: p.total, pass: state.settings.passScore })}</p>
    </header>
    <div class="uc-list">${cards}</div>`;
}

function useCaseView(t, ucIndex, varIndex) {
  const uc = t.useCases[ucIndex];
  const head = `<nav class="crumb"><a href="#/">${tr("home")}</a> / <a href="#/t/${t.id}">${esc(t.name)}</a> / ${tr("useCaseN", { n: ucIndex + 1 })}</nav>
    <header class="page-head">
      <span class="cat">${esc(uc.category)}</span>
      <h1>${esc(uc.title)}</h1>
      <p><b>${tr("problem")}</b> ${esc(uc.problem)}</p>
    </header>`;
  const genKey = `var:${t.id}:${ucIndex}`;
  if (!uc.variations) {
    const loading = busy.has(genKey);
    return `${head}<section class="card center">
      <p>${tr("notGenerated")}</p>
      <button class="primary" data-action="gen-variations" ${loading ? "disabled" : ""}>${loading ? spinner(tr("genningVariations")) : tr("genVariations")}</button>
    </section>`;
  }

  const tabs = uc.variations
    .map((v, i) => {
      const g = variationBestGrade(uc.answers?.[i]);
      const badge = g ? `<span class="badge ${passed(g) ? "ok" : "no"}">${g.total}</span>` : "";
      return `<a class="tab ${i === varIndex ? "active" : ""}" href="#/t/${t.id}/u/${ucIndex}/v/${i}">${tr("variationN", { n: i + 1 })}${badge}<small>${esc(v.scenario)}</small></a>`;
    })
    .join("");

  const v = uc.variations[varIndex];
  const ans = uc.answers?.[varIndex] || {};
  const mode = currentMode();
  const { src, target } = variationLangs(t, uc);
  const targetLabel = LANGS[target].label;
  const store = getModeStore(ans, mode);
  const draft = store.draft || {};
  const hidden = mode === "retell" && !!ans.hideParagraph;
  const gradeKey = `grade:${t.id}:${ucIndex}:${varIndex}:${mode}`;
  const grading = busy.has(gradeKey);

  const paragraph = `<p class="paragraph ${state.showLabels ? "labeled" : ""}">${START_KEYS.map(
    (k) => `<span class="seg k-${k}"><b class="tag">${LABELS[k].name}</b>${esc(v[k])}</span>`
  ).join(" ")}</p>`;

  const fieldHint = (k) => (mode === "translate" ? tr("hint_translate_" + k, { target: targetLabel }) : hint(k));
  const fields = START_KEYS.map(
    (k) => `<label class="field k-${k}">
      <span class="flabel"><b>${LABELS[k].short}</b> ${LABELS[k].name}</span>
      <textarea data-field="${k}" rows="3" placeholder="${esc(fieldHint(k))}" ${grading ? "disabled" : ""}>${esc(draft[k] || "")}</textarea>
    </label>`
  ).join("");

  const modeBadge = (g) => (g ? `<span class="badge ${passed(g) ? "ok" : "no"}">${g.total}</span>` : "");
  const modeSwitch = `<div class="mode-switch" role="tablist">
    <button type="button" role="tab" aria-selected="${mode === "translate"}" class="${mode === "translate" ? "active" : ""}" data-action="set-mode" data-mode="translate">
      <span>${tr("modeTranslate", { from: LANGS[src].short, to: LANGS[target].short })}</span>${modeBadge(ans.translate?.grade)}
    </button>
    <button type="button" role="tab" aria-selected="${mode === "retell"}" class="${mode === "retell" ? "active" : ""}" data-action="set-mode" data-mode="retell">
      <span>${tr("modeRetell")}</span>${modeBadge(ans.grade)}
    </button>
  </div>`;

  const cardTitle = mode === "translate" ? tr("translateTitle", { target: targetLabel }) : tr("retellTitle");
  const cardNote = mode === "translate" ? tr("translateNote", { target: targetLabel }) : tr("retellNote");
  const btnLabel = mode === "translate" ? tr("gradeTranslateBtn") : tr("gradeBtn");

  return `${head}
    <div class="tabs">${tabs}</div>
    <section class="card">
      <div class="row between">
        <h2>${tr("scenario")} ${esc(v.scenario)}</h2>
        <div class="row">
          <label class="toggle"><input type="checkbox" data-action="toggle-labels" ${state.showLabels ? "checked" : ""}> ${tr("showLabels")}</label>
          ${mode === "retell" ? `<label class="toggle"><input type="checkbox" data-action="toggle-hide" ${hidden ? "checked" : ""}> ${tr("hideParagraph")}</label>` : ""}
        </div>
      </div>
      ${hidden ? `<p class="hidden-note">${tr("hiddenNote")}</p>` : paragraph}
    </section>
    <section class="card">
      ${modeSwitch}
      <h2>${cardTitle}</h2>
      <p class="muted small">${cardNote}</p>
      <div class="fields">${fields}</div>
      <div class="row">
        <button class="primary" data-action="grade" ${grading ? "disabled" : ""}>${grading ? spinner(tr("grading")) : btnLabel}</button>
        <button class="ghost" data-action="clear-draft" ${grading ? "disabled" : ""}>${tr("clear")}</button>
      </div>
    </section>
    ${store.grade ? gradeView(store.grade, store.history || [], mode, target) : ""}
    <div class="row between nav-vars">
      ${varIndex > 0 ? `<a class="ghost btn" href="#/t/${t.id}/u/${ucIndex}/v/${varIndex - 1}">← ${tr("variationN", { n: varIndex })}</a>` : "<span></span>"}
      ${varIndex < 4 ? `<a class="ghost btn" href="#/t/${t.id}/u/${ucIndex}/v/${varIndex + 1}">${tr("variationN", { n: varIndex + 2 })} →</a>` : `<a class="ghost btn" href="#/t/${t.id}">${tr("backToList")}</a>`}
    </div>`;
}

function gradeView(g, history, mode = "retell", targetLang = "en") {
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
      ? `<p class="muted small">${t("scoreHistory")} ${history.map((h) => `<span class="hist ${h >= state.settings.passScore ? "ok" : "no"}">${h}</span>`).join(" → ")}</p>`
      : "";
  const warn =
    mode === "translate"
      ? g.wrong_language
        ? `<p class="warn">${t("wrongLangWarn", { target: LANGS[targetLang].label })}</p>`
        : ""
      : g.copied
        ? `<p class="warn">${t("copiedWarn")}</p>`
        : "";
  const missingLabel = mode === "translate" ? t("missingTranslate") : t("missing");
  return `<section class="card grade ${ok ? "pass" : "fail"}">
    <div class="score-head">
      <div class="score"><span>${g.total}</span><small>/100</small></div>
      <div>
        <h2>${ok ? t("passedLabel") : t("failedLabel")}</h2>
        <p class="muted small">${t("threshold", { pass: state.settings.passScore })}</p>
      </div>
    </div>
    ${warn}
    <p>${esc(g.overall_feedback)}</p>
    ${g.missing_concepts?.length ? `<p><b>${missingLabel}</b> ${g.missing_concepts.map(esc).join(", ")}</p>` : ""}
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
    if (!subject) return toast(t("needSubject"), "error");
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
    let sheetUrl = "";
    try {
      sheetUrl = validateSheetUrl(f.sheetUrl.value) || "";
    } catch (err) {
      return toast(err.message || String(err), "error");
    }
    const prevUrl = state.settings.sheetUrl || "";
    const prevToken = state.settings.sheetToken || "";
    const sheetToken = f.sheetToken.value.trim();

    state.settings.provider = f.provider.value;
    state.settings.apiKey = f.apiKey.value.trim();
    state.settings.model = f.model.value;
    state.settings.geminiApiKey = f.geminiApiKey.value.trim();
    state.settings.geminiModel = f.geminiModel.value;
    state.settings.customBaseUrl = f.customBaseUrl.value.trim();
    state.settings.customModel = f.customModel.value.trim();
    state.settings.customApiKey = f.customApiKey.value.trim();
    state.settings.passScore = Math.min(100, Math.max(1, parseInt(f.passScore.value, 10) || 70));
    state.settings.lang = f.lang.value;
    state.settings.sheetUrl = sheetUrl;
    state.settings.sheetToken = sheetToken;

    if (sheetUrl !== prevUrl) {
      state.syncRevision = 0;
      syncState = { status: "idle", time: "", error: "" };
    }

    save();
    closeSettings();
    setLang(state.settings.lang);
    toast(t("saved"));
    render();
    if (sheetUrl && (sheetUrl !== prevUrl || sheetToken !== prevToken)) {
      doFullSync({ silent: false });
    }
  }
});

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.tagName === "INPUT") return;
  const action = el.dataset.action;
  const r = route();

  if (action === "settings") openSettings();
  else if (action === "set-lang") {
    state.settings.lang = el.dataset.lang;
    save();
    render();
  } else if (action === "set-mode") {
    state.testMode = el.dataset.mode === "translate" ? "translate" : "retell";
    save();
    render();
  } else if (action === "sync-now") doFullSync({ silent: false });
  else if (action === "copy-script") copyAppsScript();
  else if (action === "apply-preset") {
    const preset = CUSTOM_PRESETS.find((p) => p.id === el.dataset.preset);
    const f = $("#settingsForm");
    if (preset && f) {
      f.customBaseUrl.value = preset.baseUrl;
      f.customModel.value = preset.model;
    }
  } else if (action === "clear-search") {
    historyQuery = "";
    const inp = $("#historySearch");
    if (inp) {
      inp.value = "";
      inp.focus();
    }
    renderSidebar();
  } else if (action === "close-settings") closeSettings();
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
      const now = Date.now();
      state.topics[id] = {
        id,
        name: a.canonical_name,
        input: pending.subject,
        lang: state.settings.lang,
        description: a.description,
        recommendation: { count: a.recommended_count, reason: a.reason },
        createdAt: now,
        updatedAt: now,
        useCases: list.map((u) => ({ ...u, variations: null, answers: {} })),
      };
      delete state.deleted[id];
      state.order.unshift(id);
      save();
      schedulePush(400);
      pending = null;
      location.hash = `#/t/${id}`;
    });
  } else if (action === "gen-variations" && r.view === "usecase") {
    if (!requireKey()) return;
    const { topic, ucIndex } = r;
    run(`var:${topic.id}:${ucIndex}`, async () => {
      const uc = topic.useCases[ucIndex];
      const genLang = state.settings.lang;
      uc.variations = await generateVariations({ ...ai(), lang: genLang, subject: topic.name, useCase: uc });
      uc.lang = genLang;
      uc.answers = {};
      topic.updatedAt = Date.now();
      save();
      schedulePush(400);
    });
  } else if (action === "grade" && r.view === "usecase") {
    if (!requireKey()) return;
    const { topic, ucIndex, varIndex } = r;
    const uc = topic.useCases[ucIndex];
    const mode = currentMode();
    const { src, target } = variationLangs(topic, uc);
    const entry = (uc.answers[varIndex] ||= {});
    const store = getModeStore(entry, mode, true);
    const draft = store.draft || {};
    const filled = START_KEYS.filter((k) => (draft[k] || "").trim().length > 0);
    if (filled.length < 5) {
      const missing = START_KEYS.filter((k) => !filled.includes(k)).map((k) => LABELS[k].name);
      return toast(t("fillFirst", { fields: missing.join(", ") }), "error");
    }
    run(`grade:${topic.id}:${ucIndex}:${varIndex}:${mode}`, async () => {
      const variation = uc.variations[varIndex];
      const grade =
        mode === "translate"
          ? await gradeTranslation({
              ...ai(),
              sourceLang: src,
              targetLang: target,
              subject: topic.name,
              useCase: uc,
              variation,
              answer: draft,
            })
          : await gradeAnswer({
              ...ai(),
              subject: topic.name,
              useCase: uc,
              variation,
              answer: draft,
              similarity: similarity(draft, variation),
            });
      grade.mode = mode;
      grade.answer = { ...draft };
      grade.at = Date.now();
      store.grade = grade;
      store.history = [...(store.history || []), grade.total];
      topic.updatedAt = Date.now();
      save();
      schedulePush(400);
      setTimeout(() => $(".grade")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    });
  } else if (action === "clear-draft" && r.view === "usecase") {
    const entry = (r.topic.useCases[r.ucIndex].answers[r.varIndex] ||= {});
    const store = getModeStore(entry, currentMode(), true);
    store.draft = {};
    r.topic.updatedAt = Date.now();
    save();
    schedulePush(800);
    render();
  } else if (action === "delete-topic") {
    e.preventDefault();
    const topic = state.topics[el.dataset.id];
    if (!topic || !confirm(t("confirmDelete", { name: topic.name }))) return;
    delete state.topics[topic.id];
    state.order = state.order.filter((id) => id !== topic.id);
    state.deleted[topic.id] = Date.now();
    save();
    schedulePush(400);
    if (r.topic?.id === topic.id) location.hash = "#/";
    render();
  } else if (action === "export") exportData();
  else if (action === "import") $("#importFile").click();
});

document.addEventListener("change", (e) => {
  const el = e.target;
  const r = route();
  if (el.name === "provider" && el.form?.id === "settingsForm") {
    toggleProviderPanels(el.value);
  } else if (el.dataset.action === "toggle-labels") {
    state.showLabels = el.checked;
    save();
    render();
  } else if (el.dataset.action === "toggle-hide" && r.view === "usecase") {
    const entry = (r.topic.useCases[r.ucIndex].answers[r.varIndex] ||= {});
    entry.hideParagraph = el.checked;
    r.topic.updatedAt = Date.now();
    save();
    schedulePush(1200);
    render();
  } else if (el.id === "importFile" && el.files[0]) {
    importData(el.files[0]);
    el.value = "";
  }
});

// Simpan draf jawaban saat mengetik (tanpa render ulang agar kursor tidak hilang).
document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.id === "historySearch") {
    historyQuery = el.value;
    renderSidebar();
  } else if (el.dataset.field) {
    const r = route();
    if (r.view !== "usecase") return;
    const entry = (r.topic.useCases[r.ucIndex].answers[r.varIndex] ||= {});
    const store = getModeStore(entry, currentMode(), true);
    (store.draft ||= {})[el.dataset.field] = el.value;
    r.topic.updatedAt = Date.now();
    saveSoon();
    schedulePush(2000);
  } else if (el.id === "ucCount" && pending) {
    pending.count = parseInt(el.value, 10) || pending.count;
  }
});

// ================= Pengaturan =================
function toggleProviderPanels(provider) {
  document.querySelectorAll("[data-provider-panel]").forEach((el) => {
    el.hidden = el.dataset.providerPanel !== provider;
  });
}

function openSettings() {
  const s = state.settings;
  const prov = activeProvider();
  const presetBtns = CUSTOM_PRESETS.map(
    (p) => `<button type="button" data-action="apply-preset" data-preset="${p.id}">${esc(p.name)}</button>`
  ).join("");

  $("#settingsForm").innerHTML = `
    <h2>${t("settings")}</h2>
    <label>${t("language")}
      <select name="lang">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === s.lang ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select>
    </label>
    <label>${t("provider")}
      <select name="provider">${PROVIDERS.map((p) => `<option value="${p.id}" ${p.id === prov ? "selected" : ""}>${esc(t(p.labelKey))}</option>`).join("")}</select>
    </label>

    <div class="provider-panel" data-provider-panel="claude" ${prov !== "claude" ? "hidden" : ""}>
      <label>${t("apiKey")}
        <input type="password" name="apiKey" value="${esc(s.apiKey)}" placeholder="sk-ant-…" autocomplete="new-password">
        <span class="muted small">${t("apiKeyNote")}</span>
      </label>
      <label>${t("model")}
        <select name="model">${MODELS.map((m) => `<option value="${m.id}" ${m.id === s.model ? "selected" : ""}>${esc(t(m.labelKey))}</option>`).join("")}</select>
      </label>
    </div>

    <div class="provider-panel" data-provider-panel="gemini" ${prov !== "gemini" ? "hidden" : ""}>
      <label>${t("geminiApiKey")}
        <input type="password" name="geminiApiKey" value="${esc(s.geminiApiKey || "")}" placeholder="AIza…" autocomplete="new-password">
        <span class="muted small">${t("geminiApiKeyNote")}</span>
      </label>
      <label>${t("model")}
        <select name="geminiModel">${GEMINI_MODELS.map((m) => `<option value="${m.id}" ${m.id === (s.geminiModel || GEMINI_MODELS[0].id) ? "selected" : ""}>${esc(t(m.labelKey))}</option>`).join("")}</select>
      </label>
    </div>

    <div class="provider-panel" data-provider-panel="custom" ${prov !== "custom" ? "hidden" : ""}>
      <div class="presets"><span>${t("customPresets")}</span>${presetBtns}</div>
      <label>${t("customBaseUrl")}
        <input type="url" name="customBaseUrl" value="${esc(s.customBaseUrl || "")}" placeholder="${esc(t("customBaseUrlPlaceholder"))}" autocomplete="off">
        <span class="muted small">${t("customBaseUrlNote")}</span>
      </label>
      <label>${t("customModel")}
        <input type="text" name="customModel" value="${esc(s.customModel || "")}" placeholder="${esc(t("customModelPlaceholder"))}" autocomplete="off">
      </label>
      <label>${t("customApiKey")}
        <input type="password" name="customApiKey" value="${esc(s.customApiKey || "")}" placeholder="sk-…" autocomplete="new-password">
        <span class="muted small">${t("customApiKeyNote")}</span>
      </label>
    </div>

    <label>${t("passScore")}
      <input type="number" name="passScore" min="1" max="100" value="${s.passScore}">
    </label>
    <div class="sheet-section">
      <h3>${t("sheetSection")}</h3>
      <label>${t("sheetUrl")}
        <input type="url" name="sheetUrl" value="${esc(s.sheetUrl || "")}" placeholder="${esc(t("sheetUrlPlaceholder"))}" autocomplete="off">
        <span class="muted small">${t("sheetUrlNote")}</span>
      </label>
      <label>${t("sheetToken")}
        <input type="password" name="sheetToken" value="${esc(s.sheetToken || "")}" placeholder="${esc(t("sheetTokenPlaceholder"))}" autocomplete="new-password">
      </label>
      <details class="guide">
        <summary>${t("sheetGuideTitle")}</summary>
        <ol>
          <li>${esc(t("sheetGuideStep1"))}</li>
          <li>${esc(t("sheetGuideStep2"))}</li>
          <li>${esc(t("sheetGuideStep3"))}</li>
          <li>${esc(t("sheetGuideStep4"))}</li>
          <li>${esc(t("sheetGuideStep5"))}</li>
        </ol>
        <button type="button" data-action="copy-script">${t("copyScript")}</button>
        <textarea id="scriptBox" class="script-box" readonly>${esc(APPS_SCRIPT_CODE)}</textarea>
      </details>
    </div>
    <div class="row">
      <button class="primary">${t("save")}</button>
      <button type="button" class="ghost" data-action="close-settings">${t("close")}</button>
    </div>`;
  $("#settings").showModal();
}
function closeSettings() {
  $("#settings").close();
}

// ================= Ekspor / impor =================
function exportData() {
  const data = {
    ...state,
    settings: { ...state.settings, apiKey: "", geminiApiKey: "", customApiKey: "", sheetToken: "" },
  };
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
    if (!data.topics || !Array.isArray(data.order)) throw new Error(t("importBadFormat"));
    let added = 0;
    for (const id of data.order) {
      if (data.topics[id] && !state.topics[id]) {
        const topic = data.topics[id];
        topic.updatedAt = topic.updatedAt || topic.createdAt || Date.now();
        state.topics[id] = topic;
        delete state.deleted[id];
        state.order.push(id);
        added++;
      }
    }
    save();
    if (added > 0) schedulePush(400);
    render();
    toast(t("imported", { n: added }));
  } catch (e) {
    toast(t("importFailed", { msg: e.message }), "error");
  }
}

// ================= Mulai =================
setLang(state.settings.lang);
render();
if (state.settings.sheetUrl) doFullSync({ silent: true });
if (!hasActiveConfig()) setTimeout(openSettings, 300);
