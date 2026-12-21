/* ملفي — قراءة عروض PowerPoint (.pptx) على الجهاز */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});

  const numOf = (n) => parseInt((n.match(/slide(\d+)\.xml$/) || [0, 0])[1], 10);

  SPDF.parsePptx = async function (file) {
    const files = await SPDF.unzip(await file.arrayBuffer());
    const names = Object.keys(files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => numOf(a) - numOf(b));
    if (!names.length) throw new Error('الملف ده مش عرض PowerPoint صالح (.pptx).');

    const blocks = [];
    let slideNo = 0;
    for (const name of names) {
      const xml = await SPDF.zipReadText(files, name);
      if (!xml) continue;
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const paras = Array.from(doc.getElementsByTagName('*')).filter((n) => n.localName === 'p');
      const lines = [];
      for (const p of paras) {
        const t = Array.from(p.getElementsByTagName('*'))
          .filter((n) => n.localName === 't')
          .map((n) => n.textContent)
          .join('')
          .trim();
        if (t) lines.push(t);
      }
      if (!lines.length) continue;
      slideNo++;
      blocks.push({ type: 'h2', text: 'شريحة ' + slideNo });
      lines.forEach((t, i) => blocks.push({ type: i === 0 ? 'h3' : 'li', text: t }));
    }
    const media = Object.keys(files).filter((n) => n.startsWith('ppt/media/')).length;
    return { blocks, slideCount: slideNo, mediaCount: media };
  };
})();
