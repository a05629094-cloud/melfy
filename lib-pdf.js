/* صور PDF — محرّك PDF (بدون أي مكتبة خارجية) */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});
  const PT_A4 = [595.28, 841.89];
  const PT_A5 = [419.53, 595.28];

  /* ---------- بناء ملف PDF من صفحات صور ---------- */
  // pages: [{ w, h, jpeg:Uint8Array, dw, dh, dx, dy }]
  SPDF.buildPdf = function (pages) {
    const enc = new TextEncoder();
    const chunks = [];
    let len = 0;
    const put = (x) => {
      const b = typeof x === 'string' ? enc.encode(x) : x;
      chunks.push(b);
      len += b.length;
    };
    const offsets = [0];

    put('%PDF-1.4\n');
    put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const n = pages.length;
    const objCount = 2 + n * 3;
    const kids = [];
    for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);

    const startObj = (num) => { offsets[num] = len; put(`${num} 0 obj\n`); };

    startObj(1);
    put('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    startObj(2);
    put(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>\nendobj\n`);

    for (let i = 0; i < n; i++) {
      const p = pages[i];
      const pageNum = 3 + i * 3;
      const contNum = pageNum + 1;
      const imgNum = pageNum + 2;
      const W = +p.w.toFixed(2), H = +p.h.toFixed(2);

      startObj(pageNum);
      put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] ` +
          `/Resources << /XObject << /Im0 ${imgNum} 0 R >> /ProcSet [/PDF /ImageC] >> ` +
          `/Contents ${contNum} 0 R >>\nendobj\n`);

      const cm = `q\n${p.dw.toFixed(2)} 0 0 ${p.dh.toFixed(2)} ${p.dx.toFixed(2)} ${p.dy.toFixed(2)} cm\n/Im0 Do\nQ\n`;
      startObj(contNum);
      put(`<< /Length ${cm.length} >>\nstream\n${cm}endstream\nendobj\n`);

      startObj(imgNum);
      put(`<< /Type /XObject /Subtype /Image /Width ${p.iw} /Height ${p.ih} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      put(p.jpeg);
      put('\nendstream\nendobj\n');
    }

    const xrefStart = len;
    let xref = `xref\n0 ${objCount + 1}\n0000000000 65535 f\r\n`;
    for (let i = 1; i <= objCount; i++) {
      xref += String(offsets[i]).padStart(10, '0') + ' 00000 n\r\n';
    }
    put(xref);
    put(`trailer\n<< /Size ${objCount + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    const out = new Uint8Array(len);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return out;
  };

  /* ---------- قراءة اتجاه الصورة من EXIF ---------- */
  SPDF.exifOrientation = function (buf) {
    try {
      const dv = new DataView(buf);
      if (dv.getUint16(0) !== 0xffd8) return 1;
      let off = 2;
      while (off < dv.byteLength - 4) {
        if (dv.getUint8(off) !== 0xff) break;
        const marker = dv.getUint8(off + 1);
        const size = dv.getUint16(off + 2);
        if (marker === 0xe1) {
          const start = off + 4;
          if (dv.getUint32(start) !== 0x45786966) return 1; // "Exif"
          const tiff = start + 6;
          const little = dv.getUint16(tiff) === 0x4949;
          const ifd = tiff + (little ? dv.getUint32(tiff + 4, true) : dv.getUint32(tiff + 4));
          const count = little ? dv.getUint16(ifd, true) : dv.getUint16(ifd);
          for (let i = 0; i < count; i++) {
            const e = ifd + 2 + i * 12;
            const tag = little ? dv.getUint16(e, true) : dv.getUint16(e);
            if (tag === 0x0112) return little ? dv.getUint16(e + 8, true) : dv.getUint16(e + 8);
          }
          return 1;
        }
        off += 2 + size;
      }
    } catch (e) { /* تجاهل */ }
    return 1;
  };

  /* ---------- تحميل صورة ---------- */
  SPDF.loadBitmap = async function (file) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { bmp, w: bmp.width, h: bmp.height };
    } catch (e) {
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => rej(new Error('الصورة مش مقروءة'));
          im.src = url;
        });
        return { bmp: img, w: img.naturalWidth, h: img.naturalHeight };
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    }
  };

  /* ---------- ترميز JPEG مع تصغير ---------- */
  SPDF.encodeJpeg = async function (bmp, srcW, srcH, maxDim, quality) {
    let w = srcW, h = srcH;
    if (maxDim && Math.max(w, h) > maxDim) {
      const s = maxDim / Math.max(w, h);
      w = Math.max(1, Math.round(w * s));
      h = Math.max(1, Math.round(h * s));
    }
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', quality));
    const ab = await blob.arrayBuffer();
    return { bytes: new Uint8Array(ab), w, h };
  };

  /* ---------- صفحة لصورة ---------- */
  SPDF.pageDims = function (opts, imgW, imgH) {
    let w, h;
    if (opts.size === 'a5') { w = PT_A5[0]; h = PT_A5[1]; }
    else if (opts.size === 'fit') {
      const long = PT_A4[1];
      const s = long / Math.max(imgW, imgH);
      w = Math.round(imgW * s * 100) / 100;
      h = Math.round(imgH * s * 100) / 100;
      return [w, h];
    } else { w = PT_A4[0]; h = PT_A4[1]; }
    if (opts.orient === 'l') { const t = w; w = h; h = t; }
    return [w, h];
  };

  SPDF.marginPt = function (m) { return m === '0' ? 0 : m === '2' ? 36 : 18; };

  /* ---------- طابع الاسم وأرقام الصفحات ---------- */
  SPDF.drawFooter = function (ctx, pw, ph, idx, total, name) {
    const y = ph - 12;
    ctx.save();
    ctx.fillStyle = '#5B6B63';
    ctx.font = '400 9pt Cairo, system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    const num = idx + ' / ' + total;
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillText(num, 40, y);
    if (name) {
      const rtl = /[\u0600-\u06FF]/.test(name);
      ctx.direction = rtl ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.fillText(name, rtl ? pw - 40 : 110, y);
    }
    ctx.restore();
  };

  /* ---------- صور → صفحات ---------- */
  SPDF.imagesToPages = async function (items, opts, onProgress) {
    const pages = [];
    const QUAL = {
      orig: { max: 0, q: 0.95 },
      high: { max: 2400, q: 0.88 },
      med: { max: 1600, q: 0.78 },
      low: { max: 1100, q: 0.62 }
    };
    const q = QUAL[opts.quality] || QUAL.high;
    const m = SPDF.marginPt(opts.margin);

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const file = it.file;
      const { bmp, w, h } = await SPDF.loadBitmap(file);
      const [pw, ph] = SPDF.pageDims(opts, w, h);

      let bytes = null, iw = w, ih = h;
      const isJpg = /jpe?g$/i.test(file.type) || /\.jpe?g$/i.test(file.name || '');
      if (opts.quality === 'orig' && isJpg && opts.size !== 'fit') {
        const buf = new Uint8Array(await file.arrayBuffer());
        if (SPDF.exifOrientation(buf) === 1) bytes = buf;
      }
      if (!bytes) {
        const enc = await SPDF.encodeJpeg(bmp, w, h, q.max, q.q);
        bytes = enc.bytes; iw = enc.w; ih = enc.h;
      }
      const stamping = opts.stamp && opts.stamp.enabled;
      if (!stamping && bmp.close) { try { bmp.close(); } catch (e) {} }

      // توزيع الصورة على الصفحة
      const availW = pw - m * 2, availH = ph - m * 2;
      let dw, dh, dx, dy;
      if (opts.fill === 'cover') {
        const s = Math.max(pw / iw, ph / ih);
        dw = iw * s; dh = ih * s;
        dx = (pw - dw) / 2; dy = (ph - dh) / 2;
      } else {
        const s = Math.min(availW / iw, availH / ih);
        dw = iw * s; dh = ih * s;
        dx = (pw - dw) / 2; dy = (ph - dh) / 2;
      }

      const stampOn = opts.stamp && opts.stamp.enabled;
      if (stampOn) {
        // نرسم الصورة والطابع على صفحة كاملة
        const S2 = 2;
        const cv = document.createElement('canvas');
        cv.width = Math.round(pw * S2);
        cv.height = Math.round(ph * S2);
        const c2 = cv.getContext('2d');
        c2.fillStyle = '#FFFFFF';
        c2.fillRect(0, 0, cv.width, cv.height);
        c2.scale(S2, S2);
        c2.imageSmoothingQuality = 'high';
        c2.drawImage(bmp, dx, dy, dw, dh);
        if (bmp.close) { try { bmp.close(); } catch (e) {} }
        SPDF.drawFooter(c2, pw, ph, i + 1, items.length, opts.stamp.name || '');
        const jb = await SPDF.blobToJpeg(cv, opts.quality === 'orig' ? 0.92 : (q.q || 0.85));
        pages.push({ w: pw, h: ph, jpeg: jb, iw: cv.width, ih: cv.height, dw: pw, dh: ph, dx: 0, dy: 0 });
      } else {
        pages.push({ w: pw, h: ph, jpeg: bytes, iw, ih, dw, dh, dx, dy });
      }
      if (onProgress) onProgress((i + 1) / items.length);
    }
    return pages;
  };

  /* ---------- أدوات مشتركة ---------- */
  SPDF.fmtSize = function (bytes) {
    if (bytes < 1024) return bytes + ' بايت';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' ك.ب';
    return (bytes / (1024 * 1024)).toFixed(2) + ' م.ب';
  };

  SPDF.blobToJpeg = async function (canvas, quality) {
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
    return new Uint8Array(await blob.arrayBuffer());
  };
})();
