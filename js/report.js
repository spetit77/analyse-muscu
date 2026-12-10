// Report images (1600 px wide PNG): "Client" (plain words for beginners) and "Technique" (coach).
import { fmt } from './criteria.js';
import { band, medianRep } from './scoring.js';
import { METRIC_LABELS } from './exercises.js';
import { NLM, median } from './kinematics.js';

const FONT = 'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const C = {
  page: '#f4f4f1', card: '#ffffff', txt: '#191919', txt2: '#666666', line: '#e2e2de',
  good: '#0aac23', warn: '#fbb315', crit: '#dc3c3d', grey: '#969696',
  tintG: '#e7f6e9', tintB: '#e8f1fc', blue: '#257de0', orange: '#f47230', band: '#f1f1ee', grid: '#e6e6e2', axis: '#c9c9c4',
};
const W = 1600, M = 56, IN = W - 2 * M;
const statusCol = (r) => (r >= 0.8 ? C.good : r >= 0.6 ? C.warn : C.crit);
const statusLab = (r) => (r >= 0.8 ? 'Bon' : r >= 0.6 ? 'À améliorer' : 'À corriger');
const onCol = (col) => (col === C.warn ? C.txt : '#ffffff');
const VIEW_WORD = { profil: 'de profil', face: 'de face', 45: 'de 3/4', any: 'de profil' };
const lc = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
const joinFr = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} et ${a[a.length - 1]}`);
const isVisual = (c) => !c.tempo && c.id !== 'consistency';

// ---------------------------------------------------------------- drawing primitives
class Pen {
  constructor(ctx) { this.c = ctx; }
  f(size, weight = 400) { return `${weight} ${size}px ${FONT}`; }
  text(t, x, y, { size = 20, weight = 400, color = C.txt, align = 'left', base = 'top' } = {}) {
    const c = this.c; c.font = this.f(size, weight); c.fillStyle = color; c.textAlign = align; c.textBaseline = base; c.fillText(String(t), x, y);
  }
  w(t, size, weight = 400) { this.c.font = this.f(size, weight); return this.c.measureText(String(t)).width; }
  fit(t, size, maxW, weight = 400, min = 12) { let s = size; while (s > min && this.w(t, s, weight) > maxW) s -= 1; return s; }
  /** Shorten t with an ellipsis so it fits maxW at this size. */
  ell(t, size, maxW, weight = 400) { t = String(t); if (this.w(t, size, weight) <= maxW) return t; while (t.length > 1 && this.w(t + '…', size, weight) > maxW) t = t.slice(0, -1); return t.trimEnd() + '…'; }
  /** Text shrunk down to min, then ellipsized: never wider than maxW. */
  textFit(t, x, y, maxW, o = {}) { const size = this.fit(t, o.size || 20, maxW, o.weight || 400, o.min || 12); this.text(this.ell(t, size, maxW, o.weight || 400), x, y, { ...o, size }); }
  wrap(t, size, width, weight = 400) {
    const out = []; let line = '';
    for (const word of String(t).split(/\s+/).filter(Boolean)) {
      const tt = line ? `${line} ${word}` : word;
      if (this.w(tt, size, weight) > width && line) { out.push(line); line = word; } else line = tt;
    }
    if (line) out.push(line);
    return out;
  }
  para(x, y, t, size, width, o = {}) {
    const lh = o.lh || Math.round(size * 1.45);
    for (const ln of this.wrap(t, size, width, o.weight)) { this.text(ln, x, y, { size, ...o }); y += lh; }
    return y;
  }
  rr(x0, y0, x1, y1, r, fill) {
    const c = this.c; c.beginPath();
    if (c.roundRect) c.roundRect(x0, y0, x1 - x0, y1 - y0, r); else c.rect(x0, y0, x1 - x0, y1 - y0);
    c.fillStyle = fill; c.fill();
  }
  rect(x, y, w, h, fill) { this.c.fillStyle = fill; this.c.fillRect(x, y, w, h); }
  line(x0, y0, x1, y1, color, w = 1, dash = null) {
    const c = this.c; c.save(); c.strokeStyle = color; c.lineWidth = w; if (dash) c.setLineDash(dash);
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.restore();
  }
  dot(cx, cy, r, fill) { const c = this.c; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); }
  ring(cx, cy, r, w, frac, col) {
    const c = this.c; c.save(); c.lineWidth = w; c.lineCap = 'butt';
    c.strokeStyle = C.line; c.beginPath(); c.arc(cx, cy, r - w / 2, 0, Math.PI * 2); c.stroke();
    if (frac > 0) { c.strokeStyle = col; c.beginPath(); c.arc(cx, cy, r - w / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac)); c.stroke(); }
    c.restore();
  }
  chip(x, y, t, col, size = 19, h = 36, withDot = false) {
    const tw = this.w(t, size, 600); const padL = withDot ? 26 : 15;
    this.rr(x, y, x + tw + padL + 15, y + h, h / 2, col);
    if (withDot) this.dot(x + 15, y + h / 2, 5, onCol(col));
    this.text(t, x + padL, y + h / 2 + 1, { size, weight: 600, color: onCol(col), base: 'middle' });
    return x + tw + padL + 15;
  }
  check(cx, cy, r, col = C.good) {
    this.dot(cx, cy, r, col);
    const c = this.c; c.save(); c.strokeStyle = '#fff'; c.lineWidth = Math.max(3, r / 5); c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(cx - r * 0.45, cy + r * 0.02); c.lineTo(cx - r * 0.1, cy + r * 0.38); c.lineTo(cx + r * 0.5, cy - r * 0.35); c.stroke(); c.restore();
  }
  num(cx, cy, n, r, col) { this.dot(cx, cy, r, col); this.text(n, cx, cy + 1, { size: Math.round(r * 1.1), weight: 700, color: onCol(col), align: 'center', base: 'middle' }); }
  photo(img, crop, x, y, w, r = 14) {
    const [sx, sy, sw, sh] = crop; const h = Math.round((sh * w) / sw);
    const c = this.c; c.save(); c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
    c.clip(); c.drawImage(img, sx, sy, sw, sh, x, y, w, h); c.restore();
    return h;
  }
  photoH(crop, w) { return Math.round((crop[3] * w) / crop[2]); }
}

// ---------------------------------------------------------------- data preparation
function prepare(A, pose, record, settings) {
  const series = A.series;
  const active = series.filter((s) => !s.skipped);
  const scored = series.filter((s) => s.score != null);
  const totalReps = active.reduce((a, s) => a + s.reps.length, 0);
  const exCount = new Map();
  for (const s of active) {
    const e = exCount.get(s.ex.id) || { ex: s.ex, n: 0 };
    e.n += Math.max(1, s.reps.length);
    exCount.set(s.ex.id, e);
  }
  const exList = [...exCount.values()].sort((a, b) => b.n - a.n).map((e) => e.ex);
  const mainEx = exList[0] || series[0]?.ex;
  const mixed = exList.length > 1;
  const short = (n) => n.replace(/\s*\(.*?\)/g, '');
  const name = (k) => (mixed ? `S${k + 1} · ${short(series[k].ex.name)}` : `Série ${k + 1}`);
  const F = A.findings;
  const issues = F.issues.slice(0, 3).map((e) => {
    const sIdx = e.worst.serie; const s = series[sIdx];
    return { e, c: e.worst.x.c, x: e.worst.x, ratio: e.ratio, sIdx, rep: medianRep(s) };
  });
  const title = mixed ? exList.map((e) => short(e.name)).join(' + ') : mainEx?.name || 'Analyse';
  const date = new Date(record.createdAt || Date.now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return { A, pose, record, settings, series, active, scored, totalReps, mainEx, mixed, exList, name, F, issues, title, date };
}

/** Frame indices the report needs, so they can be fetched before drawing. */
export function framesNeeded(kind, A) {
  const out = new Set();
  if (kind === 'client') {
    const F = A.findings;
    const first = F.issues.slice(0, 3).find((e) => isVisual(e.worst.x.c));
    if (first) { const r = medianRep(A.series[first.worst.serie]); if (r) { out.add(r.start); out.add(r.turn); } }
  } else {
    A.series.slice(0, 6).forEach((s) => { const r = medianRep(s); out.add(r ? r.turn : Math.floor((s.start + s.end) / 2)); });
  }
  return [...out];
}

function personCrop(P, i, aspect = 1.3) {
  const { A, pose } = P; const Wv = pose.W, Hv = pose.H;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let j = 0; j < NLM; j++) {
    const o = (i * NLM + j) * 4; const x = A.s2[o], y = A.s2[o + 1];
    if (!isFinite(x) || !isFinite(y) || (pose.p2[o + 3] ?? 1) < 0.3) continue;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  if (!isFinite(x0)) return [0, 0, Wv, Hv];
  let bw = (x1 - x0) * 1.35 + 40, bh = (y1 - y0) * 1.25 + 40;
  if (bh / bw < aspect) bh = bw * aspect; else bw = bh / aspect;
  if (bw > Wv) { bw = Wv; bh = bw * aspect; }
  if (bh > Hv) { bh = Hv; bw = bh / aspect; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const x = Math.max(0, Math.min(Wv - bw, cx - bw / 2)), y = Math.max(0, Math.min(Hv - bh, cy - bh / 2));
  return [x, y, bw, bh];
}

// ---------------------------------------------------------------- shared blocks
function scoreCard(p, P, x0, y0, x1, y1, client) {
  const ov = P.A.overall; const b = band(ov);
  p.rr(x0, y0, x1, y1, 20, C.card);
  const r = client ? 84 : 78, cx = x0 + (client ? 120 : 112), cy = (y0 + y1) / 2;
  p.ring(cx, cy, r, client ? 18 : 16, ov == null ? 0 : ov / 100, b.color);
  p.text(ov == null ? '–' : ov, cx, cy - 8, { size: client ? 60 : 54, weight: 700, align: 'center', base: 'middle' });
  p.text(client ? 'sur 100' : '/ 100', cx, cy + (client ? 38 : 34), { size: 18, color: C.txt2, align: 'center', base: 'middle' });
  const tx = x0 + (client ? 232 : 214);
  p.text(client ? 'VOTRE SCORE' : 'SCORE D\'EXÉCUTION', tx, y0 + 34, { size: client ? 17 : 16, weight: 600, color: C.txt2 });
  p.chip(tx, y0 + (client ? 66 : 64), b.label, b.color, client ? 21 : 18, client ? 40 : 32, !client);
  if (client) {
    [[C.good, '80 et plus : bien'], [C.warn, '60 à 79 : à améliorer'], [C.crit, 'moins de 60 : à corriger']].forEach(([c, t], k) => {
      const yy = y0 + 128 + k * 26; p.rr(tx, yy + 4, tx + 14, yy + 18, 3, c); p.text(t, tx + 22, yy, { size: 17, color: C.txt2 });
    });
  } else {
    p.text(`${P.scored.length} série${P.scored.length > 1 ? 's' : ''} sur ${P.active.length} notée${P.scored.length > 1 ? 's' : ''}`, tx, y0 + 112, { size: 17, color: C.txt2 });
    p.text('pondérées par reps', tx, y0 + 136, { size: 17, color: C.txt2 });
    [[C.good, '80+'], [C.warn, '60–79'], [C.crit, '<60']].forEach(([c, t], k) => {
      const xx = tx + [0, 66, 150][k]; p.rr(xx, y0 + 172, xx + 14, y0 + 186, 3, c); p.text(t, xx + 19, y0 + 179, { size: 15, color: C.txt2, base: 'middle' });
    });
  }
}

function serieNote(P, k) {
  const s = P.series[k];
  if (s.skipped) return 'Série ignorée.';
  if (!s.reliable) return 'Pas notée : une partie du corps est cachée. Refilmez avec tout le corps visible.';
  if (!s.reps.length) return 'Pas notée : aucune répétition détectée.';
  if (s.score == null) return 'Pas notée : pas assez de critères mesurables.';
  const m = s.crits.filter((x) => x.measured).map((x) => ({ x, r: x.points / x.weight }));
  const worst = [...m].sort((a, b) => a.r - b.r || b.x.weight - a.x.weight)[0];
  if (s.score >= 80 || !worst || worst.r >= 0.8) {
    const best = [...m].sort((a, b) => b.r - a.r || b.x.weight - a.x.weight)[0];
    return `Très bien : ${lc(best?.x.c.simple.goodTitle || 'mouvement maîtrisé')}.`;
  }
  return `À travailler : ${worst.x.c.simple.short || lc(worst.x.label)}.`;
}

// ---------------------------------------------------------------- client report
function drawClient(p, P, imgs) {
  const { A, series } = P;
  p.rect(0, 0, W, p.c.canvas.height, C.page);
  // header
  p.text('VOTRE BILAN TECHNIQUE', M, 46, { size: 20, weight: 600, color: C.txt2 });
  p.textFit(P.title, M, 74, 960, { size: 58, weight: 700, min: 34 });
  const who = P.record.client ? `${P.record.client} · ` : '';
  p.para(M, 158, `${who}Analyse de votre vidéo du ${P.date} : ${P.active.length} série${P.active.length > 1 ? 's' : ''}, ${P.totalReps} répétition${P.totalReps > 1 ? 's' : ''}.`, 24, 980, { color: C.txt2 });
  scoreCard(p, P, 1060, 30, W - M, 250, true);

  // in short
  let y = 280;
  const strengths = P.F.strengths.slice(0, 3).map((e) => lc(e.best.x.c.simple.goodTitle || e.label));
  const shorts = P.issues.slice(0, 2).map((i) => i.c.simple.short || lc(i.c.label));
  let brief;
  if (A.overall == null) brief = `Nous n'avons pas pu noter cette vidéo : ${serieNote(P, 0).replace(/^Pas notée : /, '')} Conseil pour filmer : ${P.mainEx.viewHelp}`;
  else {
    brief = strengths.length ? `Vos points forts : ${joinFr(strengths)}. ` : 'Bonne base de travail. ';
    if (shorts.length === 1) brief += `Un réglage simple va vous faire progresser : ${shorts[0]}.`;
    else if (shorts.length > 1) brief += `Deux réglages simples vont vous faire progresser : ${shorts[0]} et ${shorts[1]}.`;
    else brief += 'Très belle exécution : continuez ainsi.';
  }
  const bl = p.wrap(brief, 23, IN - 72).length;
  const bh = 92 + bl * 33;
  p.rr(M, y, W - M, y + bh, 20, C.tintB); p.rect(M, y + 20, 7, bh - 40, C.blue);
  p.text('En bref', M + 36, y + 26, { size: 28, weight: 700 });
  p.para(M + 36, y + 68, brief, 23, IN - 72);
  y += bh + 30;

  // strengths
  const good = P.F.strengths.slice(0, 4);
  if (good.length) {
    const cw = Math.floor((IN - 64 - 3 * 24) / 4);
    const hs = good.map((e) => 76 + p.wrap(e.best.x.c.simple.goodText || '', 20, cw - 48).length * 29);
    const ch = Math.max(174, ...hs);
    p.rr(M, y, W - M, y + 116 + ch, 20, C.card);
    p.text('Ce que vous faites déjà bien', M + 32, y + 26, { size: 32, weight: 700 });
    good.forEach((e, j) => {
      const x0 = M + 32 + j * (cw + 24); const s = e.best.x.c.simple;
      p.rr(x0, y + 88, x0 + cw, y + 88 + ch, 16, C.tintG);
      p.check(x0 + 40, y + 128, 20);
      p.text(s.goodTitle || e.label, x0 + 72, y + 114, { size: p.fit(s.goodTitle || e.label, 22, cw - 90, 700, 16), weight: 700 });
      p.para(x0 + 24, y + 164, s.goodText || '', 20, cw - 48);
    });
    y += 116 + ch + 30;
  }

  // fixes
  if (P.issues.length) {
    p.text('À corriger en priorité', M, y, { size: 36, weight: 700 }); y += 66;
    let photoUsed = false;
    P.issues.forEach((it, n) => {
      const s = it.c.simple; const col = it.ratio < 0.6 ? C.crit : C.warn;
      const head = (y0) => { p.num(M + 52, y0 + 50, n + 1, 24, col); p.text(s.faultTitle || it.c.label, M + 92, y0 + 28, { size: p.fit(s.faultTitle || it.c.label, 32, IN - 130, 700, 22), weight: 700 }); };
      const seen = s.seen ? s.seen(it.x.value) : '';
      const ra = it.rep && imgs.get(it.rep.start), rb = it.rep && imgs.get(it.rep.turn);
      if (!photoUsed && isVisual(it.c) && ra && rb) {
        photoUsed = true;
        const y0 = y, pw = 330;
        const cropA = personCrop(P, ra.i), cropB = personCrop(P, rb.i);
        const ph = Math.max(p.photoH(cropA, pw), p.photoH(cropB, pw));
        // measure the explanation column first so the card fits
        const ex = M + 32 + 2 * pw + 110, ew = W - M - 36 - ex;
        let yy = y0 + 104 + 40;
        yy += p.wrap(seen, 21, ew).length * 30 + 18 + 40;
        yy += p.wrap(s.why || '', 21, ew).length * 30 + 18 + 44;
        for (const t of s.fix || []) yy += p.wrap(t, 21, ew - 38).length * 30 + 10;
        const tipLines = s.tip ? p.wrap(s.tip, 23, IN - 64 - 160) : [];
        const tipY = Math.max(yy + 14, y0 + 100 + ph + 84);
        const tipH = s.tip ? 48 + tipLines.length * 33 : 0;
        const y1 = tipY + tipH + 32;
        p.rr(M, y0, W - M, y1, 20, C.card); head(y0);
        p.photo(ra.img, cropA, M + 32, y0 + 100, pw); p.photo(rb.img, cropB, M + 32 + pw + 70, y0 + 100, pw);
        const met = it.c.metric; const F = A.F;
        const cap = (i) => (met && isFinite(F[met]?.[i]) ? `${METRIC_LABELS[met] || met} à environ ${Math.round(F[met][i])}°` : '');
        p.text('Début de la répétition', M + 32, y0 + 112 + ph, { size: 20, weight: 600 });
        p.text(cap(ra.i), M + 32, y0 + 140 + ph, { size: 18, color: C.txt2 });
        p.text('Point clé de la répétition', M + 32 + pw + 70, y0 + 112 + ph, { size: 20, weight: 600 });
        p.text(cap(rb.i), M + 32 + pw + 70, y0 + 140 + ph, { size: 18, color: C.txt2 });
        const ax = M + 32 + pw + 35, ay = y0 + 100 + ph / 2;
        p.line(ax - 22, ay, ax + 14, ay, col, 6);
        const c = p.c; c.beginPath(); c.moveTo(ax + 26, ay); c.lineTo(ax + 10, ay - 14); c.lineTo(ax + 10, ay + 14); c.closePath(); c.fillStyle = col; c.fill();
        yy = y0 + 104;
        p.text('Ce qu\'on voit', ex, yy, { size: 24, weight: 700 }); yy += 40;
        yy = p.para(ex, yy, seen, 21, ew, { lh: 30 }) + 18;
        p.text('Pourquoi c\'est important', ex, yy, { size: 24, weight: 700 }); yy += 40;
        yy = p.para(ex, yy, s.why || '', 21, ew, { lh: 30 }) + 18;
        p.text('Comment corriger', ex, yy, { size: 24, weight: 700 }); yy += 44;
        for (const t of s.fix || []) { p.check(ex + 13, yy + 15, 13, C.blue); yy = p.para(ex + 38, yy, t, 21, ew - 38, { lh: 30 }) + 10; }
        if (s.tip) tipBox(p, tipY, tipLines);
        y = y1 + 28;
      } else if (it.c.tempo) {
        const y0 = y; const tipLines = s.tip ? p.wrap(s.tip, 23, IN - 64 - 160) : [];
        const whyY = p.wrap(s.why || '', 22, IN - 80).length * 32;
        const barsY = y0 + 104 + whyY + 10;
        const tipY = barsY + 2 * 64 + 10;
        const y1 = tipY + (s.tip ? 48 + tipLines.length * 33 : 0) + 32;
        p.rr(M, y0, W - M, y1, 20, C.card); head(y0);
        p.para(M + 40, y0 + 96, s.why || '', 22, IN - 80, { color: C.txt2, lh: 32 });
        const v = it.x.value, goal = 2.0, bmax = Math.max(2.2, v * 1.1), bx0 = M + 40, bw = IN - 80 - 260 - 220;
        [['Aujourd\'hui', v, C.crit, v < 1 ? 'moins d\'une seconde' : `environ ${fmt(v, 1)} secondes`], ['Objectif', goal, C.good, 'environ 2 secondes']].forEach(([l, val, cc, note], k) => {
          const yy = barsY + k * 64;
          p.text(l, bx0, yy + 18, { size: 22, weight: 600, base: 'middle' });
          p.rr(bx0 + 170, yy, bx0 + 170 + bw, yy + 36, 18, C.line);
          p.rr(bx0 + 170, yy, bx0 + 170 + Math.max(36, (bw * val) / bmax), yy + 36, 18, cc);
          p.text(note, bx0 + 170 + bw + 20, yy + 18, { size: 21, base: 'middle' });
        });
        if (s.tip) tipBox(p, tipY, tipLines);
        y = y1 + 28;
      } else {
        const y0 = y; const body = `${seen} ${(s.fix || []).join(' ')}`.trim();
        const tipLines = s.tip ? p.wrap(s.tip, 23, IN - 64 - 160) : [];
        const bodyEnd = y0 + 94 + p.wrap(body, 22, IN - 80).length * 32;
        const y1 = bodyEnd + (s.tip ? 16 + 48 + tipLines.length * 33 : 0) + 32;
        p.rr(M, y0, W - M, y1, 20, C.card); head(y0);
        p.para(M + 40, y0 + 94, body, 22, IN - 80, { lh: 32 });
        if (s.tip) tipBox(p, bodyEnd + 16, tipLines);
        y = y1 + 28;
      }
    });
  }

  // séries at a glance
  const rowsH = 72, n = series.length;
  p.rr(M, y, W - M, y + 100 + rowsH * n, 20, C.card);
  p.text(n > 1 ? `Vos ${n} séries en un coup d'œil` : 'Votre série en un coup d\'œil', M + 32, y + 26, { size: 32, weight: 700 });
  series.forEach((s, k) => {
    const yy = y + 92 + k * rowsH; const b = band(s.score);
    p.dot(M + 50, yy + 28, 14, b.color);
    const nm = P.name(k);
    p.textFit(nm, M + 86, yy + 28, 320, { size: 24, weight: 600, min: 16, base: 'middle' });
    p.chip(M + 420, yy + 10, s.score != null ? `${s.score} / 100` : 'Non noté', b.color, 19);
    const note = serieNote(P, k);
    p.text(note, M + 600, yy + 28, { size: p.fit(note, 22, W - M - 32 - (M + 600), 400, 15), base: 'middle' });
    if (k < n - 1) p.line(M + 32, yy + rowsH - 8, W - M - 32, yy + rowsH - 8, C.line, 1);
  });
  y += 100 + rowsH * n + 28;

  // plan
  const items = [];
  if (P.issues.some((i) => i.c.simple.reduceLoad && i.ratio < 0.6)) items.push('Enlevez un peu de poids pour apprendre le bon geste.');
  for (const i of P.issues) if (i.c.simple.check && !items.includes(i.c.simple.check)) items.push(i.c.simple.check);
  if (!P.issues.length && A.overall != null) items.push('Continuez ainsi : vous pourrez augmenter la charge progressivement.');
  items.push(`Filmez-vous ${VIEW_WORD[P.mainEx?.view] || 'de profil'} à la prochaine séance pour comparer.`);
  const plan = items.slice(0, 5);
  p.rr(M, y, W - M, y + 100 + 62 * plan.length, 20, C.card);
  p.text('Votre plan pour la prochaine séance', M + 32, y + 26, { size: 32, weight: 700 });
  plan.forEach((t, k) => {
    const yy = y + 96 + k * 62;
    const c = p.c; c.save(); c.strokeStyle = C.txt; c.lineWidth = 3; c.beginPath(); c.roundRect ? c.roundRect(M + 37.5, yy + 1.5, 29, 29, 6) : c.rect(M + 37.5, yy + 1.5, 29, 29); c.stroke(); c.restore();
    p.text(t, M + 90, yy + 16, { size: p.fit(t, 24, IN - 130, 400, 16), base: 'middle' });
  });
  y += 100 + 62 * plan.length + 30;

  // footer
  const ex = P.mainEx; const crit = ex ? ex.criteria.map((c) => `${lc(c.label)} (${c.weight})`).join(', ') : '';
  const unscored = series.map((s, k) => (s.score == null && !s.skipped ? P.name(k) : null)).filter(Boolean);
  let foot = `Comment est calculé le score ? Sur 100 points, à partir de la vidéo : ${crit}. Les critères qu'on ne peut pas mesurer sur la vidéo ne comptent pas. `
    + 'Les angles sont estimés avec une seule caméra (marge d\'environ 5 à 10°).';
  if (unscored.length) foot += ` Non noté : ${unscored.join(', ')}.`;
  if (P.settings.coach) foot += ` Bilan préparé par ${P.settings.coach}.`;
  y = p.para(M, y, foot, 18, IN, { color: C.txt2 });
  return y + 40;
}

function tipBox(p, y, lines) {
  const h = 48 + lines.length * 33 - 14;
  p.rr(M + 32, y, W - M - 32, y + h, 16, C.tintB);
  p.text('Astuce', M + 60, y + 24 + 4, { size: 23, weight: 700, color: C.blue, base: 'middle' });
  lines.forEach((ln, k) => p.text(ln, M + 160, y + 28 + k * 33, { size: 23, base: 'middle' }));
}

// ---------------------------------------------------------------- technical report
function drawTech(p, P, imgs) {
  const { A, pose, series } = P;
  p.rect(0, 0, W, p.c.canvas.height, C.page);
  p.text('RAPPORT D\'EXÉCUTION DU MOUVEMENT', M, 48, { size: 20, weight: 600, color: C.txt2 });
  p.textFit(P.title, M, 76, 990, { size: 52, weight: 700, min: 30 });
  const load = P.record.load ? `Charge : ${fmt(+P.record.load, (+P.record.load) % 1 ? 1 : 0)} ${P.record.unit || 'kg'}` : null;
  const sub = [P.record.client || null, P.date, `${P.active.length} série${P.active.length > 1 ? 's' : ''}`, `${P.totalReps} reps suivies`,
    `${fmt(pose.duration, 1)} s à ${Math.round(pose.fps)} images/s`, load].filter(Boolean).join('  ·  ');
  p.wrap(sub, 20, 1000).forEach((ln, k) => p.text(ln, M, 152 + k * 28, { size: 20, color: C.txt2 }));
  if (P.record.notes) p.para(M, 152 + p.wrap(sub, 20, 1000).length * 28 + 4, `Note : ${P.record.notes}`, 18, 1000, { color: C.txt2, lh: 26 });
  scoreCard(p, P, 1100, 32, W - M, 232, false);

  // key numbers
  let y = 260;
  const keyE = [...P.F.issues, ...P.F.strengths].slice(0, 4);
  if (keyE.length) {
    const cw = (IN - 3 * 24) / 4;
    keyE.forEach((e, j) => {
      const x0 = M + j * (cw + 24); const c = e.worst.x.c;
      const vals = series.flatMap((s) => s.crits.filter((x) => x.id === e.id && x.measured).map((x) => x.value));
      const lo = Math.min(...vals), hi = Math.max(...vals);
      const val = fmt(lo, c.dec) === fmt(hi, c.dec) ? `${fmt(lo, c.dec)}${c.unit}` : `${fmt(lo, c.dec)}–${fmt(hi, c.dec)}${c.unit}`;
      const col = statusCol(e.ratio);
      p.rr(x0, y, x0 + cw, y + 170, 18, C.card); p.rect(x0, y + 18, 6, 134, col);
      p.text(e.label.toUpperCase(), x0 + 28, y + 22, { size: p.fit(e.label.toUpperCase(), 16, cw - 150, 600, 11), weight: 600, color: C.txt2 });
      p.text(val, x0 + 28, y + 48, { size: p.fit(val, 50, cw - 50, 700, 28), weight: 700 });
      p.text(`cible ${c.higherBetter ? '≥' : '≤'} ${fmt(c.best, c.dec)}${c.unit}`, x0 + 28, y + 122, { size: 18, color: C.txt2 });
      p.text(statusLab(e.ratio), x0 + cw - 22, y + 24, { size: 16, weight: 600, color: C.txt, align: 'right' });
      p.dot(x0 + cw - 30 - p.w(statusLab(e.ratio), 16, 600), y + 34, 6, col);
    });
    y += 200;
  }

  // chart A: key angle over time
  const allSame = new Set(P.active.map((s) => s.ex.gauge)).size <= 1;
  const gm = P.mainEx?.gauge || 'trunk';
  p.rr(M, y, W - M, y + 520, 18, C.card);
  p.text(allSame ? `Angle ${METRIC_LABELS[gm] === 'buste' ? 'du buste' : `: ${METRIC_LABELS[gm] || gm}`} à chaque rep` : 'Angle clé à chaque rep', M + 28, y + 22, { size: 28, weight: 700 });
  p.text('Les points marquent le point clé de chaque rep ; la bande verte couvre ±15° autour de la position de départ.', M + 28, y + 62, { size: 19, color: C.txt2 });
  chartAngle(p, P, M + 28, y + 100, IN - 56, 400);
  y += 550;

  // charts B + C
  const half = (IN - 24) / 2;
  const focus = P.F.issues[0] || [...P.F.all].sort((a, b) => a.ratio - b.ratio)[0];
  p.rr(M, y, M + half, y + 600, 18, C.card);
  p.text('Tempo par série', M + 28, y + 22, { size: 28, weight: 700 });
  const eccs = P.active.filter((s) => s.reps.length).map((s) => s.ecc);
  const tempoNote = eccs.length && median(eccs) < 1.2 ? 'Durée médiane de chaque phase : le retour est trop rapide.' : 'Durée médiane de chaque phase, par série.';
  p.text(tempoNote, M + 28, y + 62, { size: 19, color: C.txt2 });
  chartTempo(p, P, M + 28, y + 110, half - 56, 460);
  const x2 = M + half + 24;
  p.rr(x2, y, W - M, y + 600, 18, C.card);
  if (focus) {
    const fc = focus.worst.x.c;
    p.text(focus.label, x2 + 28, y + 22, { size: p.fit(focus.label, 28, half - 56, 700, 18), weight: 700 });
    p.text(`Valeur médiane par série · cible ${fc.higherBetter ? '≥' : '≤'} ${fmt(fc.best, fc.dec)}${fc.unit}`, x2 + 28, y + 62, { size: 19, color: C.txt2 });
    chartFocus(p, P, focus, x2 + 28, y + 110, half - 56, 460);
  } else p.text('Aucun critère mesuré.', x2 + 28, y + 22, { size: 24, weight: 700 });
  y += 630;

  // table
  const n = series.length;
  p.rr(M, y, W - M, y + 140 + n * 66, 18, C.card);
  p.text('Détail par série', M + 28, y + 22, { size: 28, weight: 700 });
  const tx = M + 28, ty = y + 80;
  const cols = [['Série', 0], ['Exercice', 130], ['Vue', 520], ['Reps', 640], ['Montée / retour', 730], ['Angle départ → point clé', 930], ['Score', 1220]];
  cols.forEach(([nm, cx]) => p.text(nm.toUpperCase(), tx + cx, ty, { size: 15, weight: 600, color: C.txt2 }));
  p.line(tx, ty + 30, W - M - 28, ty + 30, C.line, 2);
  series.forEach((s, i) => {
    const yy = ty + 48 + i * 66; const o = { size: 21 };
    p.text(`S${i + 1}`, tx, yy + 4, { ...o, weight: 600 });
    p.textFit(s.ex.name, tx + 130, yy + 4, 370, { size: 21, min: 14 });
    p.text(s.skipped ? '–' : s.view === 'face' ? 'face' : s.view === 'profil' ? 'profil' : '3/4', tx + 520, yy + 4, o);
    p.text(s.skipped ? '–' : s.reps.length, tx + 640, yy + 4, o);
    p.text(s.reps.length ? `${fmt(s.conc, 1)} / ${fmt(s.ecc, 1)} s` : 'n/d', tx + 730, yy + 4, { ...o, color: s.reps.length ? C.txt : C.txt2 });
    const g = s.ex.gauge, F = A.F;
    if (s.reliable && s.reps.length) {
      const a = median(s.reps.map((r) => F[g][r.start])), b = median(s.reps.map((r) => F[g][r.turn]));
      p.text(`${METRIC_LABELS[g] || g} ${Math.round(a)}° → ${Math.round(b)}°`, tx + 930, yy + 4, o);
    } else p.text('n/d', tx + 930, yy + 4, { ...o, color: C.txt2 });
    const b = band(s.score);
    p.chip(tx + 1220, yy, s.score != null ? `${s.score}  ${b.label}` : s.skipped ? 'ignorée' : 'n/d  À refilmer', b.color, 17, 32, true);
    if (i < n - 1) p.line(tx, yy + 50, W - M - 28, yy + 50, C.line, 1);
  });
  y += 140 + n * 66 + 30;

  // score breakdown
  const shown = series.map((s, k) => ({ s, k })).filter((o) => !o.s.skipped).slice(0, 6);
  const crits = []; const seen = new Set();
  for (const { s } of shown) for (const x of s.crits) if (!seen.has(x.id)) { seen.add(x.id); crits.push(x.c); }
  const bh = 160 + crits.length * 58 + 50;
  p.rr(M, y, W - M, y + bh, 18, C.card);
  p.text('Comment le score est calculé', M + 28, y + 22, { size: 28, weight: 700 });
  p.text('Points par critère. Barres : vert ≥80 % des points, orange 60–79 %, rouge sous 60 %. « – » : non mesurable sur cette vidéo.', M + 28, y + 62, { size: 19, color: C.txt2 });
  const bx = M + 28, by = y + 112, cx0 = 610, cwid = Math.floor((W - M - 28 - (bx + cx0)) / Math.max(1, shown.length));
  const barW = Math.min(100, cwid - 56);
  p.text('CRITÈRE (MAX)', bx, by, { size: 15, weight: 600, color: C.txt2 });
  shown.forEach(({ k }, j) => p.text(P.mixed ? `S${k + 1}` : `SÉRIE ${k + 1}`, bx + cx0 + j * cwid, by, { size: 14, weight: 600, color: C.txt2 }));
  p.line(bx, by + 28, W - M - 28, by + 28, C.line, 2);
  crits.forEach((c, i) => {
    const yy = by + 42 + i * 58;
    p.text(`${c.label} (${c.weight})`, bx, yy, { size: p.fit(`${c.label} (${c.weight})`, 19, cx0 - 20, 600, 14), weight: 600 });
    p.text(c.target(c), bx, yy + 26, { size: p.fit(c.target(c), 15, cx0 - 20, 400, 11), color: C.txt2 });
    shown.forEach(({ s }, j) => {
      const xx = bx + cx0 + j * cwid; const x = s.crits.find((q) => q.id === c.id);
      if (!x) return;
      if (!x.measured) { p.text('–', xx, yy, { size: 19, color: C.txt2 }); return; }
      const fr = x.points / x.weight;
      p.text(Math.round(x.points), xx, yy, { size: 19, weight: 700 });
      p.rr(xx + 38, yy + 9, xx + 38 + barW, yy + 17, 4, C.line);
      if (x.points > 0.3) p.rr(xx + 38, yy + 9, xx + 38 + Math.max(8, barW * fr), yy + 17, 4, statusCol(fr));
    });
  });
  const ty2 = by + 42 + crits.length * 58 + 4;
  p.line(bx, ty2 - 8, W - M - 28, ty2 - 8, C.line, 2);
  p.text('Total (sur 100, critères mesurés)', bx, ty2 + 4, { size: 21, weight: 700 });
  shown.forEach(({ s }, j) => { const b = band(s.score); p.chip(bx + cx0 + j * cwid, ty2, s.score != null ? `${s.score}` : 'n/d', b.color, 17, 32, true); });
  y += bh + 30;

  // key frames
  const kf = series.slice(0, 6).map((s, k) => { const r = medianRep(s); return { k, s, f: imgs.get(r ? r.turn : Math.floor((s.start + s.end) / 2)) }; }).filter((o) => o.f);
  if (kf.length) {
    const fw = Math.min(300, Math.floor((IN - 56 - (kf.length - 1) * 16) / kf.length));
    const fh = Math.round(fw * 1.3);
    p.rr(M, y, W - M, y + 160 + fh, 18, C.card);
    p.text('Le point clé d\'une rep, pour chaque série', M + 28, y + 22, { size: 28, weight: 700 });
    p.text('Images de la vidéo annotée : squelette, angles mesurés et trajectoire (bleu).', M + 28, y + 62, { size: 19, color: C.txt2 });
    kf.forEach(({ k, s, f }, j) => {
      const x0 = M + 28 + j * (fw + 16);
      p.photo(f.img, personCrop(P, f.i), x0, y + 104, fw, 12);
      const lab = `${P.name(k)}${s.score != null ? ` · ${s.score}` : ''}`;
      p.textFit(lab, x0, y + 114 + fh, fw, { size: 18, weight: 600, min: 14 });
    });
    y += 160 + fh + 30;
  }

  // cues
  const cues = [];
  for (const it of P.issues) {
    const c = it.c; const where = it.e.series.filter((k) => { const x = series[k].crits.find((q) => q.id === c.id); return x && x.points / x.weight < 0.8; }).map((k) => `S${k + 1}`);
    const fault = c.tech.fault ? c.tech.fault(it.x.value) : `${c.label} : ${fmt(it.x.value, c.dec)}${c.unit}`;
    cues.push([`${c.label}.`, `${fault}${where.length ? ` (${where.join(', ')})` : ''}. ${c.tech.fix || ''}`.trim()]);
  }
  const keep = P.F.strengths.slice(0, 4).map((e) => e.best.x.c.tech.good?.(e.best.x.value)).filter(Boolean);
  if (keep.length) cues.push(['Garder ce qui marche.', `${keep.join(' ; ')}.`]);
  const refilm = series.map((s, k) => (!s.skipped && (s.score == null) ? `S${k + 1}` : null)).filter(Boolean);
  if (refilm.length) cues.push([`Refilmer ${refilm.join(', ')}.`, `Série non notée (membres cachés ou trop peu de reps). ${P.mainEx.viewHelp}`]);
  const viewMiss = new Map();
  for (const s of P.active) for (const x of s.crits) if (!x.measured && /Nécessite/.test(x.reason)) viewMiss.set(x.label, x.reason.replace('Nécessite une vidéo ', ''));
  if (viewMiss.size) {
    const byView = {}; for (const [l, v] of viewMiss) (byView[v] ||= []).push(lc(l));
    cues.push(['Compléter avec un autre angle.', Object.entries(byView).map(([v, ls]) => `Pour mesurer ${joinFr(ls)}, ajoutez une vidéo ${v}.`).join(' ')]);
  }
  if (cues.length) {
    const hw = (h) => p.w(h, 22, 700);
    let hh = 80;
    for (const [h, b] of cues) { const first = p.wrap(b, 20, IN - 84 - 40 - hw(h) - 10); const rest = first.length > 1 ? p.wrap(first.slice(1).join(' '), 20, IN - 84 - 40) : []; hh += 34 + rest.length * 29 + 26; }
    p.rr(M, y, W - M, y + hh + 10, 18, C.card);
    p.text('À changer à la prochaine séance', M + 28, y + 22, { size: 28, weight: 700 });
    let yy = y + 80;
    cues.forEach(([h, b], i) => {
      p.num(M + 46, yy + 18, i + 1, 18, C.txt);
      p.text(h, M + 84, yy + 2, { size: 22, weight: 700 });
      const lines = p.wrap(b, 20, IN - 84 - 40 - hw(h) - 10);
      const rest = lines.length > 1 ? p.wrap(lines.slice(1).join(' '), 20, IN - 84 - 40) : [];
      p.text(lines[0] || '', M + 84 + hw(h) + 10, yy + 4, { size: 20 });
      rest.forEach((ln, k) => p.text(ln, M + 84, yy + 34 + k * 29, { size: 20 }));
      yy += 34 + rest.length * 29 + 26;
    });
    y += hh + 40;
  }

  // footer
  const foot = [
    `Méthode : MediaPipe Pose (modèle ${pose.precision || 'full'}) sur ${pose.n} images, une seule caméra. Angles = estimations 3D (±5–10°) ; tempo mesuré à partir du mouvement des repères.`,
    'Valeur d\'un critère = médiane sur les reps de la série. Un critère non mesurable (vue de caméra, membres cachés) est retiré du calcul, et le score est ramené sur 100.',
    `Score d'exécution = moyenne des séries notées, pondérée par le nombre de reps (${A.overall ?? 'n/d'}/100).${P.settings.coach ? ` Analyse : ${P.settings.coach}.` : ''}`,
  ];
  for (const t of foot) y = p.para(M, y, t, 17, IN, { color: C.txt2, lh: 26 });
  return y + 40;
}

// ---------------------------------------------------------------- charts
function chartAngle(p, P, x, y, w, h) {
  const { A, pose, series } = P; const fps = pose.fps, tmax = pose.n / fps;
  const trunkOnly = P.active.every((s) => s.ex.gauge === 'trunk');
  const ymax = trunkOnly ? 110 : 180;
  const ticks = trunkOnly ? [[0, '0° debout'], [30, '30°'], [60, '60°'], [90, '90° à plat']] : [[0, '0°'], [45, '45°'], [90, '90°'], [135, '135°'], [180, '180°']];
  const L = x + 100, R = x + w - 6, T = y + 44, B = y + h - 40;
  const X = (t) => L + (t / tmax) * (R - L), Y = (v) => B - (Math.max(0, Math.min(ymax, v)) / ymax) * (B - T);
  series.forEach((s, k) => { if (k % 2 === 0) p.rect(X(s.start / fps), T - 40, X(s.end / fps) - X(s.start / fps), B - T + 40, C.band); });
  for (const [v, l] of ticks) { p.line(L, Y(v), R, Y(v), C.grid, 1); p.text(l, L - 12, Y(v), { size: 15, color: C.txt2, align: 'right', base: 'middle' }); }
  const c = p.c;
  series.forEach((s, k) => {
    const xa = X(s.start / fps), xb = X(s.end / fps), xm = (xa + xb) / 2;
    let lab = P.name(k); if (!allGaugeSame(P)) lab += ` · ${METRIC_LABELS[s.ex.gauge] || s.ex.gauge}`;
    if (p.w(lab, 15, 600) > xb - xa - 8) lab = `S${k + 1}`;
    p.text(lab, xm, T - 34, { size: 15, weight: 600, align: 'center' });
    if (s.skipped || !s.reliable) { p.text(s.skipped ? 'ignorée' : 'non mesuré', xm, (T + B) / 2, { size: 15, color: C.txt2, align: 'center', base: 'middle' }); return; }
    const arr = A.F[s.ex.gauge]; if (!arr) return;
    const ref = median(s.reps.map((r) => arr[r.start]));
    if (isFinite(ref)) { c.fillStyle = 'rgba(10,172,35,0.12)'; c.fillRect(xa, Y(ref + 15), xb - xa, Y(ref - 15) - Y(ref + 15)); }
    const a2 = s.start + Math.min(Math.round(fps * 0.3), Math.floor((s.end - s.start) / 6));
    c.save(); c.strokeStyle = C.blue; c.lineWidth = 2.2; c.lineJoin = 'round'; c.beginPath(); let st = false;
    for (let i = a2; i < s.end; i++) { const v = arr[i]; if (!isFinite(v)) continue; const px = X((i + 0.5) / fps), py = Y(v); st ? c.lineTo(px, py) : c.moveTo(px, py); st = true; }
    c.stroke(); c.restore();
    for (const r of s.reps) { const v = arr[r.turn]; if (!isFinite(v)) continue; p.dot(X((r.turn + 0.5) / fps), Y(v), 8, '#fff'); p.dot(X((r.turn + 0.5) / fps), Y(v), 6, C.blue); }
  });
  p.line(L, B, R, B, C.axis, 1);
  const step = tmax > 120 ? 20 : tmax > 60 ? 10 : tmax > 20 ? 5 : 2;
  for (let t = 0; t <= tmax + 1e-6; t += step) { p.line(X(t), B, X(t), B + 5, C.axis, 1); p.text(`${t}`, X(t), B + 9, { size: 14, color: C.txt2, align: 'center' }); }
  p.text('temps (s)', R, B + 9, { size: 14, color: C.txt2, align: 'right' });
}
function allGaugeSame(P) { return new Set(P.active.map((s) => s.ex.gauge)).size <= 1; }

function chartTempo(p, P, x, y, w, h) {
  const { series } = P; const n = series.length;
  const ph = P.mainEx?.phases || { conc: 'MONTÉE', ecc: 'DESCENTE' };
  const target = P.mainEx?.criteria.find((c) => c.tempo)?.best ?? 1.5;
  const vals = series.flatMap((s) => (s.reps.length ? [s.conc, s.ecc] : [])).filter(isFinite);
  const ymax = Math.max(target * 1.25, ...vals.map((v) => v * 1.18), 1);
  const L = x + 54, R = x + w, T = y + 44, B = y + h - 50;
  const Y = (v) => B - (v / ymax) * (B - T);
  // legend
  p.rr(x, y, x + 14, y + 14, 3, C.blue); p.text(cap(ph.conc), x + 20, y + 7, { size: 15, color: C.txt, base: 'middle' });
  const lx = x + 34 + p.w(cap(ph.conc), 15); p.rr(lx, y, lx + 14, y + 14, 3, C.orange); p.text(cap(ph.ecc), lx + 20, y + 7, { size: 15, color: C.txt, base: 'middle' });
  const tstep = ymax > 3 ? 1 : 0.5;
  for (let v = 0; v <= ymax + 1e-6; v += tstep) { p.line(L, Y(v), R, Y(v), C.grid, 1); p.text(`${fmt(v, 1)} s`, L - 8, Y(v), { size: 14, color: C.txt2, align: 'right', base: 'middle' }); }
  const gw = (R - L) / n, bw = Math.min(46, gw * 0.32);
  const c = p.c;
  const bar = (x0, v, col) => { const y0 = Y(v); c.beginPath(); c.roundRect ? c.roundRect(x0, y0, bw, B - y0, [4, 4, 0, 0]) : c.rect(x0, y0, bw, B - y0); c.fillStyle = col; c.fill(); };
  series.forEach((s, k) => {
    const cx = L + gw * (k + 0.5);
    const lab = n > 6 ? `S${k + 1}` : `Série ${k + 1}`;
    p.text(lab, cx, B + 10, { size: 14, color: C.txt2, align: 'center' });
    if (!s.reps.length) { p.text('n/d', cx, B - 14, { size: 14, color: C.txt2, align: 'center' }); return; }
    bar(cx - bw - 1, s.conc, C.blue); bar(cx + 1, s.ecc, C.orange);
    p.text(`${fmt(s.ecc, 1)} s`, cx + 1 + bw / 2, Y(s.ecc) - 6, { size: 14, color: C.txt, align: 'center', base: 'bottom' });
  });
  p.line(L, Y(target), R, Y(target), C.txt, 1.4, [6, 5]);
  p.text(`objectif ${ph.ecc.toLowerCase()} ${fmt(target, 1)} s`, R, Y(target) - 4, { size: 14, color: C.txt, align: 'right', base: 'bottom' });
  p.line(L, B, R, B, C.axis, 1);
}

function chartFocus(p, P, focus, x, y, w, h) {
  const { series } = P; const c0 = focus.worst.x.c;
  const rows = series.map((s, k) => ({ k, x: s.crits.find((q) => q.id === focus.id) })).filter((r) => r.x);
  const vals = rows.filter((r) => r.x.measured).map((r) => r.x.value);
  let lo = Math.min(c0.best, c0.worst, ...vals), hi = Math.max(c0.best, c0.worst, ...vals);
  const pad = (hi - lo) * 0.12 || 1; lo = Math.max(0, lo - pad); hi += pad;
  const L = x + 120, R = x + w - 70, T = y + 30, B = y + h - 50;
  const X = (v) => L + ((v - lo) / (hi - lo)) * (R - L);
  const rh = Math.min(64, (B - T) / Math.max(1, rows.length));
  // target zone
  const za = c0.higherBetter ? X(c0.best) : L, zb = c0.higherBetter ? R : X(c0.best);
  const cc = p.c; cc.fillStyle = 'rgba(10,172,35,0.10)'; cc.fillRect(za, T - 10, zb - za, rows.length * rh + 10);
  p.text(`cible ${c0.higherBetter ? '≥' : '≤'} ${fmt(c0.best, c0.dec)}${c0.unit}`, (za + zb) / 2, T - 16, { size: 14, color: C.txt, align: 'center', base: 'bottom' });
  // ticks
  const span = hi - lo; const raw = span / 5; const mag = 10 ** Math.floor(Math.log10(raw)); const st = [1, 2, 5, 10].map((m) => m * mag).find((s) => span / s <= 6) || raw;
  for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) {
    p.line(X(v), T - 10, X(v), T + rows.length * rh, C.grid, 1);
    p.text(`${fmt(v, st < 1 ? 1 : 0)}${c0.unit.trim() === '%' ? ' %' : c0.unit.trim() === 's' ? ' s' : '°'}`, X(v), T + rows.length * rh + 8, { size: 14, color: C.txt2, align: 'center' });
  }
  rows.forEach(({ k, x }, i) => {
    const cy = T + i * rh + rh / 2;
    p.text(P.mixed ? `S${k + 1}` : `Série ${k + 1}`, x0of(L), cy, { size: 16, weight: 600, align: 'right', base: 'middle' });
    if (!x.measured) { p.text('non mesuré', L + 8, cy, { size: 15, color: C.txt2, base: 'middle' }); return; }
    const col = statusCol(x.points / x.weight);
    p.line(L, cy, X(x.value), cy, C.line, 2);
    p.dot(X(x.value), cy, 10, '#fff'); p.dot(X(x.value), cy, 8, col);
    p.text(`${fmt(x.value, c0.dec)}${c0.unit}`, X(x.value) + 16, cy, { size: 16, weight: 600, base: 'middle' });
  });
  function x0of(Lx) { return Lx - 14; }
}

// ---------------------------------------------------------------- public API
/**
 * Render a report. frames: Map(frameIndex -> { img, i }) fetched beforehand (see framesNeeded).
 * Returns a canvas 1600 px wide.
 */
export function renderReport(kind, { A, pose, record, settings, frames = new Map() }) {
  const P = prepare(A, pose, record, settings);
  const draw = kind === 'client' ? drawClient : drawTech;
  // pass 1 measures the height on a small canvas, pass 2 draws for real
  const probe = document.createElement('canvas'); probe.width = W; probe.height = 10;
  const H = Math.ceil(draw(new Pen(probe.getContext('2d')), P, frames));
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = Math.min(16000, H);
  draw(new Pen(canvas.getContext('2d')), P, frames);
  return canvas;
}
