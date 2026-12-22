/* ملفي — التوقيع بالإيد على الشاشة وحطه على أي صفحة PDF */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});
  const STORE = 'melfy-signature-v1';

  function dataUrlToBytes(dataUrl) {
    const b64 = dataUrl.split(',')[1];
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /* ---------- لوحة الرسم ---------- */
  function initPad(cv) {
    const ctx = cv.getContext('2d');
    let drawing = false, dirty = false;
    const resize = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (cv.width === w && cv.height === h) return;
      const keep = dirty ? cv.toDataURL() : null;
      cv.width = w; cv.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = Math.max(2, 3.2 * dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#12222B';
      if (keep) {
        const im = new Image();
        im.onload = () => ctx.drawImage(im, 0, 0, w, h);
        im.src = keep;
      }
    };
    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return [(e.clientX - r.left) * (cv.width / r.width), (e.clientY - r.top) * (cv.height / r.height)];
    };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      drawing = true; dirty = true;
      cv.setPointerCapture(e.pointerId);
      const [x, y] = pos(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.1, y + 0.1);
      ctx.stroke();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const [x, y] = pos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
    });
    const stop = () => { drawing = false; };
    cv.addEventListener('pointerup', stop);
    cv.addEventListener('pointercancel', stop);
    cv.addEventListener('pointerleave', stop);
    window.addEventListener('resize', resize);
    setTimeout(resize, 30);
    return {
      clear() { ctx.clearRect(0, 0, cv.width, cv.height); dirty = false; },
      isEmpty() { return !dirty; },
      /* يقصّ المساحة الفاضية ويطلع PNG بخلفية شفافة */
      toPng() {
        const w = cv.width, h = cv.height;
        const data = ctx.getImageData(0, 0, w, h).data;
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 12) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX < 0) return null;
        const pad = Math.round(Math.min(w, h) * 0.04);
        minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
        maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
        const cw = maxX - minX + 1, ch = maxY - minY + 1;
        const out = document.createElement('canvas');
        out.width = cw; out.height = ch;
        out.getContext('2d').drawImage(cv, minX, minY, cw, ch, 0, 0, cw, ch);
        return out.toDataURL('image/png');
      }
    };
  }

  /* ---------- حط التوقيع على صفحة ---------- */
  // rect في إحداثيات نسبية 0..1 وأصلها أعلى يسار الصفحة
  SPDF.stampSignature = async function (pdfBytes, pageIndex, pngDataUrl, rect) {
    const PDFDocument = window.PDFLib.PDFDocument;
    const doc = await PDFDocument.load(pdfBytes.slice(0), { ignoreEncryption: true });
    const pages = doc.getPages();
    if (pageIndex < 0 || pageIndex >= pages.length) throw new Error('رقم الصفحة غلط.');
    const png = await doc.embedPng(dataUrlToBytes(pngDataUrl));
    const page = pages[pageIndex];
    const { width: pw, height: ph } = page.getSize();
    const w = rect.w * pw, h = rect.h * ph;
    const x = rect.x * pw;
    const y = ph - (rect.y * ph) - h;
    page.drawImage(png, { x, y, width: w, height: h });
    return new Uint8Array(await doc.save());
  };

  /* ---------- نافذة التوقيع ---------- */
  SPDF.openSigner = async function (pdfBlob, pageCount, onDone) {
    if (!window.PDFLib) throw new Error('مكتبة PDF مش محمّلة.');
    try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js'; } catch (e) {}

    const bytes = new Uint8Array(await pdfBlob.arrayBuffer());
    let pageIndex = 0;
    let saved = null;
    try { saved = localStorage.getItem(STORE); } catch (e) {}

    const ov = document.createElement('div');
    ov.className = 'sign-ov';
    ov.innerHTML = `
      <div class="sign-box">
        <div class="sign-head">
          <strong>التوقيع</strong>
          <button type="button" class="sign-x" aria-label="قفل">✕</button>
        </div>
        <div class="sign-stage" id="signStage"></div>
        <div class="sign-pad-wrap" id="padWrap">
          <canvas id="signPad"></canvas>
          <div class="sign-hint">ارسم توقيعك بصباعك</div>
        </div>
        <div class="sign-row" id="padRow">
          <button type="button" class="btn-ghost" id="signClear">امسح</button>
          <button type="button" class="btn-main" id="signSave">احفظ التوقيع</button>
        </div>
        <div class="sign-row" id="placeRow" hidden>
          <button type="button" class="btn-ghost" id="signPagePrev">→ صفحة</button>
          <span class="sign-page" id="signPageNum">1 / 1</span>
          <button type="button" class="btn-ghost" id="signPageNext">صفحة ←</button>
        </div>
        <div class="sign-row" id="placeRow2" hidden>
          <button type="button" class="btn-ghost" id="signRedraw">ارسم من جديد</button>
          <button type="button" class="btn-main" id="signApply">حط التوقيع واحفظ</button>
        </div>
        <div class="sign-size" id="sizeRow" hidden>
          <label>حجم التوقيع</label>
          <input type="range" id="signSize" min="12" max="70" value="32">
        </div>
        <div class="note err" id="signErr"></div>
      </div>`;
    document.body.appendChild(ov);

    const stage = ov.querySelector('#signStage');
    const padWrap = ov.querySelector('#padWrap');
    const pad = initPad(ov.querySelector('#signPad'));
    const err = ov.querySelector('#signErr');
    const showErr = (m) => { err.className = 'note show err'; err.textContent = m; };

    let sig = null;      // dataURL
    let sigImg = null;   // عنصر <img> على الصفحة
    let pageCanvas = null;
    let pageW = 0, pageH = 0;

    const close = () => { ov.remove(); };
    ov.querySelector('.sign-x').onclick = close;

    async function renderPage() {
      stage.innerHTML = '';
      stage.classList.add('loading');
      const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      const page = await doc.getPage(pageIndex + 1);
      const base = page.getViewport({ scale: 1 });
      const availW = Math.min(420, stage.clientWidth || 340);
      const availH = Math.max(150, Math.min(340, window.innerHeight * 0.40));
      let sc = availW / base.width;
      if (base.height * sc > availH) sc = availH / base.height;
      const vp = page.getViewport({ scale: sc * 2 });
      const cv = document.createElement('canvas');
      cv.width = Math.round(vp.width);
      cv.height = Math.round(vp.height);
      cv.className = 'sign-page-canvas';
      cv.style.width = Math.round(base.width * sc) + 'px';
      cv.style.height = Math.round(base.height * sc) + 'px';
      const c = cv.getContext('2d');
      cv.style.direction = 'ltr';
      c.direction = 'ltr';
      c.fillStyle = '#fff';
      c.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: c, viewport: vp }).promise;
      stage.appendChild(cv);
      pageCanvas = cv;
      pageW = cv.clientWidth || cv.width;
      pageH = cv.clientHeight || cv.height;
      stage.classList.remove('loading');
      if (sig) addSigImg();
      ov.querySelector('#signPageNum').textContent = (pageIndex + 1) + ' / ' + pageCount;
    }

    function addSigImg() {
      if (!pageCanvas || !sig) return;
      if (sigImg) sigImg.remove();
      const im = document.createElement('img');
      im.src = sig;
      im.className = 'sign-img';
      const pct = Number(ov.querySelector('#signSize').value) || 32;
      im.style.width = pct + '%';
      im.style.left = '50%';
      im.style.top = '55%';
      im.style.transform = 'translate(-50%, -50%)';
      stage.appendChild(im);
      sigImg = im;
      makeDraggable(im);
    }

    function makeDraggable(el) {
      let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        dragging = true;
        el.setPointerCapture(e.pointerId);
        const r = el.getBoundingClientRect();
        sx = e.clientX; sy = e.clientY;
        ox = r.left - stage.getBoundingClientRect().left;
        oy = r.top - stage.getBoundingClientRect().top;
      });
      el.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        e.preventDefault();
        const stageR = stage.getBoundingClientRect();
        let nx = ox + (e.clientX - sx);
        let ny = oy + (e.clientY - sy);
        nx = Math.max(0, Math.min(stageR.width - el.offsetWidth, nx));
        ny = Math.max(0, Math.min(stageR.height - el.offsetHeight, ny));
        el.style.transform = 'none';
        el.style.left = nx + 'px';
        el.style.top = ny + 'px';
      });
      const up = () => { dragging = false; };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    }

    ov.querySelector('#signClear').onclick = () => { pad.clear(); };
    ov.querySelector('#signSave').onclick = () => {
      const png = pad.toPng();
      if (!png) { showErr('ارسم التوقيع الأول.'); return; }
      sig = png;
      try { localStorage.setItem(STORE, png); } catch (e) {}
      padWrap.hidden = true;
      ov.querySelector('#padRow').hidden = true;
      ov.querySelector('#placeRow').hidden = false;
      ov.querySelector('#placeRow2').hidden = false;
      ov.querySelector('#sizeRow').hidden = false;
      if (!pageCanvas) renderPage(); else addSigImg();
    };

    ov.querySelector('#signSize').oninput = () => {
      if (sigImg) sigImg.style.width = ov.querySelector('#signSize').value + '%';
    };
    ov.querySelector('#signPagePrev').onclick = () => {
      if (pageIndex > 0) { pageIndex--; renderPage(); }
    };
    ov.querySelector('#signPageNext').onclick = () => {
      if (pageIndex < pageCount - 1) { pageIndex++; renderPage(); }
    };
    ov.querySelector('#signRedraw').onclick = () => {
      padWrap.hidden = false;
      ov.querySelector('#padRow').hidden = false;
      ov.querySelector('#placeRow').hidden = true;
      ov.querySelector('#placeRow2').hidden = true;
      ov.querySelector('#sizeRow').hidden = true;
      if (sigImg) { sigImg.remove(); sigImg = null; }
      pad.clear();
    };

    ov.querySelector('#signApply').onclick = async () => {
      const btn = ov.querySelector('#signApply');
      if (!sigImg) { showErr('مفيش توقيع على الصفحة.'); return; }
      btn.disabled = true;
      btn.textContent = 'بحفظ…';
      try {
        const stageR = stage.getBoundingClientRect();
        const imR = sigImg.getBoundingClientRect();
        const rect = {
          x: (imR.left - stageR.left) / stageR.width,
          y: (imR.top - stageR.top) / stageR.height,
          w: imR.width / stageR.width,
          h: imR.height / stageR.height
        };
        const out = await SPDF.stampSignature(bytes, pageIndex, sig, rect);
        close();
        onDone(new Blob([out], { type: 'application/pdf' }), pageIndex + 1);
      } catch (e) {
        btn.disabled = false;
        btn.textContent = 'حط التوقيع واحفظ';
        showErr(e.message || 'مش قادر أحفظ التوقيع.');
      }
    };

    if (saved) {
      sig = saved;
      padWrap.hidden = true;
      ov.querySelector('#padRow').hidden = true;
      ov.querySelector('#placeRow').hidden = false;
      ov.querySelector('#placeRow2').hidden = false;
      ov.querySelector('#sizeRow').hidden = false;
      renderPage();
    } else {
      renderPage();
    }
  };
})();
