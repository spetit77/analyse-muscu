// Frame compositor: video frame + skeleton/guidelines + optional live metrics panel.
// Shared by the in-app player, the annotated video export and the report key frames.
import { J, LIMBS, NLM, median } from './kinematics.js';
import { METRIC_LABELS, EXERCISES } from './exercises.js';
import { fmt } from './criteria.js';

const FONT = 'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const COL = { bg: '#121418', card: '#1e2127', txt: '#efefef', txt2: '#9c9c9c', grid: '#3a3e46', blue: '#338ced', orange: '#e76624', good: '#0aac23', warn: '#f2a600', bad: '#eb6263' };
const ARM_LIMBS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];

const JOINT_OF = {
  knee: (s) => (s === 'L' ? J.lKn : J.rKn), hip: (s) => (s === 'L' ? J.lHip : J.rHip), elbow: (s) => (s === 'L' ? J.lEl : J.rEl),
  shoulder: (s) => (s === 'L' ? J.lSh : J.rSh), ankle: (s) => (s === 'L' ? J.lAn : J.rAn), bodyLine: (s) => (s === 'L' ? J.lHip : J.rHip),
};
const ARC = { knee: [J.lHip, J.lKn, J.lAn, J.rHip, J.rKn, J.rAn], hip: [J.lSh, J.lHip, J.lKn, J.rSh, J.rHip, J.rKn],
  elbow: [J.lSh, J.lEl, J.lWr, J.rSh, J.rEl, J.rWr], shoulder: [J.lHip, J.lSh, J.lEl, J.rHip, J.rSh, J.rEl] };

export function panelWidth(H) { return Math.round(380 * (H / 1280)); }

export class Compositor {
  constructor(analysis, pose, record) {
    this.A = analysis; this.pose = pose; this.rec = record;
    this.fps = pose.fps; this.W = pose.W; this.H = pose.H;
    this.serieOf = new Int16Array(pose.n).fill(-1);
    analysis.series.forEach((s, k) => { for (let i = s.start; i < s.end; i++) this.serieOf[i] = k; });
    // reference ("set-up") value of the gauge metric per série = median at rep starts
    this.ref = analysis.series.map((s) => {
      const m = s.ex.gauge; const v = s.reps.map((r) => analysis.F[m]?.[r.start]).filter(isFinite);
      return v.length ? median(v) : NaN;
    });
  }

  frameIndex(t) { return Math.max(0, Math.min(this.pose.n - 1, Math.floor(t * this.fps))); }

  size(panel) { return { w: this.W + (panel ? panelWidth(this.H) : 0), h: this.H }; }

  pt(i, j) { const o = (i * NLM + j) * 4; const s2 = this.A.s2; return [s2[o], s2[o + 1]]; }
  sideOf(k) { const sd = this.A.series[k]?.side; return sd === 'L' ? 'L' : 'R'; }

  repState(i, k) {
    const s = this.A.series[k];
    if (!s) return { reps: [], nTurn: 0, phase: null, last: null };
    const reps = s.reps;
    const nTurn = reps.filter((r) => r.turn <= i).length;
    const cur = reps.find((r) => r.start <= i && i <= r.end);
    const last = [...reps].reverse().find((r) => r.end <= i) || null;
    let phase = null;
    if (cur) { const firstHalf = i <= cur.turn; const isConc = firstHalf ? s.first === 'conc' : s.first !== 'conc'; phase = isConc ? 'conc' : 'ecc'; }
    return { reps, nTurn, phase, last, cur };
  }

  /** Draw frame i (video must already show that frame). */
  draw(ctx, video, i, { panel = true, callout = true } = {}) {
    const { W, H } = this; const k = this.serieOf[i]; const s = this.A.series[k];
    const sc = Math.max(0.5, Math.min(W, H) / 720);
    ctx.save();
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (video) ctx.drawImage(video, 0, 0, W, H);
    if (s && !s.skipped && !isNaN(this.A.s2[(i * NLM) * 4])) this.drawBody(ctx, i, k, s, sc, callout);
    ctx.restore();
    if (panel) this.drawPanel(ctx, i, k);
  }

  drawBody(ctx, i, k, s, sc, callout) {
    const F = this.A.F, side = this.sideOf(k), rel = s.reliable, ex = s.ex;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // hand / hip / shoulder trail over the last 1.5 s
    const tr = ex.trail || 'wrists';
    const tp = (t) => {
      if (tr === 'hips') return mid(this.pt(t, J.lHip), this.pt(t, J.rHip));
      if (tr === 'shoulders') return mid(this.pt(t, J.lSh), this.pt(t, J.rSh));
      if (tr === 'activeWrist') return this.pt(t, this.A.info[k].activeWrist);
      return mid(this.pt(t, J.lWr), this.pt(t, J.rWr));
    };
    const a = Math.max(s.start, i - Math.round(this.fps * 1.5));
    for (let t = a + 1; t <= i; t++) {
      const p0 = tp(t - 1), p1 = tp(t), al = (t - a) / (i - a + 1);
      line(ctx, p0, p1, 'rgba(0,0,0,.8)', 7 * sc);
      line(ctx, p0, p1, `rgba(51,140,237,${0.35 + 0.65 * al})`, 4 * sc);
    }
    // bar-level guide through both hands
    if (ex.criteria.some((c) => c.id === 'barLevel') && s.view === 'face') {
      const pL = this.pt(i, J.lWr), pR = this.pt(i, J.rWr); const d = norm([pL[0] - pR[0], pL[1] - pR[1]]);
      const q1 = [pR[0] - d[0] * 60 * sc, pR[1] - d[1] * 60 * sc], q2 = [pL[0] + d[0] * 60 * sc, pL[1] + d[1] * 60 * sc];
      const tc = statusColor(Math.abs(F.tilt[i]), 5, 10);
      line(ctx, q1, q2, 'rgba(0,0,0,.8)', 6 * sc); line(ctx, q1, q2, tc, 2.5 * sc);
    }
    // skeleton
    const vis = (j) => this.pose.p2[(i * NLM + j) * 4 + 3];
    for (const [j1, j2] of rel ? LIMBS : ARM_LIMBS) {
      if (!rel && Math.min(vis(j1), vis(j2)) < 0.3) continue;
      line(ctx, this.pt(i, j1), this.pt(i, j2), 'rgba(0,0,0,.85)', 7 * sc);
      line(ctx, this.pt(i, j1), this.pt(i, j2), '#f5f5f5', 3 * sc);
    }
    const joints = rel ? [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] : [11, 12, 13, 14, 15, 16];
    for (const j of joints) { if (!rel && vis(j) < 0.3) continue; dot(ctx, this.pt(i, j), 6 * sc, '#000'); dot(ctx, this.pt(i, j), 4.5 * sc, '#fff'); }
    if (!rel) {
      chip(ctx, [this.W / 2, this.H - 50 * sc], 'Suivi peu fiable : membres cachés à la caméra', '#ffdc96', `600 ${18 * sc}px ${FONT}`, 'center', sc);
      return;
    }
    // trunk line coloured by deviation from the set-up angle
    if (ex.overlay.includes('trunk')) {
      const hm = mid(this.pt(i, J.lHip), this.pt(i, J.rHip)), sm = mid(this.pt(i, J.lSh), this.pt(i, J.rSh));
      const ref = this.refTrunk(k); const dev = Math.abs(F.trunk[i] - ref);
      const c = isFinite(dev) ? (dev <= 15 ? COL.good : dev <= 30 ? COL.warn : COL.bad) : COL.good;
      line(ctx, hm, sm, 'rgba(0,0,0,.85)', 9 * sc); line(ctx, hm, sm, c, 5 * sc);
      chip(ctx, [hm[0] + 14 * sc, hm[1] + 34 * sc], `buste ${fmt(F.trunk[i])}°`, c, `700 ${20 * sc}px ${FONT}`, 'left', sc);
    }
    // joint angles with arcs
    for (const m of ex.overlay) {
      if (m === 'trunk') continue;
      let base = m.replace('Active', '').replace('Min', '');
      let sd = side;
      if (m.endsWith('Active')) sd = this.A.info[k].activeWrist === J.lWr ? 'L' : 'R';
      if (m === 'kneeMin') sd = F.kneeL[i] <= F.kneeR[i] ? 'L' : 'R';
      const val = F[m]?.[i];
      if (!isFinite(val)) continue;
      if (base === 'bodyLine') {
        const sh = this.pt(i, sd === 'L' ? J.lSh : J.rSh), hp = this.pt(i, sd === 'L' ? J.lHip : J.rHip), an = this.pt(i, sd === 'L' ? J.lAn : J.rAn);
        const c = statusColor(180 - val, 12, 30);
        line(ctx, sh, an, 'rgba(255,255,255,.35)', 2 * sc);
        chip(ctx, [hp[0], hp[1] - 30 * sc], `alignement ${fmt(val)}°`, c, `700 ${18 * sc}px ${FONT}`, 'center', sc);
        continue;
      }
      const tri = ARC[base]; if (!tri) continue;
      const o = sd === 'L' ? 0 : 3;
      const A = this.pt(i, tri[o]), B = this.pt(i, tri[o + 1]), Cc = this.pt(i, tri[o + 2]);
      arc(ctx, B, A, Cc, base === 'elbow' ? COL.blue : '#e6e6e6', (base === 'elbow' ? 34 : 26) * sc, sc);
      const lab = base === 'elbow' ? `${fmt(val)}°` : `${METRIC_LABELS[m] || base} ${fmt(val)}°`;
      chip(ctx, [B[0] - 40 * sc, B[1]], lab, base === 'elbow' ? '#78b9ff' : COL.txt, `700 ${(base === 'elbow' ? 22 : 17) * sc}px ${FONT}`, 'right', sc);
    }
    // rep callout
    if (callout) {
      const st = this.repState(i, k);
      for (const r of st.reps) if (r.end <= i && i < r.end + this.fps * 0.8) {
        const n = st.reps.indexOf(r) + 1;
        chip(ctx, [this.W / 2, this.H - 55 * sc], `Rep ${n}   ↑ ${fmt(r.conc, 1)} s   ↓ ${fmt(r.ecc, 1)} s`, '#fff', `700 ${26 * sc}px ${FONT}`, 'center', sc, 10);
      }
    }
  }

  refTrunk(k) {
    const s = this.A.series[k]; const v = s.reps.map((r) => this.A.F.trunk[r.start]).filter(isFinite);
    return v.length ? median(v) : NaN;
  }

  drawPanel(ctx, i, k) {
    const H = this.H, PW = panelWidth(H), x0 = this.W, z = H / 1280;
    const s = this.A.series[k];
    ctx.save(); ctx.translate(x0, 0); ctx.scale(z, z);
    const P = 380, X = 24;
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, P, 1280);
    text(ctx, 'ANALYSE TECHNIQUE', X, 40, `600 15px ${FONT}`, COL.txt2);
    if (!s) { ctx.restore(); return; }
    const ex = s.ex;
    if (s.skipped) {
      fitText(ctx, 'Série ignorée', X, 84, P - 2 * X, 34, 700, COL.txt);
      text(ctx, `Série ${k + 1} sur ${this.A.series.length}`, X, 116, `400 18px ${FONT}`, COL.txt2);
      ctx.restore(); return;
    }
    fitText(ctx, ex.name, X, 84, P - 2 * X, 34, 700, COL.txt);
    text(ctx, `Série ${k + 1} sur ${this.A.series.length}`, X, 116, `400 18px ${FONT}`, COL.txt2);
    const nS = this.A.series.length, tw = (P - 2 * X - (nS - 1) * 6) / nS;
    for (let j = 0; j < nS; j++) { ctx.fillStyle = j === k ? COL.blue : j < k ? '#5a606c' : COL.grid; rr(ctx, X + j * (tw + 6), 130, tw, 6, 3); ctx.fill(); }
    // rep card
    const st = this.repState(i, k);
    card(ctx, X, 156, P - 2 * X, 120);
    text(ctx, 'REP', X + 18, 182, `600 15px ${FONT}`, COL.txt2);
    text(ctx, `${st.nTurn}`, X + 18, 252, `700 64px ${FONT}`, COL.txt);
    const nw = measure(ctx, `${st.nTurn}`, `700 64px ${FONT}`);
    text(ctx, `/ ${st.reps.length}`, X + 26 + nw, 250, `700 26px ${FONT}`, COL.txt2);
    const px = P - X - 84;
    if (st.phase) {
      const lab = st.phase === 'conc' ? `${ex.phases.conc} ↑` : `${ex.phases.ecc} ↓`;
      ctx.font = `700 19px ${FONT}`; const w = Math.max(120, ctx.measureText(lab).width + 30);
      ctx.fillStyle = st.phase === 'conc' ? COL.blue : COL.orange; rr(ctx, px - w / 2, 176, w, 38, 19); ctx.fill();
      text(ctx, lab, px, 201, `700 19px ${FONT}`, '#fff', 'center');
    } else text(ctx, 'PLACEMENT', px, 201, `700 19px ${FONT}`, COL.txt2, 'center');
    if (st.last) text(ctx, `rep préc.  ${fmt(st.last.conc, 1)} s ↑  ${fmt(st.last.ecc, 1)} s ↓`, px, 246, `400 16px ${FONT}`, COL.txt2, 'center');
    // gauge
    const gy = 296, F = this.A.F, gm = ex.gauge, gv = F[gm]?.[i];
    card(ctx, X, gy, P - 2 * X, 250);
    const gl = (METRIC_LABELS[gm] || gm).toUpperCase();
    text(ctx, `ANGLE : ${gl}`, X + 18, gy + 28, `600 15px ${FONT}`, COL.txt2);
    if (s.reliable && isFinite(gv)) {
      const isTrunk = gm === 'trunk';
      const maxA = isTrunk ? 110 : 180, ref = this.ref[k];
      const cx = X + 40, cy = gy + 226, R = 150;
      // angle a (deg) -> canvas point; trunk: 0 = vertical up, 90 = horizontal right; joints: 0..180 sweep
      const P2 = (a, r) => { const t = isTrunk ? (a * Math.PI) / 180 : (a * Math.PI) / 180 / 2; return [cx + r * Math.sin(t), cy - r * Math.cos(t)]; };
      if (isFinite(ref)) {
        const lo = Math.max(0, ref - 15), hi = Math.min(maxA, ref + 15);
        ctx.fillStyle = 'rgba(10,172,35,.28)'; ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let a = lo; a <= hi; a += 1) { const p = P2(a, R); ctx.lineTo(p[0], p[1]); }
        ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = COL.grid; ctx.lineWidth = 2; ctx.beginPath();
      for (let a = 0; a <= maxA; a += 2) { const p = P2(a, R); a ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
      ctx.stroke();
      line(ctx, [cx - 20, cy], [cx + R + 20, cy], COL.grid, 2);
      const dev = Math.abs(gv - ref); const c = !isFinite(dev) || dev <= 15 ? COL.good : dev <= 30 ? COL.warn : COL.bad;
      line(ctx, [cx, cy], P2(Math.min(gv, maxA), R - 4), c, 6); dot(ctx, [cx, cy], 7, COL.txt);
      text(ctx, `${fmt(gv)}°`, P - X - 18, gy + 96, `700 34px ${FONT}`, COL.txt, 'right');
      if (isFinite(ref)) {
        text(ctx, `départ ${fmt(ref)}°`, P - X - 18, gy + 124, `400 16px ${FONT}`, COL.txt2, 'right');
        ctx.fillStyle = 'rgba(10,172,35,.6)'; ctx.fillRect(P - X - 84, gy + 136, 12, 12);
        text(ctx, '±15°', P - X - 18, gy + 147, `400 16px ${FONT}`, COL.txt2, 'right');
      }
    } else {
      text(ctx, 'non mesuré', P / 2, gy + 135, `700 22px ${FONT}`, COL.txt2, 'center');
      text(ctx, 'membres cachés à la caméra', P / 2, gy + 165, `400 16px ${FONT}`, COL.txt2, 'center');
    }
    // live metrics
    const my = 566; card(ctx, X, my, P - 2 * X, 196);
    const rows = ex.overlay.filter((m) => m !== gm).slice(0, 2).map((m) => [`Angle ${METRIC_LABELS[m] || m}`, s.reliable && isFinite(F[m]?.[i]) ? `${fmt(F[m][i])}°` : '–']);
    if (s.view === 'face') rows.push(['Inclinaison barre (G/D)', `${F.tilt[i] > 0 ? '+' : ''}${fmt(F.tilt[i])}°`]);
    rows.push(['Tempo médian ↑ / ↓', isFinite(s.conc) ? `${fmt(s.conc, 1)} / ${fmt(s.ecc, 1)} s` : '–']);
    rows.push(['Vue caméra', s.view === 'face' ? 'de face' : s.view === 'profil' ? 'de profil' : '3/4']);
    rows.slice(0, 4).forEach(([l, v], j) => {
      const yy = my + 36 + j * 44;
      text(ctx, l, X + 18, yy + 6, `400 18px ${FONT}`, COL.txt2);
      text(ctx, v, P - X - 18, yy + 7, `700 21px ${FONT}`, COL.txt, 'right');
      if (j < 3) line(ctx, [X + 18, yy + 22], [P - X - 18, yy + 22], COL.grid, 1);
    });
    // trace of the gauge metric over the série
    const ty = 782; card(ctx, X, ty, P - 2 * X, 170);
    text(ctx, `${gl} SUR LA SÉRIE`, X + 18, ty + 28, `600 15px ${FONT}`, COL.txt2);
    if (s.reliable) {
      const a = s.start, b = s.end, x0p = X + 18, x1p = P - X - 18, y0p = ty + 44, y1p = ty + 154;
      const maxV = gm === 'trunk' ? 100 : 180;
      const Y = (v) => y1p - (Math.max(0, Math.min(maxV, v)) / maxV) * (y1p - y0p), Xp = (t) => x0p + (t / Math.max(1, b - a - 1)) * (x1p - x0p);
      const ref = this.ref[k];
      if (isFinite(ref)) { ctx.fillStyle = 'rgba(10,172,35,.18)'; ctx.fillRect(x0p, Y(Math.min(maxV, ref + 15)), x1p - x0p, Y(Math.max(0, ref - 15)) - Y(Math.min(maxV, ref + 15))); }
      for (const g of gm === 'trunk' ? [0, 45, 90] : [0, 90, 180]) { line(ctx, [x0p, Y(g)], [x1p, Y(g)], COL.grid, 1); text(ctx, `${g}°`, x1p, Y(g) - 3, `400 14px ${FONT}`, COL.txt2, 'right'); }
      ctx.strokeStyle = COL.blue; ctx.lineWidth = 2; ctx.beginPath();
      let started = false;
      for (let t = a; t <= Math.min(i, b - 1); t++) { const v = F[gm][t]; if (!isFinite(v)) continue; const p = [Xp(t - a), Y(v)]; started ? ctx.lineTo(...p) : ctx.moveTo(...p); started = true; }
      ctx.stroke();
      if (isFinite(F[gm][i])) dot(ctx, [Xp(Math.min(i, b - 1) - a), Y(F[gm][i])], 5, COL.blue);
    } else text(ctx, 'non mesuré', P / 2, ty + 100, `400 18px ${FONT}`, COL.txt2, 'center');
    // what to work on
    let yy = 990;
    text(ctx, 'À TRAVAILLER', X, yy, `600 15px ${FONT}`, COL.txt2); yy += 30;
    const flags = s.crits.filter((c) => c.measured).map((c) => ({ c, r: c.points / c.weight })).sort((a, b) => (a.r - b.r) || (b.c.weight - a.c.weight)).slice(0, 3);
    if (!s.reliable || !flags.length) {
      for (const t of [!s.reliable ? 'Membres cachés : série non notée.' : 'Pas assez de répétitions détectées.', `Conseil : ${s.ex.viewHelp}`]) yy = wrapText(ctx, t, X + 22, yy, P - 2 * X - 24, `400 17px ${FONT}`, COL.txt, 24, COL.txt2) + 8;
    } else for (const f of flags) {
      const col = f.r >= 0.8 ? COL.good : f.r >= 0.6 ? COL.warn : COL.bad;
      const t = f.r >= 0.8 ? f.c.c.tech.good?.(f.c.value) : f.c.c.tech.fault?.(f.c.value);
      yy = wrapText(ctx, t || f.c.label, X + 22, yy, P - 2 * X - 24, `400 17px ${FONT}`, COL.txt, 24, col) + 8;
    }
    text(ctx, 'Estimation de pose, 1 caméra · ±5–10°', X, 1250, `400 15px ${FONT}`, COL.txt2);
    ctx.restore();
  }
}

// ---------- drawing helpers ----------
function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function norm(v) { const n = Math.hypot(v[0], v[1]) || 1; return [v[0] / n, v[1] / n]; }
function statusColor(v, good, warn) { return v <= good ? COL.good : v <= warn ? COL.warn : COL.bad; }
function line(ctx, a, b, c, w) { if (!isFinite(a[0] + a[1] + b[0] + b[1])) return; ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
function dot(ctx, p, r, c) { if (!isFinite(p[0] + p[1])) return; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill(); }
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function card(ctx, x, y, w, h) { ctx.fillStyle = COL.card; rr(ctx, x, y, w, h, 14); ctx.fill(); }
function text(ctx, t, x, y, font, color, align = 'left') { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(t, x, y); ctx.textAlign = 'left'; }
function measure(ctx, t, font) { ctx.font = font; return ctx.measureText(t).width; }
function fitText(ctx, t, x, y, maxW, size, weight, color) { let s = size; while (s > 20 && measure(ctx, t, `${weight} ${s}px ${FONT}`) > maxW) s -= 2; text(ctx, t, x, y, `${weight} ${s}px ${FONT}`, color); }
function wrapText(ctx, t, x, y, maxW, font, color, lh, bullet) {
  ctx.font = font; const words = t.split(' '); let lineS = '', first = true;
  if (bullet) dot(ctx, [x - 14, y - 6], 6, bullet);
  for (const w of words) {
    const test = lineS ? lineS + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && lineS) { text(ctx, lineS, x, y, font, color); y += lh; lineS = w; first = false; } else lineS = test;
  }
  if (lineS) { text(ctx, lineS, x, y, font, color); y += lh; }
  return y;
}
function chip(ctx, p, t, color, font, align, sc = 1, pad = 6) {
  if (!isFinite(p[0] + p[1])) return;
  ctx.font = font; const w = ctx.measureText(t).width; const h = parseFloat(font.split(' ')[1]) * 1.15;
  const x = align === 'right' ? p[0] - w : align === 'center' ? p[0] - w / 2 : p[0];
  ctx.fillStyle = 'rgba(0,0,0,.68)'; rr(ctx, x - pad * sc, p[1] - h / 2 - pad * sc, w + 2 * pad * sc, h + 2 * pad * sc, 7 * sc); ctx.fill();
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(t, x, p[1] + 1); ctx.textBaseline = 'alphabetic';
}
function arc(ctx, c, p1, p2, color, r, sc) {
  if (!isFinite(c[0] + p1[0] + p2[0])) return;
  let a1 = Math.atan2(p1[1] - c[1], p1[0] - c[0]), a2 = Math.atan2(p2[1] - c[1], p2[0] - c[0]);
  let d = (a2 - a1 + Math.PI * 2) % (Math.PI * 2); if (d > Math.PI) { [a1, a2] = [a2, a1]; d = Math.PI * 2 - d; }
  ctx.lineWidth = 6 * sc; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.beginPath(); ctx.arc(c[0], c[1], r, a1, a1 + d); ctx.stroke();
  ctx.lineWidth = 3 * sc; ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(c[0], c[1], r, a1, a1 + d); ctx.stroke();
}

export { EXERCISES };
