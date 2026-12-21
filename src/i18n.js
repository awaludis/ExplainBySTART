// Teks tampilan dalam dua bahasa. Tambahkan kunci baru di kedua bahasa.
export const LANGS = {
  id: { label: "Bahasa Indonesia", short: "ID", aiName: "Bahasa Indonesia" },
  en: { label: "English", short: "EN", aiName: "English" },
};

const DICT = {
  id: {
    settings: "Pengaturan",
    newSubject: "+ Subjek baru",
    history: "Riwayat",
    noHistory: "Belum ada riwayat.",
    export: "Ekspor",
    import: "Impor",
    exportTitle: "Unduh semua data sebagai file JSON",
    importTitle: "Muat data dari file JSON",
    delete: "Hapus",
    topicMeta: "{n} use case · {pct}% lulus",

    heroTitle: "Apa yang ingin Anda pahami?",
    heroText: "Ketik nama tool, teknologi, konsep, atau benda. Aplikasi akan menyusun use case-nya, menjelaskan tiap use case dengan metode <b>START</b>, lalu menguji pemahaman Anda.",
    subjectPlaceholder: "Contoh: GitLab, Excel, Docker, Drone, Kompos…",
    analyze: "Analisis",
    analyzing: "Menganalisis…",
    notRecognized: "⚠ Claude kurang mengenali subjek ini. Hasilnya mungkin kurang akurat; coba tulis nama yang lebih spesifik.",
    recommended: "use case direkomendasikan",
    countLabel: "Jumlah use case yang ingin dibuat",
    max: "maks. {n}",
    makeUseCases: "Buat daftar use case",
    makingUseCases: "Membuat use case…",
    cancel: "Batal",
    contentLangNote: "Konten akan dibuat dalam {lang}.",

    home: "Beranda",
    progressText: "{done} dari {total} variasi lulus (ambang lulus ≥ {pass})",
    notOpened: "Belum dibuka",
    finished: "Selesai",
    varsPassed: "{n}/5 variasi lulus",
    problem: "Masalah:",
    useCaseN: "Use case {n}",

    notGenerated: "Penjelasan START untuk use case ini belum dibuat.",
    genVariations: "Buat 5 variasi penjelasan",
    genningVariations: "Membuat 5 variasi paragraf…",
    variationN: "Variasi {n}",
    scenario: "Skenario:",
    showLabels: "Tampilkan label START",
    hideParagraph: "Sembunyikan paragraf (mode uji)",
    hiddenNote: "Paragraf disembunyikan. Tulis ulang dari ingatan Anda untuk menguji pemahaman.",
    retellTitle: "Jelaskan ulang dengan kata-kata Anda sendiri",
    retellNote: "Isi kelima elemen START. Jangan menyalin paragraf: jawaban yang disalin akan dikurangi nilainya.",
    gradeBtn: "Nilai jawaban saya",
    grading: "Menilai…",
    clear: "Kosongkan",
    backToList: "Kembali ke daftar use case",

    passedLabel: "✅ Paham",
    failedLabel: "❌ Belum Paham",
    threshold: "Ambang lulus ≥ {pass}",
    copiedWarn: "⚠ Jawaban Anda terdeteksi banyak menyalin paragraf asli. Coba jelaskan dengan kata-kata Anda sendiri.",
    missing: "Konsep yang belum disebut:",
    scoreHistory: "Riwayat skor:",

    hint_situation: "Konteks/keadaan awal: siapa, di mana, sedang apa?",
    hint_threat: "Masalah atau risiko apa yang muncul kalau tidak ditangani?",
    hint_action: "Tindakan apa yang dilakukan dengan subjek ini? Fitur apa yang dipakai?",
    hint_result: "Apa hasilnya setelah tindakan dilakukan?",
    hint_lesson: "Pelajaran apa yang bisa diambil dan diterapkan di tempat lain?",

    language: "Bahasa (tampilan & konten)",
    apiKey: "API key Claude",
    apiKeyNote: "Disimpan hanya di browser ini (localStorage) dan hanya dikirim ke api.anthropic.com. Buat API key di platform.claude.com.",
    model: "Model",
    passScore: 'Ambang lulus (skor minimal untuk "Paham")',
    save: "Simpan",
    close: "Tutup",
    saved: "Pengaturan disimpan.",

    needSubject: "Ketik nama subjek terlebih dahulu.",
    needKey: "Isi API key Claude terlebih dahulu.",
    fillFirst: "Lengkapi dulu kolom: {fields}",
    confirmDelete: 'Hapus "{name}" beserta semua jawaban dan nilainya?',
    imported: "{n} topik diimpor.",
    importFailed: "Gagal mengimpor: {msg}",
    importBadFormat: "format tidak dikenali",
    saveFailed: "Gagal menyimpan ke penyimpanan lokal: {msg}",

    errRefusal: "Permintaan ditolak oleh filter keamanan Claude. Coba subjek atau jawaban lain.",
    errMaxTokens: "Jawaban Claude terpotong karena terlalu panjang. Coba lagi dengan jumlah yang lebih kecil.",
    errParse: "Jawaban Claude tidak bisa dibaca. Silakan coba lagi.",
    errAuth: "API key tidak valid. Periksa kembali di Pengaturan.",
    errPermission: "API key tidak punya izin untuk model ini.",
    errNotFound: "Model tidak ditemukan. Pilih model lain di Pengaturan.",
    errRateLimit: "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.",
    errBadRequest: "Permintaan ditolak API: {msg}",
    errServer: "Server Claude bermasalah ({status}). Coba lagi nanti.",
    errConnection: "Tidak bisa terhubung ke Claude API. Periksa koneksi internet.",

    model_opus: "Claude Opus 5.5 (paling akurat)",
    model_sonnet: "Claude Sonnet 5.5 (seimbang)",
    model_haiku: "Claude Haiku 5.5 (paling hemat)",
  },
  en: {
    settings: "Settings",
    newSubject: "+ New subject",
    history: "History",
    noHistory: "No history yet.",
    export: "Export",
    import: "Import",
    exportTitle: "Download all data as a JSON file",
    importTitle: "Load data from a JSON file",
    delete: "Delete",
    topicMeta: "{n} use cases · {pct}% passed",

    heroTitle: "What do you want to understand?",
    heroText: "Type the name of a tool, technology, concept, or object. The app lists its use cases, explains each one with the <b>START</b> method, then tests your understanding.",
    subjectPlaceholder: "Example: GitLab, Excel, Docker, Drone, Compost…",
    analyze: "Analyze",
    analyzing: "Analyzing…",
    notRecognized: "⚠ Claude doesn't recognize this subject well. Results may be inaccurate; try a more specific name.",
    recommended: "use cases recommended",
    countLabel: "Number of use cases to create",
    max: "max. {n}",
    makeUseCases: "Create use case list",
    makingUseCases: "Creating use cases…",
    cancel: "Cancel",
    contentLangNote: "Content will be written in {lang}.",

    home: "Home",
    progressText: "{done} of {total} variations passed (passing score ≥ {pass})",
    notOpened: "Not opened",
    finished: "Completed",
    varsPassed: "{n}/5 variations passed",
    problem: "Problem:",
    useCaseN: "Use case {n}",

    notGenerated: "The START explanations for this use case haven't been created yet.",
    genVariations: "Create 5 explanation variations",
    genningVariations: "Creating 5 paragraph variations…",
    variationN: "Variation {n}",
    scenario: "Scenario:",
    showLabels: "Show START labels",
    hideParagraph: "Hide paragraph (test mode)",
    hiddenNote: "The paragraph is hidden. Retell it from memory to test your understanding.",
    retellTitle: "Explain it again in your own words",
    retellNote: "Fill in all five START elements. Don't copy the paragraph: copied answers get a lower score.",
    gradeBtn: "Grade my answer",
    grading: "Grading…",
    clear: "Clear",
    backToList: "Back to use case list",

    passedLabel: "✅ Understood",
    failedLabel: "❌ Not yet understood",
    threshold: "Passing score ≥ {pass}",
    copiedWarn: "⚠ Your answer copies much of the original paragraph. Try explaining it in your own words.",
    missing: "Concepts not mentioned yet:",
    scoreHistory: "Score history:",

    hint_situation: "Context/starting point: who, where, doing what?",
    hint_threat: "What problem or risk appears if nothing is done?",
    hint_action: "What action is taken with this subject? Which features are used?",
    hint_result: "What is the outcome after the action?",
    hint_lesson: "What lesson can be taken and applied elsewhere?",

    language: "Language (interface & content)",
    apiKey: "Claude API key",
    apiKeyNote: "Stored only in this browser (localStorage) and sent only to api.anthropic.com. Create an API key at platform.claude.com.",
    model: "Model",
    passScore: 'Passing score (minimum for "Understood")',
    save: "Save",
    close: "Close",
    saved: "Settings saved.",

    needSubject: "Type a subject name first.",
    needKey: "Enter your Claude API key first.",
    fillFirst: "Please fill in: {fields}",
    confirmDelete: 'Delete "{name}" with all its answers and scores?',
    imported: "{n} topics imported.",
    importFailed: "Import failed: {msg}",
    importBadFormat: "unrecognized format",
    saveFailed: "Couldn't save to local storage: {msg}",

    errRefusal: "The request was declined by Claude's safety filter. Try another subject or answer.",
    errMaxTokens: "Claude's reply was cut off because it was too long. Try again with a smaller number.",
    errParse: "Claude's reply couldn't be read. Please try again.",
    errAuth: "Invalid API key. Check it in Settings.",
    errPermission: "This API key doesn't have access to this model.",
    errNotFound: "Model not found. Choose another model in Settings.",
    errRateLimit: "Too many requests. Wait a moment and try again.",
    errBadRequest: "The API rejected the request: {msg}",
    errServer: "Claude server error ({status}). Try again later.",
    errConnection: "Can't connect to the Claude API. Check your internet connection.",

    model_opus: "Claude Opus 5.5 (most accurate)",
    model_sonnet: "Claude Sonnet 5.5 (balanced)",
    model_haiku: "Claude Haiku 5.5 (most economical)",
  },
};

let current = "id";
export function setLang(lang) {
  current = DICT[lang] ? lang : "id";
  document.documentElement.lang = current;
}
export function getLang() {
  return current;
}
export function t(key, vars = {}) {
  const s = DICT[current][key] ?? DICT.id[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

// Tebak bahasa awal dari browser.
export function detectLang() {
  return (navigator.language || "id").toLowerCase().startsWith("id") ? "id" : "en";
}
