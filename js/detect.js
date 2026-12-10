// Exercise recognition. Each série (camera shot) is described by how the body is placed and what moves,
// then compared with a short signature per exercise. It uses the same measurements as the scoring
// (kinematics.js) and runs in a few milliseconds once the pose is extracted. The user can always correct it.
import { computeFeatures, detectSeries, J } from './kinematics.js';

// ---------- memberships (0..1). An unknown measurement (hidden limb) gives NaN and is left out. ----------
const up = (x, a, b) => (!Number.isFinite(x) ? NaN : x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a));
const down = (x, a, b) => (!Number.isFinite(x) ? NaN : 1 - up(x, a, b));
const between = (x, a, b, c, d) => (!Number.isFinite(x) ? NaN : Math.min(up(x, a, b), down(x, c, d)));

let lastFactors = null; // kept for explain()
/**
 * Combine [membership, weight] pairs: weighted geometric mean, pulled down by the worst factor, so that one
 * clear mismatch rules an exercise out even when everything else fits. Unknown factors are left out, and the
 * score shrinks with the share of the signature that could be checked.
 */
function fit(...f) {
  lastFactors = f;
  let s = 0, w = 0, all = 0, worst = 1;
  for (const [v, wt = 1] of f) {
    all += wt; if (!Number.isFinite(v)) continue;
    const x = Math.max(0.02, v); s += wt * Math.log(x); w += wt; worst = Math.min(worst, x ** Math.min(1, wt));
  }
  if (!w) return 0;
  return Math.exp(s / w) ** 0.6 * worst ** 0.4 * (0.4 + 0.6 * (w / all));
}

// ---------- description of one série ----------
// Body-relative measures come from the 3D landmarks (MediaPipe world landmarks, metres, y down): they do not
// depend on the camera angle and are expressed in torso lengths, "up" positive. Movements of the whole body
// (rising in a pull-up, going down in a dip) only exist in the image, in a body size measured in the image.
function describe(F, inf, s2, s3, fps) {
  const skip = Math.min(Math.round(fps * 0.3), Math.floor((inf.end - inf.start) / 6)); // tracking settles after a cut
  const a = inf.start + skip, b = inf.end - 1, len = b - a + 1;
  const stats = (v) => {
    v = v.filter(Number.isFinite).sort((x, y) => x - y);
    const p = (q) => (v.length ? v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))] : NaN);
    return { p10: p(0.1), p50: p(0.5), p90: p(0.9), spread: p(0.9) - p(0.1), n: v.length };
  };
  const D = (fn) => { const v = new Array(len); for (let i = 0; i < len; i++) v[i] = fn(a + i); return stats(v); };
  const S = (arr) => D((i) => arr[i]);
  const vis = (ids) => ids.reduce((t, j) => t + inf.landmarkVis[j], 0) / ids.length;
  const legsSeen = vis([J.lHip, J.rHip, J.lKn, J.rKn, J.lAn, J.rAn]) >= 0.5;
  const armsSeen = vis([J.lSh, J.rSh, J.lEl, J.rEl, J.lWr, J.rWr]) >= 0.5;
  const NONE = { p10: NaN, p50: NaN, p90: NaN, spread: NaN, n: 0 };
  const hide = (seen) => (v) => (seen ? v : typeof v === 'object' ? NONE : NaN);
  const L = hide(legsSeen), A = hide(armsSeen);

  const p3 = (i, j) => [s3[(i * 33 + j) * 3], s3[(i * 33 + j) * 3 + 1], s3[(i * 33 + j) * 3 + 2]];
  const p2 = (i, j) => [s2[(i * 33 + j) * 4], s2[(i * 33 + j) * 4 + 1]];
  const mid3 = (i, j, k) => { const u = p3(i, j), v = p3(i, k); return [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2]; };
  const mid2 = (i, j, k) => { const u = p2(i, j), v = p2(i, k); return [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]; };
  const dist3 = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  const dist2 = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]);
  /** Angle of the bottom→top segment from the vertical, in degrees: 0 upright, 90 horizontal. */
  const tilt = (top, bottom) => { const dx = top[0] - bottom[0], dy = top[1] - bottom[1], dz = top[2] - bottom[2]; const n = Math.hypot(dx, dy, dz); return n ? (Math.acos(Math.max(-1, Math.min(1, -dy / n))) * 180) / Math.PI : NaN; };

  const sh3 = (i) => mid3(i, J.lSh, J.rSh), hp3 = (i) => mid3(i, J.lHip, J.rHip), kn3 = (i) => mid3(i, J.lKn, J.rKn), an3 = (i) => mid3(i, J.lAn, J.rAn), wr3 = (i) => mid3(i, J.lWr, J.rWr);
  const T3 = D((i) => dist3(sh3(i), hp3(i))).p50 || 0.5;
  const SW3 = D((i) => dist3(p3(i, J.lSh), p3(i, J.rSh))).p50 || 0.35;
  const Y = (v) => -v[1] / T3; // height in torso lengths
  const actWr = inf.activeWrist, actEl = actWr === J.lWr ? J.lEl : J.rEl;

  // body size in the image: torso, half the legs or the shoulders, whichever is largest
  const T2 = inf.torsoLen || 1;
  const legs2 = D((i) => dist2(mid2(i, J.lHip, J.rHip), mid2(i, J.lAn, J.rAn))).p50;
  const sw2 = D((i) => dist2(p2(i, J.lSh), p2(i, J.rSh))).p50;
  const scale2 = Math.max(T2, legsSeen && Number.isFinite(legs2) ? 0.55 * legs2 : 0, Number.isFinite(sw2) ? 1.3 * sw2 : 0);
  const img = (arr) => S(arr).spread * (T2 / scale2); // F's image signals are in units of T2

  // feet side by side (squat) or one in front of the other (lunge): angle between the ankle line and the hip line, seen from above
  const stanceAngle = D((i) => {
    const h = [p3(i, J.lHip)[0] - p3(i, J.rHip)[0], p3(i, J.lHip)[2] - p3(i, J.rHip)[2]];
    const k = [p3(i, J.lAn)[0] - p3(i, J.rAn)[0], p3(i, J.lAn)[2] - p3(i, J.rAn)[2]];
    const nh = Math.hypot(...h), nk = Math.hypot(...k); if (nh < 1e-3 || nk < 1e-3) return NaN;
    return (Math.acos(Math.min(1, Math.abs(h[0] * k[0] + h[1] * k[1]) / (nh * nk))) * 180) / Math.PI;
  }).p50;

  const wSpL = S(F.wristLY).spread, wSpR = S(F.wristRY).spread;
  const shoulderYSpread = img(F.shoulderY), wristYSpread = A(img(F.wristY));
  const ear3 = (i) => mid3(i, J.lEar, J.rEar);
  const hipAnkle = L(D((i) => dist3(hp3(i), an3(i)) / T3));
  return {
    legsSeen, armsSeen, view: inf.view,
    // posture
    trunk: S(F.trunk).p50, trunkLow: S(F.trunk).p10, trunkSpread: S(F.trunk).spread,
    legTilt: L(D((i) => tilt(hp3(i), an3(i))).p50), // hip-to-ankle line from vertical: 0 standing, 90 legs horizontal
    thigh: L(D((i) => tilt(hp3(i), kn3(i)))), // 0 standing, 90 seated or deep squat
    knee: L(S(F.knee).p50), kneeSpread: L(Math.max(S(F.knee).spread, S(F.kneeMin).spread)),
    hip: L(S(F.hip).p50), hipSpread: L(S(F.hip).spread), hipAsym: L(D((i) => Math.abs(F.hipL[i] - F.hipR[i])).p90),
    hipAnkle: hipAnkle.p50, hipAnkleSpread: hipAnkle.spread, // hips going down towards the feet (squat, lunge)
    bodyLine: L(S(F.bodyLine).p50),
    stanceAngle: L(stanceAngle), ankleDy: L(D((i) => Math.abs(p3(i, J.lAn)[1] - p3(i, J.rAn)[1]) / T3).p50),
    // arms
    elbow: A(S(F.elbow).p50), elbowSpread: A(Math.max(S(F.elbow).spread, S(F.elbowActive).spread)),
    elbowActiveMin: A(S(F.elbowActive).p10), elbowActiveSpread: A(S(F.elbowActive).spread),
    shoulderArm: A(S(F.shoulderActive).p50), shoulderArmSpread: A(S(F.shoulderActive).spread),
    oneArm: A(Math.max(wSpL, wSpR) > 0.05 ? Math.min(wSpL, wSpR) / Math.max(wSpL, wSpR) : NaN),
    handsGap: A(D((i) => dist3(p3(i, J.lWr), p3(i, J.rWr)) / SW3).p50),
    // hands relative to the body (3D, torso lengths, up positive)
    wristSh: A(D((i) => Y(wr3(i)) - Y(sh3(i)))), wristActiveSh: A(D((i) => Y(p3(i, actWr)) - Y(sh3(i)))),
    wristElbow: A(D((i) => Y(p3(i, actWr)) - Y(p3(i, actEl)))), // forearm pointing up (curl) or down
    wristHip: A(D((i) => Y(wr3(i)) - Y(hp3(i))).p50), wristHead: A(D((i) => Y(wr3(i)) - Y(p3(i, J.nose)))),
    shrug: D((i) => dist3(sh3(i), ear3(i)) / T3).spread, // shoulders rising towards the ears
    // movement of the whole body in the image (unreliable when the camera moves)
    wristYSpread, shoulderYSpread, hipYSpread: L(img(F.hipY)),
    handsFixed: Number.isFinite(wristYSpread) && shoulderYSpread > 0.08 ? wristYSpread / shoulderYSpread : NaN,
  };
}

// ---------- signatures ----------
// Angles in degrees. Hand positions: relative to the shoulders, hips, elbow or nose, in torso lengths (an arm
// is about 1.1). Spreads: range between the 10th and 90th percentile over the série.
// `needs`: the limbs without which the exercise cannot be told apart; if they are hidden the score is cut.
const upright = (d) => [[down(d.trunk, 25, 45)]];
const legsStill = (d) => [[down(d.kneeSpread, 25, 50), 0.7], [down(d.hipAnkleSpread, 0.15, 0.35), 0.7]]; // tolerant: half-framed legs are noisy
const SQUAT = (d) => [
  [up(d.kneeSpread, 30, 55), 2], [up(d.hipAnkleSpread, 0.15, 0.35), 1.5], [up(d.hipSpread, 25, 45)], [down(d.trunk, 40, 60)],
  [down(d.stanceAngle, 40, 65)], [down(d.ankleDy, 0.25, 0.45)], [down(d.hipAsym, 35, 60)],
  [down(d.elbowSpread, 35, 60)], [down(d.wristSh.spread, 0.3, 0.5)],
  // the whole body goes down and up: decisive when the legs are out of the picture
  [up(d.shoulderYSpread, 0.2, 0.4), d.legsSeen ? 0.5 : 2], [between(d.handsFixed, 0.4, 0.7, 1.5, 2.5), d.legsSeen ? 0 : 1],
];
const HINGE = (d) => [
  [up(d.elbow, 140, 158), 1.5], [down(d.elbowSpread, 40, 80), 0.5], [up(d.hipSpread, 35, 60), 1.5], [up(d.trunkSpread, 25, 45), 1.5],
  [down(d.wristSh.p50, -0.55, -0.35), 1.5], [down(d.trunkLow, 35, 55)], [down(d.legTilt, 35, 50)], [down(d.hipAsym, 40, 60)],
];
const ROW = (d) => [
  [between(d.trunk, 25, 40, 100, 115), 1.5], [down(d.trunkSpread, 25, 40)], [down(d.legTilt, 45, 65), 1.5], [down(d.kneeSpread, 30, 50)],
  [between(d.wristSh.p10, -1.6, -1.3, -0.6, -0.4)], [down(d.wristSh.p90, -0.05, 0.25)], [up(d.elbowSpread, 30, 55), 2],
  [down(d.thigh.p50, 50, 65), 1.5], // standing, not seated
];
const LUNGE = (d) => [
  [up(d.hipAsym, 30, 55), 1.5], [up(d.stanceAngle, 25, 50), 1.5], [up(d.kneeSpread, 30, 50), 1.5], [up(d.hipAnkleSpread, 0.12, 0.3)],
  [down(d.trunk, 30, 50), 0.5], [down(d.legTilt, 35, 50)], [down(d.elbowSpread, 40, 70), 0.5],
];
const ARM_ONLY = (d) => [...upright(d), ...legsStill(d), [down(d.trunkSpread, 20, 35)]];
const CURL_ONLY = (d) => [[down(d.trunk, 15, 30)], ...legsStill(d), [down(d.trunkSpread, 20, 35)]];
const CURL = (d) => [
  ...CURL_ONLY(d), [down(d.shoulderArmSpread, 35, 60)], [up(d.elbowActiveSpread, 50, 80), 2], [down(d.elbowActiveMin, 70, 95), 1.5],
  [between(d.wristActiveSh.p90, -0.6, -0.4, 0.3, 0.5)], [down(d.wristActiveSh.p10, -0.7, -0.45)], [up(d.wristElbow.p90, 0.1, 0.3), 1.5],
  [down(d.wristHead.p90, 0.1, 0.3)],
];

const SIGNATURES = [
  { id: 'squat', family: 'squat', score: (d) => fit(...SQUAT(d),
    [between(d.wristSh.p50, -0.55, -0.4, 0.1, 0.3), 1.5], [up(d.handsGap, 1.1, 1.5)], [down(d.elbow, 130, 155)]) },
  { id: 'frontsquat', family: 'squat', score: (d) => fit(...SQUAT(d),
    [between(d.wristSh.p50, -0.3, -0.15, 0.25, 0.45), 1.5], [up(d.shoulderArm, 60, 80)], [down(d.elbow, 60, 85)], [between(d.handsGap, 0.5, 0.7, 1.4, 1.8)]) },
  { id: 'goblet', family: 'squat', score: (d) => fit(...SQUAT(d),
    [between(d.wristSh.p50, -0.8, -0.6, -0.15, 0.05), 1.5], [down(d.handsGap, 0.5, 0.9)], [down(d.elbow, 75, 105)]) },
  { id: 'deadlift', family: 'hinge', needs: ['legs'], score: (d) => fit(...HINGE(d), [up(d.kneeSpread, 25, 45), 1.5]) },
  { id: 'rdl', family: 'hinge', needs: ['legs'], score: (d) => fit(...HINGE(d), [down(d.kneeSpread, 20, 40), 1.5], [up(d.trunkSpread, 35, 55)]) },
  { id: 'hipthrust', family: 'hipthrust', needs: ['legs'], score: (d) => fit(
    [between(d.trunk, 35, 50, 125, 140)], [between(d.knee, 40, 55, 110, 130), 1.5], [between(d.legTilt, 25, 40, 80, 95)], [up(d.hipSpread, 25, 40), 1.5],
    [down(d.kneeSpread, 25, 40)], [up(d.hipYSpread, 0.15, 0.3)], [down(d.elbowSpread, 25, 45)], [down(d.wristSh.spread, 0.2, 0.4)]) },
  { id: 'lunge', family: 'lunge', needs: ['legs'], score: (d) => fit(...LUNGE(d), [down(d.ankleDy, 0.35, 0.55), 1.5]) },
  { id: 'bulgarian', family: 'lunge', needs: ['legs'], score: (d) => fit(...LUNGE(d), [up(d.ankleDy, 0.4, 0.6), 2]) },
  { id: 'row', family: 'row', needs: ['arms'], score: (d) => fit(...ROW(d), [up(d.oneArm, 0.35, 0.6)]) },
  { id: 'dbrow', family: 'row', needs: ['arms'], score: (d) => fit(...ROW(d), [down(d.oneArm, 0.3, 0.5), 1.5]) },
  { id: 'pullup', family: 'pullup', needs: ['arms'], score: (d) => fit(
    [up(d.wristHead.p50, -0.05, 0.25), 2], [up(d.wristSh.p10, -0.25, 0), 1], [up(d.shoulderYSpread, 0.3, 0.6), 1.5], [down(d.handsFixed, 0.5, 1.2), 1.5],
    [up(d.elbowSpread, 35, 60)], [down(d.trunk, 30, 50)], [up(d.hip, 130, 150)], [down(d.thigh.p50, 35, 55)]) },
  { id: 'pulldown', family: 'pulldown', needs: ['arms'], score: (d) => fit(
    [up(d.wristHead.p90, 0.1, 0.4), 1.5], [up(d.wristSh.spread, 0.5, 0.9), 1.5], [down(d.wristSh.p10, 0.15, 0.4)], [up(d.handsFixed, 1.2, 2.2), 1.5],
    [up(d.elbowSpread, 35, 60)], [down(d.trunk, 35, 50)], [up(d.elbowActiveMin, 75, 95), 0.7],
    [between(d.knee, 50, 70, 125, 145)], [between(d.hip, 60, 75, 130, 150)], [up(d.thigh.p50, 50, 70)]) },
  { id: 'shrug', family: 'shrug', needs: ['arms'], score: (d) => fit(
    ...upright(d), ...legsStill(d), [up(d.elbow, 135, 155)], [down(d.elbowSpread, 15, 30), 1.5], [down(d.shoulderArmSpread, 15, 30), 1.5],
    [down(d.wristSh.p50, -0.6, -0.4)], [down(d.wristSh.spread, 0.15, 0.3)], [up(Math.max(d.shrug, d.shoulderYSpread || 0), 0.03, 0.07), 1.5]) },
  { id: 'bench', family: 'bench', needs: ['arms'], score: (d) => fit(
    [up(d.trunk, 55, 70), 2], [up(d.wristSh.p50, 0.1, 0.35), 2], [up(d.elbowSpread, 30, 55), 1.5], [up(d.wristSh.spread, 0.25, 0.5)],
    [down(d.hipSpread, 25, 40)], [down(d.kneeSpread, 25, 40)]) },
  { id: 'pushup', family: 'pushup', needs: ['arms'], score: (d) => fit(
    [up(d.trunk, 55, 70), 2], [up(d.legTilt, 50, 65), 1.5], [down(d.wristSh.p50, -0.3, 0), 1.5], [up(d.knee, 140, 160)], [up(d.bodyLine, 145, 160)],
    [up(d.elbowSpread, 25, 45), 1.5], [down(d.handsFixed, 0.5, 0.9)], [up(d.shoulderYSpread, 0.12, 0.25)]) },
  { id: 'dips', family: 'dips', needs: ['arms'], score: (d) => fit(
    [down(d.trunk, 35, 55)], [between(d.wristSh.p50, -1.3, -1.1, -0.45, -0.3), 1.5], [up(d.shoulderYSpread, 0.2, 0.35), 1.5],
    [down(d.handsFixed, 0.8, 1.6), 1.5], [up(d.elbowSpread, 30, 50)], [down(d.kneeSpread, 25, 45)], [up(d.hip, 140, 160)], [down(d.wristHead.p90, -0.2, 0.1)]) },
  { id: 'ohp', family: 'ohp', needs: ['arms'], score: (d) => fit(
    ...upright(d), [up(d.wristHead.p90, 0.1, 0.35), 1.5], [between(d.wristSh.p10, -0.55, -0.35, 0.25, 0.45)], [up(d.wristSh.spread, 0.5, 0.8), 1.5],
    [up(d.elbowSpread, 40, 65)], [down(d.shoulderYSpread, 0.2, 0.4), 1.5], [down(d.elbowActiveMin, 75, 95), 0.7], [down(d.kneeSpread, 20, 35)]) },
  { id: 'lateral', family: 'lateral', needs: ['arms'], score: (d) => fit(
    ...ARM_ONLY(d), [up(d.shoulderArmSpread, 35, 60), 2], [up(d.elbow, 120, 145)], [down(d.elbowActiveSpread, 35, 55), 1.5],
    [between(d.wristSh.p90, -0.5, -0.3, 0.3, 0.6)], [down(d.wristHead.p90, 0.15, 0.35)], [up(d.wristSh.spread, 0.4, 0.7)]) },
  { id: 'curl', family: 'curl', needs: ['arms'], score: (d) => fit(...CURL(d)) },
  // a hammer curl moves exactly like a curl (only the grip differs): offered as an alternative, never ahead of it
  { id: 'hammer', family: 'curl', needs: ['arms'], score: (d) => 0.97 * fit(...CURL(d)) },
  { id: 'pushdown', family: 'pushdown', needs: ['arms'], score: (d) => fit(
    // usually done leaning slightly forward, which tells it from a curl when the curl is short
    [between(d.trunk, 3, 15, 35, 50), 0.7], ...legsStill(d), [down(d.trunkSpread, 20, 35)], [down(d.shoulderArmSpread, 30, 50)], [up(d.elbowActiveSpread, 35, 60), 2],
    [between(d.elbowActiveMin, 45, 60, 105, 125)], [down(d.wristActiveSh.p90, -0.25, 0), 1.5], [down(d.wristElbow.p90, 0.15, 0.3), 1.5]) },
];

// Below this, no exercise really matches: the série is scored as "Autre mouvement" and the user is asked to check.
const MIN_SCORE = 0.3;

function scoreOf(sig, d) {
  let s = sig.score(d);
  for (const part of sig.needs || []) if (!d[`${part}Seen`]) s *= 0.35;
  return s;
}

/** The factors behind one exercise's score (for tuning and tests). */
export function explain(d, id) {
  const sig = SIGNATURES.find((x) => x.id === id); if (!sig) return null;
  const score = scoreOf(sig, d);
  return { score, factors: lastFactors.map(([v, w = 1], k) => ({ k, v: Math.round(v * 100) / 100, w })) };
}

/** Rank the exercises for one série description. */
export function rankExercises(d) {
  return SIGNATURES.map((s) => ({ id: s.id, family: s.family, score: scoreOf(s, d) })).sort((x, y) => y.score - x.score);
}

/**
 * Recognise the exercise of every série.
 * Returns [{ start, end, exerciseId, auto: { id, confidence, level, alternatives, scores }, description }]:
 * level is 'haute', 'moyenne' or 'faible'; alternatives are the next best exercise ids.
 */
export function recognize(pose, series = detectSeries(pose)) {
  const { F, info, s2, s3 } = computeFeatures(pose, series);
  return series.map((s, k) => {
    const d = describe(F, info[k], s2, s3, pose.fps);
    const ranked = rankExercises(d);
    const best = ranked[0];
    const rival = ranked.find((r) => r.family !== best.family);
    const margin = best.score - (rival ? rival.score : 0);
    const id = best.score >= MIN_SCORE ? best.id : 'generic';
    const level = id === 'generic' ? 'faible' : best.score >= 0.55 && margin >= 0.15 ? 'haute' : best.score >= 0.4 && margin >= 0.06 ? 'moyenne' : 'faible';
    const alternatives = ranked.filter((r) => r.id !== id).slice(0, 3).map((r) => r.id);
    const round = (x) => Math.round(x * 100) / 100;
    return { start: s.start, end: s.end, exerciseId: id,
      auto: { id, confidence: round(best.score), level, alternatives, scores: Object.fromEntries(ranked.slice(0, 5).map((r) => [r.id, round(r.score)])) },
      description: d };
  });
}
