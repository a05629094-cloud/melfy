/* ملفي — فتح ودمج ملفات PDF وحذف صفحات (pdf-lib + pdf.js) */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});
  let workerSet = false;

  function initWorker() {
    if (workerSet) return;
    try {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js';
    } catch (e) {}
    workerSet = true;
  }

  SPDF.pdfAvailable = () => !!(window.PDFLib && window.pdfjsLib);

  /* يفتح ملف PDF: عدد الصفحات + مستند للمعاينة */
  SPDF.loadPdf = async function (file) {
    if (!SPDF.pdfAvailable()) throw new Error('مكتبة PDF مش محمّلة. افتح التطبيق تاني.');
    initWorker();
    const bytes = new Uint8Array(await file.arrayBuffer());

    let count = 0;
    try {
      const libDoc = await window.PDFLib.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
      count = libDoc.getPageCount();
    } catch (e) {
      throw new Error('مش قادر أقرا ملف PDF ده — يمكن يكون محمي بكلمة سر أو تالف.');
    }
    if (!count) throw new Error('الملف مفيهوش صفحات.');

    let pdfjsDoc = null;
    try {
      pdfjsDoc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
    } catch (e) {
      pdfjsDoc = null;
    }
    return {
      name: file.name || 'ملف.pdf',
      size: file.size || bytes.length,
      bytes,
      count,
      pdfjsDoc,
      deleted: new Set()
    };
  };

  /* صورة مصغّرة لصفحة */
  SPDF.renderPdfThumb = async function (doc, pageIndex, maxW) {
    if (!doc.pdfjsDoc) return null;
    try {
      const page = await doc.pdfjsDoc.getPage(pageIndex + 1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.max(0.1, Math.min(2, maxW / base.width));
      const vp = page.getViewport({ scale });
      const cv = document.createElement('canvas');
      cv.width = Math.round(vp.width);
      cv.height = Math.round(vp.height);
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      return cv.toDataURL('image/jpeg', 0.82);
    } catch (e) {
      return null;
    }
  };

  /* دمج الصفحات المختارة من كل الملفات */
  SPDF.mergePdfs = async function (docs) {
    const PDFDocument = window.PDFLib.PDFDocument;
    const out = await PDFDocument.create();
    let added = 0;
    for (const d of docs) {
      const src = await PDFDocument.load(d.bytes.slice(0), { ignoreEncryption: true });
      const order = d.order && d.order.length ? d.order : null;
      const keep = [];
      if (order) {
        for (const idx of order) if (!d.deleted.has(idx)) keep.push(idx);
      } else {
        for (let i = 0; i < d.count; i++) if (!d.deleted.has(i)) keep.push(i);
      }
      if (!keep.length) continue;
      const copied = await out.copyPages(src, keep);
      copied.forEach((p) => { out.addPage(p); added++; });
    }
    if (!added) throw new Error('مفيش صفحات متبقية في ملفات PDF. شيلنا كل الصفحات.');
    return new Uint8Array(await out.save());
  };
})();
