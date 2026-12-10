// Offline support. App files: network first (always fresh when online), cache as fallback.
// Engine and models: cache first (large and rarely changed).
const VERSION = 'am-1.2.0';
const ENGINE = 'am-engine-1';
const SHARE = 'am-share'; // a video shared from the phone's gallery, waiting for the app to pick it up
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/pose.js', 'js/kinematics.js', 'js/criteria.js', 'js/exercises.js', 'js/scoring.js', 'js/overlay.js', 'js/recorder.js', 'js/report.js', 'js/db.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
  'icons/shortcut-new.png', 'icons/shortcut-history.png'];
const ENGINE_FILES = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'models/pose_landmarker_full.task'];

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    caches.open(VERSION).then((c) => c.addAll(SHELL)),
    caches.open(ENGINE).then(async (c) => { for (const f of ENGINE_FILES) if (!(await c.match(f))) await c.add(f); }),
  ]));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== ENGINE && k !== SHARE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // MediaPipe usage logging: never sent (the page's CSP blocks it too).
  if (url.hostname === 'odml.pa.googleapis.com') { e.respondWith(new Response(null, { status: 204 })); return; }
  // Share target (manifest): keep the shared video, then open the app on "Nouvelle analyse", which picks it up.
  if (e.request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/partage')) {
    e.respondWith((async () => {
      try {
        const form = await e.request.formData();
        const f = form.getAll('video').find((x) => x && typeof x !== 'string');
        if (f) await (await caches.open(SHARE)).put('shared-video', new Response(f, { headers: { 'Content-Type': f.type || 'video/mp4', 'X-Name': encodeURIComponent(f.name || 'video.mp4') } }));
      } catch (err) { /* nothing usable was shared: open the app anyway */ }
      return Response.redirect(new URL('./#/nouvelle', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const engine = url.pathname.includes('/vendor/') || url.pathname.endsWith('.task');
  if (engine) {
    e.respondWith((async () => {
      const c = await caches.open(ENGINE);
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    })());
    return;
  }
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.ok) (await caches.open(VERSION)).put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await caches.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      if (e.request.mode === 'navigate') return caches.match('index.html');
      throw err;
    }
  })());
});
