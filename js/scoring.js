// Scoring: reps per série, criterion values, points, overall score and the findings used by the reports.
import { computeFeatures, detectReps, median, J } from './kinematics.js';
import { byId } from './exercises.js';
import { points } from './criteria.js';

const SIGNAL_LANDMARKS = {
  wristY: [J.lWr, J.rWr], wristActiveY: 'activeWrist', hipY: [J.lHip, J.rHip], shoulderY: [J.lSh, J.rSh],
  elbowActive: 'activeArm', noseY: [J.nose],
};

export function band(score) {
  if (score == null || !isFinite(score)) return { key: 'none', label: 'Non noté', color: '#969696' };
  if (score >= 80) return { key: 'good', label: 'Bien', color: '#0aac23' };
  if (score >= 60) return { key: 'warn', label: 'À améliorer', color: '#fbb315' };
  return { key: 'bad', label: 'À corriger', color: '#dc3c3d' };
}

function pickAutoSignal(F, inf) {
  let best = 'wristY', bestR = -1;
  for (const k of ['wristY', 'shoulderY', 'hipY']) {
    const v = []; for (let i = inf.start; i < inf.end; i++) if (isFinite(F[k][i])) v.push(F[k][i]);
    v.sort((a, b) => a - b);
    const r = v.length ? v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)] : 0;
    if (r > bestR) { bestR = r; best = k; }
  }
  return best;
}

export function scoreSerie(ex, F, inf, fps) {
  let signal = ex.rep.signal, first = ex.rep.first;
  if (signal === 'auto') signal = pickAutoSignal(F, inf);
  if (first === 'auto') {
    const a = inf.start + Math.round(fps * 0.3), seg = [];
    for (let i = inf.start; i < inf.end; i++) if (isFinite(F[signal][i])) seg.push(F[signal][i]);
    const m = median(seg); let s0 = 0, n0 = 0;
    for (let i = a; i < Math.min(inf.end, a + fps * 0.5); i++) if (isFinite(F[signal][i])) { s0 += F[signal][i]; n0++; }
    first = n0 && s0 / n0 >= m ? 'ecc' : 'conc';
  }
  // tracking quality of the landmarks that drive the rep signal
  let lms = SIGNAL_LANDMARKS[signal] || [J.lSh, J.rSh];
  if (lms === 'activeWrist') lms = [inf.activeWrist];
  if (lms === 'activeArm') lms = inf.activeWrist === J.lWr ? [J.lSh, J.lEl, J.lWr] : [J.rSh, J.rEl, J.rWr];
  const sigVis = lms.reduce((a, j) => a + inf.landmarkVis[j], 0) / lms.length;
  const reliable = sigVis >= 0.5;
  const reps = reliable ? detectReps(F[signal], inf, fps, { dir: ex.rep.dir, first }) : [];

  const crits = ex.criteria.map((c) => {
    const out = { c, id: c.id, label: c.label, weight: c.weight, measured: false, reason: '', value: NaN, points: NaN };
    if (!reliable) { out.reason = 'Suivi peu fiable (membres cachés)'; return out; }
    if (reps.length < c.minReps) { out.reason = reps.length ? `Au moins ${c.minReps} répétitions nécessaires` : 'Aucune répétition détectée'; return out; }
    if (c.view === 'face' && inf.view !== 'face') { out.reason = 'Nécessite une vidéo de face'; return out; }
    if (c.view === 'profil' && inf.view === 'face') { out.reason = 'Nécessite une vidéo de profil'; return out; }
    if (c.needs?.length) {
      const v = c.needs.reduce((a, j) => a + inf.landmarkVis[j], 0) / c.needs.length;
      if (v < 0.5) { out.reason = 'Partie du corps peu visible'; return out; }
    }
    let v;
    if (c.serie) v = c.serie(reps, F, { fps, inf });
    else {
      const vals = reps.map((r) => c.perRep(r, F, { fps, inf })).filter(isFinite);
      v = c.agg === 'max' ? Math.max(...vals) : c.agg === 'min' ? Math.min(...vals) : median(vals);
    }
    if (!isFinite(v)) { out.reason = 'Mesure impossible'; return out; }
    out.measured = true; out.value = v; out.points = points(c, v);
    out.perRep = c.perRep ? reps.map((r) => c.perRep(r, F, { fps, inf })) : null;
    return out;
  });
  const measuredW = crits.filter((x) => x.measured).reduce((a, x) => a + x.weight, 0);
  const got = crits.filter((x) => x.measured).reduce((a, x) => a + x.points, 0);
  const score = measuredW >= 30 && reps.length ? Math.round((100 * got) / measuredW) : null;
  const med = (k) => median(reps.map((r) => r[k]));
  return {
    exerciseId: ex.id, ex, start: inf.start, end: inf.end, view: inf.view, side: inf.side, signal, first, reliable, sigVis,
    reps, crits, score, measuredW, partial: score != null && measuredW < 60,
    conc: med('conc'), ecc: med('ecc'),
  };
}

export function analyze(pose, seriesDefs) {
  const { F, info, s2, s3 } = computeFeatures(pose, seriesDefs);
  const series = seriesDefs.map((sd, k) => (sd.exerciseId === 'skip' ? skipped(info[k]) : scoreSerie(byId(sd.exerciseId), F, info[k], pose.fps)));
  const scored = series.filter((s) => s.score != null);
  const repsTot = scored.reduce((a, s) => a + s.reps.length, 0);
  const overall = scored.length ? Math.round(scored.reduce((a, s) => a + s.score * s.reps.length, 0) / Math.max(1, repsTot)) : null;
  return { F, info, s2, s3, series, overall, findings: findings(series), repsTotal: series.reduce((a, s) => a + s.reps.length, 0) };
}

/** Compact numbers kept with each saved analysis (lists, history chart). */
export function summarize(A) {
  const active = A.series.filter((s) => !s.skipped);
  return {
    overall: A.overall, scores: A.series.map((s) => s.score), reps: A.repsTotal, nSeries: active.length,
    exerciseIds: [...new Set(active.map((s) => s.exerciseId))],
  };
}

function skipped(inf) {
  return { exerciseId: 'skip', ex: byId('generic'), skipped: true, start: inf.start, end: inf.end, view: inf.view, side: inf.side,
    signal: null, first: 'conc', reliable: false, sigVis: 0, reps: [], crits: [], score: null, measuredW: 0, partial: false, conc: NaN, ecc: NaN };
}

/** Merge criteria across séries into strengths and faults, ranked by points lost. */
export function findings(series) {
  const map = new Map();
  const scored = series.filter((s) => s.score != null);
  const repsTot = scored.reduce((a, s) => a + s.reps.length, 0) || 1;
  scored.forEach((s, k) => {
    for (const x of s.crits) {
      if (!x.measured) continue;
      const ratio = x.points / x.weight;
      const w = s.reps.length / repsTot;
      const e = map.get(x.id) || { id: x.id, label: x.label, wsum: 0, rsum: 0, lost: 0, worst: null, best: null, weight: 0, series: [] };
      e.wsum += w; e.rsum += ratio * w; e.lost += ((x.weight - x.points) / s.measuredW) * 100 * w; e.weight = Math.max(e.weight, x.weight);
      e.series.push(series.indexOf(s));
      if (!e.worst || ratio < e.worst.ratio) e.worst = { ratio, x, serie: series.indexOf(s) };
      if (!e.best || ratio > e.best.ratio) e.best = { ratio, x, serie: series.indexOf(s) };
      map.set(x.id, e);
    }
  });
  const all = [...map.values()].map((e) => ({ ...e, ratio: e.rsum / e.wsum }));
  const faults = all.filter((e) => e.ratio < 0.6).sort((a, b) => b.lost - a.lost);
  const watch = all.filter((e) => e.ratio >= 0.6 && e.ratio < 0.8).sort((a, b) => b.lost - a.lost);
  const strengths = all.filter((e) => e.ratio >= 0.8).sort((a, b) => b.weight - a.weight);
  // what to fix first: most points lost, whatever the band
  const issues = [...faults, ...watch].sort((a, b) => b.lost - a.lost);
  return { all, faults, watch, strengths, issues };
}

/** The rep whose primary value is the median of the série (used for key frames). */
export function medianRep(serie) {
  if (!serie.reps.length) return null;
  const r = [...serie.reps].sort((a, b) => a.rom - b.rom);
  return r[Math.floor(r.length / 2)];
}
