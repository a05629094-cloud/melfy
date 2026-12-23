/* ملفي — عارض PDF جوه التطبيق: تنقّل، تكبير، تحريك، وأدوات */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});

  SPDF.openViewer = async function (doc, startPage, tools) {
    if (!window.pdfjsLib) throw new Error('مكتبة عرض PDF مش محمّلة.');
    try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js'; } catch (e) {}

    const pdf = doc.pdfjsDoc || await window.pdfjsLib.getDocument({ data: doc.bytes.slice(0) }).promise;
    const total = pdf.numPages;
    let page = Math.min(Math.max(1, startPage || 1), total);
    let zoom = 1, tx = 0, ty = 0;
    let rendering = false;

    const ov = document.createElement('div');
    ov.className = 'viewer-ov';
    ov.innerHTML = `
      <div class="viewer">
        <div class="v-head">
          <button type="button" class="v-close" aria-label="قفل">✕</button>
          <div class="v-name"></div>
          <div class="v-count"><span id="vPage">1</span> / ${total}</div>
        </div>
        <div class="v-stage" id="vStage"><div class="v-zoom" id="vZoom"><canvas id="vCanvas" dir="ltr" style="direction:ltr"></canvas></div></div>
        <div class="v-nav">
          <button type="button" class="v-btn" id="vPrev">→ السابق</button>
          <button type="button" class="v-btn" id="vZoomBtn">تكبير</button>
          <button type="button" class="v-btn" id="vNext">التالي ←</button>
        </div>
        <div class="v-tools" id="vTools"></div>
      </div>`;
    document.body.appendChild(ov);
    ov.querySelector('.v-name').textContent = doc.name || 'ملف PDF';

    const stage = ov.querySelector('#vStage');
    const wrap = ov.querySelector('#vZoom');
    const cv = ov.querySelector('#vCanvas');
    const ctx = cv.getContext('2d');
    /* مهم: كانفس الرسم لازم يكون LTR مهما كان اتجاه الصفحة، وإلا pdf.js
       بيرسم نص PDF العربي بترتيب معكوس وحروف مقطّعة (مشكلة العربي المقلوب) */
    cv.style.direction = 'ltr';
    ctx.direction = 'ltr';

    function applyTransform() {
      wrap.style.transform = `translate(${tx}px, ${ty}px) scale(${zoom})`;
    }

    function clampPan() {
      if (zoom <= 1) { tx = 0; ty = 0; return; }
      const r = stage.getBoundingClientRect();
      const maxX = (r.width * (zoom - 1)) / 2;
      const maxY = (r.height * (zoom - 1)) / 2;
      tx = Math.max(-maxX, Math.min(maxX, tx));
      ty = Math.max(-maxY, Math.min(maxY, ty));
    }

    async function render() {
      if (rendering) return;
      rendering = true;
      try {
        const p = await pdf.getPage(page);
        const base = p.getViewport({ scale: 1 });
        const stageW = Math.max(240, stage.clientWidth || 340);
        const stageH = Math.max(240, stage.clientHeight || 480);
        const dpr = Math.min(2.5, window.devicePixelRatio || 1);
        // لازم الصفحة تدخل في العرض والطول مع بعض (تابلت / موبايل بالعرض)
        const fit = Math.min(stageW / base.width, stageH / base.height);
        const vp = p.getViewport({ scale: fit * dpr });
        cv.width = Math.round(vp.width);
        cv.height = Math.round(vp.height);
        cv.style.width = Math.round(base.width * fit) + 'px';
        cv.style.height = Math.round(base.height * fit) + 'px';
        cv.style.direction = 'ltr';
        ctx.direction = 'ltr';
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, cv.width, cv.height);
        await p.render({ canvasContext: ctx, viewport: vp }).promise;
        ov.querySelector('#vPage').textContent = page;
        zoom = 1; tx = 0; ty = 0;
        applyTransform();
      } catch (e) {
        /* تجاهل */
      } finally {
        rendering = false;
      }
    }

    const go = (d) => {
      const n = page + d;
      if (n < 1 || n > total) return;
      page = n;
      render();
    };
    ov.querySelector('#vPrev').onclick = () => go(-1);
    ov.querySelector('#vNext').onclick = () => go(1);
    ov.querySelector('#vZoomBtn').onclick = () => {
      zoom = zoom > 1 ? 1 : 2.2;
      tx = 0; ty = 0;
      clampPan();
      applyTransform();
    };
    ov.querySelector('.v-close').onclick = () => ov.remove();

    /* إيماءات: سحب للتنقل، قرص للتكبير، دبل تاتش */
    const pts = new Map();
    let startX = 0, startY = 0, startDist = 0, startZoom = 1, moved = false, lastTap = 0;

    stage.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { startX = e.clientX; startY = e.clientY; moved = false; }
      if (pts.size === 2) {
        const [a, b] = Array.from(pts.values());
        startDist = Math.hypot(a.x - b.x, a.y - b.y);
        startZoom = zoom;
      }
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    });

    stage.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const [a, b] = Array.from(pts.values());
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (startDist > 0) {
          zoom = Math.max(1, Math.min(4, startZoom * (d / startDist)));
          clampPan();
          applyTransform();
        }
        moved = true;
        return;
      }
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (zoom > 1) {
        tx += e.movementX || 0;
        ty += e.movementY || 0;
        clampPan();
        applyTransform();
      }
    });

    const end = (e) => {
      pts.delete(e.pointerId);
      if (pts.size > 0) return;
      if (zoom > 1) { moved = false; return; }
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.abs(dx) < 6 && Math.abs(dy) < 6) {
        const now = Date.now();
        if (now - lastTap < 320) {
          zoom = zoom > 1 ? 1 : 2.2; tx = 0; ty = 0;
          clampPan(); applyTransform();
          lastTap = 0;
        } else {
          lastTap = now;
        }
        return;
      }
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
        if (dx > 0) go(-1); else go(1);
      }
      moved = false;
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); });

    /* الأدوات */
    const toolsBox = ov.querySelector('#vTools');
    const items = [
      { label: '✍️ توقيع', fn: tools && tools.onSign },
      { label: '⇅ ترتيب', fn: tools && tools.onReorder },
      { label: '⚡ ضغط', fn: tools && tools.onCompress },
      { label: '✂️ تقسيم', fn: tools && tools.onSplit },
      { label: '🖼️ صور', fn: tools && tools.onImages }
    ].filter((t) => typeof t.fn === 'function');
    items.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'v-chip';
      b.textContent = t.label;
      b.onclick = () => { t.fn(page); };
      toolsBox.appendChild(b);
    });

    await render();
    window.addEventListener('resize', () => { render(); });
    return { close: () => ov.remove(), page: () => page };
  };
})();
