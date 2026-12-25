# ExplainBySTART

Aplikasi satu halaman untuk memahami **kemampuan sesuatu dalam membantu manusia menyelesaikan masalah**.
Ketik nama tool, teknologi, konsep, atau benda (misalnya "GitLab"). Aplikasi lalu:

1. **Menganalisis subjek** dan merekomendasikan jumlah use case sesuai luas kemampuannya. Anda bebas mengubah jumlahnya.
2. **Membuat daftar use case**: masalah apa saja yang bisa diselesaikan dengan subjek tersebut.
3. **Menjelaskan setiap use case dengan 5 variasi paragraf** (skenario berbeda) memakai metode **START**:
   - **S**ituation: konteks atau keadaan awal
   - **T**hreat: masalah atau risiko kalau tidak ditangani
   - **A**ction: tindakan yang dilakukan dengan subjek
   - **R**esult: hasil yang didapat
   - **T**aken Lesson: pelajaran yang bisa diambil
4. **Menguji pemahaman (2 mode)**: di bawah setiap variasi ada 5 kolom (S, T, A, R, T) dengan dua pilihan mode:
   - **Terjemahkan ke bahasa lain**: menerjemahkan tiap elemen START ke Bahasa Indonesia (jika teks berbahasa Inggris) atau ke Bahasa Inggris (jika teks berbahasa Indonesia).
   - **Jelaskan kalimat sendiri**: menjelaskan ulang tiap elemen START dengan kata-kata sendiri.
5. **Menilai jawaban**: skor 0–20 per elemen (total 100), umpan balik per elemen, deteksi jawaban yang menyalin (mode jelaskan sendiri) atau belum diterjemahkan (mode terjemahkan).
   Skor **≥ 70 = "Paham"** di salah satu mode (ambang bisa diubah di Pengaturan). Draf dan riwayat skor tiap mode tersimpan terpisah.

## Cara memakai

1. Buka `index.html` di browser (cukup klik dua kali, tanpa server).
2. Pilih **Provider AI** dan isi API key di Pengaturan:
   - **Claude (Anthropic)** — buat key di <https://platform.claude.com>
   - **Google Gemini (Google AI Studio)** — buat key gratis di <https://aistudio.google.com>
   - **Custom (OpenAI-compatible)** — isi Base URL & Nama Model sendiri (tersedia preset cepat untuk OpenAI, OpenRouter, Groq, DeepSeek, dan Ollama lokal)
3. Ketik subjek, klik **Analisis**, pilih jumlah use case, lalu mulai belajar.

Fitur lain:
- **Pilihan bahasa: Bahasa Indonesia / English.** Tombol **ID | EN** di kanan atas (atau di Pengaturan) mengganti bahasa tampilan
  sekaligus bahasa konten yang dibuat AI (analisis, use case, paragraf START, dan umpan balik penilaian).
  Konten yang sudah dibuat tetap dalam bahasa aslinya; setiap topik diberi label bahasa (ID/EN).
- **Mode uji**: sembunyikan paragraf saat menulis, supaya Anda menjawab dari ingatan.
- **Tampilkan label START**: paragraf dipecah per elemen dengan warna.
- **Riwayat skor** per variasi, pencarian subjek di Riwayat, dan progres per topik.
- **Ekspor/Impor** data ke file JSON sebagai cadangan.
- **Sinkronisasi Google Sheets (opsional)**: simpan topik, jawaban, dan nilai ke Google Sheet pribadi melalui Google Apps Script agar data bisa diakses dan disinkronkan otomatis lintas perangkat (laptop, HP, tablet).

## Sinkronisasi ke Google Sheets

Agar data yang sama muncul di perangkat lain:

1. Buat atau buka Google Sheet di Google Drive Anda.
2. Klik **Extensions (Ekstensi) → Apps Script**.
3. Hapus isi editor, salin seluruh isi [`google-apps-script.gs`](google-apps-script.gs) (atau klik tombol **Salin Script Apps Script** di menu Pengaturan aplikasi), tempel, lalu simpan.
   *(Opsional: isi `SECRET_TOKEN` di bagian atas script dengan PIN rahasia Anda.)*
4. Klik **Deploy → New deployment**, pilih jenis **Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
5. Klik **Deploy**, izinkan akses, lalu salin **URL Web App** (berakhiran `/exec`) ke **Pengaturan → Sinkronisasi Google Sheets** di semua perangkat Anda.

Di dalam Google Sheet akan terbuat 2 tab secara otomatis:
- **`Ringkasan`**: tabel progres tiap topik yang mudah dibaca langsung di Google Sheets.
- **`ExplainBySTART_Data`**: data lengkap (dipecah per 40.000 karakter agar aman dari batas 50.000 karakter/sel Google Sheets).

## Data dan privasi

- Semua data disimpan secara lokal di browser (`localStorage`), dan jika Google Sheets dihubungkan, data topik/jawaban/nilai ikut disinkronkan ke Google Sheet pribadi Anda.
- **Semua API key (Claude, Gemini, Custom) tidak pernah dikirim ke Google Sheets** dan tidak disertakan di file ekspor JSON; masing-masing API key hanya dikirim langsung ke endpoint provider yang Anda pilih.
- Karena API key disimpan di browser, pakai aplikasi ini di perangkat pribadi, jangan di komputer umum.

## Provider & Model

- **Claude**: Opus 5.5 (default), Sonnet 5.5, Haiku 5.5
- **Google Gemini**: Gemini Helium (free tier & berbayar), Gemini 3.5 Flash-Lite (free tier & berbayar), Gemini Neon, Gemini Carbon
- **Custom (OpenAI-compatible)**: endpoint dan model bebas (OpenAI, OpenRouter, Groq, DeepSeek, Ollama lokal, dll.)

Setiap analisis, daftar use case, 5 variasi, dan penilaian adalah satu panggilan API ke provider yang aktif.

## Pengembangan

Kode sumber ada di `src/`. `index.html` adalah hasil build (kode aplikasi + Claude SDK digabung ke satu file).

```bash
npm install
npm run build
```

- `src/ai.js`: prompt dan panggilan ke AI API (Claude, Google Gemini, Custom OpenAI-compatible dengan keluaran JSON terstruktur)
- `src/sync.js`: sinkronisasi & penggabungan data lintas perangkat dengan Google Sheets
- `google-apps-script.gs`: script backend Google Apps Script untuk dipasang di Google Sheet
- `src/i18n.js`: teks tampilan dalam Bahasa Indonesia dan English
- `src/app.js`: antarmuka, routing, penyimpanan lokal
- `src/template.html`: HTML dan CSS
