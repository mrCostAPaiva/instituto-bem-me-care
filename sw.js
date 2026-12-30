/* Service worker do Instituto Bem Me Care. Altere VERSION a cada publicação para renovar o cache. */
const VERSION = 'ibmc-v29';
const SHELL = ['./', './index.html', './offline.html','./transparencia.html','./incentivos-fiscais.html', './manifest.webmanifest', './logo.jpg','./images/caminho.webp','./images/mobilizar.webp','./images/hero-entrega.webp','./images/hero-mutirao.webp','./images/rede-campo1.webp','./images/rede-campo2.webp','./images/mesa.webp','./images/salao.webp','./images/grupo.webp','./images/voluntaria.webp','./images/criancas.webp','./images/multidao.webp',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // vídeo não passa pelo cache (pedidos parciais e arquivo grande)
  if (url.pathname.endsWith('.mp4')) return;
  // páginas: rede primeiro, cópia salva e página offline como reserva
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); return r; })
      .catch(() => caches.match(req).then(r => r || caches.match('./offline.html'))));
    return;
  }
  // fontes do Google: usa a cópia e atualiza em segundo plano
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(VERSION).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(r => { c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })));
    return;
  }
  // arquivos do próprio site: cópia salva primeiro
  if (url.origin === location.origin) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return r;
    })));
  }
});
