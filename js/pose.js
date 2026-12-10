// Pose extraction: runs MediaPipe Pose Landmarker on every frame of a video file, fully on-device.
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const MODELS = {
  lite: '../models/pose_landmarker_lite.task',
  full: '../models/pose_landmarker_full.task',
  heavy: '../models/pose_landmarker_heavy.task',
};
import { NLM } from './kinematics.js';
export { NLM };

let cached = { key: null, lm: null, delegate: null };
let fileset = null;
// VIDEO mode needs strictly increasing timestamps across every call, even between videos.
let tsBase = 0;

export async function getLandmarker(precision = 'full', onStatus = () => {}) {
  if (cached.lm && cached.key === precision) return cached.lm;
  if (cached.lm) { try { cached.lm.close(); } catch (_) {} cached.lm = null; }
  onStatus('Chargement du moteur d\'analyse…');
  if (!fileset) fileset = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const modelAssetPath = new URL(MODELS[precision] || MODELS.full, import.meta.url).href;
  let lastErr;
  for (const delegate of ['GPU', 'CPU']) {
    try {
      onStatus(`Chargement du modèle (${precision})…`);
      const lm = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      cached = { key: precision, lm, delegate };
      return lm;
    } catch (e) { lastErr = e; console.warn('Pose delegate failed:', delegate, e); }
  }
  throw lastErr || new Error('Impossible de charger le modèle de pose');
}

export function loadVideo(src) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    v.src = src;
    const fail = () => reject(new Error('Vidéo illisible par ce navigateur (essayez un MP4 H.264).'));
    v.addEventListener('error', fail, { once: true });
    v.addEventListener('loadeddata', () => resolve(v), { once: true });
  });
}

// After 'seeked' the decoded frame is usable. Waiting for the next composited frame as well is safer,
// but that callback never fires in a hidden page (or for some detached videos): fall back on a timer,
// and stop waiting for it on this video once it has failed.
const rvfcOk = new WeakMap();
export function seek(video, t) {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return resolve();
    const done = () => {
      if (!('requestVideoFrameCallback' in video) || document.visibilityState !== 'visible' || rvfcOk.get(video) === false) return resolve();
      let settled = false;
      const fin = (ok) => { if (settled) return; settled = true; if (!ok) rvfcOk.set(video, false); resolve(); };
      video.requestVideoFrameCallback(() => fin(true));
      setTimeout(() => fin(false), 120);
    };
    video.addEventListener('seeked', done, { once: true });
    video.currentTime = t;
  });
}

/** Yield to the event loop without timer throttling (timers are slowed down in background pages). */
const yieldTask = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

/** Estimate the native frame rate by watching ~0.6 s of muted playback. */
async function estimateFps(video) {
  if (!('requestVideoFrameCallback' in video)) return 30;
  const times = [];
  await new Promise((resolve) => {
    let stop = false;
    const cb = (_, meta) => {
      times.push(meta.mediaTime);
      if (!stop && times.length < 24) video.requestVideoFrameCallback(cb); else resolve();
    };
    video.requestVideoFrameCallback(cb);
    video.play().catch(() => resolve());
    setTimeout(() => { stop = true; resolve(); }, 1500);
  });
  video.pause();
  const d = [];
  for (let i = 1; i < times.length; i++) { const x = times[i] - times[i - 1]; if (x > 0.004 && x < 0.2) d.push(x); }
  if (d.length < 4) return 30;
  d.sort((a, b) => a - b);
  const fps = 1 / d[Math.floor(d.length / 2)];
  return Math.max(10, Math.min(60, Math.round(fps)));
}

/**
 * Run pose estimation on every analysed frame.
 * Returns flat typed arrays: p2 = [x_px, y_px, z, visibility] * 33, p3 = world [x, y, z] (metres) * 33,
 * plus a per-frame image difference used to find camera cuts.
 */
export async function extractPose(file, { precision = 'full', maxFps = 30, onProgress = () => {}, onStatus = () => {}, signal } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const video = await loadVideo(url);
    const W = video.videoWidth, H = video.videoHeight, duration = video.duration;
    if (!W || !H || !isFinite(duration) || duration <= 0) throw new Error('Durée ou taille de vidéo inconnue.');
    const lm = await getLandmarker(precision, onStatus);
    onStatus('Mesure de la cadence vidéo…');
    const videoFps = await estimateFps(video);
    let fps = Math.min(videoFps, maxFps);
    if (duration > 90 && fps > 15) fps = 15; // keep long videos reasonable
    const n = Math.max(1, Math.floor(duration * fps));
    const p2 = new Float32Array(n * NLM * 4).fill(NaN);
    const p3 = new Float32Array(n * NLM * 3).fill(NaN);
    const diff = new Float32Array(n);
    const small = document.createElement('canvas'); small.width = 48; small.height = Math.max(16, Math.round(48 * H / W));
    const sctx = small.getContext('2d', { willReadFrequently: true });
    let prev = null;
    let tWarm = performance.now();
    const base = tsBase;
    onStatus('Analyse des mouvements…');
    for (let i = 0; i < n; i++) {
      if (signal?.aborted) throw new DOMException('Analyse annulée', 'AbortError');
      const t = Math.min(duration - 0.001, (i + 0.5) / fps);
      await seek(video, t);
      // camera-cut signal
      sctx.drawImage(video, 0, 0, small.width, small.height);
      const px = sctx.getImageData(0, 0, small.width, small.height).data;
      const g = new Float32Array(small.width * small.height);
      for (let k = 0, j = 0; k < px.length; k += 4, j++) g[j] = 0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2];
      if (prev) { let s = 0; for (let j = 0; j < g.length; j++) s += Math.abs(g[j] - prev[j]); diff[i] = s / g.length; }
      prev = g;
      const res = lm.detectForVideo(video, base + t * 1000);
      if (res.landmarks && res.landmarks[0]) {
        const a = res.landmarks[0], w = res.worldLandmarks[0];
        for (let k = 0; k < NLM; k++) {
          const o = (i * NLM + k) * 4;
          p2[o] = a[k].x * W; p2[o + 1] = a[k].y * H; p2[o + 2] = a[k].z * W; p2[o + 3] = a[k].visibility ?? 1;
          const q = (i * NLM + k) * 3;
          p3[q] = w[k].x; p3[q + 1] = w[k].y; p3[q + 2] = w[k].z;
        }
      }
      // the first frame includes model warm-up: estimate the remaining time from the frames after it
      if (i === 0) tWarm = performance.now();
      if (i % 3 === 0 || i === n - 1) {
        const el = (performance.now() - tWarm) / 1000;
        onProgress({ done: i + 1, total: n, eta: i >= 10 ? (el / i) * (n - i - 1) : null });
        await yieldTask();
      }
    }
    tsBase = base + duration * 1000 + 10000;
    return { fps, videoFps, n, W, H, duration, p2, p3, diff, precision, delegate: cached.delegate };
  } finally {
    URL.revokeObjectURL(url);
  }
}
