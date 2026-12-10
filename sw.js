// Offline support.
// App files (small): cached at install, so the app opens offline as soon as the service worker is active.
//   Then network first (always fresh when online), cache as fallback.
// Engine and models (about 25 MB): never block the install. The page asks for them once the worker is
//   active ('cache-engine' message) and they download in the background, one file at a time, only the
//   missing ones. Cache first afterwards. A file the analysis needs before its download ends is shared
//   with that download instead of being fetched twice.
const VERSION = 'am-1.3.0';
const ENGINE = 'am-engine-1';
const SHARE = 'am-share'; // a video shared from the phone's gallery, waiting for the app to pick it up
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/pose.js', 'js/kinematics.js', 'js/detect.js', 'js/criteria.js', 'js/exercises.js', 'js/scoring.js', 'js/overlay.js', 'js/recorder.js', 'js/report.js', 'js/db.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
  'icons/shortcut-new.png', 'icons/shortcut-history.png'];
const ENGINE_CORE = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm'];
const MODELS = { lite: 'models/pose_landmarker_lite.task', full: 'models/pose_landmarker_full.task', heavy: 'models/pose_landmarker_heavy.task' };

const abs = (path) => new URL(path, self.registration.scope).href;
const keyOf = (url) => { const u = new URL(url); return u.origin + u.pathname; }; // engine files are stored without query string

// One download per engine file at a time, shared by the background warm-up and the analysis.
const inflight = new Map();
function download(url) {
  const key = keyOf(url);
  if (!inflight.has(key)) {
    inflight.set(key, (async () => {
      const res = await fetch(key);
      if (!res.ok) throw new Error(`${res.status} ${key}`);
      // Read the whole file before storing it: Chrome can refuse to store a large response while it is still
      // streaming in ("Cache.put() encountered a network error", observed above 10 MB with a nearly full disk).
      const body = await res.arrayBuffer();
      const type = res.headers.get('Content-Type') || 'application/octet-stream';
      await (await caches.open(ENGINE)).put(key, new Response(body, { headers: { 'Content-Type': type } }));
    })().finally(() => inflight.delete(key)));
  }
  return inflight.get(key);
}

// Background warm-up: the engine plus the model for the chosen precision. Errors are only logged:
// the page asks again on its next start, and the analysis can still download a missing file itself.
let warming = null;
function warmEngine(precision) {
  if (warming) return warming;
  const files = [...ENGINE_CORE, MODELS[precision] || MODELS.full];
  warming = (async () => {
    const c = await caches.open(ENGINE);
    for (const f of files) {
      if (await c.match(abs(f))) continue;
      try { await download(abs(f)); } catch (err) { console.warn('Mise en cache du moteur', f, err); }
    }
    // Tell open pages: Réglages shows whether analysis works offline.
    for (const client of await self.clients.matchAll({ includeUncontrolled: true })) client.postMessage({ type: 'engine-cached' });
  })().finally(() => { warming = null; });
  return warming;
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== ENGINE && k !== SHARE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
  // waitUntil keeps the worker alive while the files download (the page is open, so this is allowed).
  else if (e.data?.type === 'cache-engine') e.waitUntil(warmEngine(e.data.precision));
});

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
      const key = keyOf(e.request.url);
      const hit = await c.match(key);
      if (hit) return hit;
      try {
        await download(key); // joins the background download of this file if one is running
        const fresh = await c.match(key);
        if (fresh) return fresh;
      } catch (err) { /* fall back to a plain request below, which reports the real network error */ }
      return fetch(e.request);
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
