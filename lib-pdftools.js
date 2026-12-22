/* ملفي — أدوات الملف: قفل بكلمة سر · تقسيم · إرسال على واتساب */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});

  const lib = () => window.PDFLib || null;

  function needLib() {
    const L = lib();
    if (!L || !L.PDFDocument) throw new Error('مكتبة PDF مش محمّلة — اقفل الصفحة وافتحها تاني.');
    return L;
  }

  /* ---------- ١) قفل الملف بكلمة سر ---------- */
  SPDF.lockPdf = async function (bytes, userPw, ownerPw) {
    const L = needLib();
    const doc = await L.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
    doc.encrypt({
      userPassword: userPw,
      ownerPassword: ownerPw || userPw,
      algorithm: 'AES-256',
      permissions: {
        printing: 'highResolution',
        copying: true,
        modifying: false,
        annotating: false,
        fillingForms: true,
        contentAccessibility: true,
        documentAssembly: false
      }
    });
    const out = await doc.save({ useObjectStreams: false });
    return new Uint8Array(out);
  };

  /* ---------- ٢) تقسيم الملف ---------- */
  // mode: 'every' (كل n صفحة) أو 'parts' (n أجزاء متساوية)
  SPDF.splitPdf = async function (bytes, mode, n, onProgress) {
    const L = needLib();
    const src = await L.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
    const total = src.getPageCount();
    if (!total) throw new Error('الملف مفيهوش صفحات.');
    let per;
    if (mode === 'parts') {
      const parts = Math.max(1, Math.min(Math.floor(n) || 1, total));
      per = Math.ceil(total / parts);
    } else {
      per = Math.max(1, Math.floor(n) || 1);
    }
    const ranges = [];
    for (let i = 0; i < total; i += per) ranges.push([i, Math.min(i + per, total)]);

    const parts = [];
    for (let c = 0; c < ranges.length; c++) {
      const [a, b] = ranges[c];
      const doc = await L.PDFDocument.create();
      const idx = [];
      for (let k = a; k < b; k++) idx.push(k);
      const copied = await doc.copyPages(src, idx);
      copied.forEach((p) => doc.addPage(p));
      const saved = await doc.save();
      parts.push({ index: c + 1, from: a + 1, to: b, pages: b - a, bytes: new Uint8Array(saved) });
      if (onProgress) onProgress((c + 1) / ranges.length);
    }
    return { total, parts };
  };

  /* ---------- ZIP ---------- */
  SPDF.zipFiles = function (files) {
    if (!window.fflate || !window.fflate.zipSync) throw new Error('مكتبة الضغط مش محمّلة — اقفل الصفحة وافتحها تاني.');
    const bag = {};
    files.forEach((f) => { bag[f.name] = f.bytes; });
    return window.fflate.zipSync(bag, { level: 6 });
  };

  /* ---------- ٣) إرسال على واتساب ---------- */
  SPDF.downloadBlob = function (blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  };

  SPDF.sendToWhatsApp = async function (blob, fileName, text) {
    const type = blob.type || 'application/pdf';
    const file = new File([blob], fileName, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fileName, text: text || '' });
        return { method: 'share' };
      } catch (e) {
        if (e && (e.name === 'AbortError' || e.name === 'NotAllowedError')) return { method: 'cancel' };
      }
    }
    SPDF.downloadBlob(blob, fileName);
    const url = 'https://wa.me/?text=' + encodeURIComponent(text ? text + '\n' + fileName : fileName);
    try { window.open(url, '_blank'); } catch (e) {}
    return { method: 'fallback' };
  };
})();
