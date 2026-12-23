/* ملفي — service worker (offline first + استقبال المشاركة) */
const CACHE = 'melfy-v22';
const SHARE_CACHE = 'melfy-share-v1';
const ASSETS = [
  './guides.html', './about.html', './faq.html', './contact.html', './privacy.html', './pages.css', './guide-photos-to-pdf.html', './guide-merge-pdf.html', './guide-compress-pdf.html',
  './',
  './index.html',
  './style.css',
  './lib-pdf.js',
  './lib-docx.js',
  './lib-pptx.js',
  './lib-text.js',
  './lib-web.js',
  './lib-pdfedit.js',
  './lib-scan.js',
  './lib-sign.js',
  './lib-viewer.js',
  './app.js',

  './install-app.js?v=1',  './manifest.json',
  './cairo-arabic.woff2',
  './cairo-latin.woff2',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon-32.png',
  './pdf.min.js',
  './pdf.worker.min.js',
  './pdf-lib.min.js',
  './fflate.min.js',
  './lib-pdftools.js',
  './lib-ocr.js',
  './lib-pdfout.js',
  './logo.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* استقبال مشاركة ملفات من تطبيقات تانية */
async function handleShare(request) {
  try {
    const form = await request.formData();
    const files = form.getAll('files').filter((f) => f && typeof f === 'object' && f.name !== undefined);
    const text = form.get('text') || '';
    const url = form.get('url') || '';
    const cache = await caches.open(SHARE_CACHE);
    const keys = await cache.keys();
    await Promise.all(keys.map((k) => cache.delete(k)));
    let i = 0;
    for (const f of files) {
      await cache.put('./__shared/' + i, new Response(f, {
        headers: {
          'content-type': f.type || 'application/octet-stream',
          'x-file-name': encodeURIComponent(f.name || ('file-' + i))
        }
      }));
      i++;
    }
    if (!i && (text || url)) {
      const blob = new Blob([text || url], { type: 'text/plain' });
      await cache.put('./__shared/0', new Response(blob, {
        headers: { 'content-type': 'text/plain', 'x-file-name': encodeURIComponent('shared-text.txt') }
      }));
    }
    return Response.redirect('./?shared=1', 303);
  } catch (err) {
    return Response.redirect('./?shareerr=1', 303);
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && url.origin === location.origin && /\/share-target$/.test(url.pathname)) {
    e.respondWith(handleShare(req));
    return;
  }
  if (req.method !== 'GET') return;
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
    })
  );
});
