/* ملفي — تحويل PDF لصور (ZIP) ولـWord (.docx) على الجهاز */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});

  const esc = (s) => String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/\t/g, ' ');

  const hasAr = (s) => /[\u0600-\u06FF]/.test(s || '');

  function para(text, opts) {
    opts = opts || {};
    const ar = hasAr(text);
    const pPr = '<w:pPr>' + (ar ? '<w:bidi/>' : '') +
      '<w:jc w:val="' + (ar ? 'right' : 'left') + '"/>' +
      (opts.big ? '<w:spacing w:before="180" w:after="90"/>' : '<w:spacing w:after="100"/>') +
      '</w:pPr>';
    const rPr = '<w:rPr>' + (ar ? '<w:rtl/>' : '') + (opts.big ? '<w:b/><w:sz w:val="30"/>' : '<w:sz w:val="24"/>') +
      '<w:szCs w:val="' + (opts.big ? 30 : 24) + '"/></w:rPr>';
    return '<w:p>' + pPr + '<w:r>' + rPr + '<w:t xml:space="preserve">' + esc(text) + '</w:t></w:r></w:p>';
  }

  const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

  const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '</Types>';

  const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const DOC_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';

  const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:bidi="ar-EG"/>' +
    '</w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="340" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '</w:styles>';

  /* يبني ملف .docx من مصفوفة فقرات: [{ text, big }] أو نص خام */
  SPDF.buildDocx = function (blocks) {
    if (!window.fflate) throw new Error('مكتبة الضغط مش محمّلة — افتح التطبيق تاني.');
    const body = blocks.map((b) => para(b.text, { big: !!b.big })).join('');
    const doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>' +
      '</w:sectPr></w:body></w:document>';

    const enc = (s) => new TextEncoder().encode(s);
    const zip = window.fflate.zipSync({
      '[Content_Types].xml': enc(CONTENT_TYPES),
      '_rels/.rels': enc(ROOT_RELS),
      'word/document.xml': enc(doc),
      'word/styles.xml': enc(STYLES),
      'word/_rels/document.xml.rels': enc(DOC_RELS)
    }, { level: 6 });
    return new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  };

  /* نص عادي → Word */
  SPDF.textToDocx = function (text, opts) {
    opts = opts || {};
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    if (opts.title) blocks.push({ text: opts.title, big: true });
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      blocks.push({ text: line, big: false });
    }
    if (!blocks.length) throw new Error('مفيش نص أحطه في ملف Word.');
    return SPDF.buildDocx(blocks);
  };

  /* صفحات PDF → صور داخل ZIP واحد */
  SPDF.pdfToImagesZip = async function (doc, pages, onProgress) {
    if (!window.fflate) throw new Error('مكتبة الضغط مش محمّلة — افتح التطبيق تاني.');
    const pdf = doc.pdfjsDoc || await window.pdfjsLib.getDocument({ data: doc.bytes.slice(0) }).promise;
    const list = pages && pages.length ? pages : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
    const files = {};
    const base = (doc.name || 'ملف').replace(/\.pdf$/i, '');
    for (let i = 0; i < list.length; i++) {
      const pageNo = list[i];
      if (onProgress) onProgress({ page: i + 1, total: list.length, pageNo: pageNo });
      const page = await pdf.getPage(pageNo);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = Math.max(1, Math.min(3, 1700 / vp1.width));
      const vp = page.getViewport({ scale: scale });
      const cv = document.createElement('canvas');
      cv.width = Math.round(vp.width);
      cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));
      const buf = new Uint8Array(await blob.arrayBuffer());
      const nn = String(pageNo).padStart(2, '0');
      files[base + '-' + nn + '.jpg'] = buf;
    }
    const zip = window.fflate.zipSync(files, { level: 0 });
    return new Blob([zip], { type: 'application/zip' });
  };

  /* صفحات PDF → Word: بيستخدم نص الملف نفسه لو موجود (أدق وأسرع) */
  SPDF.pdfToDocx = async function (doc, pages, onProgress) {
    if (!window.pdfjsLib) throw new Error('مكتبة قراءة PDF مش محمّلة.');
    try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js'; } catch (e) {}
    const pdf = doc.pdfjsDoc || await window.pdfjsLib.getDocument({ data: doc.bytes.slice(0) }).promise;
    const list = pages && pages.length ? pages : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
    const parts = [];
    const emptyPages = [];
    let pageCount = 0;
    for (let i = 0; i < list.length; i++) {
      const pageNo = list[i];
      if (onProgress) onProgress({ page: i + 1, total: list.length, pageNo: pageNo });
      const page = await pdf.getPage(pageNo);
      const layer = await SPDF.pdfPageTextLayer(page);
      const lines = [];
      if (!layer || layer.letters < 20) {
        emptyPages.push(pageNo);
        lines.push('— صفحة ' + pageNo + ': صورة من غير نص. حوّلها لنص من «اقرا النص من صورة أو PDF» —');
      } else {
        layer.text.split('\n').forEach((l) => { const t = l.trim(); if (t) lines.push(t); });
      }
      parts.push({ lines: lines });
      pageCount++;
    }
    const bodyXml = parts.map((p, i) => {
      const inner = p.lines.map((t) => para(t, { big: false })).join('');
      return inner + (i < parts.length - 1 ? PAGE_BREAK : '');
    }).join('');
    const docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:body>' + bodyXml +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>' +
      '</w:sectPr></w:body></w:document>';
    const enc = (s) => new TextEncoder().encode(s);
    const zip = window.fflate.zipSync({
      '[Content_Types].xml': enc(CONTENT_TYPES),
      '_rels/.rels': enc(ROOT_RELS),
      'word/document.xml': enc(docXml),
      'word/styles.xml': enc(STYLES),
      'word/_rels/document.xml.rels': enc(DOC_RELS)
    }, { level: 6 });
    void pageCount;
    return { blob: new Blob([zip], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), emptyPages: emptyPages };
  };
})();
