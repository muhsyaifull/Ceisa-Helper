// ==UserScript==
// @name         CEISA Helper (Muhsya Dev)
// @namespace    local.muhsya
// @version      3.0
// @description  Batch export Excel GABUNGAN resmi (21-sheet, langsung dari server CEISA) & download PDF (ZIP) dari portal CEISA 4.0, panel bisa di-drag & minimize, filter tanggal/jenis BC/No Ijin TPB, logger request sebagai pengganti DevTools. Token & kredensial diambil dari sesi login sendiri, tidak ada server pihak ketiga.
// @match        https://portal.beacukai.go.id/*
// @updateURL    https://github.com/muhsyaifull/Ceisa-Helper/raw/refs/heads/main/ceisa-helper.user.js
// @downloadURL  https://github.com/muhsyaifull/Ceisa-Helper/raw/refs/heads/main/ceisa-helper.user.js
// @run-at       document-start
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      apis-gw.beacukai.go.id
// @require      https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/FileSaver.js/2.0.5/FileSaver.min.js
// ==/UserScript==

(function () {
  'use strict';

  /* =========================================================================
     1. TANGKAP TOKEN & IDENTITAS DARI LALU LINTAS PORTAL SENDIRI
     (hanya disimpan lokal di browser — tidak pernah dikirim ke server mana pun)
     ========================================================================= */
  let authToken = '';
  let apiKey = ''; // header "Beacukai-Api-Key" — dibutuhkan khusus endpoint excel-service
  let capturedNomorIdentitas = '';
  let capturedIdUser = '';

  // Logger request: alternatif kalau DevTools diblokir/blank oleh portal.
  // Menyimpan ringkasan tiap request ke apis-gw.beacukai.go.id (method, URL,
  // status, dan contoh response singkat) supaya bisa dilihat dari panel kita
  // sendiri tanpa perlu membuka DevTools sama sekali.
  const requestLog = [];
  const MAX_LOG = 80;
  let logAllMode = false; // kalau true: catat SEMUA request lintas domain (mode debug)
  const DOMAIN_RE = /[a-z0-9-]+\.beacukai\.go\.id/;
  function logRequest(method, url, status, bodyPreview) {
    if (!logAllMode && !DOMAIN_RE.test(url)) return;
    requestLog.unshift({ time: new Date().toLocaleTimeString('id-ID'), method, url, status, bodyPreview });
    if (requestLog.length > MAX_LOG) requestLog.pop();
    renderLogIfOpen();
  }
  let renderLogIfOpen = () => {}; // di-assign ulang setelah panel dibuat

  function grabFromUrl(u) {
    try {
      const x = new URL(String(u), location.origin);
      const p = x.searchParams;
      if (p.get('nomorIdentitas')) capturedNomorIdentitas = p.get('nomorIdentitas');
      if (p.get('idUser')) capturedIdUser = p.get('idUser');
    } catch (e) { /* abaikan */ }
  }

  const origFetch = window.fetch;
  window.fetch = function (...args) {
    try {
      const a0 = args[0];
      const urlStr = String(a0 && a0.url ? a0.url : a0);
      grabFromUrl(urlStr);
      const headers = args[1]?.headers;
      const h = headers instanceof Headers ? Object.fromEntries(headers.entries()) : (headers || {});
      const auth = h['Authorization'] || h['authorization'];
      if (auth) authToken = String(auth).replace(/^Bearer\s+/i, '').trim();
      const bak = h['Beacukai-Api-Key'] || h['beacukai-api-key'];
      if (bak) apiKey = String(bak).trim();
      const method = (args[1]?.method || 'GET').toUpperCase();
      return origFetch.apply(this, args).then((res) => {
        try {
          if (logAllMode || DOMAIN_RE.test(urlStr)) {
            res.clone().text().then((txt) => {
              logRequest(method, urlStr, res.status, txt.slice(0, 500));
            }).catch(() => logRequest(method, urlStr, res.status, '(gagal baca body)'));
          }
        } catch (e) { /* abaikan */ }
        return res;
      });
    } catch (e) { /* abaikan */ }
    return origFetch.apply(this, args);
  };

  const xOpen = XMLHttpRequest.prototype.open;
  const xSet = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (m, u, ...r) {
    this._chMethod = m;
    this._chUrl = u;
    grabFromUrl(u);
    return xOpen.call(this, m, u, ...r);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    const kl = String(k).toLowerCase();
    if (kl === 'authorization') {
      authToken = String(v).replace(/^Bearer\s+/i, '').trim();
    } else if (kl === 'beacukai-api-key') {
      apiKey = String(v).trim();
    }
    return xSet.apply(this, arguments);
  };
  const xSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...a) {
    this.addEventListener('load', function () {
      try {
        if (this._chUrl && (logAllMode || DOMAIN_RE.test(String(this._chUrl)))) {
          logRequest(this._chMethod || 'GET', String(this._chUrl), this.status, String(this.responseText || '').slice(0, 500));
        }
      } catch (e) { /* abaikan */ }
    });
    return xSend.apply(this, a);
  };

  // Tangkap juga download yang TIDAK lewat fetch/XHR — misal klik <a href="...">
  // langsung, atau window.location diarahkan langsung ke URL file (pola umum
  // untuk trigger download browser native). Ini tidak bisa kita baca isi
  // response-nya (karena request sebenarnya ditangani browser, bukan JS),
  // tapi URL-nya tetap bisa tertangkap sebelum navigasi/download terjadi.
  function logNavOnly(url, sumber) {
    if (!url) return;
    if (!logAllMode && !DOMAIN_RE.test(String(url))) return;
    logRequest('NAV(' + sumber + ')', String(url), '-', '(request native browser — isi tidak bisa dibaca JS, tapi URL ini valid untuk dipanggil ulang via fetch)');
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a) logNavOnly(a.href, 'klik-link');
  }, true);

  const origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    logNavOnly(this.href, 'a.click()');
    return origAnchorClick.apply(this, arguments);
  };

  const origWindowOpen = window.open;
  window.open = function (url, ...rest) {
    logNavOnly(url, 'window.open');
    return origWindowOpen.call(this, url, ...rest);
  };

  /* =========================================================================
     1b. DETEKSI IFRAME
     Kalau modul dokumen/Excel sebenarnya jalan di dalam <iframe> yang src-nya
     beda domain dari portal.beacukai.go.id, script kita TIDAK akan pernah
     ter-inject ke situ (Tampermonkey cuma jalan di frame yang cocok @match),
     sehingga fetch/XHR di dalam iframe itu tidak akan pernah tertangkap dari
     luar. Kita cuma bisa membaca atribut src-nya dari sini (bukan isinya).
     ========================================================================= */
  function logIframe(src) {
    if (!src) return;
    requestLog.unshift({
      time: new Date().toLocaleTimeString('id-ID'),
      method: 'IFRAME',
      url: String(src),
      status: '-',
      bodyPreview: '(elemen <iframe> terdeteksi di halaman — kalau src-nya beda domain dari portal.beacukai.go.id, berarti modul di dalamnya tidak ter-cover oleh script ini)'
    });
    if (requestLog.length > MAX_LOG) requestLog.pop();
    renderLogIfOpen();
  }
  function scanIframes(root) {
    try {
      root.querySelectorAll('iframe').forEach((f) => logIframe(f.src || f.getAttribute('src')));
    } catch (e) { /* abaikan */ }
  }
  function startIframeWatch() {
    scanIframes(document);
    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.tagName === 'IFRAME') logIframe(node.src || node.getAttribute('src'));
          else scanIframes(node);
        }
      }
    });
    mo.observe(document.documentElement || document, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startIframeWatch);
  } else {
    startIframeWatch();
  }

  /* =========================================================================
     2. ENDPOINT BROWSE (satu endpoint untuk semua jenis dokumen)
     Terkonfirmasi dari tab Network:
       GET /v2/browse-service/v1/browse/dokumen-pabean-portal
           ?nomorIdentitas=...&idUser=...&page=N&size=100&...
     Respons: { status, message, data: [...], page, total }
     Tidak ada filter tanggal/jenis di parameter — jadi kita ambil semua
     halaman lalu filter sendiri di sisi script.
     ========================================================================= */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const PAGE_SIZE = 100;
  const MAX_PAGE = 50; // pengaman supaya tidak infinite loop (50 x 100 = 5000 dokumen)

  // Pembungkus fetch dengan timeout — tanpa ini, kalau server tidak pernah
  // menjawab (bukan error, cuma diam), await fetch(...) bisa nge-hang
  // SELAMANYA dan macetin seluruh proses batch di satu dokumen.
  async function fetchWithTimeout(url, opts, timeoutMs = 20000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...(opts || {}), signal: ctrl.signal });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error(`Timeout (${timeoutMs / 1000} detik) — server tidak menjawab`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchBrowsePage(page) {
    const url = `https://apis-gw.beacukai.go.id/v2/browse-service/v1/browse/dokumen-pabean-portal`
      + `?nomorIdentitas=${encodeURIComponent(capturedNomorIdentitas)}`
      + `&kodeJalur=&namaPerusahaan=&namaPpjk=&kodeKantor=&nomorAju=&nomorDaftar=`
      + `&page=${page}&size=${PAGE_SIZE}`
      + `&idUser=${encodeURIComponent(capturedIdUser)}`
      + `&isBumnEkspor=false`;
    const res = await fetchWithTimeout(url, {
      headers: { Authorization: 'Bearer ' + authToken, Accept: 'application/json' },
    }, 20000);
    if (!res.ok) throw new Error(`Browse halaman ${page} gagal: HTTP ${res.status}`);
    return res.json();
  }

  async function ambilSemuaDokumen(onProgress) {
    let page = 1;
    let all = [];
    let total = Infinity;
    while ((page - 1) * PAGE_SIZE < total && page <= MAX_PAGE) {
      const json = await fetchBrowsePage(page);
      if (!json || json.status !== true) throw new Error('Respons browse tidak valid di halaman ' + page);
      total = json.total || 0;
      all = all.concat(json.data || []);
      onProgress(all.length, total);
      page++;
      await sleep(300);
    }
    return all;
  }

  /* =========================================================================
     3. PEMETAAN KODE DOKUMEN -> JENIS BC
     ----------------------------------------------------------------------
     Terkonfirmasi dari sampel data:
       25  -> BC 2.5
       261 -> BC 2.6.1
       262 -> BC 2.6.2
       40  -> BC 4.0
     >>> BELUM TERKONFIRMASI: kode untuk BC 2.3 dan BC 2.7 <<<
     Perkiraan sementara "27" untuk BC 2.7 — TOLONG KONFIRMASI dengan
     mencari satu contoh dokumen BC 2.7 di tabel lalu cek field
     kodeDokumen-nya di Response, karena bisa saja beda (mis. "271"/"272"
     mengikuti pola BC 2.6.1/2.6.2 di atas).
     ========================================================================= */
  const JENIS_BC_LIST = [
    { label: 'BC 2.3', kodeDokumen: ['23'] },         // TODO: konfirmasi
    { label: 'BC 2.5', kodeDokumen: ['25'] },
    { label: 'BC 2.6.1', kodeDokumen: ['261'] },
    { label: 'BC 2.6.2', kodeDokumen: ['262'] },
    // kodeEntitasCek: kode entitas di sheet ENTITAS (file GABUNGAN resmi) yang
    // dicek untuk filter No Ijin TPB — terkonfirmasi dari skema resmi CEISA:
    // "3" = Pengusaha TPB (pihak ASAL/pengirim dokumen), "8" = Tujuan/Penerima Barang.
    { label: 'BC 2.7 IN', kodeDokumen: ['27'], butuhNoIjinTpb: true, labelNoIjinTpb: 'No Ijin TPB Tujuan (milik CWII) — centang satu atau lebih', kodeEntitasCek: '8' },
    { label: 'BC 2.7 OUT', kodeDokumen: ['27'], butuhNoIjinTpb: true, labelNoIjinTpb: 'No Ijin TPB Asal (milik CWII) — centang satu atau lebih', kodeEntitasCek: '3' },
    { label: 'BC 3.0', kodeDokumen: ['30'] },   // TODO: konfirmasi kode persis dari hasil filter
    { label: 'BC 4.0', kodeDokumen: ['40'] },
    { label: 'BC 4.1', kodeDokumen: ['41'] },   // TODO: konfirmasi kode persis dari hasil filter
  ];

  // Preset No Ijin TPB milik CWII (dari dua lisensi KB yang dimiliki).
  const PRESET_NO_IJIN_TPB = [
    { label: 'CWII 1 — 222/MK/WBC.10/2026', value: '222/MK/WBC.10/2026' },
    { label: 'CWII 2 — 108/MK/WBC.10/2025', value: '108/MK/WBC.10/2025' },
  ];

  /* =========================================================================
     4. FILTER CLIENT-SIDE: tanggal + jenis BC (+ No Ijin TPB untuk BC 2.7)
     ----------------------------------------------------------------------
     >>> TODO: field No Ijin TPB belum ketemu namanya di JSON browse. <<<
     Field-field yang masih null di sampel non-2.7 (namaEntitas, kodeEntitas,
     idPpjk, dst) kemungkinan baru terisi untuk dokumen BC 2.7 dan salah
     satunya mungkin memuat No Ijin TPB lawan transaksi — perlu dicek dari
     contoh dokumen BC 2.7 asli. Untuk sementara, filter No Ijin TPB di
     bawah ini TIDAK diterapkan (hanya filter tanggal + kodeDokumen),
     supaya tetap bisa dipakai sambil menunggu field itu terkonfirmasi.
     ========================================================================= */
  function parseTanggalDaftar(str) {
    // format "DD-MM-YYYY" -> Date
    if (!str) return null;
    const [d, m, y] = str.split('-').map(Number);
    if (!d || !m || !y) return null;
    return new Date(y, m - 1, d);
  }

  function filterDokumen(all, kodeDokumenList, tglDari, tglSampai /*, noIjinTpb */) {
    const dari = tglDari ? new Date(tglDari) : null;
    const sampai = tglSampai ? new Date(tglSampai) : null;
    if (sampai) sampai.setHours(23, 59, 59, 999);

    return all.filter((doc) => {
      if (!kodeDokumenList.includes(String(doc.kodeDokumen))) return false;
      const tgl = parseTanggalDaftar(doc.tanggalDaftar);
      if (dari && (!tgl || tgl < dari)) return false;
      if (sampai && (!tgl || tgl > sampai)) return false;
      // TODO: tambahkan pengecekan No Ijin TPB di sini begitu nama field-nya
      // ketemu, misal: if (noIjinTpb && doc.noIjinTpbTujuan !== noIjinTpb) return false;
      return true;
    });
  }

  /* =========================================================================
     5. DOWNLOAD PDF via idHeader + idRespon (terkonfirmasi dari Network tab)
     GET /v2/report-service/respon/{idHeader}/{idRespon}
     ========================================================================= */
  async function fetchPdfBlob(doc) {
    if (!doc.idHeader || !doc.idRespon) {
      throw new Error('Dokumen ini belum punya respon/PDF (idRespon kosong)');
    }
    const url = `https://apis-gw.beacukai.go.id/v2/report-service/respon/${doc.idHeader}/${doc.idRespon}`;
    const res = await fetchWithTimeout(url, { headers: { Authorization: 'Bearer ' + authToken } }, 20000);
    if (!res.ok) throw new Error(`PDF ${doc.nomorAju} gagal: HTTP ${res.status}`);
    return res.blob();
  }

  /* =========================================================================
     5b. EXCEL GABUNGAN RESMI (21-sheet, identik format bawaan CEISA)
     Terkonfirmasi lewat chrome://net-export (bukan tebakan):
       GET /excel-service/v1/ekspor-xml/Xlsx?nomorAju=...&idUser=...&kodeDokumen=27
       -> balikin file .xlsx ASLI per dokumen (content-type application/vnd.ms-excel)
     Wajib dua header: Authorization (Bearer token) DAN Beacukai-Api-Key.
     Dipanggil lewat GM_xmlhttpRequest (bukan fetch biasa) karena di traffic asli
     request ini disertai cookie sesi yang cuma ikut lewat jalur GM_xmlhttpRequest.
     ========================================================================= */
  function gmGet(url, headers) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest tidak tersedia — update Tampermonkey / cek @grant.'));
        return;
      }
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        headers,
        responseType: 'arraybuffer',
        timeout: 30000,
        onload: (r) => {
          if (r.status >= 200 && r.status < 300) resolve(r.response);
          else reject(new Error('HTTP ' + r.status));
        },
        onerror: () => reject(new Error('Gagal koneksi ke server')),
        ontimeout: () => reject(new Error('Timeout')),
      });
    });
  }

  async function fetchXlsxGabunganBuffer(doc) {
    if (!apiKey) {
      throw new Error('Beacukai-Api-Key belum terbaca. Buka dulu fitur Excel bawaan portal sekali saja (biar kekirim & tertangkap script ini), lalu coba lagi.');
    }
    const kodeDokumen = doc.kodeDokumen;
    const url = `https://apis-gw.beacukai.go.id/excel-service/v1/ekspor-xml/Xlsx?nomorAju=${encodeURIComponent(doc.nomorAju)}&idUser=${encodeURIComponent(capturedIdUser)}&kodeDokumen=${encodeURIComponent(kodeDokumen)}`;
    return gmGet(url, { Authorization: 'Bearer ' + authToken, 'Beacukai-Api-Key': apiKey });
  }

  // Gabungkan banyak file .xlsx (satu per dokumen, format 21-sheet asli) jadi
  // SATU workbook: tiap sheet yang namanya sama digabung baris-barisnya,
  // header cuma diambil sekali (dari dokumen pertama yang punya sheet itu).
  function gabungkanWorkbookGabungan(buffers) {
    const dataPerSheet = {};
    const sheetOrder = [];
    buffers.forEach((buf) => {
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
      wb.SheetNames.forEach((name) => {
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' });
        if (!dataPerSheet[name]) { dataPerSheet[name] = []; sheetOrder.push(name); }
        if (dataPerSheet[name].length === 0) dataPerSheet[name].push(...aoa);
        else dataPerSheet[name].push(...aoa.slice(1)); // lewati baris header utk dokumen ke-2 dst
      });
    });
    const wbOut = XLSX.utils.book_new();
    sheetOrder.forEach((name) => {
      const ws = XLSX.utils.aoa_to_sheet(dataPerSheet[name]);
      XLSX.utils.book_append_sheet(wbOut, ws, name);
    });
    return wbOut;
  }

  // Cek apakah satu file GABUNGAN (sudah di-parse jadi workbook) cocok
  // dengan salah satu No Ijin TPB yang dipilih, berdasar baris di sheet
  // ENTITAS yang KODE ENTITAS-nya sesuai peran (kodeEntitasCek: "3"=asal,
  // "8"=tujuan). Kalau noIjinTpbTerpilih kosong, dianggap lolos semua
  // (tidak ada pembatasan).
  function cocokNoIjinTpb(wb, kodeEntitasCek, noIjinTpbTerpilih) {
    if (!kodeEntitasCek || !noIjinTpbTerpilih || !noIjinTpbTerpilih.length) return true;
    const ws = wb.Sheets['ENTITAS'];
    if (!ws) return true; // sheet tidak ada -> jangan gugurkan dokumen gara-gara ini
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
    return rows.some((r) => {
      const kode = String(r['KODE ENTITAS'] ?? '').trim();
      const noIjin = String(r['NOMOR IJIN ENTITAS'] ?? '').trim();
      return kode === String(kodeEntitasCek) && noIjinTpbTerpilih.includes(noIjin);
    });
  }

  async function prosesGabungan(daftarDoc, jenisBcLabel, { kodeEntitasCek, noIjinTpbTerpilih }, onProgress) {
    const buffersLolos = [];
    let sukses = 0, gagal = 0, dilewati = 0;
    for (let i = 0; i < daftarDoc.length; i++) {
      const doc = daftarDoc[i];
      onProgress(i + 1, daftarDoc.length, doc.nomorAju);
      try {
        const buf = await fetchXlsxGabunganBuffer(doc);
        const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
        if (cocokNoIjinTpb(wb, kodeEntitasCek, noIjinTpbTerpilih)) {
          buffersLolos.push(buf);
          sukses++;
        } else {
          dilewati++;
        }
      } catch (e) {
        console.error('[CEISA Helper] gagal ambil Excel GABUNGAN', doc.nomorAju, e);
        gagal++;
      }
      await sleep(500);
    }
    if (buffersLolos.length) {
      const wb = gabungkanWorkbookGabungan(buffersLolos);
      XLSX.writeFile(wb, `GABUNGAN-${jenisBcLabel.replace(/\s/g, '')}-${Date.now()}.xlsx`);
    }
    return { sukses, gagal, dilewati };
  }

  /* =========================================================================
     6. MAPPING KOLOM EXCEL (langsung dari field browse, tanpa perlu
     endpoint detail terpisah — datanya sudah cukup lengkap)
     ========================================================================= */
  function pemetaanKolom(doc) {
    return {
      'Nomor Aju': doc.nomorAju || '',
      'Nomor Daftar': doc.nomorDaftar || '',
      'Tanggal Daftar': doc.tanggalDaftar || '',
      'Jenis BC': doc.namaDokumen || '',
      'Kantor': doc.namaKantorPendek || '',
      'Proses': doc.namaProses || '',
      'Jalur': doc.kodeJalur || '',
      'Respon': doc.namaRespon || '',
      'Nomor Respon': doc.nomorRespon || '',
      'Tanggal Respon': doc.tanggalRespon || '',
      'Ada PDF': doc.idRespon ? 'Ya' : 'Tidak',
      // TODO: kolom PDKB asal/tujuan & NITKU untuk BC 2.7 menyusul setelah
      // nama field-nya terkonfirmasi dari contoh dokumen BC 2.7 asli.
    };
  }

  /* =========================================================================
     7. PROSES BATCH
     ========================================================================= */
  async function prosesBatch(daftarDoc, jenisBcLabel, { mauExcel, mauPdf }, onProgress) {
    const rows = [];
    const zip = mauPdf ? new JSZip() : null;
    let sukses = 0, gagal = 0;

    for (let i = 0; i < daftarDoc.length; i++) {
      const doc = daftarDoc[i];
      onProgress(i + 1, daftarDoc.length, doc.nomorAju);
      try {
        if (mauExcel) rows.push(pemetaanKolom(doc));
        if (mauPdf) {
          const blob = await fetchPdfBlob(doc);
          zip.file(`${jenisBcLabel.replace(/\s/g, '')}-${doc.nomorAju}.pdf`, blob);
        }
        sukses++;
      } catch (e) {
        console.error('[CEISA Helper]', e);
        gagal++;
        if (mauExcel) rows.push({ ...pemetaanKolom(doc), 'Status': 'GAGAL PDF: ' + e.message });
      }
      await sleep(400);
    }

    if (mauExcel && rows.length) {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Data');
      XLSX.writeFile(wb, `export-${jenisBcLabel.replace(/\s/g, '')}-${Date.now()}.xlsx`);
    }
    if (mauPdf && zip) {
      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, `pdf-${jenisBcLabel.replace(/\s/g, '')}-${Date.now()}.zip`);
    }
    return { sukses, gagal };
  }

  /* =========================================================================
     8. PANEL UI
     ========================================================================= */
  function tanggalHariIni(offsetHari = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetHari);
    return d.toISOString().slice(0, 10);
  }

  function cariJenisBc(label) {
    return JENIS_BC_LIST.find((j) => j.label === label);
  }

  function buatPanel() {
    if (document.getElementById('chPanel')) return;

    const panel = document.createElement('div');
    panel.id = 'chPanel';
    panel.style.cssText = `
      position:fixed; top:20px; right:20px; z-index:99999;
      width:340px; background:#fff; border:1px solid #ccc; border-radius:10px;
      box-shadow:0 4px 20px rgba(0,0,0,.2); font:13px system-ui,Arial,sans-serif;
      color:#222; max-height:90vh; display:flex; flex-direction:column;
    `;
    panel.innerHTML = `
      <div id="chDragHandle" style="font-weight:700;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;cursor:move;background:#f3f3f3;border-radius:10px 10px 0 0;user-select:none;border-bottom:1px solid #e5e5e5;">
        <span>CEISA Helper</span>
        <span>
          <span id="chMinimize" title="Minimize" style="cursor:pointer;color:#888;margin-right:10px;font-weight:900;">&#8211;</span>
          <span id="chClose" title="Tutup" style="cursor:pointer;color:#888;">&times;</span>
        </span>
      </div>
      <div id="chBody" style="padding:14px;overflow:auto;">
      <div style="margin-bottom:8px;">
        Jenis BC:<br>
        <select id="chJenisBc" style="width:100%;padding:4px;margin-top:4px;">
          ${JENIS_BC_LIST.map((j) => `<option value="${j.label}">${j.label}</option>`).join('')}
        </select>
      </div>
      <div style="margin-bottom:8px;display:flex;gap:8px;">
        <div style="flex:1;">
          Dari tanggal:<br>
          <input type="date" id="chTglDari" value="${tanggalHariIni(-30)}" style="width:100%;padding:4px;margin-top:4px;box-sizing:border-box;">
        </div>
        <div style="flex:1;">
          Sampai tanggal:<br>
          <input type="date" id="chTglSampai" value="${tanggalHariIni(0)}" style="width:100%;padding:4px;margin-top:4px;box-sizing:border-box;">
        </div>
      </div>
      <div id="chNoIjinTpbWrap" style="margin-bottom:8px;display:none;">
        <span id="chNoIjinTpbLabel">No Ijin TPB</span>:<br>
        <div id="chNoIjinTpbList" style="margin-top:4px;border:1px solid #ddd;border-radius:6px;padding:6px 8px;">
          ${PRESET_NO_IJIN_TPB.map((p, i) => `
            <label style="display:block;padding:2px 0;">
              <input type="checkbox" class="chNoIjinTpbItem" value="${p.value}" checked> ${p.label}
            </label>`).join('')}
        </div>
        <div style="font-size:10.5px;color:#888;margin-top:3px;">Centang satu atau lebih — dokumen yang No Ijin TPB-nya cocok salah satu akan ikut. Kalau semua dicentang/tidak ada yang dicentang, filter ini tidak membatasi apa-apa.</div>
      </div>
      <div style="margin-bottom:8px;">
        <button id="chAmbilApi" style="width:100%;padding:6px;cursor:pointer;">Ambil & filter dari API</button>
      </div>
      <div style="margin-bottom:4px;">
        <label><input type="checkbox" id="chMauGabungan" checked> Export Excel GABUNGAN resmi (21-sheet, dari server CEISA)</label>
      </div>
      <div style="margin-bottom:8px;">
        <label><input type="checkbox" id="chMauExcel"> Export Excel ringkas (buatan sendiri)</label>
        &nbsp;&nbsp;
        <label><input type="checkbox" id="chMauPdf"> Download PDF (ZIP)</label>
      </div>
      <button id="chJalankan" style="width:100%;padding:8px;background:#1a73e8;color:#fff;border:0;border-radius:6px;cursor:pointer;font-weight:700;" disabled>Jalankan (ambil data dulu)</button>
      <div id="chStatus" style="margin-top:8px;font-size:12px;color:#555;min-height:32px;white-space:pre-line;"></div>
      <div style="margin-top:6px;font-size:11px;color:#999;">
        Token: <span id="chTokenStat">belum</span> ·
        Identitas: <span id="chIdentStat">belum</span>
      </div>
      <div style="border-top:1px solid #eee;margin-top:10px;padding-top:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;" id="chLogToggleHead">
          <b style="font-size:12px;color:#888;">&#9656; Log teknis (opsional)</b>
        </div>
        <div id="chLogPanelBody" style="display:none;margin-top:6px;">
          <div style="display:flex;justify-content:flex-end;gap:6px;margin-bottom:4px;">
            <button id="chLogRefresh" style="font-size:11px;padding:2px 6px;cursor:pointer;">Refresh</button>
            <button id="chLogClear" style="font-size:11px;padding:2px 6px;cursor:pointer;">Bersihkan</button>
          </div>
          <div style="font-size:10.5px;color:#888;margin:4px 0;">
            Klik-klik seperti biasa di portal (buka detail dokumen, dsb) — tiap request ke *.beacukai.go.id akan tercatat otomatis di bawah ini. Tidak perlu DevTools.
          </div>
          <label style="display:flex;align-items:center;gap:5px;font-size:10.5px;color:#a4350a;margin-bottom:4px;">
            <input type="checkbox" id="chLogAll" /> Mode debug: catat SEMUA domain (bukan cuma beacukai.go.id)
          </label>
          <div id="chLogBox" style="max-height:220px;overflow:auto;font:10.5px monospace;background:#f7f7f7;border:1px solid #ddd;border-radius:6px;padding:6px;white-space:pre-wrap;word-break:break-all;"></div>
        </div>
      </div>
      </div>
    `;
    document.body.appendChild(panel);

    const $ = (s) => panel.querySelector(s);
    $('#chClose').onclick = () => panel.remove();

    /* --- Drag panel --- */
    (function enableDrag() {
      const handle = $('#chDragHandle');
      let dragging = false, offsetX = 0, offsetY = 0;
      handle.addEventListener('mousedown', (e) => {
        if (e.target.id === 'chClose' || e.target.id === 'chMinimize') return;
        dragging = true;
        const rect = panel.getBoundingClientRect();
        offsetX = e.clientX - rect.left;
        offsetY = e.clientY - rect.top;
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        panel.style.left = rect.left + 'px';
        panel.style.top = rect.top + 'px';
        e.preventDefault();
      });
      document.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        let x = e.clientX - offsetX;
        let y = e.clientY - offsetY;
        x = Math.max(0, Math.min(window.innerWidth - 60, x));
        y = Math.max(0, Math.min(window.innerHeight - 40, y));
        panel.style.left = x + 'px';
        panel.style.top = y + 'px';
      });
      document.addEventListener('mouseup', () => { dragging = false; });
    })();

    /* --- Minimize panel --- */
    let minimized = false;
    $('#chMinimize').onclick = () => {
      minimized = !minimized;
      $('#chBody').style.display = minimized ? 'none' : 'block';
      $('#chMinimize').innerHTML = minimized ? '&#9633;' : '&#8211;';
      $('#chMinimize').title = minimized ? 'Buka lagi' : 'Minimize';
      panel.style.width = minimized ? 'auto' : '340px';
    };

    function renderLog() {
      const box = $('#chLogBox');
      if (!box) return;
      if (!requestLog.length) { box.textContent = '(belum ada request tercatat)'; return; }
      box.innerHTML = requestLog.map((r, i) => {
        const warna = r.status >= 200 && r.status < 300 ? '#1a7f37' : '#b00020';
        return `<div style="margin-bottom:8px;padding-bottom:6px;border-bottom:1px dashed #ddd;">`
          + `<div><b>#${requestLog.length - i}</b> [${r.time}] ${r.method} <span style="color:${warna}">${r.status}</span></div>`
          + `<div style="color:#1a73e8;user-select:all;">${r.url}</div>`
          + `<div style="color:#666;margin-top:2px;cursor:pointer;" onclick="this.nextElementSibling.style.display = this.nextElementSibling.style.display === 'none' ? 'block' : 'none';">[klik untuk lihat/sembunyikan response]</div>`
          + `<div style="display:none;color:#333;user-select:all;margin-top:2px;">${(r.bodyPreview || '').replace(/</g, '&lt;')}</div>`
          + `</div>`;
      }).join('');
    }
    renderLogIfOpen = renderLog;
    $('#chLogRefresh').onclick = renderLog;
    $('#chLogClear').onclick = () => { requestLog.length = 0; renderLog(); };
    $('#chLogAll').onchange = (e) => { logAllMode = !!e.target.checked; };
    $('#chLogToggleHead').onclick = () => {
      const body = $('#chLogPanelBody');
      const head = $('#chLogToggleHead').querySelector('b');
      const terbuka = body.style.display !== 'none';
      body.style.display = terbuka ? 'none' : 'block';
      head.innerHTML = (terbuka ? '&#9656;' : '&#9662;') + ' Log teknis (opsional)';
    };
    renderLog();

    let hasilFilter = [];

    function syncNoIjinTpbVisibility() {
      const cfg = cariJenisBc($('#chJenisBc').value);
      const wrap = $('#chNoIjinTpbWrap');
      if (cfg && cfg.butuhNoIjinTpb) {
        wrap.style.display = 'block';
        $('#chNoIjinTpbLabel').textContent = cfg.labelNoIjinTpb || 'No Ijin TPB';
      } else {
        wrap.style.display = 'none';
      }
    }
    $('#chJenisBc').onchange = syncNoIjinTpbVisibility;
    syncNoIjinTpbVisibility();

    $('#chAmbilApi').onclick = async () => {
      if (!authToken) { $('#chStatus').textContent = 'Token belum terbaca — buka tabel Dokumen Pabean dulu.'; return; }
      if (!capturedNomorIdentitas || !capturedIdUser) {
        $('#chStatus').textContent = 'Identitas (nomorIdentitas/idUser) belum terbaca — buka/refresh tabel Dokumen Pabean dulu.';
        return;
      }
      const jenisBc = $('#chJenisBc').value;
      const cfg = cariJenisBc(jenisBc);
      const tglDari = $('#chTglDari').value;
      const tglSampai = $('#chTglSampai').value;

      $('#chJalankan').disabled = true;
      $('#chAmbilApi').disabled = true;
      try {
        const semua = await ambilSemuaDokumen((ambil, total) => {
          $('#chStatus').textContent = `Mengambil daftar dokumen... ${ambil}/${total}`;
        });
        hasilFilter = filterDokumen(semua, cfg.kodeDokumen, tglDari, tglSampai);
        $('#chStatus').textContent = `${hasilFilter.length} dokumen "${jenisBc}" ditemukan dalam rentang ${tglDari} s/d ${tglSampai} (dari total ${semua.length} dokumen diperiksa).`;
        $('#chJalankan').disabled = hasilFilter.length === 0;
        $('#chJalankan').textContent = `Jalankan (${hasilFilter.length} dokumen)`;
      } catch (e) {
        $('#chStatus').textContent = 'Gagal: ' + e.message;
      }
      $('#chAmbilApi').disabled = false;
    };

    $('#chJalankan').onclick = async () => {
      const jenisBc = $('#chJenisBc').value;
      const cfgRun = cariJenisBc(jenisBc);
      const mauGabungan = $('#chMauGabungan').checked;
      const mauExcel = $('#chMauExcel').checked;
      const mauPdf = $('#chMauPdf').checked;
      const noIjinTpbTerpilih = Array.from(panel.querySelectorAll('.chNoIjinTpbItem:checked')).map((el) => el.value);
      if (!hasilFilter.length) { $('#chStatus').textContent = 'Ambil data dulu lewat tombol di atas.'; return; }

      $('#chJalankan').disabled = true;
      const ringkasan = [];

      if (mauGabungan) {
        try {
          const hasilG = await prosesGabungan(
            hasilFilter, jenisBc,
            { kodeEntitasCek: cfgRun && cfgRun.butuhNoIjinTpb ? cfgRun.kodeEntitasCek : null, noIjinTpbTerpilih: cfgRun && cfgRun.butuhNoIjinTpb ? noIjinTpbTerpilih : [] },
            (i, total, noAju) => { $('#chStatus').textContent = `Ambil Excel GABUNGAN ${i}/${total}: ${noAju}`; }
          );
          ringkasan.push(`GABUNGAN resmi → sukses ${hasilG.sukses}, dilewati (No Ijin TPB tidak cocok) ${hasilG.dilewati}, gagal ${hasilG.gagal}`);
        } catch (e) {
          ringkasan.push(`GABUNGAN resmi gagal: ${e.message}`);
        }
      }

      if (mauExcel || mauPdf) {
        const hasil = await prosesBatch(hasilFilter, jenisBc, { mauExcel, mauPdf }, (i, total, noAju) => {
          $('#chStatus').textContent = `Proses ${i}/${total}: ${noAju}`;
        });
        ringkasan.push(`Excel ringkas/PDF → sukses ${hasil.sukses}, gagal ${hasil.gagal}`);
      }

      $('#chStatus').textContent = ringkasan.length ? ringkasan.join('\n') : 'Tidak ada yang dipilih untuk dijalankan.';
      $('#chJalankan').disabled = false;
    };

    setInterval(() => {
      const t = document.getElementById('chTokenStat');
      const i = document.getElementById('chIdentStat');
      if (t) t.textContent = authToken ? 'ya ✓' : 'belum';
      if (i) i.textContent = (capturedNomorIdentitas && capturedIdUser) ? 'ya ✓' : 'belum';
    }, 1000);
  }

  function init() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', buatPanel);
    } else {
      buatPanel();
    }
  }
  init();
})();
