# CEISA Helper (Milik Sendiri)

Userscript Tampermonkey untuk membantu proses download/export dokumen di portal **CEISA 4.0** ([portal.beacukai.go.id](https://portal.beacukai.go.id)) — khusus batch export **Excel GABUNGAN resmi (21-sheet)** dan **PDF**, dengan filter rentang tanggal, jenis dokumen BC, dan No Ijin TPB.

## Kenapa tool ini dibuat

Tool sejenis yang beredar (mis. "CEISA 4.0 Tool Downloader") menjalankan kode inti yang **diambil dari server pihak ketiga setiap kali dipakai**, bukan dari file script itu sendiri — sehingga tidak bisa diperiksa isinya, dan ada sistem lisensi/berbayar yang mengharuskan data akun terkirim ke server tersebut.

**CEISA Helper berbeda:**

- ✅ Semua kode ada di dalam **satu file ini** — bisa dibuka & dibaca sendiri dengan text editor, tidak ada kode yang diambil/dijalankan dari server lain.
- ✅ Token login & data akun **hanya dipakai lokal di browser sendiri**, untuk memanggil API resmi `apis-gw.beacukai.go.id` milik Bea Cukai — **tidak pernah dikirim ke server pihak ketiga mana pun**.
- ✅ Tidak ada sistem lisensi, tidak ada biaya, tidak ada iklan.
- ✅ Gratis dipakai dan dimodifikasi sendiri sesuai kebutuhan.

## Yang dibutuhkan

1. Google Chrome / Microsoft Edge (atau browser berbasis Chromium lainnya).
2. Ekstensi **Tampermonkey**.
3. Akun CEISA 4.0 yang sudah bisa login ke `portal.beacukai.go.id`.

---

## 1. Install Tampermonkey (sekali saja)

1. Buka link ekstensi Tampermonkey sesuai browser:
   - Chrome / Edge (berbasis Chromium): [Chrome Web Store — Tampermonkey](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)
   - Firefox: [Firefox Add-ons — Tampermonkey](https://addons.mozilla.org/firefox/addon/tampermonkey/)
2. Klik **Add to Chrome** / **Add to Firefox** (atau tombol serupa), lalu **Add extension** saat diminta konfirmasi.
3. Setelah terpasang, akan muncul ikon Tampermonkey (kotak hitam bertuliskan "TM") di pojok kanan atas browser, di sebelah kolom alamat.

> Kalau ikonnya tidak kelihatan: klik ikon potongan puzzle (Extensions) di sebelah kolom alamat, lalu klik ikon pin di sebelah Tampermonkey supaya selalu tampil.

---

## 2. Install script CEISA Helper

### Cara tercepat — tinggal klik

Klik link di bawah ini (harus sudah pasang Tampermonkey dulu seperti langkah 1):

**👉 [Install CEISA Helper](https://raw.githubusercontent.com/NAMA-USER/NAMA-REPO/main/ceisa-helper.user.js)**

Begitu link itu diklik, Tampermonkey otomatis mendeteksi file `.user.js` dan membuka halaman konfirmasi instalasi — tinggal klik tombol **Install** di pojok kanan atas. Tidak perlu download manual, tidak perlu buka Dashboard sama sekali.

> Catatan buat yang nge-setup repo ini: ganti `NAMA-USER` dan `NAMA-REPO` di link atas (dan di file `ceisa-helper.user.js` pada baris `@updateURL`/`@downloadURL`) sesuai username & nama repository GitHub yang dipakai. Lihat bagian "Cara upload ke GitHub" di bawah.

### Cara manual (kalau link di atas tidak bisa dipakai)

1. Download file **`ceisa-helper.user.js`** dari repository ini (tombol hijau **Code → Download ZIP**, atau klik file-nya lalu **Download raw file**).
2. Klik ikon Tampermonkey di pojok kanan atas browser → pilih **Dashboard**.
3. Di halaman Dashboard, klik tab **Utilities** (di baris menu atas).
4. Di bagian **Import from file**, klik **Choose File**, pilih file `ceisa-helper.user.js` yang sudah didownload, lalu klik **Import**.
5. Akan muncul halaman konfirmasi instalasi script — klik tombol **Install** di pojok kanan atas.
6. Selesai. Script akan otomatis aktif setiap kali membuka `portal.beacukai.go.id`.

**Update ke versi terbaru:** karena sudah ada `@updateURL`, Tampermonkey akan otomatis menawarkan update sendiri saat ada versi baru di GitHub (dicek berkala). Bisa juga dipaksa cek manual lewat Dashboard → ikon **Check for userscript updates**.

### Mengecek apakah script sudah aktif

Buka `portal.beacukai.go.id`, login seperti biasa, lalu buka menu **Dokumen Pabean** sampai tabel daftar dokumen tampil. Sebuah panel kecil bertuliskan **"CEISA Helper"** akan muncul di pojok kanan atas halaman.

---

## Cara upload repo ini ke GitHub (buat admin/yang nge-setup)

Tidak perlu install Git atau pakai command line — semua lewat website GitHub saja.

1. Buat akun GitHub kalau belum punya: [github.com/signup](https://github.com/signup).
2. Klik tombol **+** di pojok kanan atas → **New repository**.
3. Isi **Repository name** (misal `ceisa-helper`), pilih **Public** (wajib Public supaya link raw-nya bisa diakses & Tampermonkey bisa auto-update), lalu klik **Create repository**.
4. Di halaman repo yang baru dibuat, klik **Add file → Upload files**.
5. Drag & drop (atau pilih) dua file: `ceisa-helper.user.js` dan `README.md`, lalu klik **Commit changes**.
6. Buka file `ceisa-helper.user.js` di repo tadi (klik nama filenya), lalu klik tombol **Raw** — itulah link resmi filenya. Formatnya:
   ```
   https://raw.githubusercontent.com/NAMA-USER/NAMA-REPO/main/ceisa-helper.user.js
   ```
7. **Ganti `NAMA-USER` dan `NAMA-REPO`** di dua tempat ini supaya cocok sama link asli dari langkah 6:
   - Baris `@updateURL` dan `@downloadURL` di bagian atas file `ceisa-helper.user.js` (lalu upload ulang / replace file di GitHub).
   - Link **"👉 Install CEISA Helper"** di README ini.
8. Setelah itu, siapa pun yang dikasih link repo GitHub-nya tinggal buka `README.md`-nya di GitHub dan klik link install — langsung muncul popup Tampermonkey.

> Repo-nya **Public** artinya isi kode bisa dilihat siapa saja (itu bagus — jadi bisa diperiksa, konsisten sama alasan awal bikin tool sendiri yang transparan). Tidak ada data akun/token siapa pun yang ikut ter-upload — file ini cuma kode, token selalu diambil langsung dari browser masing-masing orang yang pakai, bukan ditanam di dalam script.

---

## 3. Cara pakai

### Langkah 0 — sekali di awal sesi: pancing header Api-Key

Fitur **Export Excel GABUNGAN resmi** butuh satu header tambahan (`Beacukai-Api-Key`) yang cuma terkirim saat memakai fitur Excel bawaan portal. Jadi, **satu kali saja** per sesi login:

1. Buka daftar dokumen seperti biasa.
2. Klik tombol **Export Excel bawaan portal** (yang biasanya sudah ada di halaman daftar dokumen) untuk satu dokumen saja — biarkan proses downloadnya selesai seperti biasa.

Setelah itu, panel CEISA Helper sudah "menangkap" apa yang dibutuhkan, dan fitur Export Excel GABUNGAN resmi siap dipakai berkali-kali sampai sesi login berakhir (tidak perlu mengulang langkah ini tiap kali).

### Langkah 1 — pilih jenis dokumen & rentang tanggal

1. Di panel CEISA Helper, pilih **Jenis BC** (BC 2.3 / 2.5 / 2.6.1 / 2.6.2 / 2.7 IN / 2.7 OUT / 4.0).
2. Isi **Dari tanggal** dan **Sampai tanggal**.
3. Khusus **BC 2.7 IN** atau **BC 2.7 OUT**: akan muncul daftar centang **No Ijin TPB**. Centang satu atau lebih nomor izin TPB milik perusahaan sendiri yang ingin difilter (bisa lebih dari satu sekaligus — dokumen akan ikut kalau cocok salah satu yang dicentang).

### Langkah 2 — ambil & filter data

Klik **"Ambil & filter dari API"**. Panel akan menampilkan jumlah dokumen yang cocok dengan filter di atas.

### Langkah 3 — jalankan export

1. Pastikan centang **"Export Excel GABUNGAN resmi (21-sheet, dari server CEISA)"** aktif (ini default).
2. Klik **"Jalankan"**.
3. Tunggu sampai proses selesai — untuk BC 2.7, setiap dokumen diambil satu per satu (plus dicek kecocokan No Ijin TPB-nya kalau filter itu aktif), jadi bisa memakan waktu beberapa menit kalau dokumennya banyak.
4. File Excel gabungan (format 21-sheet identik hasil resmi CEISA) otomatis terdownload begitu selesai.

Ada juga dua opsi tambahan (tidak dicentang secara default) kalau dibutuhkan:

- **Export Excel ringkas (buatan sendiri)** — satu sheet ringkas berisi kolom-kolom utama saja, dari daftar hasil filter (lebih cepat, tanpa perlu ambil file per dokumen).
- **Download PDF (ZIP)** — download PDF respon/SPPB tiap dokumen, dikumpulkan jadi satu file ZIP.

### Fitur panel lainnya

- Panel bisa **digeser** (klik-tahan bagian judul) dan **diminimize** (tombol "–" di pojok kanan atas panel).
- Bagian **"Log teknis (opsional)"** di bagian bawah panel — biasanya tidak perlu dibuka, hanya berguna untuk keperluan diagnosa/troubleshooting (lihat bagian di bawah).

---

## 4. Troubleshooting

| Masalah | Penyebab & solusi |
|---|---|
| Tombol "Jalankan" tetap abu-abu/disabled | Klik dulu "Ambil & filter dari API" sampai ada hasil dokumen yang cocok. |
| "Token belum terbaca" | Buka/refresh halaman daftar Dokumen Pabean dulu sampai tabelnya tampil, baru buka panel lagi. |
| "Beacukai-Api-Key belum terbaca" | Klik dulu tombol Export Excel **bawaan portal** (bukan tombol di panel kita) untuk satu dokumen — lihat "Langkah 0" di atas. |
| Export GABUNGAN gagal/lambat | Wajar kalau dokumennya banyak, karena diambil satu per satu dari server resmi (ada jeda antar-dokumen supaya tidak membebani server). Biarkan sampai selesai. |
| Mau lihat detail request API (untuk laporan/debug) | Buka bagian "Log teknis (opsional)" di panel — isinya catatan request ke `*.beacukai.go.id` yang terjadi selama sesi berjalan. |

---

## 5. Keamanan & privasi

- Script ini **hanya** berkomunikasi dengan `apis-gw.beacukai.go.id` (API resmi Bea Cukai) — bisa diverifikasi langsung dari isi file `.user.js`, cari kata `@connect` dan `fetch(` di bagian atas file.
- Token login, No Ijin TPB, dan data lain yang "ditangkap" script ini **tidak pernah** dikirim ke server mana pun selain `apis-gw.beacukai.go.id` milik Bea Cukai sendiri.
- Tidak ada pelacakan, tidak ada analitik, tidak ada iklan.
- Boleh dibaca, dimodifikasi, dan dipakai bebas di lingkungan internal.

---

*Dibuat untuk keperluan internal — bukan produk resmi Direktorat Jenderal Bea dan Cukai.*
