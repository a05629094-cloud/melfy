/* صور PDF — محرّك تنسيق النصوص والجداول إلى صفحات PDF */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});
  const S = 2.2; // دقة الرسم (تقريبًا 160dpi)

  const hasArabic = (t) => /[\u0600-\u06FF\u0750-\u077F]/.test(t || '');
  const dirOf = (t) => (hasArabic(t) ? 'rtl' : 'ltr');

  SPDF.parsePlainText = function (text) {
    const blocks = [];
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    let buf = [];
    const flush = () => {
      if (buf.length) { blocks.push({ type: 'p', text: buf.join(' ') }); buf = []; }
    };
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { flush(); continue; }
      let m;
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
        flush();
        blocks.push({ type: 'h' + m[1].length, text: m[2] });
      } else if ((m = line.match(/^[-•*]\s+(.*)$/))) {
        flush();
        blocks.push({ type: 'li', text: m[1] });
      } else if ((m = line.match(/^>\s+(.*)$/))) {
        flush();
        blocks.push({ type: 'quote', text: m[1] });
      } else {
        buf.push(line);
      }
    }
    flush();
    return blocks;
  };

  function mkCanvas(w, h) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * S);
    cv.height = Math.round(h * S);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.scale(S, S);
    ctx.textBaseline = 'alphabetic';
    return { cv, ctx };
  }

  function wrapText(ctx, text, maxW) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const out = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW) { cur = test; continue; }
      if (cur) out.push(cur);
      if (ctx.measureText(w).width <= maxW) { cur = w; continue; }
      // كلمة أطول من السطر: نقصّها حروف
      let piece = '';
      for (const ch of w) {
        if (ctx.measureText(piece + ch).width > maxW && piece) { out.push(piece); piece = ch; }
        else piece += ch;
      }
      cur = piece;
    }
    if (cur) out.push(cur);
    return out.length ? out : [''];
  }

  const STYLES = {
    h1: { size: 19, weight: 800, before: 6, after: 7, lh: 1.45 },
    h2: { size: 15.5, weight: 800, before: 5, after: 5, lh: 1.45 },
    h3: { size: 13, weight: 700, before: 4, after: 4, lh: 1.45 },
    p: { size: 11.5, weight: 400, before: 0, after: 5, lh: 1.75 },
    li: { size: 11.5, weight: 400, before: 0, after: 3, lh: 1.7 },
    quote: { size: 11.5, weight: 400, before: 2, after: 6, lh: 1.7 },
    pre: { size: 10, weight: 400, before: 2, after: 6, lh: 1.5 }
  };

  /* يحوّل البلوكات لصفحات JPEG */
  SPDF.blocksToPages = async function (blocks, opts, onProgress) {
    if (document.fonts && document.fonts.load) {
      try { await document.fonts.load('400 12pt Cairo'); await document.fonts.load('700 12pt Cairo'); await document.fonts.load('800 12pt Cairo'); } catch (e) {}
    }

    let pw, ph;
    if (opts.size === 'a5') { pw = 419.53; ph = 595.28; } else { pw = 595.28; ph = 841.89; }
    if (opts.orient === 'l') { const t = pw; pw = ph; ph = t; }
    const m = opts.margin === '0' ? 26 : opts.margin === '2' ? 56 : 40;
    const contentW = pw - m * 2;
    const topY = m, bottomY = ph - m - 14;

    const pages = [];
    let page = mkCanvas(pw, ph);
    let ctx = page.ctx;
    let y = topY;

    const newPage = () => {
      pages.push(page);
      page = mkCanvas(pw, ph);
      ctx = page.ctx;
      y = topY;
    };
    const need = (h) => { if (y + h > bottomY) newPage(); };

    const fontOf = (st) => `${st.weight} ${st.size}pt Cairo, system-ui, sans-serif`;

    const drawLines = (text, st, o = {}) => {
      ctx.font = fontOf(st);
      const indent = o.indent || 0;
      const avail = contentW - indent - (o.pad || 0);
      const dir = dirOf(text);
      ctx.direction = dir;
      ctx.textAlign = dir === 'rtl' ? 'right' : 'left';
      const x = dir === 'rtl' ? pw - m - indent : m + indent;
      const lines = [];
      for (const part of String(text).split('\n')) {
        lines.push(...wrapText(ctx, part, avail));
      }
      const lh = st.size * st.lh;
      y += st.before;
      for (let i = 0; i < lines.length; i++) {
        need(lh);
        ctx.font = fontOf(st);
        ctx.direction = dir;
        ctx.textAlign = dir === 'rtl' ? 'right' : 'left';
        ctx.fillStyle = o.color || '#14322B';
        ctx.fillText(lines[i], x, y + st.size);
        y += lh;
      }
      y += st.after;
    };

    const drawImage = async (src) => {
      let img;
      try {
        img = await new Promise((res, rej) => {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          im.onload = () => res(im);
          im.onerror = () => rej(new Error('img'));
          im.src = src;
        });
      } catch (e) { return false; }
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!iw || !ih) return false;
      const maxH = bottomY - topY;
      let dw = contentW, dh = (ih / iw) * dw;
      if (dh > maxH) { dh = maxH; dw = (iw / ih) * dh; }
      need(dh + 8);
      const dx = m + (contentW - dw) / 2;
      ctx.drawImage(img, dx, y + 4, dw, dh);
      y += dh + 12;
      return true;
    };

    const drawTable = (rows) => {
      const cols = Math.max(...rows.map((r) => r.length));
      const size = 10.5;
      ctx.font = `400 ${size}pt Cairo, system-ui, sans-serif`;
      const pad = 5;
      const colW = contentW / cols;
      const rowHeights = rows.map((r) => {
        let maxLines = 1;
        for (let c = 0; c < cols; c++) {
          const cell = r[c] || '';
          ctx.font = `400 ${size}pt Cairo, system-ui, sans-serif`;
          maxLines = Math.max(maxLines, wrapText(ctx, cell, colW - pad * 2).length);
        }
        return maxLines * size * 1.5 + pad * 2;
      });
      const totalH = rowHeights.reduce((a, b) => a + b, 0);
      if (totalH <= bottomY - topY) need(totalH + 8); // جدول صغير: يفضل يفضل مع بعضه
      let ry = y + 6;
      ctx.strokeStyle = '#D8CEBB';
      ctx.lineWidth = 0.6;
      for (let r = 0; r < rows.length; r++) {
        const rh = rowHeights[r];
        if (ry + rh > bottomY) { newPage(); ry = y + 6; }
        let cx = pw - m;
        for (let c = 0; c < cols; c++) {
          const cell = rows[r][c] || '';
          const cellX = cx - colW;
          ctx.strokeRect(cellX, ry, colW, rh);
          ctx.font = `400 ${size}pt Cairo, system-ui, sans-serif`;
          ctx.direction = dirOf(cell);
          ctx.textAlign = ctx.direction === 'rtl' ? 'right' : 'left';
          ctx.fillStyle = r === 0 ? '#1E4B3D' : '#14322B';
          if (r === 0) { ctx.font = `700 ${size}pt Cairo, system-ui, sans-serif`; }
          const lines = wrapText(ctx, cell, colW - pad * 2);
          lines.forEach((ln, i) => {
            const tx = ctx.textAlign === 'right' ? cellX + colW - pad : cellX + pad;
            ctx.fillText(ln, tx, ry + pad + size + i * size * 1.5);
          });
          cx = cellX;
        }
        ry += rh;
        y = ry;
      }
      y += 10;
    };

    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi];
      if (b.type === 'img') {
        await drawImage(b.src);
      } else if (b.type === 'table') {
        drawTable(b.rows || []);
      } else if (b.type === 'li') {
        const st = STYLES.li;
        ctx.font = fontOf(st);
        need(st.size * st.lh);
        const dir = dirOf(b.text);
        ctx.fillStyle = '#1E4B3D';
        ctx.direction = dir;
        ctx.textAlign = dir === 'rtl' ? 'right' : 'left';
        const bx = dir === 'rtl' ? pw - m - 3 : m + 3;
        ctx.fillText('•', bx, y + st.size + 1);
        drawLines(b.text, st, { indent: 16 });
      } else if (b.type === 'quote') {
        const st = STYLES.quote;
        drawLines(b.text, st, { indent: 14, color: '#4B6157' });
      } else if (b.type === 'pre') {
        drawLines(b.text, STYLES.pre, { indent: 8, color: '#243B33' });
      } else {
        const st = STYLES[b.type] || STYLES.p;
        drawLines(b.text, st);
      }
      if (onProgress) onProgress((bi + 1) / blocks.length);
    }
    pages.push(page);

    // أرقام الصفحات + الاسم (اختياري)
    const total = pages.length;
    const stampOn = opts.stamp && opts.stamp.enabled;
    if (stampOn) {
      pages.forEach((p, i) => {
        const c = p.ctx;
        c.save();
        c.fillStyle = '#5B6B63';
        c.font = '400 9pt Cairo, system-ui, sans-serif';
        c.direction = 'ltr';
        c.textAlign = 'left';
        c.fillText((i + 1) + ' / ' + total, m, ph - m / 2 + 4);
        const nm = opts.stamp.name || '';
        if (nm) {
          const rtl = /[\u0600-\u06FF]/.test(nm);
          c.direction = rtl ? 'rtl' : 'ltr';
          c.textAlign = rtl ? 'right' : 'left';
          c.fillText(nm, rtl ? pw - m : m + 70, ph - m / 2 + 4);
        }
        c.restore();
      });
    } else if (total > 1) {
      pages.forEach((p, i) => {
        const c = p.ctx;
        c.save();
        c.font = `400 9pt Cairo, system-ui, sans-serif`;
        c.fillStyle = '#8B9C93';
        c.textAlign = 'center';
        c.direction = 'ltr';
        c.fillText(`${i + 1} / ${total}`, pw / 2, ph - m / 2 + 4);
        c.restore();
      });
    }

    const out = [];
    for (let i = 0; i < pages.length; i++) {
      const jpeg = await SPDF.blobToJpeg(pages[i].cv, 0.9);
      out.push({ w: pw, h: ph, jpeg, iw: pages[i].cv.width, ih: pages[i].cv.height, dw: pw, dh: ph, dx: 0, dy: 0 });
    }
    return out;
  };
})();
