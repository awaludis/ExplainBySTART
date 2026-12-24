/**
 * ExplainBySTART — Google Sheets Sync Backend (Google Apps Script)
 *
 * Cara pasang:
 * 1. Buka Google Sheet yang ingin dipakai menyimpan data ExplainBySTART.
 * 2. Klik menu Extensions (Ekstensi) -> Apps Script.
 * 3. Hapus isi editor, lalu tempel seluruh kode ini dan simpan (Ctrl+S / Cmd+S).
 * 4. (Opsional) Isi SECRET_TOKEN di bawah dengan PIN/kode rahasia Anda.
 * 5. Klik Deploy -> New deployment -> pilih jenis "Web app":
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Klik Deploy, izinkan akses jika diminta, lalu salin URL Web App (.../exec)
 *    ke Pengaturan di ExplainBySTART pada semua perangkat Anda.
 */

// Opsional: isi dengan kode rahasia/PIN. Jika diisi, masukkan kode yang sama di Pengaturan aplikasi.
var SECRET_TOKEN = "";

var SUMMARY_SHEET = "Ringkasan";
var DATA_SHEET = "ExplainBySTART_Data";
var CHUNK_SIZE = 40000; // Di bawah batas 50.000 karakter per sel Google Sheets.

function doGet() {
  return jsonOut({ ok: true, app: "ExplainBySTART", version: 1 });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : "";
    var req = raw ? JSON.parse(raw) : {};

    if (SECRET_TOKEN && String(req.token || "") !== SECRET_TOKEN) {
      return jsonOut({ ok: false, error: "INVALID_TOKEN" });
    }

    lock.waitLock(15000);
    var action = req.action || "load";

    if (action === "ping") {
      var cur = readState();
      return jsonOut({ ok: true, revision: cur.revision, topicCount: Object.keys(cur.data.topics).length });
    }

    if (action === "load") {
      var loaded = readState();
      return jsonOut({ ok: true, revision: loaded.revision, data: loaded.data });
    }

    if (action === "save") {
      var current = readState();
      var baseRev = Number(req.baseRevision || 0);
      if (current.revision > 0 && baseRev !== current.revision) {
        return jsonOut({
          ok: false,
          conflict: true,
          revision: current.revision,
          data: current.data,
        });
      }
      var nextRev = current.revision + 1;
      writeState(req.data || {}, nextRev);
      return jsonOut({ ok: true, revision: nextRev });
    }

    return jsonOut({ ok: false, error: "UNKNOWN_ACTION" });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  return sheet;
}

function readState() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(DATA_SHEET);
  var empty = { revision: 0, data: { topics: {}, order: [], deleted: {} } };
  if (!sheet || sheet.getLastRow() < 2) return empty;

  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
  var metaChunks = [];
  var topicChunks = {};

  for (var i = 0; i < rows.length; i++) {
    var type = String(rows[i][0] || "");
    var id = String(rows[i][1] || "");
    var idx = Number(rows[i][2] || 0);
    var chunk = String(rows[i][4] || "");
    if (type === "meta") {
      metaChunks.push({ idx: idx, chunk: chunk });
    } else if (type === "topic" && id) {
      if (!topicChunks[id]) topicChunks[id] = [];
      topicChunks[id].push({ idx: idx, chunk: chunk });
    }
  }

  var meta = { revision: 0, order: [], deleted: {} };
  if (metaChunks.length) {
    metaChunks.sort(function (a, b) { return a.idx - b.idx; });
    try {
      meta = JSON.parse(metaChunks.map(function (c) { return c.chunk; }).join(""));
    } catch (_) {}
  }

  var topics = {};
  var ids = Object.keys(topicChunks);
  for (var j = 0; j < ids.length; j++) {
    var tid = ids[j];
    topicChunks[tid].sort(function (a, b) { return a.idx - b.idx; });
    try {
      topics[tid] = JSON.parse(topicChunks[tid].map(function (c) { return c.chunk; }).join(""));
    } catch (_) {}
  }

  return {
    revision: Number(meta.revision || 0),
    data: {
      topics: topics,
      order: Array.isArray(meta.order) ? meta.order : Object.keys(topics),
      deleted: meta.deleted && typeof meta.deleted === "object" ? meta.deleted : {},
    },
  };
}

function splitChunks(str) {
  if (!str) return [""];
  var out = [];
  for (var i = 0; i < str.length; i += CHUNK_SIZE) {
    out.push(str.slice(i, i + CHUNK_SIZE));
  }
  return out;
}

function writeState(data, revision) {
  var topics = data && data.topics && typeof data.topics === "object" ? data.topics : {};
  var order = Array.isArray(data && data.order) ? data.order : Object.keys(topics);
  var deleted = data && data.deleted && typeof data.deleted === "object" ? data.deleted : {};
  var nowIso = new Date().toISOString();

  var rows = [["record_type", "record_id", "chunk_index", "updated_at", "payload"]];
  var metaStr = JSON.stringify({ revision: revision, order: order, deleted: deleted, updatedAt: nowIso });
  var metaParts = splitChunks(metaStr);
  for (var m = 0; m < metaParts.length; m++) {
    rows.push(["meta", "state", m, nowIso, metaParts[m]]);
  }

  var seen = {};
  var orderedIds = [];
  for (var a = 0; a < order.length; a++) {
    if (topics[order[a]] && !seen[order[a]]) {
      seen[order[a]] = true;
      orderedIds.push(order[a]);
    }
  }
  var extraIds = Object.keys(topics);
  for (var b = 0; b < extraIds.length; b++) {
    if (!seen[extraIds[b]]) {
      seen[extraIds[b]] = true;
      orderedIds.push(extraIds[b]);
    }
  }

  for (var i = 0; i < orderedIds.length; i++) {
    var tid = orderedIds[i];
    var topic = topics[tid];
    var parts = splitChunks(JSON.stringify(topic));
    var tUpd = topic.updatedAt ? new Date(topic.updatedAt).toISOString() : nowIso;
    for (var c = 0; c < parts.length; c++) {
      rows.push(["topic", tid, c, tUpd, parts[c]]);
    }
  }

  var dataSheet = getOrCreateSheet(DATA_SHEET);
  dataSheet.clearContents();
  var dataRange = dataSheet.getRange(1, 1, rows.length, 5);
  dataRange.setNumberFormat("@");
  dataRange.setValues(rows);

  writeSummary(orderedIds, topics, Number(data && data.passScore) || 70);
}

function writeSummary(orderedIds, topics, passScore) {
  var sheet = getOrCreateSheet(SUMMARY_SHEET);
  var rows = [["Topik", "Bahasa", "Jumlah Use Case", "Variasi Lulus", "Total Variasi", "Progres (%)", "Dibuat", "Terakhir Diubah"]];

  for (var i = 0; i < orderedIds.length; i++) {
    var t = topics[orderedIds[i]];
    var useCases = Array.isArray(t.useCases) ? t.useCases : [];
    var totalVars = useCases.length * 5;
    var doneVars = 0;
    for (var u = 0; u < useCases.length; u++) {
      var uc = useCases[u];
      var answers = uc && uc.answers ? uc.answers : {};
      var varCount = Array.isArray(uc && uc.variations) ? uc.variations.length : 0;
      for (var v = 0; v < varCount; v++) {
        var ans = answers[v];
        var g1 = ans && ans.grade && ans.grade.total >= passScore;
        var g2 = ans && ans.translate && ans.translate.grade && ans.translate.grade.total >= passScore;
        if (g1 || g2) doneVars++;
      }
    }
    var pct = totalVars ? Math.round((doneVars / totalVars) * 100) : 0;
    rows.push([
      t.name || "",
      String(t.lang || "id").toUpperCase(),
      useCases.length,
      doneVars,
      totalVars,
      pct,
      t.createdAt ? new Date(t.createdAt).toISOString().slice(0, 16).replace("T", " ") : "",
      t.updatedAt ? new Date(t.updatedAt).toISOString().slice(0, 16).replace("T", " ") : "",
    ]);
  }

  sheet.clearContents();
  sheet.getRange(1, 1, rows.length, 2).setNumberFormat("@");
  sheet.getRange(1, 7, rows.length, 2).setNumberFormat("@");
  sheet.getRange(1, 1, rows.length, 8).setValues(rows);
  sheet.getRange(1, 1, 1, 8).setFontWeight("bold");
  sheet.setFrozenRows(1);
}
