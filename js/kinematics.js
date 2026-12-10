// Kinematics: camera-cut detection, smoothing, joint angles, signals and repetition detection.
export const NLM = 33;

export const J = {
  nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28, lHeel: 29, rHeel: 30, lFoot: 31, rFoot: 32,
};
export const LIMBS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];

const deg = (r) => (r * 180) / Math.PI;

// ---------- series (camera cuts) ----------
export function detectSeries(pose) {
  const { n, fps, diff, p2 } = pose;
  const cuts = [0];
  for (let i = 1; i < n; i++) {
    // a cut is a sharp, isolated spike in image difference compared with the surrounding motion
    let s = 0, m = 0;
    for (let k = i - 8; k <= i + 8; k++) if (k > 0 && k < n && Math.abs(k - i) > 1) { s += diff[k]; m++; }
    const local = m ? s / m : 0;
    if (diff[i] > Math.max(12, 2.2 * local) && diff[i] >= diff[i - 1] && (i + 1 >= n || diff[i] >= diff[i + 1]) && i - cuts[cuts.length - 1] > fps * 1.5) cuts.push(i);
  }
  cuts.push(n);
  const series = [];
  for (let k = 0; k < cuts.length - 1; k++) {
    const start = cuts[k], end = cuts[k + 1];
    let valid = 0;
    for (let i = start; i < end; i++) if (!isNaN(p2[(i * NLM) * 4])) valid++;
    if (end - start >= fps * 1.2 && valid / (end - start) > 0.4) series.push({ start, end });
  }
  if (!series.length) series.push({ start: 0, end: n });
  return series;
}

// ---------- smoothing ----------
function fillSmooth(arr, stride, start, end, win) {
  const len = end - start;
  const t = new Float32Array(len);
  for (let c = 0; c < stride; c++) {
    for (let i = 0; i < len; i++) t[i] = arr[(start + i) * stride + c];
    // linear interpolation of gaps (edges copy the nearest valid value)
    let prevI = -1, valid = 0;
    for (let i = 0; i < len; i++) if (!isNaN(t[i])) valid++;
    if (valid < 2) continue;
    for (let i = 0; i < len; i++) {
      if (!isNaN(t[i])) { prevI = i; continue; }
      let nx = i; while (nx < len && isNaN(t[nx])) nx++;
      for (let k = i; k < nx; k++) {
        if (prevI >= 0 && nx < len) t[k] = t[prevI] + ((t[nx] - t[prevI]) * (k - prevI)) / (nx - prevI);
        else t[k] = prevI >= 0 ? t[prevI] : t[nx];
      }
      i = nx - 1;
    }
    const h = Math.floor(win / 2);
    for (let i = 0; i < len; i++) {
      let s = 0, m = 0;
      for (let k = -h; k <= h; k++) { const q = Math.min(len - 1, Math.max(0, i + k)); s += t[q]; m++; }
      arr[(start + i) * stride + c] = s / m;
    }
  }
}

export function smoothPose(pose, series) {
  const s2 = Float32Array.from(pose.p2), s3 = Float32Array.from(pose.p3);
  const win = Math.max(3, Math.round(pose.fps * 0.17) | 1);
  for (const s of series) { fillSmooth(s2, NLM * 4, s.start, s.end, win); fillSmooth(s3, NLM * 3, s.start, s.end, win); }
  return { s2, s3 };
}

// ---------- features ----------
function ang3(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const n = Math.hypot(...u) * Math.hypot(...v) + 1e-9;
  return deg(Math.acos(Math.max(-1, Math.min(1, d / n))));
}

const median = (a) => { const b = a.filter((x) => isFinite(x)).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };
export { median };

/** Per-frame features for every série. Angles come from MediaPipe's 3D world landmarks. */
export function computeFeatures(pose, series) {
  const { n } = pose;
  const { s2, s3 } = smoothPose(pose, series);
  const P2 = (i, j) => [s2[(i * NLM + j) * 4], s2[(i * NLM + j) * 4 + 1]];
  const P3 = (i, j) => [s3[(i * NLM + j) * 3], s3[(i * NLM + j) * 3 + 1], s3[(i * NLM + j) * 3 + 2]];
  const vis = (i, j) => pose.p2[(i * NLM + j) * 4 + 3];
  const F = {};
  const names = ['trunk', 'kneeL', 'kneeR', 'hipL', 'hipR', 'elbowL', 'elbowR', 'shoulderL', 'shoulderR', 'ankleL', 'ankleR',
    'lineL', 'lineR', 'knee', 'hip', 'elbow', 'shoulder', 'ankle', 'bodyLine', 'wristY', 'wristActiveY', 'hipY', 'shoulderY', 'noseY',
    'wristX', 'hipX', 'tilt', 'valgusL', 'valgusR', 'valgus', 'barDrift', 'torsoLen', 'wristLY', 'wristRY',
    'elbowActive', 'shoulderActive', 'kneeMin'];
  for (const k of names) F[k] = new Float32Array(n).fill(NaN);
  const info = [];
  for (const s of series) {
    // torso length (2D) for normalisation, shoulder width for view detection
    const tl = [], sw = [];
    for (let i = s.start; i < s.end; i++) {
      const sh = mid2(P2(i, J.lSh), P2(i, J.rSh)), hp = mid2(P2(i, J.lHip), P2(i, J.rHip));
      tl.push(Math.hypot(sh[0] - hp[0], sh[1] - hp[1])); sw.push(Math.hypot(P2(i, J.lSh)[0] - P2(i, J.rSh)[0], P2(i, J.lSh)[1] - P2(i, J.rSh)[1]));
    }
    const T = median(tl) || 1, SW = median(sw) || 0;
    const ratio = SW / T;
    const view = ratio < 0.38 ? 'profil' : ratio > 0.58 ? 'face' : '45';
    // which side to trust for single-joint angles
    const vm = (ids) => { let a = 0, m = 0; for (let i = s.start; i < s.end; i++) for (const j of ids) { const v = vis(i, j); if (isFinite(v)) { a += v; m++; } } return m ? a / m : 0; };
    const visL = vm([J.lSh, J.lEl, J.lWr, J.lHip, J.lKn, J.lAn]), visR = vm([J.rSh, J.rEl, J.rWr, J.rHip, J.rKn, J.rAn]);
    // single-camera depth is unreliable on the far side, so always trust the more visible side
    const side = Math.abs(visL - visR) < 0.03 && Math.min(visL, visR) > 0.9 ? 'both' : visL >= visR ? 'L' : 'R';
    const landmarkVis = new Float32Array(NLM);
    for (let j = 0; j < NLM; j++) landmarkVis[j] = vm([j]);
    // which wrist moves most (single-arm exercises)
    let rL = [], rR = [];
    for (let i = s.start; i < s.end; i++) { rL.push(P2(i, J.lWr)[1]); rR.push(P2(i, J.rWr)[1]); }
    const span = (a) => { const b = a.filter(isFinite).sort((x, y) => x - y); return b.length ? b[Math.floor(b.length * 0.95)] - b[Math.floor(b.length * 0.05)] : 0; };
    const activeWrist = span(rL) >= span(rR) ? J.lWr : J.rWr;
    info.push({ ...s, torsoLen: T, view, ratio, side, visL, visR, landmarkVis, activeWrist });

    for (let i = s.start; i < s.end; i++) {
      const lSh = P3(i, J.lSh), rSh = P3(i, J.rSh), lHp = P3(i, J.lHip), rHp = P3(i, J.rHip);
      const sh3 = mid3(lSh, rSh), hp3 = mid3(lHp, rHp);
      const tv = [sh3[0] - hp3[0], sh3[1] - hp3[1], sh3[2] - hp3[2]];
      F.trunk[i] = deg(Math.acos(Math.max(-1, Math.min(1, -tv[1] / (Math.hypot(...tv) + 1e-9)))));
      F.kneeL[i] = ang3(lHp, P3(i, J.lKn), P3(i, J.lAn)); F.kneeR[i] = ang3(rHp, P3(i, J.rKn), P3(i, J.rAn));
      F.hipL[i] = ang3(lSh, lHp, P3(i, J.lKn)); F.hipR[i] = ang3(rSh, rHp, P3(i, J.rKn));
      F.elbowL[i] = ang3(lSh, P3(i, J.lEl), P3(i, J.lWr)); F.elbowR[i] = ang3(rSh, P3(i, J.rEl), P3(i, J.rWr));
      F.shoulderL[i] = ang3(lHp, lSh, P3(i, J.lEl)); F.shoulderR[i] = ang3(rHp, rSh, P3(i, J.rEl));
      F.ankleL[i] = ang3(P3(i, J.lKn), P3(i, J.lAn), P3(i, J.lFoot)); F.ankleR[i] = ang3(P3(i, J.rKn), P3(i, J.rAn), P3(i, J.rFoot));
      F.lineL[i] = ang3(lSh, lHp, P3(i, J.lAn)); F.lineR[i] = ang3(rSh, rHp, P3(i, J.rAn));
      const pick = (a, b) => side === 'both' ? (a + b) / 2 : side === 'L' ? a : b;
      F.knee[i] = pick(F.kneeL[i], F.kneeR[i]); F.hip[i] = pick(F.hipL[i], F.hipR[i]);
      F.elbow[i] = pick(F.elbowL[i], F.elbowR[i]); F.shoulder[i] = pick(F.shoulderL[i], F.shoulderR[i]);
      F.ankle[i] = pick(F.ankleL[i], F.ankleR[i]); F.bodyLine[i] = pick(F.lineL[i], F.lineR[i]);
      const actL = activeWrist === J.lWr;
      F.elbowActive[i] = actL ? F.elbowL[i] : F.elbowR[i]; F.shoulderActive[i] = actL ? F.shoulderL[i] : F.shoulderR[i];
      F.kneeMin[i] = Math.min(F.kneeL[i], F.kneeR[i]);
      // 2D positional signals, normalised by torso length, "up" positive
      const lW = P2(i, J.lWr), rW = P2(i, J.rWr), wr = mid2(lW, rW);
      const hp2 = mid2(P2(i, J.lHip), P2(i, J.rHip)), sh2 = mid2(P2(i, J.lSh), P2(i, J.rSh));
      F.wristY[i] = -wr[1] / T; F.wristLY[i] = -lW[1] / T; F.wristRY[i] = -rW[1] / T;
      F.wristActiveY[i] = -P2(i, activeWrist)[1] / T;
      F.hipY[i] = -hp2[1] / T; F.shoulderY[i] = -sh2[1] / T; F.noseY[i] = -P2(i, J.nose)[1] / T;
      F.wristX[i] = wr[0] / T; F.hipX[i] = hp2[0] / T; F.torsoLen[i] = T;
      let tilt = deg(Math.atan2(lW[1] - rW[1], lW[0] - rW[0]));
      if (Math.abs(tilt) > 90) tilt -= Math.sign(tilt) * 180;
      F.tilt[i] = tilt;
      F.valgusL[i] = valgus(P2(i, J.lHip), P2(i, J.lKn), P2(i, J.lAn), P2(i, J.rHip));
      F.valgusR[i] = valgus(P2(i, J.rHip), P2(i, J.rKn), P2(i, J.rAn), P2(i, J.lHip));
      F.valgus[i] = Math.max(F.valgusL[i], F.valgusR[i]);
      const foot = mid2(P2(i, J.lFoot), P2(i, J.rFoot)), ank = mid2(P2(i, J.lAn), P2(i, J.rAn));
      F.barDrift[i] = (wr[0] - (foot[0] + ank[0]) / 2) / T;
    }
  }
  return { F, info, s2, s3 };
}

function mid2(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function mid3(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; }

/** Knee travelling inside the hip-ankle line (front view), as a fraction of leg length. Positive = inward. */
function valgus(hip, knee, ank, otherHip) {
  const dy = ank[1] - hip[1];
  if (Math.abs(dy) < 1) return NaN;
  const t = (knee[1] - hip[1]) / dy;
  const lineX = hip[0] + t * (ank[0] - hip[0]);
  const inward = Math.sign(otherHip[0] - hip[0]) || 1;
  const legLen = Math.hypot(ank[0] - hip[0], ank[1] - hip[1]) || 1;
  return ((knee[0] - lineX) * inward) / legLen;
}

// ---------- repetitions ----------
function localPeaks(q, minProm, minDist, look) {
  const out = [];
  for (let i = 1; i < q.length - 1; i++) {
    if (!(q[i] >= q[i - 1] && q[i] > q[i + 1])) continue;
    let lmin = Infinity, rmin = Infinity;
    for (let k = Math.max(0, i - look); k <= i; k++) lmin = Math.min(lmin, q[k]);
    for (let k = i; k <= Math.min(q.length - 1, i + look); k++) rmin = Math.min(rmin, q[k]);
    if (q[i] - Math.max(lmin, rmin) < minProm) continue;
    if (out.length && i - out[out.length - 1] < minDist) { if (q[i] > q[out[out.length - 1]]) out[out.length - 1] = i; }
    else out.push(i);
  }
  return out;
}

/**
 * Detect repetitions on one série.
 * rep = { start, turn, end, conc, ecc } (frame indices / seconds). "turn" is the point where the
 * movement changes direction (top of a row, bottom of a squat).
 */
export function detectReps(sig, s, fps, { dir = 1, first = 'conc' } = {}) {
  const skip = Math.min(Math.round(fps * 0.3), Math.floor((s.end - s.start) / 6)); // tracking settles after a cut
  const a = s.start + skip, b = s.end;
  const q = [];
  for (let i = a; i < b; i++) q.push((first === 'conc' ? 1 : -1) * dir * sig[i]);
  if (q.length < fps) return [];
  const sorted = q.filter(isFinite).slice().sort((x, y) => x - y);
  const rng = sorted[Math.floor(sorted.length * 0.95)] - sorted[Math.floor(sorted.length * 0.05)];
  if (!(rng > 1e-6)) return [];
  const look = Math.round(fps * 2.5);
  const peaks = localPeaks(q, 0.4 * rng, Math.round(fps * 0.45), look);
  const reps = [];
  for (let p = 0; p < peaks.length; p++) {
    const pk = peaks[p];
    const lo = p > 0 ? Math.max(peaks[p - 1], pk - look) : Math.max(0, pk - look);
    const hi = p < peaks.length - 1 ? Math.min(peaks[p + 1], pk + look) : Math.min(q.length - 1, pk + look);
    let st = pk, en = pk;
    for (let k = lo; k <= pk; k++) if (q[k] < q[st]) st = k;
    for (let k = pk; k <= hi; k++) if (q[k] < q[en]) en = k;
    if ((pk - st) / fps < 0.15 || (en - pk) / fps < 0.15) continue;
    if (q[pk] - Math.max(q[st], q[en]) < 0.3 * rng) continue;
    const ph1 = (pk - st) / fps, ph2 = (en - pk) / fps;
    reps.push({ start: a + st, turn: a + pk, end: a + en, conc: first === 'conc' ? ph1 : ph2, ecc: first === 'conc' ? ph2 : ph1,
      rom: q[pk] - (q[st] + q[en]) / 2 });
  }
  return reps;
}

// ---------- small array helpers used by criteria ----------
export const H = {
  range(arr, a, b) { let mn = Infinity, mx = -Infinity; for (let i = a; i <= b; i++) { const v = arr[i]; if (isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; } } return mx - mn; },
  min(arr, a, b) { let mn = Infinity; for (let i = a; i <= b; i++) if (isFinite(arr[i]) && arr[i] < mn) mn = arr[i]; return mn; },
  max(arr, a, b) { let mx = -Infinity; for (let i = a; i <= b; i++) if (isFinite(arr[i]) && arr[i] > mx) mx = arr[i]; return mx; },
  mean(arr, a, b) { let s = 0, m = 0; for (let i = a; i <= b; i++) if (isFinite(arr[i])) { s += arr[i]; m++; } return m ? s / m : NaN; },
  /** Robust range (90th minus 10th percentile): ignores single-frame tracking spikes. */
  spread(arr, a, b) { const v = []; for (let i = a; i <= b; i++) if (isFinite(arr[i])) v.push(arr[i]); if (v.length < 3) return NaN; v.sort((x, y) => x - y); return v[Math.floor(0.9 * (v.length - 1))] - v[Math.floor(0.1 * (v.length - 1))]; },
  meanAbs(arr, a, b) { let s = 0, m = 0; for (let i = a; i <= b; i++) if (isFinite(arr[i])) { s += Math.abs(arr[i]); m++; } return m ? s / m : NaN; },
  at(arr, i) { return arr[i]; },
};
