// Offline support: app shell cached, everything else network-first.
const CACHE = 'toolbox-v24';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png',
  ...['library.js', 'store.js', 'formats.js', 'audio-tags.js', 'polyfill.js', 'reader.html', 'reader.css', 'reader.js'].map((f) => 'books/' + f),
  ...['view', 'epub', 'epubcfi', 'progress', 'overlayer', 'text-walker', 'paginator', 'fixed-layout', 'mobi', 'fb2', 'comic-book', 'vendor/zip', 'vendor/fflate'].map((f) => `books/foliate/${f}.js`)]; // PDF.js is large: cached the first time a PDF is added;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // APIs go straight to network
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then((res) => { // always revalidate, so page, script and styles never mix versions
      if (!res.ok) return res;
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
