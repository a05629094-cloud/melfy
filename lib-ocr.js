/* ملفي — قراءة النص من الصور وملفات PDF (OCR عربي على الجهاز، مفيش رفع) */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});
  const TJS = '5.1.1';
  const ENGINE = 'https://cdn.jsdelivr.net/npm/tesseract.js@' + TJS + '/dist/tesseract.min.js';
  const WORKER = 'https://cdn.jsdelivr.net/npm/tesseract.js@' + TJS + '/dist/worker.min.js';
  const CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@' + TJS + '/';
  const MODELS = {
    ar: { lang: 'ara', path: 'https://tessdata.projectnaptha.com/4.0.0', label: 'عربي' },
    mixed: { lang: 'ara+eng', path: 'https://tessdata.projectnaptha.com/4.0.0_fast', label: 'عربي + إنجليزي' }
  };

  /* ---------- تحميل محرك القراءة مرة واحدة ---------- */
  let enginePromise = null;
  function loadEngine() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (enginePromise) return enginePromise;
    enginePromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = ENGINE;
      s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('محرك القراءة مش اتحمّل.')));
      s.onerror = () => reject(new Error('مش قادر أنزّل محرك القراءة — اتأكد إن فيه نت وجرّب تاني.'));
      document.head.appendChild(s);
    });
    return enginePromise;
  }

  let worker = null, workerMode = null;
  async function getWorker(mode, onLog) {
    const m = MODELS[mode] || MODELS.ar;
    await loadEngine();
    if (worker && workerMode === mode) return worker;
    if (worker) { try { await worker.terminate(); } catch (e) {} worker = null; }
    worker = await window.Tesseract.createWorker(m.lang, 1, {
      workerPath: WORKER,
      corePath: CORE,
      langPath: m.path,
      gzip: true,
      logger: (e) => { if (onLog) onLog(e); }
    });
    workerMode = mode;
    try {
      await worker.setParameters({ preserve_interword_spaces: '1', user_defined_dpi: '300' });
    } catch (e) {}
    return worker;
  }

  SPDF.ocrStop = async function () {
    if (!worker) return;
    try { await worker.terminate(); } catch (e) {}
    worker = null; workerMode = null;
  };

  /* ---------- تجهيز الصورة: رمادي + تبييض + تكبير لو صغيرة ---------- */
  function prepCanvas(source, srcW, srcH, maxW) {
    const W = srcW || source.width || 0;
    const H = srcH || source.height || 0;
    if (!W || !H) throw new Error('الصورة مش واضحة.');
    let sc = Math.min(1, (maxW || 1900) / W);
    if (W * sc < 1000) sc = Math.min(3, 1000 / W);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(W * sc));
    cv.height = Math.max(1, Math.round(H * sc));
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, cv.width, cv.height);

    const img = ctx.getImageData(0, 0, cv.width, cv.height);
    const d = img.data;
    let lo = 255, hi = 0;
    for (let p = 0; p < d.length; p += 4) {
      const v = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
      d[p] = d[p + 1] = d[p + 2] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const span = Math.max(30, hi - lo);
    const k = 255 / span;
    for (let p = 0; p < d.length; p += 4) {
      let v = (d[p] - lo) * k;
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      d[p] = d[p + 1] = d[p + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  /* ---------- تنضيف النص الناتج ---------- */
  SPDF.tidyText = function (raw) {
    let t = String(raw || '');
    try { t = t.normalize('NFKC'); } catch (e) {}
    t = t.replace(/\r\n?/g, '\n');
    t = t.replace(/\u0640+/g, '');                 // تطويل
    t = t.replace(/[\u200e\u200f\u202a-\u202e]/g, ' '); // علامات اتجاه
    t = t.replace(/[ \t]{2,}/g, ' ');
    t = t.replace(/ +([،؛؟!.,:])/g, '$1');
    t = t.replace(/([،؛؟!.,:])(?=[^\s\n])/g, '$1 ');
    t = t.replace(/\n{3,}/g, '\n\n');
    t = t.split('\n').map((l) => l.replace(/^[\s|_•·]+/, '').replace(/\s+$/, '')).join('\n');
    return t.trim();
  };

  /* ---------- صورة (ملف أو canvas) → نص ---------- */
  SPDF.ocrImage = async function (source, mode, onProgress) {
    const m = MODELS[mode] || MODELS.ar;
    const w = await getWorker(mode, (e) => {
      if (onProgress) onProgress({ stage: e.status === 'recognizing text' ? 'ocr' : 'load', progress: e.progress || 0 });
    });
    let src = source, sw = 0, sh = 0;
    if (typeof source === 'string' || source instanceof Blob) {
      const bmp = await createImageBitmap(source);
      src = bmp; sw = bmp.width; sh = bmp.height;
    }
    const cv = prepCanvas(src, sw, sh, 1900);
    if (onProgress) onProgress({ stage: 'ocr', progress: 0 });
    const res = await w.recognize(cv);
    const data = res && res.data ? res.data : {};
    return { text: SPDF.tidyText(data.text || ''), conf: Math.round(data.confidence || 0), model: m.label };
  };

  /* ---------- صفحة PDF → نص (بـOCR) ---------- */
  SPDF.ocrPdfPage = async function (pdfjsPage, mode, onProgress) {
    const base = pdfjsPage.getViewport({ scale: 1 });
    const sc = Math.max(1.2, Math.min(3.2, 1800 / base.width));
    const vp = pdfjsPage.getViewport({ scale: sc });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width);
    cv.height = Math.round(vp.height);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    await pdfjsPage.render({ canvasContext: ctx, viewport: vp }).promise;
    return SPDF.ocrImage(cv, mode, onProgress);
  };

  /* ---------- طبقة النص الأصلية في الـPDF (أدق بكتير لو موجودة) ---------- */
  SPDF.pdfPageTextLayer = async function (pdfjsPage) {
    let tc;
    try { tc = await pdfjsPage.getTextContent(); } catch (e) { return null; }
    if (!tc || !tc.items || !tc.items.length) return null;
    const rows = [];
    const norm = (v) => {
      try { return v.normalize('NFKC'); } catch (e) { return v; }
    };
    for (const it of tc.items) {
      if (!it.str) continue;
      it.str = norm(it.str);
      const tr = it.transform || [1, 0, 0, 1, 0, 0];
      const x = tr[4], y = tr[5];
      const size = Math.hypot(tr[2], tr[3]) || it.height || 10;
      let row = null;
      for (let k = rows.length - 1; k >= 0 && k >= rows.length - 6; k--) {
        if (Math.abs(rows[k].y - y) <= Math.max(2.5, size * 0.45)) { row = rows[k]; break; }
      }
      if (!row) { row = { y, items: [] }; rows.push(row); }
      row.items.push({ x, str: it.str, size, eol: !!it.hasEOL });
    }
    if (!rows.length) return null;
    rows.sort((a, b) => b.y - a.y);
    const out = [];
    for (const row of rows) {
      const txt = row.items.map((i) => i.str).join('');
      const ar = /[\u0600-\u06FF]/.test(txt);
      row.items.sort((a, b) => (ar ? b.x - a.x : a.x - b.x));
      let line = '';
      let prev = null;
      // لو الملف بيطلّع حرف حرف (زي ملفات Chrome/Skia) الفراغات موجودة أصلاً — منزوّدهاش
      const avgLen = row.items.reduce((a, b) => a + b.str.length, 0) / row.items.length;
      const glyphLevel = avgLen <= 1.6;
      for (const it of row.items) {
        if (prev) {
          const gap = ar ? prev.x - it.x : it.x - prev.x;
          const needSpace = !glyphLevel && gap > Math.max(1.5, it.size * 0.3);
          if (needSpace && !/\s$/.test(line) && !/^\s/.test(it.str)) line += ' ';
        }
        line += it.str;
        prev = it;
      }
      line = line.replace(/\s+/g, ' ').trim();
      if (line) out.push(line);
    }
    const text = out.join('\n');
    const letters = text.replace(/[^\u0600-\u06FFa-zA-Z0-9]/g, '').length;
    return { text: text, letters: letters };
  };

  /* ---------- دفعة: صفحات PDF ---------- */
  SPDF.ocrPdf = async function (pdfjsDoc, pages, mode, onProgress, onPageDone) {
    const result = [];
    for (let i = 0; i < pages.length; i++) {
      const pageNo = pages[i];
      if (onProgress) onProgress({ stage: 'page', page: i + 1, total: pages.length, pageNo: pageNo, progress: 0 });
      const page = await pdfjsDoc.getPage(pageNo);
      let text = null, exact = false, conf = 0;
      const layer = await SPDF.pdfPageTextLayer(page);
      if (layer && layer.letters >= 40) {
        text = SPDF.tidyText(layer.text);
        exact = true;
        conf = 100;
      } else {
        const r = await SPDF.ocrPdfPage(page, mode, (p) => {
          if (onProgress) onProgress({ stage: 'page', page: i + 1, total: pages.length, pageNo: pageNo, progress: p.progress || 0 });
        });
        text = r.text;
        conf = r.conf;
      }
      const item = { page: pageNo, text: text, exact: exact, conf: conf };
      result.push(item);
      if (onPageDone) onPageDone(item, i, pages.length);
    }
    return result;
  };

  SPDF.ocrModels = MODELS;
})();
