// Annotated video export: replays the video once and records the composited canvas with MediaRecorder.
const CANDIDATES = [
  ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1.42E01F', 'mp4'], ['video/mp4', 'mp4'],
  ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm'],
];

export function recordingSupported() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}

function pickMime(audio) {
  for (const [m, ext] of CANDIDATES) {
    if (!audio && /mp4a|opus/.test(m)) continue;
    if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext };
  }
  return { mime: '', ext: 'webm' };
}

const even = (x) => Math.max(2, Math.round(x / 2) * 2);

/**
 * Record the annotated video in real time.
 * comp: Compositor; panel: include the metrics panel; audio: keep the original sound.
 */
export async function exportVideo({ videoBlob, comp, panel = true, audio = false, maxHeight = 1280, onProgress = () => {}, signal }) {
  if (!recordingSupported()) throw new Error('L\'export vidéo n\'est pas pris en charge par ce navigateur.');
  const url = URL.createObjectURL(videoBlob);
  const video = document.createElement('video');
  video.src = url; video.playsInline = true; video.preload = 'auto'; video.muted = !audio;
  let actx = null;
  try {
    await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error('Vidéo illisible')); });
    const { w, h } = comp.size(panel);
    const scale = Math.min(1, maxHeight / h);
    const canvas = document.createElement('canvas');
    canvas.width = even(w * scale); canvas.height = even(h * scale);
    const ctx = canvas.getContext('2d');
    const paint = (i) => { ctx.setTransform(scale, 0, 0, scale, 0, 0); comp.draw(ctx, video, i, { panel }); };

    const stream = canvas.captureStream(30);
    let withAudio = false;
    if (audio) {
      try {
        actx = new AudioContext();
        const src = actx.createMediaElementSource(video);
        const dest = actx.createMediaStreamDestination();
        src.connect(dest);
        const tr = dest.stream.getAudioTracks();
        if (tr.length) { stream.addTrack(tr[0]); withAudio = true; }
      } catch (e) { console.warn('Audio non disponible', e); }
    }
    const { mime, ext } = pickMime(withAudio);
    const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 8_000_000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((r) => { rec.onstop = r; });

    video.currentTime = 0;
    await new Promise((r) => { video.onseeked = r; });
    paint(0);
    rec.start(500);
    const rvfc = 'requestVideoFrameCallback' in video;
    await new Promise((resolve, reject) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      const step = (_, meta) => {
        if (done) return;
        if (signal?.aborted) { done = true; video.pause(); reject(new DOMException('Export annulé', 'AbortError')); return; }
        const t = meta?.mediaTime ?? video.currentTime;
        paint(comp.frameIndex(t));
        onProgress(Math.min(1, t / video.duration));
        if (!video.ended) rvfc ? video.requestVideoFrameCallback(step) : requestAnimationFrame(() => step());
      };
      video.onended = () => { paint(comp.frameIndex(video.duration - 0.01)); setTimeout(finish, 150); };
      rvfc ? video.requestVideoFrameCallback(step) : requestAnimationFrame(() => step());
      video.play().catch(reject);
    });
    rec.stop();
    await stopped;
    onProgress(1);
    return { blob: new Blob(chunks, { type: (mime || 'video/webm').split(';')[0] }), ext };
  } finally {
    video.pause(); video.removeAttribute('src'); video.load();
    URL.revokeObjectURL(url);
    if (actx) actx.close().catch(() => {});
  }
}
