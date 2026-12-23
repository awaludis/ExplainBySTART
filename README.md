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
2. Isi **API key Claude** di Pengaturan. Buat key di <https://platform.claude.com>.
3. Ketik subjek, klik **Analisis**, pilih jumlah use case, lalu mulai belajar.

Fitur lain:
- **Pilihan bahasa: Bahasa Indonesia / English.** Tombol **ID | EN** di kanan atas (atau di Pengaturan) mengganti bahasa tampilan
  sekaligus bahasa konten yang dibuat Claude (analisis, use case, paragraf START, dan umpan balik penilaian).
  Konten yang sudah dibuat tetap dalam bahasa aslinya; setiap topik diberi label bahasa (ID/EN).
- **Mode uji**: sembunyikan paragraf saat menulis, supaya Anda menjawab dari ingatan.
- **Tampilkan label START**: paragraf dipecah per elemen dengan warna.
- **Riwayat skor** per variasi dan progres per topik.
- **Ekspor/Impor** data ke file JSON sebagai cadangan.

## Data dan privasi

- Semua data (topik, jawaban, nilai, API key) disimpan **hanya di browser Anda** (`localStorage`). Tidak ada login dan tidak ada server sendiri.
- API key hanya dikirim ke `api.anthropic.com`. File ekspor **tidak** menyertakan API key.
- Karena API key disimpan di browser, pakai aplikasi ini di perangkat pribadi, jangan di komputer umum.

## Model

Default **Claude Opus 5.5**. Bisa diganti ke Sonnet 5.5 atau Haiku 5.5 (lebih hemat) di Pengaturan.
Setiap analisis, daftar use case, 5 variasi, dan penilaian adalah satu panggilan API yang ditagih ke akun API Anda.

## Pengembangan

Kode sumber ada di `src/`. `index.html` adalah hasil build (kode aplikasi + Claude SDK digabung ke satu file).

```bash
npm install
npm run build
```

- `src/ai.js`: prompt dan panggilan ke Claude API (keluaran JSON terstruktur)
- `src/i18n.js`: teks tampilan dalam Bahasa Indonesia dan English
- `src/app.js`: antarmuka, routing, penyimpanan lokal
- `src/template.html`: HTML dan CSS
