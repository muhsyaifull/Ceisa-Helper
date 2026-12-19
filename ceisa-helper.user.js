// ==UserScript==
// @name         CEISA Helper (Muhsya Dev)
// @namespace    local.muhsya
// @version      3.0
// @description  Batch export Excel & download PDF (ZIP) dari portal CEISA 4.0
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

  /* ======================= KONFIGURASI ======================= */

  const API_BASE = 'https://apis-gw.beacukai.go.id';
  const PAGE_SIZE = 100;
  const MAX_PAGE = 50;
  const MAX_LOG = 80;
  const FETCH_TIMEOUT = 20000;
  const DOMAIN_RE = /[a-z0-9-]+\.beacukai\.go\.id/;

  // kodeEntitasCek (sheet ENTITAS): "3" = Pengusaha TPB (asal), "8" = Tujuan/Penerima.
  const JENIS_BC_LIST = [
    { label: 'BC 2.3', kodeDokumen: ['23'] }, // TODO: konfirmasi kode
    { label: 'BC 2.5', kodeDokumen: ['25'] },
    { label: 'BC 2.6.1', kodeDokumen: ['261'] },
    { label: 'BC 2.6.2', kodeDokumen: ['262'] },
    { label: 'BC 2.7 IN', kodeDokumen: ['27'], butuhNoIjinTpb: true, kodeEntitasCek: '8', labelNoIjinTpb: 'No Ijin TPB Tujuan (milik CWII) — centang satu atau lebih' },
    { label: 'BC 2.7 OUT', kodeDokumen: ['27'], butuhNoIjinTpb: true, kodeEntitasCek: '3', labelNoIjinTpb: 'No Ijin TPB Asal (milik CWII) — centang satu atau lebih' },
    { label: 'BC 3.0', kodeDokumen: ['30'] }, // TODO: konfirmasi kode
    { label: 'BC 4.0', kodeDokumen: ['40'] },
    { label: 'BC 4.1', kodeDokumen: ['41'] }, // TODO: konfirmasi kode
  ];

  const PRESET_NO_IJIN_TPB = [
    { label: 'CWII 1 — 222/MK/WBC.10/2026', value: '222/MK/WBC.10/2026' },
    { label: 'CWII 2 — 108/MK/WBC.10/2025', value: '108/MK/WBC.10/2025' },
  ];

  /* ======================= UTILITAS ======================= */

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const slug = (label) => label.replace(/\s/g, '');
  const cariJenisBc = (label) => JENIS_BC_LIST.find((j) => j.label === label);
  const stripBearer = (v) => String(v).replace(/^Bearer\s+/i, '').trim();

  function tanggalHariIni(offsetHari = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetHari);
    return d.toISOString().slice(0, 10);
  }

  async function fetchWithTimeout(url, opts, timeoutMs = FETCH_TIMEOUT) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...opts, signal: ctrl.signal });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error(`Timeout (${timeoutMs / 1000} detik) — server tidak menjawab`);
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ======================= TANGKAP TOKEN, IDENTITAS & LOG ======================= */
  // Semua hanya disimpan lokal di browser, tidak dikirim ke server mana pun.

  let authToken = '';
  let apiKey = ''; // header "Beacukai-Api-Key", khusus endpoint excel-service
  let capturedNomorIdentitas = '';
  let capturedIdUser = '';
  let logAllMode = false;
  let renderLogIfOpen = () => {};
  const requestLog = [];

  function addLog(entry) {
    requestLog.unshift({ time: new Date().toLocaleTimeString('id-ID'), ...entry });
    if (requestLog.length > MAX_LOG) requestLog.pop();
    renderLogIfOpen();
  }

  const shouldLog = (url) => logAllMode || DOMAIN_RE.test(String(url));

  function logRequest(method, url, status, bodyPreview) {
    if (shouldLog(url)) addLog({ method, url, status, bodyPreview });
  }

  function logNavOnly(url, sumber) {
    if (!url) return;
    logRequest(`NAV(${sumber})`, String(url), '-', '(request native browser — isi tidak bisa dibaca JS, tapi URL ini valid dipanggil ulang via fetch)');
  }

  function grabFromUrl(u) {
    try {
      const p = new URL(String(u), location.origin).searchParams;
      if (p.get('nomorIdentitas')) capturedNomorIdentitas = p.get('nomorIdentitas');
      if (p.get('idUser')) capturedIdUser = p.get('idUser');
    } catch (e) { /* abaikan */ }
  }

  function grabFromHeaders(headers) {
    const h = headers instanceof Headers ? Object.fromEntries(headers.entries()) : (headers || {});
    const auth = h['Authorization'] || h['authorization'];
    const key = h['Beacukai-Api-Key'] || h['beacukai-api-key'];
    if (auth) authToken = stripBearer(auth);
    if (key) apiKey = String(key).trim();
  }

  // fetch
  const origFetch = window.fetch;
  window.fetch = function (...args) {
    try {
      const a0 = args[0];
      const url = String(a0 && a0.url ? a0.url : a0);
      const method = (args[1]?.method || 'GET').toUpperCase();
      grabFromUrl(url);
      grabFromHeaders(args[1]?.headers);
      return origFetch.apply(this, args).then((res) => {
        if (shouldLog(url)) {
          res.clone().text()
            .then((txt) => logRequest(method, url, res.status, txt.slice(0, 500)))
            .catch(() => logRequest(method, url, res.status, '(gagal baca body)'));
        }
        return res;
      });
    } catch (e) { /* abaikan */ }
    return origFetch.apply(this, args);
  };

  // XHR
  const xOpen = XMLHttpRequest.prototype.open;
  const xSet = XMLHttpRequest.prototype.setRequestHeader;
  const xSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this._chMethod = method;
    this._chUrl = url;
    grabFromUrl(url);
    return xOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    const key = String(k).toLowerCase();
    if (key === 'authorization') authToken = stripBearer(v);
    else if (key === 'beacukai-api-key') apiKey = String(v).trim();
    return xSet.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (...a) {
    this.addEventListener('load', function () {
      if (this._chUrl) logRequest(this._chMethod || 'GET', String(this._chUrl), this.status, String(this.responseText || '').slice(0, 500));
    });
    return xSend.apply(this, a);
  };

  // Download native (klik <a>, a.click(), window.open) — hanya URL yang bisa ditangkap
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

  // Deteksi <iframe>: kalau src beda domain, script ini tidak ter-inject ke dalamnya.
  function logIframe(src) {
    if (!src) return;
    addLog({
      method: 'IFRAME',
      url: String(src),
      status: '-',
      bodyPreview: '(<iframe> terdeteksi — kalau src beda domain dari portal.beacukai.go.id, isinya tidak ter-cover script ini)',
    });
  }

  function scanIframes(root) {
    try {
      root.querySelectorAll('iframe').forEach((f) => logIframe(f.src || f.getAttribute('src')));
    } catch (e) { /* abaikan */ }
  }

  function startIframeWatch() {
    scanIframes(document);
    new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.tagName === 'IFRAME') logIframe(node.src || node.getAttribute('src'));
          else scanIframes(node);
        }
      }
    }).observe(document.documentElement || document, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startIframeWatch);
  else startIframeWatch();

  /* ======================= BROWSE DOKUMEN ======================= */
  // GET /v2/browse-service/v1/browse/dokumen-pabean-portal -> { status, data[], page, total }
  // Tidak ada filter tanggal/jenis di API, jadi difilter di sisi script.

  async function fetchBrowsePage(page) {
    const url = `${API_BASE}/v2/browse-service/v1/browse/dokumen-pabean-portal`
      + `?nomorIdentitas=${encodeURIComponent(capturedNomorIdentitas)}`
      + `&kodeJalur=&namaPerusahaan=&namaPpjk=&kodeKantor=&nomorAju=&nomorDaftar=`
      + `&page=${page}&size=${PAGE_SIZE}`
      + `&idUser=${encodeURIComponent(capturedIdUser)}`
      + `&isBumnEkspor=false`;
    const res = await fetchWithTimeout(url, {
      headers: { Authorization: 'Bearer ' + authToken, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Browse halaman ${page} gagal: HTTP ${res.status}`);
    return res.json();
  }

  async function ambilSemuaDokumen(onProgress) {
    let all = [];
    let total = Infinity;
    for (let page = 1; (page - 1) * PAGE_SIZE < total && page <= MAX_PAGE; page++) {
      const json = await fetchBrowsePage(page);
      if (!json || json.status !== true) throw new Error('Respons browse tidak valid di halaman ' + page);
      total = json.total || 0;
      all = all.concat(json.data || []);
      onProgress(all.length, total);
      await sleep(300);
    }
    return all;
  }

  // "DD-MM-YYYY" -> Date
  function parseTanggalDaftar(str) {
    if (!str) return null;
    const [d, m, y] = str.split('-').map(Number);
    return d && m && y ? new Date(y, m - 1, d) : null;
  }

  // Filter No Ijin TPB dilakukan terpisah di prosesGabungan (lewat sheet ENTITAS).
  function filterDokumen(all, kodeDokumenList, tglDari, tglSampai) {
    const dari = tglDari ? new Date(tglDari) : null;
    const sampai = tglSampai ? new Date(tglSampai) : null;
    if (sampai) sampai.setHours(23, 59, 59, 999);

    return all.filter((doc) => {
      if (!kodeDokumenList.includes(String(doc.kodeDokumen))) return false;
      const tgl = parseTanggalDaftar(doc.tanggalDaftar);
      if (dari && (!tgl || tgl < dari)) return false;
      if (sampai && (!tgl || tgl > sampai)) return false;
      return true;
    });
  }

  /* ======================= PDF ======================= */
  // GET /v2/report-service/respon/{idHeader}/{idRespon}

  async function fetchPdfBlob(doc) {
    if (!doc.idHeader || !doc.idRespon) throw new Error('Dokumen ini belum punya respon/PDF (idRespon kosong)');
    const url = `${API_BASE}/v2/report-service/respon/${doc.idHeader}/${doc.idRespon}`;
    const res = await fetchWithTimeout(url, { headers: { Authorization: 'Bearer ' + authToken } });
    if (!res.ok) throw new Error(`PDF ${doc.nomorAju} gagal: HTTP ${res.status}`);
    return res.blob();
  }

  /* ======================= EXCEL GABUNGAN RESMI (21 sheet) ======================= */
  // GET /excel-service/v1/ekspor-xml/Xlsx?nomorAju=...&idUser=...&kodeDokumen=...
  // Butuh header Authorization + Beacukai-Api-Key, dipanggil via GM_xmlhttpRequest
  // karena cookie sesi hanya ikut lewat jalur tersebut.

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
        onload: (r) => (r.status >= 200 && r.status < 300 ? resolve(r.response) : reject(new Error('HTTP ' + r.status))),
        onerror: () => reject(new Error('Gagal koneksi ke server')),
        ontimeout: () => reject(new Error('Timeout')),
      });
    });
  }

  function fetchXlsxGabunganBuffer(doc) {
    if (!apiKey) {
      throw new Error('Beacukai-Api-Key belum terbaca. Buka dulu fitur Excel bawaan portal sekali saja, lalu coba lagi.');
    }
    const url = `${API_BASE}/excel-service/v1/ekspor-xml/Xlsx`
      + `?nomorAju=${encodeURIComponent(doc.nomorAju)}`
      + `&idUser=${encodeURIComponent(capturedIdUser)}`
      + `&kodeDokumen=${encodeURIComponent(doc.kodeDokumen)}`;
    return gmGet(url, { Authorization: 'Bearer ' + authToken, 'Beacukai-Api-Key': apiKey });
  }

  // Gabung banyak workbook jadi satu: sheet bernama sama digabung barisnya,
  // header hanya diambil dari dokumen pertama.
  function gabungkanWorkbookGabungan(buffers) {
    const dataPerSheet = {};
    const sheetOrder = [];

    buffers.forEach((buf) => {
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
      wb.SheetNames.forEach((name) => {
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' });
        if (!dataPerSheet[name]) {
          dataPerSheet[name] = [...aoa];
          sheetOrder.push(name);
        } else {
          dataPerSheet[name].push(...aoa.slice(1));
        }
      });
    });

    const wbOut = XLSX.utils.book_new();
    sheetOrder.forEach((name) => {
      XLSX.utils.book_append_sheet(wbOut, XLSX.utils.aoa_to_sheet(dataPerSheet[name]), name);
    });
    return wbOut;
  }

  // Cocokkan No Ijin TPB di sheet ENTITAS sesuai peran (kodeEntitasCek).
  // Tanpa pilihan / tanpa sheet ENTITAS -> dianggap lolos.
  function cocokNoIjinTpb(wb, kodeEntitasCek, noIjinTerpilih) {
    if (!kodeEntitasCek || !noIjinTerpilih?.length) return true;
    const ws = wb.Sheets['ENTITAS'];
    if (!ws) return true;
    return XLSX.utils.sheet_to_json(ws, { defval: '' }).some((r) =>
      String(r['KODE ENTITAS'] ?? '').trim() === String(kodeEntitasCek)
      && noIjinTerpilih.includes(String(r['NOMOR IJIN ENTITAS'] ?? '').trim())
    );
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
      XLSX.writeFile(gabungkanWorkbookGabungan(buffersLolos), `GABUNGAN-${slug(jenisBcLabel)}-${Date.now()}.xlsx`);
    }
    return { sukses, gagal, dilewati };
  }

  /* ======================= EXCEL RINGKAS & PDF (BATCH) ======================= */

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
    };
  }

  async function prosesBatch(daftarDoc, jenisBcLabel, { mauExcel, mauPdf }, onProgress) {
    const rows = [];
    const zip = mauPdf ? new JSZip() : null;
    const prefix = slug(jenisBcLabel);
    let sukses = 0, gagal = 0;

    for (let i = 0; i < daftarDoc.length; i++) {
      const doc = daftarDoc[i];
      onProgress(i + 1, daftarDoc.length, doc.nomorAju);
      try {
        if (mauExcel) rows.push(pemetaanKolom(doc));
        if (mauPdf) zip.file(`${prefix}-${doc.nomorAju}.pdf`, await fetchPdfBlob(doc));
        sukses++;
      } catch (e) {
        console.error('[CEISA Helper]', e);
        gagal++;
        if (mauExcel) rows.push({ ...pemetaanKolom(doc), Status: 'GAGAL PDF: ' + e.message });
      }
      await sleep(400);
    }

    if (mauExcel && rows.length) {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Data');
      XLSX.writeFile(wb, `export-${prefix}-${Date.now()}.xlsx`);
    }
    if (zip) saveAs(await zip.generateAsync({ type: 'blob' }), `pdf-${prefix}-${Date.now()}.zip`);

    return { sukses, gagal };
  }

  /* ======================= PANEL UI ======================= */

  function panelHtml() {
    const optJenis = JENIS_BC_LIST.map((j) => `<option value="${j.label}">${j.label}</option>`).join('');
    const optIjin = PRESET_NO_IJIN_TPB.map((p) => `
      <label style="display:block;padding:2px 0;">
        <input type="checkbox" class="chNoIjinTpbItem" value="${p.value}" checked> ${p.label}
      </label>`).join('');

    return `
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
          <select id="chJenisBc" style="width:100%;padding:4px;margin-top:4px;">${optJenis}</select>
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
          <div style="margin-top:4px;border:1px solid #ddd;border-radius:6px;padding:6px 8px;">${optIjin}</div>
          <div style="font-size:10.5px;color:#888;margin-top:3px;">Dokumen yang No Ijin TPB-nya cocok salah satu yang dicentang akan ikut. Kalau tidak ada yang dicentang, filter ini tidak membatasi apa-apa.</div>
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
          <div style="cursor:pointer;" id="chLogToggleHead">
            <b style="font-size:12px;color:#888;">&#9656; Log teknis (opsional)</b>
          </div>
          <div id="chLogPanelBody" style="display:none;margin-top:6px;">
            <div style="display:flex;justify-content:flex-end;gap:6px;margin-bottom:4px;">
              <button id="chLogRefresh" style="font-size:11px;padding:2px 6px;cursor:pointer;">Refresh</button>
              <button id="chLogClear" style="font-size:11px;padding:2px 6px;cursor:pointer;">Bersihkan</button>
            </div>
            <div style="font-size:10.5px;color:#888;margin:4px 0;">
              Setiap request ke *.beacukai.go.id tercatat otomatis di sini. Tidak perlu DevTools.
            </div>
            <label style="display:flex;align-items:center;gap:5px;font-size:10.5px;color:#a4350a;margin-bottom:4px;">
              <input type="checkbox" id="chLogAll" /> Mode debug: catat SEMUA domain
            </label>
            <div id="chLogBox" style="max-height:220px;overflow:auto;font:10.5px monospace;background:#f7f7f7;border:1px solid #ddd;border-radius:6px;padding:6px;white-space:pre-wrap;word-break:break-all;"></div>
          </div>
        </div>
      </div>`;
  }

  function enableDrag(panel, handle) {
    let dragging = false, offsetX = 0, offsetY = 0;

    handle.addEventListener('mousedown', (e) => {
      if (e.target.id === 'chClose' || e.target.id === 'chMinimize') return;
      const rect = panel.getBoundingClientRect();
      dragging = true;
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      Object.assign(panel.style, { right: 'auto', bottom: 'auto', left: rect.left + 'px', top: rect.top + 'px' });
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const x = Math.max(0, Math.min(window.innerWidth - 60, e.clientX - offsetX));
      const y = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - offsetY));
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
    });
    document.addEventListener('mouseup', () => { dragging = false; });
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
    panel.innerHTML = panelHtml();
    document.body.appendChild(panel);

    const $ = (s) => panel.querySelector(s);
    const setStatus = (msg) => { $('#chStatus').textContent = msg; };

    $('#chClose').onclick = () => panel.remove();
    enableDrag(panel, $('#chDragHandle'));

    // Minimize
    let minimized = false;
    $('#chMinimize').onclick = () => {
      minimized = !minimized;
      $('#chBody').style.display = minimized ? 'none' : 'block';
      $('#chMinimize').innerHTML = minimized ? '&#9633;' : '&#8211;';
      $('#chMinimize').title = minimized ? 'Buka lagi' : 'Minimize';
      panel.style.width = minimized ? 'auto' : '340px';
    };

    // Log
    function renderLog() {
      const box = $('#chLogBox');
      if (!box) return;
      if (!requestLog.length) { box.textContent = '(belum ada request tercatat)'; return; }
      box.innerHTML = requestLog.map((r, i) => {
        const warna = r.status >= 200 && r.status < 300 ? '#1a7f37' : '#b00020';
        const body = String(r.bodyPreview || '').replace(/</g, '&lt;');
        return `<div style="margin-bottom:8px;padding-bottom:6px;border-bottom:1px dashed #ddd;">
          <div><b>#${requestLog.length - i}</b> [${r.time}] ${r.method} <span style="color:${warna}">${r.status}</span></div>
          <div style="color:#1a73e8;user-select:all;">${r.url}</div>
          <div style="color:#666;margin-top:2px;cursor:pointer;" onclick="const n=this.nextElementSibling;n.style.display=n.style.display==='none'?'block':'none';">[klik untuk lihat/sembunyikan response]</div>
          <div style="display:none;color:#333;user-select:all;margin-top:2px;">${body}</div>
        </div>`;
      }).join('');
    }
    renderLogIfOpen = renderLog;
    $('#chLogRefresh').onclick = renderLog;
    $('#chLogClear').onclick = () => { requestLog.length = 0; renderLog(); };
    $('#chLogAll').onchange = (e) => { logAllMode = e.target.checked; };
    $('#chLogToggleHead').onclick = () => {
      const body = $('#chLogPanelBody');
      const terbuka = body.style.display !== 'none';
      body.style.display = terbuka ? 'none' : 'block';
      $('#chLogToggleHead b').innerHTML = (terbuka ? '&#9656;' : '&#9662;') + ' Log teknis (opsional)';
    };
    renderLog();

    // Filter No Ijin TPB hanya tampil untuk jenis BC yang membutuhkannya
    function syncNoIjinTpbVisibility() {
      const cfg = cariJenisBc($('#chJenisBc').value);
      $('#chNoIjinTpbWrap').style.display = cfg?.butuhNoIjinTpb ? 'block' : 'none';
      if (cfg?.butuhNoIjinTpb) $('#chNoIjinTpbLabel').textContent = cfg.labelNoIjinTpb || 'No Ijin TPB';
    }
    $('#chJenisBc').onchange = syncNoIjinTpbVisibility;
    syncNoIjinTpbVisibility();

    // Ambil & filter
    let hasilFilter = [];

    $('#chAmbilApi').onclick = async () => {
      if (!authToken) return setStatus('Token belum terbaca — buka tabel Dokumen Pabean dulu.');
      if (!capturedNomorIdentitas || !capturedIdUser) {
        return setStatus('Identitas (nomorIdentitas/idUser) belum terbaca — buka/refresh tabel Dokumen Pabean dulu.');
      }

      const jenisBc = $('#chJenisBc').value;
      const tglDari = $('#chTglDari').value;
      const tglSampai = $('#chTglSampai').value;

      $('#chJalankan').disabled = true;
      $('#chAmbilApi').disabled = true;
      try {
        const semua = await ambilSemuaDokumen((ambil, total) => setStatus(`Mengambil daftar dokumen... ${ambil}/${total}`));
        hasilFilter = filterDokumen(semua, cariJenisBc(jenisBc).kodeDokumen, tglDari, tglSampai);
        setStatus(`${hasilFilter.length} dokumen "${jenisBc}" ditemukan dalam rentang ${tglDari} s/d ${tglSampai} (dari total ${semua.length} dokumen diperiksa).`);
        $('#chJalankan').disabled = hasilFilter.length === 0;
        $('#chJalankan').textContent = `Jalankan (${hasilFilter.length} dokumen)`;
      } catch (e) {
        setStatus('Gagal: ' + e.message);
      }
      $('#chAmbilApi').disabled = false;
    };

    // Jalankan
    $('#chJalankan').onclick = async () => {
      if (!hasilFilter.length) return setStatus('Ambil data dulu lewat tombol di atas.');

      const jenisBc = $('#chJenisBc').value;
      const cfg = cariJenisBc(jenisBc);
      const mauGabungan = $('#chMauGabungan').checked;
      const mauExcel = $('#chMauExcel').checked;
      const mauPdf = $('#chMauPdf').checked;
      const noIjinTpbTerpilih = Array.from(panel.querySelectorAll('.chNoIjinTpbItem:checked')).map((el) => el.value);
      const ringkasan = [];

      $('#chJalankan').disabled = true;

      if (mauGabungan) {
        try {
          const pakaiIjin = !!cfg?.butuhNoIjinTpb;
          const g = await prosesGabungan(
            hasilFilter, jenisBc,
            { kodeEntitasCek: pakaiIjin ? cfg.kodeEntitasCek : null, noIjinTpbTerpilih: pakaiIjin ? noIjinTpbTerpilih : [] },
            (i, total, noAju) => setStatus(`Ambil Excel GABUNGAN ${i}/${total}: ${noAju}`)
          );
          ringkasan.push(`GABUNGAN resmi → sukses ${g.sukses}, dilewati (No Ijin TPB tidak cocok) ${g.dilewati}, gagal ${g.gagal}`);
        } catch (e) {
          ringkasan.push(`GABUNGAN resmi gagal: ${e.message}`);
        }
      }

      if (mauExcel || mauPdf) {
        const b = await prosesBatch(hasilFilter, jenisBc, { mauExcel, mauPdf },
          (i, total, noAju) => setStatus(`Proses ${i}/${total}: ${noAju}`));
        ringkasan.push(`Excel ringkas/PDF → sukses ${b.sukses}, gagal ${b.gagal}`);
      }

      setStatus(ringkasan.join('\n') || 'Tidak ada yang dipilih untuk dijalankan.');
      $('#chJalankan').disabled = false;
    };

    // Indikator token & identitas
    setInterval(() => {
      $('#chTokenStat').textContent = authToken ? 'ya ✓' : 'belum';
      $('#chIdentStat').textContent = capturedNomorIdentitas && capturedIdUser ? 'ya ✓' : 'belum';
    }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buatPanel);
  else buatPanel();
})();
