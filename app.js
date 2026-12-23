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
    lastPages: 0,
    origPdf: null,
    origName: '',
    compLevel: 'bal',
    opts: { size: 'a4', orient: 'p', margin: '1', quality: 'high', fill: 'contain', stamp: { enabled: false, name: '' } }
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

  (function wireStamp() {
    const seg = document.getElementById('segStamp');
    const nameEl = document.getElementById('stampName');
    if (!seg || !nameEl) return;
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !b.dataset.v) return;
      const on = b.dataset.v === 'on';
      state.opts.stamp.enabled = on;
      Array.from(seg.querySelectorAll('button')).forEach((x) => x.setAttribute('aria-pressed', String((x.dataset.v === 'on') === on)));
      nameEl.hidden = !on;
      if (on) nameEl.focus();
    });
    nameEl.addEventListener('input', () => { state.opts.stamp.name = nameEl.value.trim(); });
  })();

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

      if (f.__scanned) {
        const b = document.createElement('span');
        b.className = 'scan-badge';
        b.textContent = 'ممسوح';
        d.appendChild(b);
      }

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

  /* ---------- مسح بالكاميرا ---------- */
  const camInput = $('camInput');
  $('camBtn').addEventListener('click', () => camInput.click());
  camInput.addEventListener('change', async () => {
    const list = Array.from(camInput.files || []);
    camInput.value = '';
    if (!list.length) return;
    hideNotes();
    const prog = $('scanProg'), bar = $('scanBar'), txt = $('scanText');
    prog.classList.add('show');
    for (let i = 0; i < list.length; i++) {
      txt.textContent = 'بنظّف الصورة… ' + (i + 1) + ' من ' + list.length;
      bar.style.width = Math.round(((i + 1) / list.length) * 100) + '%';
      try {
        const r = await SPDF.scanPhoto(list[i]);
        state.files.push(r.file);
      } catch (e) {
        state.files.push(list[i]);
        note('imgNote', 'صورة واحدة معرفتش أنضّفها — ضفتها زي ما هي.', 'warn');
      }
    }
    prog.classList.remove('show');
    renderThumbs();
    renderChips();
    updateSettingsVisibility();
  });

  $('cleanBtn').addEventListener('click', async () => {
    if (!state.files.length) { note('imgNote', 'مفيش صور. اختار صور أو امسح ورقة بالكاميرا الأول.', 'err'); return; }
    const prog = $('scanProg'), bar = $('scanBar'), txt = $('scanText');
    const btn = $('cleanBtn');
    btn.disabled = true;
    prog.classList.add('show');
    let done = 0;
    for (let i = 0; i < state.files.length; i++) {
      const f = state.files[i];
      if (f.__scanned) { done++; continue; }
      txt.textContent = 'بنظّف الصور… ' + (done + 1) + ' من ' + state.files.length;
      bar.style.width = Math.round(((done + 1) / state.files.length) * 100) + '%';
      try {
        const r = await SPDF.scanPhoto(f);
        state.files[i] = r.file;
      } catch (e) { /* نسيبها زي ما هي */ }
      done++;
    }
    prog.classList.remove('show');
    btn.disabled = false;
    renderThumbs();
    note('imgNote', 'تم تنظيف ' + state.files.length + ' صورة: الورق بقى أبيض والميل اتعدّل.', 'warn');
  });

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
          if (window.MF_shelfRefresh) window.MF_shelfRefresh();
        } else if (ext === 'pdf' || f.type === 'application/pdf') {
          note('fileNote', 'بفتح ملف PDF…', 'warn');
          const doc = await SPDF.loadPdf(f);
          // ملف PDF جديد بياخد الأولوية: نمسح أي محتوى نصي قديم عشان التحويل ما يطلعش الملف القديم
          state.docBlocks = null; state.docName = ''; state.docKind = '';
          state.pdfs.push(doc);
          await renderPdfs();
          if (window.MF_shelfRefresh) window.MF_shelfRefresh();
          const fn = document.getElementById('fileNote');
          if (fn) { fn.className = 'note show warn'; fn.textContent = 'اتفتح: ' + f.name + ' — ' + doc.count + ' صفحة. اضغط على أي صفحة تفتحها في العارض.'; }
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

  /* سحب الصفحات لترتيبها */
  function makePageDraggable(grid, doc) {
    let dragEl = null, startX = 0, startY = 0, moved = false;
    grid.addEventListener('pointerdown', (e) => {
      const cell = e.target.closest('.page-cell');
      if (!cell || e.target.closest('.page-x, .page-rot')) return;
      dragEl = cell;
      moved = false;
      startX = e.clientX; startY = e.clientY;
      try { cell.setPointerCapture(e.pointerId); } catch (err) {}
    });
    grid.addEventListener('pointermove', (e) => {
      if (!dragEl) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 8) return;
      moved = true;
      e.preventDefault();
      dragEl.classList.add('dragging');
      dragEl.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.04)';
      dragEl.style.zIndex = 20;
    });
    const finish = (e) => {
      if (!dragEl) return;
      const el = dragEl;
      dragEl = null;
      el.style.transform = '';
      el.style.zIndex = '';
      el.classList.remove('dragging');
      if (!moved) return;
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const target = under && under.closest ? under.closest('.page-cell') : null;
      if (!target || target === el) return;
      const from = Number(el.dataset.pos);
      const to = Number(target.dataset.pos);
      if (isNaN(from) || isNaN(to) || from === to) return;
      const seq = doc.order.slice();
      const [movedItem] = seq.splice(from, 1);
      seq.splice(to, 0, movedItem);
      doc.order = seq;
      renderPdfs();
    };
    grid.addEventListener('pointerup', finish);
    grid.addEventListener('pointercancel', finish);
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
      if (!d.order) d.order = Array.from({ length: d.count }, (_, k) => k);
      const seq = d.order.slice(0, limit);
      for (let pos = 0; pos < seq.length; pos++) {
        const i = seq[pos];
        const cell = document.createElement('div');
        cell.className = 'page-cell' + (d.deleted.has(i) ? ' del' : '');
        cell.dataset.idx = String(i);
        cell.dataset.pos = String(pos);
        const num = document.createElement('span');
        num.className = 'page-num';
        num.textContent = String(pos + 1);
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
        x.onclick = (ev) => {
          ev.stopPropagation();
          if (d.deleted.has(i)) d.deleted.delete(i); else d.deleted.add(i);
          renderPdfs(); renderChips();
        };
        const rt = document.createElement('button');
        rt.type = 'button';
        rt.className = 'page-rot';
        rt.textContent = '↻';
        rt.setAttribute('aria-label', 'دوّر الصفحة');
        rt.onclick = (ev) => {
          ev.stopPropagation();
          SPDF.rotatePage(d, i, 90);
          renderPdfs();
        };
        cell.appendChild(img);
        cell.appendChild(num);
        cell.appendChild(x);
        cell.appendChild(rt);
        cell.addEventListener('click', (ev) => {
          if (ev.target.closest('.page-x, .page-rot')) return;
          openViewerFor(d, i + 1).catch(() => {});
        });
        g.appendChild(cell);
      }
      makePageDraggable(g, d);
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
      state.lastPages = pageCount;
      state.origPdf = blob;
      state.origName = name;
      const cmpResEl = $('cmpRes');
      if (cmpResEl) { cmpResEl.className = 'cmp-res'; cmpResEl.innerHTML = ''; }
      const cnoteEl = $('cnote');
      if (cnoteEl) { cnoteEl.className = 'note warn'; cnoteEl.textContent = ''; }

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

  /* ---------- عارض PDF ---------- */
  async function openViewerFor(doc, startPage) {
    const tools = {
      onSign: async () => {
        try {
          const single = await SPDF.mergePdfs([doc]);
          const pages = doc.order ? doc.order.filter((i) => !doc.deleted.has(i)).length : doc.count - doc.deleted.size;
          const blob = new Blob([single], { type: 'application/pdf' });
          await SPDF.openSigner(blob, pages, async (signed, pageNo) => {
            const nd = await SPDF.loadPdf(new File([signed], (doc.name || 'ملف').replace(/\.pdf$/i, '') + '-موقّع.pdf', { type: 'application/pdf' }));
            state.pdfs.push(nd);
            await renderPdfs(); renderChips(); updateSettingsVisibility();
            note('fileNote', 'اتحط التوقيع على صفحة ' + pageNo + ' واتضاف ملف جديد موقّع.', 'warn');
          });
        } catch (e) {
          note('fileNote', e.message || 'مش قادر أفتح التوقيع.', 'err');
        }
      },
      onReorder: () => {
        document.querySelector('.viewer-ov')?.remove();
        document.getElementById('pdfBlock').scrollIntoView({ behavior: 'smooth', block: 'center' });
      },
      onCompress: async () => {
        try {
          note('fileNote', 'بضغط الملف…', 'warn');
          const single = await SPDF.mergePdfs([doc]);
          const before = single.length;
          const r = await compressPdfBytes(single, state.compLevel, null);
          const after = r.bytes.length;
          if (after >= before) {
            note('fileNote', 'الملف ده مش بيقبل ضغط أكتر — ' + SPDF.fmtSize(before), 'warn');
          } else {
            const blob = new Blob([r.bytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = (doc.name || 'file').replace(/\.pdf$/i, '') + '-مضغوط.pdf';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 8000);
            note('fileNote', 'كان ' + SPDF.fmtSize(before) + ' → بقى ' + SPDF.fmtSize(after) + ' — نزّل النسخة المضغوطة.', 'warn');
          }
        } catch (e) {
          note('fileNote', e.message || 'مش قادر أضغط الملف.', 'err');
        }
      },
      onImages: async () => {
        try {
          note('fileNote', 'بحوّل الصفحات لصور…', 'warn');
          const pdf = doc.pdfjsDoc || await window.pdfjsLib.getDocument({ data: doc.bytes.slice(0) }).promise;
          const out = [];
          for (let i = 1; i <= pdf.numPages; i++) {
            const p = await pdf.getPage(i);
            const base = p.getViewport({ scale: 1 });
            const vp = p.getViewport({ scale: 1500 / base.width });
            const cv = document.createElement('canvas');
            cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
            const c = cv.getContext('2d');
            cv.style.direction = 'ltr';
            c.direction = 'ltr';
            c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
            await p.render({ canvasContext: c, viewport: vp }).promise;
            const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));
            out.push(new File([blob], (doc.name || 'page').replace(/\.pdf$/i, '') + '-' + i + '.jpg', { type: 'image/jpeg' }));
          }
          state.files = state.files.concat(out);
          renderThumbs(); renderChips();
          document.querySelector('.viewer-ov')?.remove();
          setMode('images');
          note('imgNote', 'اتحوّلت ' + out.length + ' صفحة لصور واتضافت هنا — تقدر تحمّلها أو تعمل منها PDF تاني.', 'warn');
        } catch (e) {
          note('fileNote', e.message || 'مش قادر أحوّل الصفحات لصور.', 'err');
        }
      }
    };
    await SPDF.openViewer(doc, startPage, tools);
  }

  document.getElementById('viewBtn').addEventListener('click', async () => {
    if (!state.pdfs.length) { note('fileNote', 'اختار ملف PDF الأول.', 'err'); return; }
    try { await openViewerFor(state.pdfs[0], 1); }
    catch (e) { note('fileNote', e.message || 'مش قادر أفتح العارض.', 'err'); }
  });

  /* ---------- ضغط كذا ملف PDF مرة واحدة ---------- */
  (function wireBatchCompress() {
    const btn = document.getElementById('cmpAllBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (!state.pdfs.length) return;
      const list = document.getElementById('cmpList');
      list.hidden = false;
      list.innerHTML = '';
      btn.disabled = true;
      const oldText = btn.textContent;
      for (const d of state.pdfs) {
        btn.textContent = 'بضغط ' + d.name + '…';
        const row = document.createElement('div');
        row.className = 'cmp-item';
        const nm = document.createElement('div');
        nm.className = 'ci-name';
        nm.textContent = d.name;
        const res = document.createElement('div');
        res.className = 'ci-res';
        res.textContent = 'بضغط…';
        row.appendChild(nm);
        row.appendChild(res);
        list.appendChild(row);
        try {
          const single = await SPDF.mergePdfs([d]);
          const before = single.length;
          const r = await compressPdfBytes(single, state.compLevel, null);
          const after = r.bytes.length;
          if (after >= before) {
            res.className = 'ci-res bad';
            res.textContent = 'مش بيقبل ضغط أكتر — ' + SPDF.fmtSize(before);
          } else {
            const saved = Math.round((1 - after / before) * 100);
            res.textContent = 'كان ' + SPDF.fmtSize(before) + ' → بقى ' + SPDF.fmtSize(after) + ' — وفّرت ' + saved + '%';
            const dl = document.createElement('button');
            dl.type = 'button';
            dl.textContent = 'حمّل النسخة المضغوطة';
            dl.onclick = () => {
              const blob = new Blob([r.bytes], { type: 'application/pdf' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = (d.name || 'file').replace(/\.pdf$/i, '') + '-مضغوط.pdf';
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 8000);
            };
            row.appendChild(dl);
          }
        } catch (e) {
          res.className = 'ci-res bad';
          res.textContent = e.message || 'مش قادر أضغط الملف ده.';
        }
      }
      btn.disabled = false;
      btn.textContent = oldText;
    });
  })();

  /* ---------- التوقيع ---------- */
  (function wireSign() {
    const btn = document.getElementById('signBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (!state.lastPdf) return;
      const pages = state.lastPages || 1;
      try {
        await SPDF.openSigner(state.lastPdf, pages, (blob, pageNo) => {
          state.lastPdf = blob;
          state.lastName = state.lastName.replace(/\.pdf$/i, '') + '-موقّع.pdf';
          $('resultName').textContent = state.lastName;
          $('resultMeta').textContent = pages + ' صفحة · ' + SPDF.fmtSize(blob.size);
          const note = $('cnote');
          note.className = 'note show warn';
          note.textContent = 'اتحط التوقيع على صفحة ' + pageNo + '. الملف جاهز للتحميل.';
        });
      } catch (e) {
        const note = $('cnote');
        note.className = 'note show err';
        note.textContent = e.message || 'مش قادر أفتح التوقيع.';
      }
    });
  })();

  /* ---------- تصغير حجم الملف ---------- */
  const COMP_PRESET = {
    bal: { dpi: 130, q: 0.7 },
    max: { dpi: 96, q: 0.5 },
    hi: { dpi: 170, q: 0.82 }
  };

  async function compressPdfBytes(bytes, level, onProgress) {
    const cfg = COMP_PRESET[level] || COMP_PRESET.bal;
    if (!window.pdfjsLib) throw new Error('مكتبة قراءة PDF مش محمّلة. افتح التطبيق تاني.');
    try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js'; } catch (e) {}
    const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: cfg.dpi / 72 });
      const cv = document.createElement('canvas');
      cv.width = Math.round(vp.width);
      cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d');
      cv.style.direction = 'ltr';
      ctx.direction = 'ltr';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', cfg.q));
      const jpeg = new Uint8Array(await blob.arrayBuffer());
      out.push({ w: base.width, h: base.height, jpeg, iw: cv.width, ih: cv.height, dw: base.width, dh: base.height, dx: 0, dy: 0 });
      try { page.cleanup(); } catch (e) {}
      if (onProgress) onProgress(i / doc.numPages);
    }
    return { bytes: SPDF.buildPdf(out), pages: out.length };
  }

  (function wireCompress() {
    const seg = document.getElementById('segComp');
    if (seg) {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || !b.dataset.v) return;
        state.compLevel = b.dataset.v;
        Array.from(seg.querySelectorAll('button')).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === state.compLevel)));
      });
    }
    const btn = document.getElementById('compressBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
      if (btn.disabled || !state.origPdf) return;
      const res = document.getElementById('cmpRes');
      const note = document.getElementById('cnote');
      const prog = document.getElementById('cprogress');
      const bar = document.getElementById('cbar');
      const ptxt = document.getElementById('cprogressText');
      note.className = 'note warn'; note.textContent = '';
      res.className = 'cmp-res'; res.innerHTML = '';
      btn.disabled = true;
      const oldText = btn.textContent;
      btn.textContent = 'بضغط…';
      prog.classList.add('show');
      bar.style.width = '0%';
      ptxt.textContent = 'بضغط الملف…';
      try {
        const before = state.origPdf.size;
        const r = await compressPdfBytes(new Uint8Array(await state.origPdf.arrayBuffer()), state.compLevel, (p) => {
          bar.style.width = Math.round(p * 100) + '%';
          ptxt.textContent = 'بضغط الملف… ' + Math.round(p * 100) + '%';
        });
        prog.classList.remove('show');
        const after = r.bytes.length;
        if (after >= before) {
          note.className = 'note show warn';
          note.textContent = 'الملف ده مش بيقبل ضغط أكتر — ' + SPDF.fmtSize(before) + ' هو أصغر حجم ليه بالجودة دي. جرّب «أقصى ضغط».';
        } else {
          const saved = Math.round((1 - after / before) * 100);
          const blob = new Blob([r.bytes], { type: 'application/pdf' });
          state.lastPdf = blob;
          state.lastName = state.origName.replace(/\.pdf$/i, '') + '-مضغوط.pdf';
          $('resultName').textContent = state.lastName;
          $('resultMeta').textContent = r.pages + ' صفحة · ' + SPDF.fmtSize(after);
          res.className = 'cmp-res show';
          res.innerHTML = '';
          const line = document.createElement('div');
          line.innerHTML = 'كان <b>' + SPDF.fmtSize(before) + '</b> → بقى <b>' + SPDF.fmtSize(after) + '</b> — وفّرت <b>' + saved + '%</b>';
          const back = document.createElement('button');
          back.type = 'button';
          back.textContent = 'رجّع الملف الأصلي';
          back.onclick = () => {
            state.lastPdf = state.origPdf;
            state.lastName = state.origName;
            $('resultName').textContent = state.origName;
            $('resultMeta').textContent = SPDF.fmtSize(state.origPdf.size);
            res.className = 'cmp-res';
            res.innerHTML = '';
          };
          res.appendChild(line);
          res.appendChild(back);
        }
      } catch (err) {
        prog.classList.remove('show');
        note.className = 'note show err';
        note.textContent = err.message || 'مش قادر أضغط الملف ده.';
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    });
  })();

  /* ---------- قفل الملف بكلمة سر ---------- */
  (function wireLock() {
    const btn = document.getElementById('lockBtn');
    if (!btn) return;
    const noteEl = document.getElementById('lockNote');
    const p1 = document.getElementById('lockPass');
    const p2 = document.getElementById('lockPass2');
    const say = (msg, kind) => {
      noteEl.className = 'note show ' + (kind || 'warn');
      noteEl.textContent = msg;
    };
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      if (!state.lastPdf) { say('حوّل ملف الأول، وبعدين اقفله.', 'err'); return; }
      const pw = (p1.value || '').trim();
      const pw2 = (p2.value || '').trim();
      if (pw.length < 4) { say('كلمة السر لازم ٤ حروف على الأقل.', 'err'); return; }
      if (pw !== pw2) { say('كلمتين السر مش زي بعض.', 'err'); return; }
      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = 'بقفل…';
      try {
        const bytes = new Uint8Array(await state.lastPdf.arrayBuffer());
        const out = await SPDF.lockPdf(bytes, pw, pw);
        const blob = new Blob([out], { type: 'application/pdf' });
        state.lastPdf = blob;
        state.origPdf = blob;
        state.origName = state.lastName.replace(/\.pdf$/i, '') + '-مقفول.pdf';
        state.lastName = state.origName;
        $('resultName').textContent = state.lastName;
        $('resultMeta').textContent =
          (state.lastPages ? state.lastPages + ' صفحة · ' : '') + SPDF.fmtSize(blob.size) + ' · محمي بكلمة سر';
        p1.value = '';
        p2.value = '';
        say('الملف بقى مقفول بكلمة السر. حمّله من «حمّل الملف» — هيتفتح بالكلمة دي بس، ومفيش استرجاع لو نسيتها.', 'ok');
        if (navigator.vibrate) { try { navigator.vibrate(25); } catch (e) {} }
      } catch (e) {
        say(e.message || 'مش قادر أقفل الملف ده.', 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = old;
      }
    });
  })();

  /* ---------- تقسيم الملف ---------- */
  (function wireSplit() {
    const btn = document.getElementById('splitBtn');
    if (!btn) return;
    let mode = 'every';
    const seg = document.getElementById('segSplit');
    const nEl = document.getElementById('splitN');
    const lbl = document.getElementById('splitNLbl');
    const res = document.getElementById('splitRes');
    const noteEl = document.getElementById('splitNote');
    const prog = document.getElementById('sprogress');
    const bar = document.getElementById('sbar');
    const ptxt = document.getElementById('sprogressText');
    const say = (msg, kind) => { noteEl.className = 'note show ' + (kind || 'warn'); noteEl.textContent = msg; };

    if (seg) {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || !b.dataset.v) return;
        mode = b.dataset.v;
        Array.from(seg.querySelectorAll('button')).forEach((x) =>
          x.setAttribute('aria-pressed', String(x.dataset.v === mode)));
        if (lbl) lbl.textContent = mode === 'parts' ? 'عدد الأجزاء' : 'عدد الصفحات في كل جزء';
        nEl.value = mode === 'parts' ? '2' : '10';
      });
    }

    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      if (!state.lastPdf) { say('حوّل ملف الأول، وبعدين قسّمه.', 'err'); return; }
      const n = parseInt(nEl.value, 10);
      if (!n || n < 1) { say('اكتب رقم أكبر من صفر.', 'err'); return; }
      btn.disabled = true;
      const old = btn.textContent;
      btn.textContent = 'بقسّم…';
      noteEl.className = 'note warn';
      noteEl.textContent = '';
      res.className = 'cmp-res';
      res.innerHTML = '';
      prog.classList.add('show');
      bar.style.width = '0%';
      ptxt.textContent = 'بقسّم الملف…';
      try {
        const bytes = new Uint8Array(await state.lastPdf.arrayBuffer());
        const r = await SPDF.splitPdf(bytes, mode, n, (p) => {
          bar.style.width = Math.round(p * 100) + '%';
          ptxt.textContent = 'بقسّم الملف… ' + Math.round(p * 100) + '%';
        });
        prog.classList.remove('show');
        const baseName = (state.lastName || 'melfy').replace(/\.pdf$/i, '');
        const parts = r.parts.map((p) => ({
          name: 'melfy-part-' + p.index + '.pdf',
          bytes: p.bytes,
          index: p.index,
          from: p.from,
          to: p.to,
          pages: p.pages
        }));
        const zip = SPDF.zipFiles(parts.map((p) => ({ name: p.name, bytes: p.bytes })));
        const zipBlob = new Blob([zip], { type: 'application/zip' });
        const zipName = baseName + '-مقسّم.zip';

        res.className = 'cmp-res show';
        res.innerHTML = '';
        const line = document.createElement('div');
        line.innerHTML =
          'الملف <b>' + r.total + '</b> صفحة → بقى <b>' + parts.length + '</b> ' +
          (parts.length === 1 ? 'جزء' : 'أجزاء') + ' · حجم الأجزاء كلها <b>' + SPDF.fmtSize(zipBlob.size) + '</b>';
        res.appendChild(line);

        const zipBtn = document.createElement('button');
        zipBtn.type = 'button';
        zipBtn.className = 'dl-btn';
        zipBtn.textContent = 'حمّل كل الأجزاء (ZIP)';
        zipBtn.onclick = () => SPDF.downloadBlob(zipBlob, zipName);
        res.appendChild(zipBtn);

        const list = document.createElement('div');
        list.className = 'cmp-list';
        parts.forEach((p) => {
          const row = document.createElement('div');
          row.className = 'cmp-item';
          const nm = document.createElement('div');
          nm.className = 'ci-name';
          nm.textContent = 'جزء ' + p.index + ' — صفحة ' + p.from + ' لـ ' + p.to;
          const sz = document.createElement('div');
          sz.className = 'ci-res';
          sz.textContent = p.pages + ' صفحة · ' + SPDF.fmtSize(p.bytes.length);
          const dl = document.createElement('button');
          dl.type = 'button';
          dl.textContent = 'حمّل الجزء';
          dl.onclick = () => SPDF.downloadBlob(new Blob([p.bytes], { type: 'application/pdf' }), p.name);
          row.appendChild(nm);
          row.appendChild(sz);
          row.appendChild(dl);
          list.appendChild(row);
        });
        res.appendChild(list);
        if (parts.length === 1) say('الملف كله جزء واحد بالرقم ده — جرّب رقم أصغر.', 'warn');
        if (navigator.vibrate) { try { navigator.vibrate(25); } catch (e) {} }
      } catch (e) {
        prog.classList.remove('show');
        say(e.message || 'مش قادر أقسّم الملف ده.', 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = old;
      }
    });
  })();

  /* ---------- إرسال على واتساب ---------- */
  (function wireWhatsApp() {
    const btn = document.getElementById('waBtn');
    if (!btn) return;
    const noteEl = document.getElementById('waNote');
    btn.addEventListener('click', async () => {
      if (btn.disabled || !state.lastPdf) return;
      btn.disabled = true;
      noteEl.className = 'note wa-note';
      noteEl.textContent = '';
      try {
        const r = await SPDF.sendToWhatsApp(state.lastPdf, state.lastName, 'ملف من «ملفي»: ' + state.lastName);
        if (r.method === 'fallback') {
          noteEl.className = 'note wa-note show warn';
          noteEl.textContent =
            'المتصفح ده مش بيبعت الملفات لوحده، فالملف اتحمّل على تليفونك وفتحنا واتساب — ارفق الملف من «الملفات» في الشات.';
        }
      } catch (e) {
        noteEl.className = 'note wa-note show err';
        noteEl.textContent = e.message || 'مش قادر أفتح واتساب.';
      } finally {
        btn.disabled = false;
      }
    });
  })();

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

  /* ---------- تنزيل ملف من blob ---------- */
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  /* ---------- PDF → Word / صور ---------- */
  (function wirePdfOut() {
    const wordBtn = $('pdfWordBtn');
    const imgBtn = $('pdfImgBtn');
    if (!wordBtn || !imgBtn) return;

    async function runOut(kind) {
      if (!state.pdfs.length) { note('fileNote', 'اختار ملف PDF الأول.', 'err'); return; }
      const btn = kind === 'word' ? wordBtn : imgBtn;
      const old = btn.textContent;
      btn.disabled = true;
      note('fileNote', kind === 'word' ? 'بحوّل الملف لـWord…' : 'بحوّل الصفحات لصور…', 'warn');
      try {
        const merged = await SPDF.mergePdfs(state.pdfs);
        const base = (state.pdfs[0].name || 'ملف').replace(/\.pdf$/i, '');
        const mdoc = { name: base, bytes: merged, pdfjsDoc: null };
        if (kind === 'word') {
          const r = await SPDF.pdfToDocx(mdoc, null, (p) => {
            btn.textContent = 'صفحة ' + p.page + ' من ' + p.total + '…';
          });
          saveBlob(r.blob, base + '.docx');
          if (r.emptyPages.length) {
            note('fileNote', 'اتعمل ملف Word. فيه ' + r.emptyPages.length + ' صفحة صورة من غير نص — استخدم «اقرا النص» الأول لو عايز تحوّلهم.', 'warn');
          } else {
            note('fileNote', 'ملف Word جاهز — نزّل من شريط التنزيلات.', 'ok');
          }
        } else {
          const blob = await SPDF.pdfToImagesZip(mdoc, null, (p) => {
            btn.textContent = 'صفحة ' + p.page + ' من ' + p.total + '…';
          });
          saveBlob(blob, base + '-صور.zip');
          note('fileNote', 'الصور جاهزة في ملف ZIP واحد — نزّل من شريط التنزيلات.', 'ok');
        }
      } catch (e) {
        note('fileNote', e.message || 'مش قادر أحوّل الملف ده.', 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = old;
      }
    }

    wordBtn.addEventListener('click', () => runOut('word'));
    imgBtn.addEventListener('click', () => runOut('images'));
  })();

  /* ---------- اقرا النص (OCR) ---------- */
  (function wireOcr() {
    const drop = $('ocrDrop');
    const input = $('ocrInput');
    if (!drop || !input) return;
    let ocrFiles = [];
    let lang = 'ar';
    let lastText = '';

    const seg = $('segOcrLang');
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !b.dataset.v) return;
      lang = b.dataset.v;
      Array.from(seg.querySelectorAll('button')).forEach((x) => {
        x.setAttribute('aria-pressed', String(x.dataset.v === lang));
      });
    });

    drop.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      ocrFiles = ocrFiles.concat(Array.from(input.files || []));
      input.value = '';
      renderOcrChips();
    });

    function renderOcrChips() {
      const box = $('ocrChips');
      box.innerHTML = '';
      ocrFiles.forEach((f, i) => {
        const c = document.createElement('span');
        c.className = 'chip';
        const t = document.createElement('span');
        t.textContent = f.name;
        const x = document.createElement('button');
        x.type = 'button';
        x.textContent = '✕';
        x.setAttribute('aria-label', 'شيل الملف');
        x.onclick = () => { ocrFiles.splice(i, 1); renderOcrChips(); };
        c.appendChild(t);
        c.appendChild(x);
        box.appendChild(c);
      });
      $('ocrBtn').textContent = ocrFiles.length > 1 ? 'اقرا النص من ' + ocrFiles.length + ' ملف' : 'اقرا النص';
    }

    function parsePages(txt, total) {
      const t = String(txt || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      if (!t.trim()) return Array.from({ length: total }, (_, i) => i + 1);
      const out = new Set();
      for (const part of t.split(/[,،]/)) {
        const p = part.trim();
        const m = p.match(/^(\d+)\s*[-–]\s*(\d+)$/);
        if (m) {
          const a = Math.max(1, +m[1]), b = Math.min(total, +m[2]);
          for (let i = a; i <= b; i++) out.add(i);
        } else if (/^\d+$/.test(p)) {
          const n = +p;
          if (n >= 1 && n <= total) out.add(n);
        }
      }
      return Array.from(out).sort((a, b) => a - b);
    }

    const bar = $('ocrBar'), prog = $('ocrProg'), progText = $('ocrText');

    async function run() {
      if (!ocrFiles.length) { note('ocrNote', 'اختار صورة أو ملف PDF الأول.', 'err'); return; }
      const btn = $('ocrBtn');
      btn.disabled = true;
      prog.classList.add('show');
      bar.style.width = '2%';
      $('ocrOut').hidden = true;
      note('ocrNote', 'أول مرة بس بينزّل محرك القراءة (حوالي ٢ ميجا) وبعد كده بيتحفظ على جهازك — الملف نفسه مش بيترفع لأي حاجة.', 'warn');
      const out = [];
      let exactPages = 0, ocrPages = 0;
      try {
        for (let fi = 0; fi < ocrFiles.length; fi++) {
          const f = ocrFiles[fi];
          const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
          const share = (inner) => (fi + inner) / ocrFiles.length;
          if (isPdf) {
            const doc = await SPDF.loadPdf(f);
            const pages = parsePages($('ocrPages').value, doc.count);
            if (!pages.length) throw new Error('أرقام الصفحات مش مظبوطة — اكتب مثلًا ١-٣ أو سيبها فاضية.');
            const pdf = doc.pdfjsDoc || await window.pdfjsLib.getDocument({ data: doc.bytes.slice(0) }).promise;
            const res = await SPDF.ocrPdf(pdf, pages, lang, (p) => {
              bar.style.width = Math.max(3, Math.round(share((p.page - 1 + (p.progress || 0)) / p.total) * 100)) + '%';
              progText.textContent = 'بقرا صفحة ' + p.pageNo + ' — صفحة ' + p.page + ' من ' + p.total;
            });
            for (const r of res) {
              if (r.exact) exactPages++; else ocrPages++;
              out.push('— صفحة ' + r.page + (r.exact ? ' (نص الملف)' : '') + ' —\n' + r.text);
            }
          } else {
            progText.textContent = 'بقرا ' + f.name + '…';
            const r = await SPDF.ocrImage(f, lang, (p) => {
              bar.style.width = Math.max(3, Math.round(share(p.progress || 0) * 100)) + '%';
            });
            ocrPages++;
            out.push('— ' + f.name + ' —\n' + r.text);
          }
          bar.style.width = Math.round(share(1) * 100) + '%';
        }
        lastText = out.join('\n\n').trim();
        $('ocrResult').value = lastText;
        $('ocrOut').hidden = false;
        const letters = lastText.replace(/\s/g, '').length;
        if (!letters) {
          note('ocrNote', 'مفيش نص اتقرا من الملف ده — جرّب صورة أوضح أو غيّر لغة النص.', 'err');
        } else {
          const parts = [];
          if (exactPages) parts.push(exactPages + ' صفحة اتقرت من نص الملف نفسه (أدق حاجة)');
          if (ocrPages) parts.push(ocrPages + ' صفحة بالـOCR');
          note('ocrNote', 'خلصنا: ' + parts.join(' و ') + '. النص جاهز تحت — تقدر تعدّله أو تنسخه أو تنزّله Word.', 'ok');
        }
      } catch (e) {
        note('ocrNote', e.message || 'مش قادر أقرا النص من الملف ده.', 'err');
      } finally {
        prog.classList.remove('show');
        btn.disabled = false;
      }
    }

    $('ocrBtn').addEventListener('click', run);

    $('ocrFind').addEventListener('input', () => {
      const ta = $('ocrResult');
      const q = $('ocrFind').value.trim();
      const cnt = $('ocrCount');
      if (!q) { cnt.textContent = ''; return; }
      const hay = ta.value.toLowerCase();
      const needle = q.toLowerCase();
      let i = 0, count = 0, first = -1;
      while ((i = hay.indexOf(needle, i)) !== -1) {
        if (first < 0) first = i;
        count++;
        i += needle.length;
      }
      cnt.textContent = count ? count + ' نتيجة' : 'مفيش';
      if (first >= 0) {
        const before = ta.value.slice(0, first).split('\n').length;
        const totalLines = ta.value.split('\n').length || 1;
        ta.focus();
        ta.setSelectionRange(first, first + q.length);
        ta.scrollTop = Math.max(0, ((before - 2) / totalLines) * ta.scrollHeight);
      }
    });

    $('ocrCopy').addEventListener('click', async () => {
      const text = $('ocrResult').value;
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        note('ocrNote', 'اتنسخ النص.', 'ok');
      } catch (e) {
        const ta = $('ocrResult');
        ta.focus();
        ta.select();
        try { document.execCommand('copy'); note('ocrNote', 'اتنسخ النص.', 'ok'); } catch (err) {}
      }
    });

    $('ocrTxt').addEventListener('click', () => {
      const text = $('ocrResult').value;
      if (!text) return;
      saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'نص-مقروء.txt');
    });

    $('ocrDocx').addEventListener('click', async () => {
      const text = $('ocrResult').value;
      if (!text) return;
      try {
        const blob = SPDF.textToDocx(text, { title: 'نص مقروء من ملف' });
        saveBlob(blob, 'نص-مقروء.docx');
        note('ocrNote', 'ملف Word جاهز — نزّل من شريط التنزيلات.', 'ok');
      } catch (e) {
        note('ocrNote', e.message || 'مش قادر أعمل ملف Word.', 'err');
      }
    });

    renderOcrChips();
  })();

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
  /* ================= دوّر في ملفاتك + معاينة سريعة (بدون تحميل) ================= */
  (function wireFileSearch() {
    const input = document.getElementById('fileSearch');
    const box = document.getElementById('fileSearchList');
    if (!input || !box) return;
    const norm = (s) => (s || '').toString()
      .replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ').trim().toLowerCase();

    function entries() {
      const out = [];
      state.pdfs.forEach((d) => out.push({ kind: 'pdf', name: d.name, ref: d, meta: d.count + ' صفحة' }));
      state.files.forEach((f) => out.push({ kind: 'img', name: f.name, ref: f, meta: 'صورة' }));
      if (state.docName && state.docBlocks) out.push({ kind: 'doc', name: state.docName, ref: null, meta: 'ملف نصي' });
      return out;
    }
    function icon(kind) { return kind === 'pdf' ? '📄' : kind === 'img' ? '🖼️' : '📝'; }

    function preview(it) {
      if (it.kind === 'pdf') { openViewerFor(it.ref, 1).catch(() => note('fileNote', 'مش قادر أفتح المعاينة.', 'err')); return; }
      if (it.kind === 'img') {
        const url = URL.createObjectURL(it.ref);
        const ov = document.createElement('div');
        ov.className = 'qs-ov';
        ov.innerHTML = '<div class="qs-box"><div class="qs-head"><b>' + it.name.replace(/</g, '&lt;') + '</b>' +
          '<button class="qs-x" aria-label="إغلاق">✕</button></div><img class="qs-img" alt=""></div>';
        ov.querySelector('img').src = url;
        const close = () => { URL.revokeObjectURL(url); ov.remove(); };
        ov.querySelector('.qs-x').addEventListener('click', close);
        ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
        document.body.appendChild(ov);
        return;
      }
      const txt = (state.docBlocks || []).slice(0, 12).map((b) => (b.text || '')).join('\n').slice(0, 600);
      const ov = document.createElement('div');
      ov.className = 'qs-ov';
      ov.innerHTML = '<div class="qs-box"><div class="qs-head"><b>' + (state.docName || '').replace(/</g, '&lt;') + '</b>' +
        '<button class="qs-x" aria-label="إغلاق">✕</button></div><pre class="qs-pre"></pre></div>';
      ov.querySelector('.qs-pre').textContent = txt || 'مفيش نص للمعاينة.';
      ov.querySelector('.qs-x').addEventListener('click', () => ov.remove());
      ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
      document.body.appendChild(ov);
    }

    function render() {
      const q = norm(input.value);
      box.innerHTML = '';
      if (!q) { box.hidden = true; return; }
      const hits = entries().filter((e) => norm(e.name).indexOf(q) >= 0);
      box.hidden = false;
      if (!hits.length) {
        box.innerHTML = '<div class="qs-empty">مفيش ملف بالاسم ده. الملفات اللي فتحتها في الجلسة دي بس هي اللي بتظهر هنا.</div>';
        return;
      }
      hits.forEach((it) => {
        const row = document.createElement('button');
        row.className = 'qs-row';
        row.type = 'button';
        row.innerHTML = '<span class="qs-ico">' + icon(it.kind) + '</span>' +
          '<span class="qs-nm">' + it.name.replace(/</g, '&lt;') + '</span>' +
          '<span class="qs-mt">' + it.meta + '</span>' +
          '<span class="qs-go">معاينة</span>';
        row.addEventListener('click', () => preview(it));
        box.appendChild(row);
      });
    }

    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    const refresh = () => { if (input.value) render(); };
    ['fileInput', 'imgInput'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', () => setTimeout(refresh, 400));
    });
  })();


  /* ================= رف الملفات + الدرج ================= */
  (function wireShelfDrawer() {
    const shelf = document.getElementById('shelfWrap');
    const drawer = document.getElementById('drawerWrap');
    const dCount = document.getElementById('drawerCount');
    if (!shelf || !drawer) return;
    const COLORS = ['#2f7d4f', '#3a6ea5', '#a2622f', '#6b4f9e', '#2f8f86', '#9e4f6b', '#5b7a2f', '#8a6b3f'];
    const esc = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

    function items() {
      const out = [];
      state.pdfs.forEach((d) => out.push({ name: d.name, kind: 'pdf', pages: d.count }));
      state.files.forEach((f) => out.push({ name: f.name, kind: 'img' }));
      if (state.docName) out.push({ name: state.docName, kind: 'doc' });
      return out;
    }

    function spineSvg(list, offset, total) {
      const W = 300, H = 84, BOARD = 66;
      let g = '';
      list.forEach((it, i) => {
        const h = 52 + ((i + offset) % 3) * 6;
        const w = 36;
        const x = 14 + i * 46;
        const y = BOARD - h;
        const fill = COLORS[(i + offset) % COLORS.length];
        const label = it.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 16);
        g += '<g class="spine' + (offset + i === total - 1 ? ' new' : '') + '">' +
          '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3" fill="' + fill + '"/>' +
          '<rect x="' + (x + 3) + '" y="' + (y + 5) + '" width="' + (w - 6) + '" height="2" rx="1" fill="#fff" opacity=".4"/>' +
          '<text x="' + (x + w / 2 + 4) + '" y="' + (y + h - 6) + '" transform="rotate(-90 ' + (x + w / 2 + 4) + ' ' + (y + h - 6) + ')"' +
          ' text-anchor="start" font-size="11" fill="#fffdf7">' + esc(label) + '</text>' +
          '</g>';
      });
      return '<svg class="shelf-svg" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' +
        '<rect class="shelf-back" x="4" y="10" width="' + (W - 8) + '" height="56" rx="6"/>' +
        '<rect class="shelf-board" x="0" y="' + BOARD + '" width="' + W + '" height="7" rx="3"/>' +
        g + '</svg>';
    }

    function render() {
      const list = items();
      const PER = 6;
      const rows = [];
      for (let i = 0; i < list.length; i += PER) rows.push(list.slice(i, i + PER));
      shelf.innerHTML = rows.length
        ? rows.map((r, i) => spineSvg(r, i * PER, list.length)).join('')
        : '<div class="shelf-empty">الرف فاضي — أول ملف تفتحه هيقف هنا.</div>';
      shelf.classList.toggle('has', list.length > 0);
      if (dCount) dCount.textContent = list.length ? list.length + ' ملف في الدرج' : 'الدرج فاضي';
      const shown = Math.min(4, list.length);
      drawer.querySelectorAll('.dw-f').forEach((el, i) => { el.style.opacity = i < shown ? 1 : 0.25; });
      drawer.classList.toggle('has', list.length > 0);
    }

    function openDrawer(force) {
      const open = typeof force === 'boolean' ? force : !drawer.classList.contains('open');
      drawer.classList.toggle('open', open);
      shelf.classList.toggle('dim', open);
      drawer.setAttribute('aria-expanded', open ? 'true' : 'false');
      drawer.setAttribute('aria-label', open ? 'الدرج مفتوح — اضغط تقفله' : 'درج الملفات — اضغط تفتحه');
      if (open) { drawer.classList.add('landed'); setTimeout(() => drawer.classList.remove('landed'), 900); }
    }
    drawer.addEventListener('click', () => openDrawer());
    drawer.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDrawer(); } });

    render();
    window.MF_shelfRefresh = render;
  })();

})();

/* ===== تنقل بالأسهم (ريموت التلفزيون / كيبورد) ===== */
(function(){
  if (window.__spatialNav) return; window.__spatialNav = true;
  var SEL = 'a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"]),input:not([disabled]),select,textarea,.rc[tabindex],.chip,.pgroup-btn,.card[tabindex]';
  function visible(el){
    var r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    var st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') return false;
    return true;
  }
  function nodes(){
    var all = Array.prototype.slice.call(document.querySelectorAll(SEL));
    return all.filter(function(el){
      if (!visible(el)) return false;
      var p = el.closest('[hidden]'); if (p) return false;
      return true;
    });
  }
  function center(el){ var r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, r:r}; }
  function go(dir){
    var cur = document.activeElement;
    var list = nodes(); if (!list.length) return false;
    if (!cur || cur === document.body || list.indexOf(cur) === -1){
      list[0].focus(); list[0].scrollIntoView({block:'center'}); return true;
    }
    var c = center(cur), best = null, bestScore = Infinity;
    for (var i=0;i<list.length;i++){
      var el = list[i]; if (el === cur) continue;
      var e = center(el), dx = e.x - c.x, dy = e.y - c.y;
      var primary, secondary;
      if (dir === 'left'){ if (dx > -6) continue; primary = -dx; secondary = Math.abs(dy); }
      else if (dir === 'right'){ if (dx < 6) continue; primary = dx; secondary = Math.abs(dy); }
      else if (dir === 'up'){ if (dy > -6) continue; primary = -dy; secondary = Math.abs(dx); }
      else { if (dy < 6) continue; primary = dy; secondary = Math.abs(dx); }
      var score = primary + secondary * 2.2;
      if (score < bestScore){ bestScore = score; best = el; }
    }
    if (!best) return false;
    best.focus({preventScroll:true});
    best.scrollIntoView({block:'nearest', inline:'nearest'});
    return true;
  }
  var lastMouse = 0;
  ['mousemove','mousedown','touchstart','wheel'].forEach(function(ev){
    window.addEventListener(ev, function(){ lastMouse = Date.now(); }, {passive:true, capture:true});
  });
  document.addEventListener('keydown', function(e){
    if (Date.now() - lastMouse < 2500) return;
    var onBody = !document.activeElement || document.activeElement === document.body;
    if (onBody && window.innerWidth < 1600) return;
    var k = e.key;
    if (k === 'ArrowLeft') var d='left'; else if (k === 'ArrowRight') d='right';
    else if (k === 'ArrowUp') d='up'; else if (k === 'ArrowDown') d='down'; else return;
    var a = document.activeElement;
    var tag = a && a.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'){
      if ((a.type === 'text' || a.type === 'number' || a.type === 'search' || tag === 'TEXTAREA') &&
          ((d==='left'||d==='right') && (a.selectionStart !== a.selectionEnd || (d==='left'?a.selectionStart>0:a.selectionStart<a.value.length)))) return;
    }
    if (go(d)) { e.preventDefault(); }
  }, true);
})();

/* ===== رجّع الفوكس لأول عنصر في الشاشة الجديدة (ريموت/كيبورد) ===== */
(function(){
  function activeView(){
    return document.querySelector('.view.on') || document.querySelector('.panel:not([hidden])') || document.querySelector('main');
  }
  function firstFocusable(root){
    return root.querySelector('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"]),input:not([disabled]),select,textarea,.rc,.chip');
  }
  function restore(){
    var v = activeView(); if (!v) return;
    var a = document.activeElement;
    var inside = a && a !== document.body && v.contains(a) && a.offsetParent !== null;
    if (inside) return;
    var el = firstFocusable(v);
    if (el) el.focus({preventScroll:true});
  }
  document.addEventListener('focusout', function(){
    setTimeout(function(){
      var v = activeView(); if (!v) return;
      var a = document.activeElement;
      if (a && a !== document.body && v.contains(a) && a.offsetParent !== null) return;
      var el = firstFocusable(v);
      if (el) el.focus({preventScroll:true});
    }, 80);
  }, true);
  var targets = document.querySelectorAll('.view, .panel');
  if (!targets.length) return;
  var mo = new MutationObserver(function(){ setTimeout(restore, 70); });
  targets.forEach(function(t){ mo.observe(t, {attributes:true, attributeFilter:['class','hidden']}); });
})();
