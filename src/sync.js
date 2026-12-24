// Sinkronisasi data topik, jawaban, dan nilai dengan Google Sheets via Google Apps Script.
import APPS_SCRIPT_CODE from "../google-apps-script.gs";
import { t } from "./i18n.js";

export { APPS_SCRIPT_CODE };

export function validateSheetUrl(url) {
  const s = String(url || "").trim();
  if (!s) return null;
  if (/docs\.google\.com\/spreadsheets/i.test(s)) {
    throw new Error(t("sheetErrSpreadsheetUrl"));
  }
  if (!/^https?:\/\/.+/i.test(s)) {
    throw new Error(t("sheetErrBadUrl"));
  }
  return s;
}

async function sheetRequest(url, body) {
  const cleanUrl = validateSheetUrl(url);
  if (!cleanUrl) throw new Error(t("sheetErrNoUrl"));
  let res;
  try {
    res = await fetch(cleanUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      redirect: "follow",
    });
  } catch {
    throw new Error(t("sheetErrNetwork"));
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(t("sheetErrNotJson"));
  }
  if (!json.ok && !json.conflict) {
    if (json.error === "INVALID_TOKEN") throw new Error(t("sheetErrToken"));
    throw new Error(t("sheetErrServer", { msg: json.error || res.status }));
  }
  return json;
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function hasText(draft) {
  return !!draft && Object.values(draft).some((v) => String(v || "").trim().length > 0);
}

function mergeModeSlot(primary, secondary) {
  if (!primary && !secondary) return undefined;
  const a = primary || {};
  const b = secondary || {};
  const out = clone(a);

  // Pilih nilai terbaru; jika primary belum punya nilai tapi secondary punya, pertahankan.
  if (b.grade && (!a.grade || (b.grade.at || 0) > (a.grade.at || 0))) {
    out.grade = clone(b.grade);
  }
  // Pertahankan riwayat skor yang lebih lengkap.
  const hA = Array.isArray(a.history) ? a.history : [];
  const hB = Array.isArray(b.history) ? b.history : [];
  if (hB.length > hA.length) out.history = clone(hB);
  // Jangan hilangkan draf jika sisi utama belum pernah menyentuh variasi ini.
  if (a.draft === undefined && hasText(b.draft)) out.draft = clone(b.draft);
  return out;
}

function mergeAnswers(aMap, bMap) {
  const out = {};
  const keys = new Set([...Object.keys(aMap || {}), ...Object.keys(bMap || {})]);
  for (const k of keys) {
    const a = aMap?.[k];
    const b = bMap?.[k];
    if (a && !b) {
      out[k] = clone(a);
    } else if (!a && b) {
      out[k] = clone(b);
    } else {
      const merged = mergeModeSlot(a, b) || {};
      merged.hideParagraph = !!(a?.hideParagraph ?? b?.hideParagraph);
      const tr = mergeModeSlot(a?.translate, b?.translate);
      if (tr && (tr.grade || hasText(tr.draft) || tr.history?.length)) {
        merged.translate = tr;
      } else {
        delete merged.translate;
      }
      out[k] = merged;
    }
  }
  return out;
}

function mergeTopics(localTopic, remoteTopic) {
  const lTime = localTopic.updatedAt || localTopic.createdAt || 0;
  const rTime = remoteTopic.updatedAt || remoteTopic.createdAt || 0;
  const primary = rTime > lTime ? remoteTopic : localTopic;
  const secondary = rTime > lTime ? localTopic : remoteTopic;

  const out = clone(primary);
  out.updatedAt = Math.max(lTime, rTime);

  const pUcs = Array.isArray(out.useCases) ? out.useCases : [];
  const sUcs = Array.isArray(secondary.useCases) ? secondary.useCases : [];
  for (let i = 0; i < pUcs.length; i++) {
    const pUc = pUcs[i];
    const sUc = sUcs[i];
    if (!sUc) continue;
    if (!pUc.variations && sUc.variations) {
      pUc.variations = clone(sUc.variations);
      if (sUc.lang) pUc.lang = sUc.lang;
    }
    pUc.answers = mergeAnswers(pUc.answers, sUc.answers);
  }
  return out;
}

function canonicalPayload(s) {
  const topics = {};
  const order = (s.order || []).filter((id) => s.topics?.[id]);
  for (const id of Object.keys(s.topics || {})) {
    if (!order.includes(id)) order.push(id);
  }
  for (const id of order) topics[id] = s.topics[id];
  const deleted = {};
  for (const id of Object.keys(s.deleted || {}).sort()) {
    deleted[id] = s.deleted[id];
  }
  return { topics, order, deleted };
}

export function mergeStates(local, remote) {
  const lTopics = local?.topics || {};
  const rTopics = remote?.topics || {};
  const lDel = local?.deleted || {};
  const rDel = remote?.deleted || {};

  const allIds = new Set([
    ...Object.keys(lTopics),
    ...Object.keys(rTopics),
    ...Object.keys(lDel),
    ...Object.keys(rDel),
  ]);

  const topics = {};
  const deleted = {};

  for (const id of allIds) {
    const lt = lTopics[id];
    const rt = rTopics[id];
    const delAt = Math.max(lDel[id] || 0, rDel[id] || 0);
    const lTime = lt ? lt.updatedAt || lt.createdAt || 0 : 0;
    const rTime = rt ? rt.updatedAt || rt.createdAt || 0 : 0;
    const latest = Math.max(lTime, rTime);

    if (delAt > latest) {
      deleted[id] = delAt;
    } else if (lt && rt) {
      topics[id] = mergeTopics(lt, rt);
    } else if (lt) {
      topics[id] = clone(lt);
    } else if (rt) {
      topics[id] = clone(rt);
    }
  }

  // Susun urutan topik: pertahankan urutan terbaru (createdAt terbesar di depan) untuk konsistensi lintas perangkat.
  const seen = new Set();
  const combined = [...(local?.order || []), ...(remote?.order || []), ...Object.keys(topics)].filter((id) => {
    if (!topics[id] || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  combined.sort((a, b) => (topics[b].createdAt || 0) - (topics[a].createdAt || 0));

  const merged = { topics, order: combined, deleted };
  const mergedStr = JSON.stringify(canonicalPayload(merged));
  const localStr = JSON.stringify(canonicalPayload(local || {}));
  const remoteStr = JSON.stringify(canonicalPayload(remote || {}));

  return {
    merged,
    changedLocal: mergedStr !== localStr,
    needsPush: mergedStr !== remoteStr,
  };
}

export async function syncNow({ url, token, localState, passScore }) {
  const loaded = await sheetRequest(url, { action: "load", token: token || "" });
  const remote = loaded.data || { topics: {}, order: [], deleted: {} };
  const { merged, changedLocal, needsPush } = mergeStates(localState, remote);

  let revision = Number(loaded.revision || 0);
  let pushed = false;

  if (needsPush) {
    const saveRes = await saveWithRetry({ url, token, state: merged, baseRevision: revision, passScore });
    revision = saveRes.revision;
    pushed = true;
    return { merged: saveRes.merged, revision, pushed, changedLocal: changedLocal || saveRes.hadConflict };
  }

  return { merged, revision, pushed, changedLocal };
}

export async function pushState({ url, token, localState, baseRevision, passScore }) {
  return saveWithRetry({ url, token, state: localState, baseRevision, passScore });
}

async function saveWithRetry({ url, token, state, baseRevision, passScore }) {
  const payload = { ...canonicalPayload(state), passScore: passScore || 70 };
  const res = await sheetRequest(url, {
    action: "save",
    token: token || "",
    baseRevision: Number(baseRevision || 0),
    data: payload,
  });

  if (res.conflict) {
    const { merged } = mergeStates(state, res.data || {});
    const retryPayload = { ...canonicalPayload(merged), passScore: passScore || 70 };
    const retry = await sheetRequest(url, {
      action: "save",
      token: token || "",
      baseRevision: Number(res.revision || 0),
      data: retryPayload,
    });
    if (retry.conflict) {
      throw new Error(t("sheetErrConflict"));
    }
    return { merged, revision: Number(retry.revision || res.revision || 0), hadConflict: true };
  }

  return { merged: state, revision: Number(res.revision || 0), hadConflict: false };
}
