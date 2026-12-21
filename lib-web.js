/* صور PDF — تحويل صفحات الويب و HTML إلى محتوى PDF */
(function () {
  const SPDF = (window.SPDF = window.SPDF || {});

  const SKIP = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'canvas',
    'nav', 'footer', 'header', 'aside', 'form', 'button', 'input', 'select', 'textarea', 'video', 'audio']);
  const BLOCK = new Set(['div', 'section', 'article', 'main', 'ul', 'ol', 'dl', 'figure', 'body', 'html', 'center']);

  const clean = (t) => String(t || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200f\u202a-\u202e]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();

  function tableRows(tbl) {
    const rows = [];
    for (const tr of tbl.querySelectorAll('tr')) {
      const cells = Array.from(tr.children).map((c) => clean(c.textContent));
      if (cells.some((c) => c)) rows.push(cells);
    }
    return rows;
  }

  function walk(node, out, base) {
    for (const ch of Array.from(node.children)) {
      const tag = ch.tagName.toLowerCase();
      if (SKIP.has(tag)) continue;
      if (/^h[1-6]$/.test(tag)) {
        const t = clean(ch.textContent);
        if (t) out.push({ type: 'h' + Math.min(3, parseInt(tag[1], 10)), text: t });
      } else if (tag === 'p') {
        const t = clean(ch.textContent);
        if (t) out.push({ type: 'p', text: t });
      } else if (tag === 'li') {
        const t = clean(ch.textContent);
        if (t) out.push({ type: 'li', text: t });
      } else if (tag === 'blockquote') {
        const t = clean(ch.textContent);
        if (t) out.push({ type: 'quote', text: t });
      } else if (tag === 'pre' || tag === 'code') {
        const t = ch.textContent.replace(/\u00a0/g, ' ').trim();
        if (t) out.push({ type: 'pre', text: t });
      } else if (tag === 'table') {
        const rows = tableRows(ch);
        if (rows.length) out.push({ type: 'table', rows });
      } else if (tag === 'img') {
        const src = ch.getAttribute('src') || ch.getAttribute('data-src');
        if (src) {
          try { out.push({ type: 'img', src: new URL(src, base).href }); } catch (e) {}
        }
      } else if (tag === 'br') {
        continue;
      } else if (BLOCK.has(tag)) {
        walk(ch, out, base);
      } else {
        const t = clean(ch.textContent);
        if (t) out.push({ type: 'p', text: t });
      }
    }
  }

  SPDF.htmlToBlocks = function (html, baseUrl) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const base = baseUrl || (doc.querySelector('base') ? doc.querySelector('base').href : location.href);
    doc.querySelectorAll('script,style,noscript,template,svg').forEach((n) => n.remove());
    const root = doc.querySelector('article') || doc.querySelector('main') || doc.body;
    const out = [];
    walk(root || doc.body, out, base);
    if (doc.title) out.unshift({ type: 'h1', text: clean(doc.title) });
    return out;
  };

  SPDF.fetchPage = async function (url) {
    let u = String(url || '').trim();
    if (!u) throw new Error('اكتب رابط الصفحة الأول.');
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    let res;
    try {
      res = await fetch(u, { mode: 'cors', credentials: 'omit', redirect: 'follow' });
    } catch (e) {
      throw new Error('الموقع ده مش بيسمح للمتصفح يجيب صفحته من غير سيرفر (حماية CORS). الصق كود HTML بتاع الصفحة بدل الرابط.');
    }
    if (!res.ok) throw new Error('الصفحة رجّعت خطأ ' + res.status + '. جرّب رابط تاني أو الصق HTML.');
    const html = await res.text();
    return { html, url: res.url || u };
  };
})();
