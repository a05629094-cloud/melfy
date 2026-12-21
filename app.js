/* ملفي — واجهة التطبيق */
(function () {
  const $ = (id) => document.getElementById(id);
  const SPDF = window.SPDF;

  const state = {
    mode: 'file',
    files: [],        // صور
    pdfs: [],         // مستندات PDF
    docBlocks: null,  // محتوى ملف (وورد/عرض/نص/CSV/HTML)
    docName: '',
    docKind: '',
    webBlocks: null,
    lastPdf: null,
    lastName: '',
    opts: { size: 'a4', orient: 'p', margin: '1', quality: 'high', fill: 'contain' }
  };

  const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif'];
  const extOf = (n) => ((n || '').split('.').pop() || '').toLowerCase();

  /* ---------- تبويبات ---------- */
  const tabs = Array.from(document.querySelectorAll('.tab'));
  function setMode(mode) {
    state.mode = mode;
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
    ['file', 'images', 'text', 'web'].forEach((m) => { $('panel-' + m).hidden = m !== mode; });
    const fitBtn = document.querySelector('#segSize [data-v="fit"]');
    fitBtn.style.display = mode === 'images' ? '' : 'none';
    if (mode !== 'images' && state.opts.size === 'fit') setSeg('segSize', 'size', 'a4');
    $('fillRow').style.display = mode === 'images' ? '' : 'none';
    updateSettingsVisibility();
    updateOrientVisibility();
    $('result').classList.remove('show');
  }
  tabs.forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));

  function updateSettingsVisibility() {
    const pdfOnly = state.mode === 'file' && state.pdfs.length && !state.docBlocks && !state.files.length;
    $('settingsCard').hidden = !!pdfOnly;
    $('sizeRow').hidden = !!pdfOnly;
    $('orientRow').hidden = !!pdfOnly;
    $('qualityRow').hidden = !!pdfOnly;
    if (pdfOnly) $('fillRow').hidden = true;
  }

  /* ---------- إعدادات ---------- */
  function setSeg(segId, key, val) {
    state.opts[key] = val;
    document.querySelectorAll('#' + segId + ' button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.v === val));
    });
  }
  ['segSize', 'segOrient', 'segMargin', 'segQuality', 'segFill'].forEach((id) => {
    const seg = $(id);
    const key = seg.dataset.key;
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !b.dataset.v) return;
      setSeg(id, key, b.dataset.v);
      updateOrientVisibility();
    });
  });

  function updateOrientVisibility() {
    $('segOrient').closest('div').style.visibility = state.opts.size === 'fit' ? 'hidden' : '';
  }

  /* ---------- تنبيهات ---------- */
  function note(id, msg, kind) {
    const el = $(id);
    el.className = 'note show ' + (kind || 'warn');
    el.textContent = msg;
  }
  function hideNotes() {
    document.querySelectorAll('.note').forEach((n) => { n.className = 'note warn'; n.textContent = ''; });
  }

  /* ---------- الصور ---------- */
  const imgInput = $('imgInput');
  $('imgDrop').addEventListener('click', () => imgInput.click());
  $('imgDrop').addEventListener('dragover', (e) => { e.preventDefault(); $('imgDrop').classList.add('over'); });
  $('imgDrop').addEventListener('dragleave', () => $('imgDrop').classList.remove('over'));
  $('imgDrop').addEventListener('drop', (e) => {
    e.preventDefault();
    $('imgDrop').classList.remove('over');
    addFiles(Array.from(e.dataTransfer.files || []));
  });
  imgInput.addEventListener('change', () => {
    addFiles(Array.from(imgInput.files || []));
    imgInput.value = '';
  });

  function addImages(list) {
    const imgs = list.filter((f) => /^image\//.test(f.type) || IMG_EXT.includes(extOf(f.name)));
    if (!imgs.length) { note('imgNote', 'الملفات دي مش صور. اختار صور JPG أو PNG.', 'err'); return; }
    state.files = state.files.concat(imgs);
    renderThumbs();
    renderChips();
  }

  function renderThumbs() {
    const box = $('thumbs');
    box.innerHTML = '';
    state.files.forEach((f, i) => {
      const d = document.createElement('div');
      d.className = 'thumb';
      const url = URL.createObjectURL(f);
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.onload = () => URL.revokeObjectURL(url);
      d.appendChild(img);

      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(i + 1);
      d.appendChild(num);

      const rm = document.createElement('button');
      rm.className = 'rm';
      rm.type = 'button';
      rm.textContent = '✕';
      rm.setAttribute('aria-label', 'شيل الصورة');
      rm.onclick = () => { state.files.splice(i, 1); renderThumbs(); renderChips(); updateSettingsVisibility(); };
      d.appendChild(rm);

      const prev = document.createElement('button');
      prev.className = 'mv prev';
      prev.type = 'button';
      prev.textContent = '→';
      prev.disabled = i === 0;
      prev.setAttribute('aria-label', 'قدّم الصورة');
      prev.onclick = () => { const t = state.files[i - 1]; state.files[i - 1] = state.files[i]; state.files[i] = t; renderThumbs(); };
      d.appendChild(prev);

      const next = document.createElement('button');
      next.className = 'mv next';
      next.type = 'button';
      next.textContent = '←';
      next.disabled = i === state.files.length - 1;
      next.setAttribute('aria-label', 'أخّر الصورة');
      next.onclick = () => { const t = state.files[i + 1]; state.files[i + 1] = state.files[i]; state.files[i] = t; renderThumbs(); };
      d.appendChild(next);

      box.appendChild(d);
    });
    $('thumbRow').hidden = state.files.length === 0;
    $('thumbCount').textContent = state.files.length + ' صورة';
  }

  $('clearImgs').addEventListener('click', () => { state.files = []; renderThumbs(); renderChips(); updateSettingsVisibility(); });

  /* ---------- اختيار أي ملف ---------- */
  const fileInput = $('fileInput');
  $('fileDrop').addEventListener('click', () => fileInput.click());
  $('fileDrop').addEventListener('dragover', (e) => { e.preventDefault(); $('fileDrop').classList.add('over'); });
  $('fileDrop').addEventListener('dragleave', () => $('fileDrop').classList.remove('over'));
  $('fileDrop').addEventListener('drop', (e) => {
    e.preventDefault();
    $('fileDrop').classList.remove('over');
    addFiles(Array.from(e.dataTransfer.files || []));
  });
  fileInput.addEventListener('change', () => {
    addFiles(Array.from(fileInput.files || []));
    fileInput.value = '';
  });

  async function addFiles(list) {
    if (!list.length) return;
    hideNotes();
    for (const f of list) {
      const ext = extOf(f.name);
      try {
        if (/^image\//.test(f.type) || IMG_EXT.includes(ext)) {
          state.files.push(f);
        } else if (ext === 'pdf' || f.type === 'application/pdf') {
          note('fileNote', 'بفتح ملف PDF…', 'warn');
          const doc = await SPDF.loadPdf(f);
          state.pdfs.push(doc);
          await renderPdfs();
        } else if (ext === 'docx') {
          const r = await SPDF.parseDocx(f);
          if (!r.blocks.length) throw new Error('الملف مفيهوش نص أقدر أحوّله.');
          state.docBlocks = r.blocks; state.docName = f.name; state.docKind = 'word';
          if (r.hasImages) note('fileNote', 'ملف Word فيه ' + r.imageCount + ' صورة — الصور مش بتتنقل، النص والجداول بس.', 'warn');
        } else if (ext === 'pptx') {
          const r = await SPDF.parsePptx(f);
          if (!r.blocks.length) throw new Error('العرض مفيهوش نص أقدر أحوّله.');
          state.docBlocks = r.blocks; state.docName = f.name; state.docKind = 'ppt';
          if (r.mediaCount) note('fileNote', 'العرض فيه ' + r.mediaCount + ' صورة/وسائط — مش بتتنقل، نص الشرائح بس.', 'warn');
        } else if (ext === 'csv' || f.type === 'text/csv') {
          const txt = await f.text();
          state.docBlocks = csvToBlocks(txt); state.docName = f.name; state.docKind = 'csv';
        } else if (ext === 'html' || ext === 'htm' || f.type === 'text/html') {
          const txt = await f.text();
          state.docBlocks = SPDF.htmlToBlocks(txt, location.href);
          state.docName = f.name; state.docKind = 'html';
        } else if (['txt', 'md', 'text', 'log', 'json'].includes(ext) || f.type === 'text/plain') {
          const txt = await f.text();
          state.docBlocks = SPDF.parsePlainText(txt);
          state.docName = f.name; state.docKind = 'text';
        } else {
          // صيغة مش معروفة: نحاول نقراها كنص، وإلا نقولها بصراحة
          let txt = '';
          try { txt = await f.text(); } catch (e) { txt = ''; }
          const printable = txt && (txt.match(/[\u0000-\u0008\u000e-\u001f]/g) || []).length < txt.length * 0.02;
          if (printable && txt.trim()) {
            state.docBlocks = SPDF.parsePlainText(txt.slice(0, 400000));
            state.docName = f.name; state.docKind = 'text';
            note('fileNote', 'الصيغة «' + (ext || f.type || 'غير معروفة') + '» مش مدعومة للتحويل المباشر، بس قرينا اللي فيها من نص وحوّلناه.', 'warn');
          } else {
            note('fileNote', 'ملف «' + f.name + '» صيغته (' + (ext || f.type || 'غير معروفة') + ') مش مدعومة للتحويل، ومش قادر أقرا محتواه كنص.', 'err');
          }
        }
      } catch (err) {
        note('fileNote', err.message || ('مش قادر أقرا ' + f.name), 'err');
      }
    }
    renderThumbs();
    renderChips();
    updateSettingsVisibility();
  }

  function csvToBlocks(txt) {
    const rows = txt.replace(/\r\n/g, '\n').split('\n')
      .filter((l) => l.trim())
      .slice(0, 500)
      .map((line) => {
        const cells = [];
        let cur = '', q = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') {
            if (q && line[i + 1] === '"') { cur += '"'; i++; }
            else q = !q;
          } else if ((ch === ',' || ch === ';') && !q) { cells.push(cur.trim()); cur = ''; }
          else cur += ch;
        }
        cells.push(cur.trim());
        return cells;
      });
    return rows.length ? [{ type: 'table', rows }] : [];
  }

  function renderChips() {
    const box = $('fileChips');
    box.innerHTML = '';
    const items = [];
    if (state.docName && state.docBlocks) {
      const kindAr = { word: 'وورد', ppt: 'عرض', csv: 'CSV', html: 'HTML', text: 'نص' }[state.docKind] || 'ملف';
      items.push({ label: state.docName + ' · ' + kindAr, clear: () => { state.docBlocks = null; state.docName = ''; state.docKind = ''; renderChips(); updateSettingsVisibility(); } });
    }
    state.pdfs.forEach((d, i) => {
      items.push({ label: d.name + ' · ' + d.count + ' صفحة', clear: () => { state.pdfs.splice(i, 1); renderPdfs(); renderChips(); updateSettingsVisibility(); } });
    });
    if (state.files.length) {
      items.push({ label: state.files.length + ' صورة', clear: () => { state.files = []; renderThumbs(); renderChips(); updateSettingsVisibility(); } });
    }
    items.forEach((it) => {
      const c = document.createElement('span');
      c.className = 'chip';
      const t = document.createElement('span');
      t.textContent = it.label;
      const x = document.createElement('button');
      x.type = 'button';
      x.textContent = '✕';
      x.setAttribute('aria-label', 'شيل');
      x.onclick = it.clear;
      c.appendChild(t);
      c.appendChild(x);
      box.appendChild(c);
    });
    $('fileChips').hidden = items.length === 0;
  }

  /* ---------- صفحات PDF ---------- */
  async function renderPdfs() {
    const block = $('pdfBlock');
    block.hidden = state.pdfs.length === 0;
    const grid = $('pdfPages');
    grid.innerHTML = '';
    let total = 0, kept = 0;
    state.pdfs.forEach((d) => { total += d.count; kept += d.count - d.deleted.size; });
    $('pdfCount').textContent = state.pdfs.length + ' ملف · ' + kept + ' من ' + total + ' صفحة';
    if (!state.pdfs.length) return;

    for (const d of state.pdfs) {
      const sec = document.createElement('div');
      sec.className = 'pdf-sec';
      const h = document.createElement('div');
      h.className = 'pdf-name';
      h.textContent = d.name;
      sec.appendChild(h);
      const g = document.createElement('div');
      g.className = 'pages';
      const limit = Math.min(d.count, 120);
      for (let i = 0; i < limit; i++) {
        const cell = document.createElement('div');
        cell.className = 'page-cell' + (d.deleted.has(i) ? ' del' : '');
        const num = document.createElement('span');
        num.className = 'page-num';
        num.textContent = String(i + 1);
        const img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        if (d.pdfjsDoc) {
          SPDF.renderPdfThumb(d, i, 150).then((url) => { if (url) img.src = url; });
        }
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'page-x';
        x.textContent = d.deleted.has(i) ? '↺' : '✕';
        x.setAttribute('aria-label', 'شيل الصفحة');
        x.onclick = () => {
          if (d.deleted.has(i)) d.deleted.delete(i); else d.deleted.add(i);
          renderPdfs(); renderChips();
        };
        cell.appendChild(img);
        cell.appendChild(num);
        cell.appendChild(x);
        g.appendChild(cell);
      }
      if (d.count > limit) {
        const more = document.createElement('p');
        more.className = 'card-hint';
        more.textContent = 'بنعرض أول ' + limit + ' صفحة بس من الملف ده.';
        sec.appendChild(g);
        sec.appendChild(more);
      } else {
        sec.appendChild(g);
      }
      grid.appendChild(sec);
    }
  }

  $('clearPdfs').addEventListener('click', () => {
    state.pdfs = [];
    renderPdfs(); renderChips(); updateSettingsVisibility();
  });

  /* ---------- ويب ---------- */
  $('fetchBtn').addEventListener('click', async () => {
    const btn = $('fetchBtn');
    btn.disabled = true;
    btn.textContent = 'بجيب الصفحة…';
    try {
      const r = await SPDF.fetchPage($('urlInput').value);
      state.webBlocks = SPDF.htmlToBlocks(r.html, r.url);
      $('htmlInput').value = '';
      note('webNote', 'تم — الصفحة اتقرأت (' + state.webBlocks.length + ' عنصر). اضغط «حوّل PDF».', 'warn');
    } catch (err) {
      state.webBlocks = null;
      note('webNote', err.message || 'مش قادر أجيب الصفحة.', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'هات الصفحة';
    }
  });
  $('htmlInput').addEventListener('input', () => { state.webBlocks = null; });

  /* ---------- التحويل ---------- */
  const convertBtn = $('convertBtn');
  convertBtn.addEventListener('click', async () => {
    if (convertBtn.disabled) return;
    hideNotes();
    $('result').classList.remove('show');
    convertBtn.disabled = true;
    convertBtn.classList.add('busy');
    convertBtn.textContent = 'بجهّز…';
    $('progress').classList.add('show');
    setProgress(0, 'بنقرا المحتوى…');

    try {
      let bytes = null, pageCount = 0;
      const opts = state.opts;
      const pct = (p, t) => setProgress(p, t + ' ' + Math.round(p * 100) + '%');

      if (state.mode === 'text') {
        const text = $('textInput').value.trim();
        if (!text) throw new Error('اكتب النص الأول.');
        const pages = await SPDF.blocksToPages(SPDF.parsePlainText(text), opts, (p) => pct(p, 'بنرتّب الصفحات…'));
        bytes = SPDF.buildPdf(pages); pageCount = pages.length;
      } else if (state.mode === 'web') {
        let blocks = state.webBlocks;
        const pasted = $('htmlInput').value.trim();
        if (pasted) blocks = SPDF.htmlToBlocks(pasted, $('urlInput').value.trim() || location.href);
        if (!blocks && $('urlInput').value.trim()) {
          const r = await SPDF.fetchPage($('urlInput').value.trim());
          blocks = SPDF.htmlToBlocks(r.html, r.url);
        }
        if (!blocks || !blocks.length) throw new Error('مفيش محتوى. الصق رابط صفحة واضغط «هات الصفحة»، أو الصق كود HTML.');
        const pages = await SPDF.blocksToPages(blocks, opts, (p) => pct(p, 'بنرتّب الصفحات…'));
        bytes = SPDF.buildPdf(pages); pageCount = pages.length;
      } else if (state.mode === 'images') {
        if (!state.files.length) throw new Error('اختار صورة واحدة على الأقل.');
        const pages = await SPDF.imagesToPages(state.files.map((f) => ({ file: f })), opts, (p) => pct(p, 'بنجهّز الصور…'));
        bytes = SPDF.buildPdf(pages); pageCount = pages.length;
      } else {
        // ملف
        if (state.docBlocks && state.docBlocks.length) {
          const pages = await SPDF.blocksToPages(state.docBlocks, opts, (p) => pct(p, 'بنرتّب الصفحات…'));
          bytes = SPDF.buildPdf(pages); pageCount = pages.length;
        } else if (state.pdfs.length) {
          setProgress(0.5, 'بندمج ملفات PDF…');
          bytes = await SPDF.mergePdfs(state.pdfs);
          pageCount = state.pdfs.reduce((a, d) => a + (d.count - d.deleted.size), 0);
        } else if (state.files.length) {
          const pages = await SPDF.imagesToPages(state.files.map((f) => ({ file: f })), opts, (p) => pct(p, 'بنجهّز الصور…'));
          bytes = SPDF.buildPdf(pages); pageCount = pages.length;
        } else {
          throw new Error('اختار ملف الأول — أي ملف من تليفونك.');
        }
      }

      if (!bytes || !bytes.length) throw new Error('مفيش صفحات تتحوّل.');
      setProgress(1, 'بنبني ملف PDF…');
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const d = new Date();
      const pad = (x) => String(x).padStart(2, '0');
      const name = 'melfy-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.pdf';
      state.lastPdf = blob;
      state.lastName = name;

      $('resultName').textContent = name;
      $('resultMeta').textContent = pageCount + ' صفحة · ' + SPDF.fmtSize(blob.size);
      $('result').classList.add('show');
      $('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      $('progress').classList.remove('show');
      if (navigator.vibrate) { try { navigator.vibrate(30); } catch (e) {} }
    } catch (err) {
      $('progress').classList.remove('show');
      const target = state.mode === 'images' ? 'imgNote' : state.mode === 'web' ? 'webNote' : 'fileNote';
      note(target, err.message || 'حصلت مشكلة.', 'err');
    } finally {
      convertBtn.disabled = false;
      convertBtn.classList.remove('busy');
      convertBtn.textContent = 'حوّل PDF';
    }
  });

  function setProgress(p, text) {
    $('barFill').style.width = Math.round(p * 100) + '%';
    if (text) $('progressText').textContent = text;
  }

  /* ---------- التنزيل والمشاركة ---------- */
  $('downloadBtn').addEventListener('click', () => {
    if (!state.lastPdf) return;
    const url = URL.createObjectURL(state.lastPdf);
    const a = document.createElement('a');
    a.href = url;
    a.download = state.lastName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  });

  $('shareBtn').addEventListener('click', async () => {
    if (!state.lastPdf) return;
    const file = new File([state.lastPdf], state.lastName, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: state.lastName }); } catch (e) {}
    } else {
      $('downloadBtn').click();
    }
  });

  /* ---------- التثبيت ---------- */
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $('installBtn').hidden = false;
  });
  $('installBtn').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch (e) {}
    deferredPrompt = null;
    $('installBtn').hidden = true;
  });
  window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; });

  /* ---------- استقبال المشاركة من تطبيقات تانية ---------- */
  async function ingestShared() {
    if (!('caches' in window)) return false;
    try {
      const cache = await caches.open('melfy-share-v1');
      const keys = await cache.keys();
      if (!keys.length) return false;
      const files = [];
      for (const req of keys) {
        const res = await cache.match(req);
        if (!res) continue;
        const name = decodeURIComponent(res.headers.get('x-file-name') || 'shared-file');
        const blob = await res.blob();
        files.push(new File([blob], name, { type: blob.type || 'application/octet-stream' }));
        await cache.delete(req);
      }
      if (!files.length) return false;
      await addFiles(files);
      setMode('file');
      if (!$('fileNote').classList.contains('err')) {
        note('fileNote', 'وصل ' + files.length + ' ملف من المشاركة — جاهز للتحويل.', 'warn');
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  // «افتح باستخدام» (متصفحات بتدعم file_handlers)
  if ('launchQueue' in window && 'files' in window.LaunchParams.prototype) {
    window.launchQueue.setConsumer(async (params) => {
      if (!params || !params.files || !params.files.length) return;
      const files = [];
      for (const handle of params.files) {
        try { files.push(await handle.getFile()); } catch (e) {}
      }
      if (files.length) { await addFiles(files); setMode('file'); }
    });
  }

  /* ---------- التشغيل ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then(() => {
        setTimeout(() => { ingestShared(); }, 400);
      }).catch(() => {});
    });
  }
  const params = new URLSearchParams(location.search);
  if (params.get('shareerr')) note('fileNote', 'المشاركة ما وصلتش كاملة — جرّب تختار الملف من التطبيق.', 'err');
  if (params.get('shared')) { setTimeout(ingestShared, 500); }
  setTimeout(ingestShared, 1200);

  renderThumbs();
  renderChips();
  setMode('file');
})();
