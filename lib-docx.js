/* صور PDF — قراءة ملفات Word (.docx) على الجهاز */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});

  async function unzip(buf) {
    const dv = new DataView(buf);
    let eocd = -1;
    const min = Math.max(0, buf.byteLength - 66000);
    for (let i = buf.byteLength - 22; i >= min; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('الملف مش سليم — مش قادر أقراه.');
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const files = {};
    for (let i = 0; i < count; i++) {
      if (off + 46 > buf.byteLength || dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true);
      const csize = dv.getUint32(off + 20, true);
      const nameLen = dv.getUint16(off + 28, true);
      const extraLen = dv.getUint16(off + 30, true);
      const commentLen = dv.getUint16(off + 32, true);
      const localOff = dv.getUint32(off + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, off + 46, nameLen));
      if (localOff + 30 <= buf.byteLength) {
        const lnameLen = dv.getUint16(localOff + 26, true);
        const lextraLen = dv.getUint16(localOff + 28, true);
        const dataStart = localOff + 30 + lnameLen + lextraLen;
        files[name] = { method, raw: new Uint8Array(buf, dataStart, Math.min(csize, buf.byteLength - dataStart)) };
      }
      off += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }

  async function readText(files, name) {
    const e = files[name];
    if (!e) return null;
    if (e.method === 0) return new TextDecoder().decode(e.raw);
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('المتصفح ده مش بيدعم فك ضغط ملفات Word. جرّب تحدّث Chrome.');
    }
    const stream = new Blob([e.raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const ab = await new Response(stream).arrayBuffer();
    return new TextDecoder().decode(ab);
  }

  SPDF.unzip = unzip;
  SPDF.zipReadText = readText;

  const kids = (el) => Array.from(el.childNodes);
  const els = (el, name) => Array.from(el.getElementsByTagName('*')).filter((n) => n.localName === name);
  const firstEl = (el, name) => els(el, name)[0] || null;
  const attrVal = (el) => el.getAttribute('w:val') || el.getAttribute('val') || '';

  function paraText(p) {
    let out = '';
    const walk = (node) => {
      for (const ch of kids(node)) {
        const ln = ch.localName;
        if (ln === 't') out += ch.textContent;
        else if (ln === 'tab') out += '\t';
        else if (ln === 'br' || ln === 'cr') out += '\n';
        else if (ch.nodeType === 1) walk(ch);
      }
    };
    walk(p);
    return out.replace(/\u00a0/g, ' ').trim();
  }

  function headingLevel(p) {
    const ps = firstEl(p, 'pStyle');
    if (ps) {
      const v = attrVal(ps);
      let m = v.match(/^Heading\s*([1-9])$/i) || v.match(/^عنوان\s*([1-9])$/);
      if (m) return Math.min(3, parseInt(m[1], 10));
      if (/^Title$/i.test(v)) return 1;
      if (/^Subtitle$/i.test(v)) return 2;
    }
    // لو مفيش ستايل: عنوان لو كل النص عريض وحجمه كبير
    const szEl = firstEl(p, 'sz');
    const bold = firstEl(p, 'b') !== null;
    if (bold && szEl) {
      const half = parseInt(attrVal(szEl) || '0', 10);
      if (half >= 32) return 2;
      if (half >= 28) return 3;
    }
    return 0;
  }

  function isList(p) {
    return firstEl(p, 'numPr') !== null;
  }

  function tableRows(tbl) {
    const rows = [];
    for (const tr of els(tbl, 'tr')) {
      const cells = [];
      for (const tc of Array.from(tr.children).filter((c) => c.localName === 'tc')) {
        const parts = els(tc, 'p').map(paraText).filter(Boolean);
        cells.push(parts.join(' '));
      }
      if (cells.length) rows.push(cells);
    }
    return rows;
  }

  /* يرجّع { blocks, hasImages, stats } */
  SPDF.parseDocx = async function (file) {
    const buf = await file.arrayBuffer();
    const files = await unzip(buf);
    const xml = await readText(files, 'word/document.xml');
    if (!xml) throw new Error('الملف ده مش ملف Word صالح (.docx).');

    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('مش قادر أقرا محتوى الملف.');
    const body = doc.getElementsByTagName('*');
    let bodyEl = null;
    for (const el of body) { if (el.localName === 'body') { bodyEl = el; break; } }
    if (!bodyEl) throw new Error('الملف مفيهوش نص.');

    const blocks = [];
    let imgs = 0;
    for (const ch of Array.from(bodyEl.children)) {
      if (ch.localName === 'p') {
        const text = paraText(ch);
        const lvl = headingLevel(ch);
        const list = isList(ch);
        if (!text) continue;
        if (lvl) blocks.push({ type: 'h' + lvl, text });
        else if (list) blocks.push({ type: 'li', text });
        else blocks.push({ type: 'p', text });
      } else if (ch.localName === 'tbl') {
        const rows = tableRows(ch);
        if (rows.length) blocks.push({ type: 'table', rows });
      }
    }
    imgs = Object.keys(files).filter((n) => n.startsWith('word/media/')).length;
    return { blocks, hasImages: imgs > 0, imageCount: imgs };
  };
})();
