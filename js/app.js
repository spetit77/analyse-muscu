// Analyse Muscu: screens, analysis flow, player, reports and history.
import { extractPose, loadVideo, seek } from './pose.js';
import { detectSeries } from './kinematics.js';
import { recognize } from './detect.js';
import { analyze, band, medianRep, summarize } from './scoring.js';
import { EXERCISES, CATEGORIES, byId } from './exercises.js';
import { Compositor } from './overlay.js';
import { exportVideo, recordingSupported } from './recorder.js';
import { renderReport, framesNeeded } from './report.js';
import { store, settings, storageInfo } from './db.js';
import { fmt } from './criteria.js';

export const APP_VERSION = '1.3.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = document.getElementById('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const dateFr = (ts, time) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) });
const norm = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const VIEWS_FR = { profil: 'de profil', face: 'de face', 45: 'de 3/4', any: 'libre' };
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

// ---------------------------------------------------------------- icons
const I = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  video: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10.5 21 7v10l-6-3.5z"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>',
  pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor"/>',
  prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 7.5v6M12 16.5v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  install: '<path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><rect x="3" y="17" width="18" height="4" rx="1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="8.5" r="1.5"/><path d="M12 10.5v4M9 12.5h6M10.3 17.5 12 14.5l1.7 3"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/>',
};
const icon = (n, cls = '') => `<svg ${cls ? `class="${cls}" ` : ''}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

// ---------------------------------------------------------------- small UI helpers
function toast(msg, actionLabel, action, ms = 5000) {
  const box = document.getElementById('toast');
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  if (actionLabel) el.querySelector('button').onclick = () => { el.remove(); action(); };
  box.appendChild(el);
  if (!actionLabel || ms) setTimeout(() => el.remove(), actionLabel ? Math.max(ms, 12000) : ms);
}

function ring(score, size = 120, { label = true } = {}) {
  const sw = Math.round(size * (label ? 0.09 : 0.11)), r = (size - sw) / 2, c = 2 * Math.PI * r, b = band(score), f = score == null ? 0 : score / 100, m = size / 2;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Score : ${score ?? 'non noté'} sur 100${score == null ? '' : `, ${b.label}`}">
    <circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${sw}"/>
    <circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="var(--st-${b.key})" stroke-width="${sw}" stroke-linecap="${f > 0.02 ? 'round' : 'butt'}" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${m} ${m})"/>
    <text class="rv" x="50%" y="${label ? 45 : 53}%" text-anchor="middle" dominant-baseline="middle" font-size="${Math.round(size * (label ? 0.36 : 0.4))}">${score ?? '–'}</text>
    ${label ? `<text x="50%" y="70%" text-anchor="middle" dominant-baseline="middle" font-size="${Math.round(size * 0.1)}" style="fill:var(--text-2)">sur 100</text>` : ''}</svg>`;
}
function scoreChip(score, { solid = false, text } = {}) {
  const b = band(score);
  return `<span class="chip ${solid ? 'solid' : ''} st-${b.key}"><i></i>${esc(text ?? (score == null ? 'Non noté' : `${score} · ${b.label}`))}</span>`;
}
function exOptions(selected, withSkip) {
  let h = '';
  for (const cat of CATEGORIES) {
    const list = EXERCISES.filter((e) => e.category === cat);
    if (list.length) h += `<optgroup label="${cat}">${list.map((e) => `<option value="${e.id}" ${e.id === selected ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>`;
  }
  if (withSkip) h += `<option value="skip" ${selected === 'skip' ? 'selected' : ''}>Ignorer cette série</option>`;
  return h;
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function shareFile(file, title) {
  try { await navigator.share({ files: [file], title }); } catch (e) { if (e.name !== 'AbortError') toast('Partage impossible sur cet appareil.'); }
}
const canShareFiles = (f) => !!navigator.canShare && navigator.canShare({ files: [f] });
const listFr = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}` : String(xs[0] ?? ''));
const titleOf = (ids) => (ids && ids.length ? ids.map((id) => byId(id).name).join(' + ') : 'Analyse');
const fileBase = (rec) => `analyse-${slug(titleOf(rec.summary?.exerciseIds || [rec.exerciseId]))}-${new Date(rec.createdAt).toISOString().slice(0, 10)}`;
const etaTxt = (s) => (s == null || !isFinite(s) ? '' : s < 60 ? `environ ${Math.max(1, Math.round(s))} s restantes` : `environ ${Math.round(s / 60)} min restantes`);

// ---------------------------------------------------------------- state
/** Theme: 'dark' (default), 'light' or 'auto' (follows the device). */
function applyTheme(t = settings.get().theme) {
  document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && !matchMedia('(prefers-color-scheme: light)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0d11' : '#f2f3f5');
}
applyTheme();
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => applyTheme());

let job = null; // running analysis
let current = null; // loaded result { id, rec, pose, A, comp, reports }
const newDraft = () => ({ mode: 'auto', exerciseId: null, file: null, client: '', load: '', unit: settings.get().unit, notes: '', cat: 'Tous', q: '' });
let draft = newDraft();
let cleanups = [];
const onLeave = (fn) => cleanups.push(fn);

const poseFrom = (p) => ({ ...p, p2: f32(p.p2), p3: f32(p.p3), diff: f32(p.diff) });
const f32 = (x) => (x instanceof Float32Array ? x : new Float32Array(x));

async function loadCurrent(id) {
  if (current?.id === id) return current;
  const rec = await store.get(id);
  if (!rec) return null;
  const pose = poseFrom(rec.pose);
  const A = analyze(pose, rec.series);
  current = { id, rec, pose, A, comp: new Compositor(A, pose, rec), reports: {} };
  // keep the stored summary in step with the current scoring rules (lists and history read it)
  const sum = summarize(A);
  if (JSON.stringify(sum) !== JSON.stringify(rec.summary)) { rec.summary = sum; store.put(rec).catch((e) => console.warn(e)); }
  return current;
}
function reanalyze() {
  current.A = analyze(current.pose, current.rec.series);
  current.comp = new Compositor(current.A, current.pose, current.rec);
  current.rec.summary = summarize(current.A);
  current.reports = {};
}

// ---------------------------------------------------------------- router
let lastPage = '';
async function route() {
  cleanups.forEach((f) => { try { f(); } catch (_) { /* ignore */ } });
  cleanups = [];
  const hash = location.hash || '#/';
  const navKey = hash.startsWith('#/nouvelle') || hash.startsWith('#/analyse') ? 'new' : hash.startsWith('#/historique') || hash.startsWith('#/resultat') ? 'history' : hash.startsWith('#/reglages') ? 'settings' : 'home';
  $$('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey));
  const page = hash.split('?')[0].split('/').slice(0, 3).join('/');
  if (lastPage && page !== lastPage) view.focus({ preventScroll: true });
  lastPage = page;
  let m;
  if ((m = hash.match(/^#\/resultat\/([\w-]+)(?:\/(\w+))?/))) return viewResult(m[1], m[2] || 'resume');
  window.scrollTo(0, 0);
  if (hash.startsWith('#/nouvelle')) return viewNew();
  if (hash.startsWith('#/analyse')) return viewProgress();
  if (hash.startsWith('#/historique')) return viewHistory();
  if (hash.startsWith('#/reglages')) return viewSettings();
  return viewHome();
}

// ---------------------------------------------------------------- home
function heroArt() {
  const t = 'font-family="Bahnschrift, \'Arial Narrow\', system-ui, sans-serif" style="font-stretch:75%"';
  return `<svg class="hero-art" viewBox="0 0 360 340" aria-hidden="true">
    <defs><linearGradient id="scr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#232a36"/><stop offset="1" stop-color="#12161d"/></linearGradient></defs>
    <rect x="86" y="6" width="188" height="328" rx="32" fill="#07090c" stroke="#323a48" stroke-width="2"/>
    <rect x="96" y="16" width="168" height="308" rx="24" fill="url(#scr)"/>
    <path d="M96 300h168" stroke="#323a48" stroke-width="2"/>
    <path d="M160 86 C 157 98, 163 110, 160 124" stroke="#8aa3ff" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round" fill="none"/>
    <circle cx="160" cy="146" r="18" fill="#3b4250" stroke="#596273" stroke-width="2"/><circle cx="160" cy="146" r="4.5" fill="#8a93a1"/>
    <g stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M170 146 L181 129"/><path d="M170 146 L188 172 L165 150"/><path d="M124 222 L196 226 L160 292 L190 298"/>
    </g>
    <path d="M124 222 L170 146" stroke="#0aac23" stroke-width="9" stroke-linecap="round"/>
    <path d="M186.4 243.6 A20 20 0 0 1 176 225" stroke="#8aa3ff" stroke-width="3" fill="none"/>
    <circle cx="186" cy="120" r="13" fill="#fff"/>
    <g fill="#fff" stroke="#12161d" stroke-width="2"><circle cx="170" cy="146" r="6"/><circle cx="188" cy="172" r="5"/><circle cx="124" cy="222" r="6"/><circle cx="196" cy="226" r="6"/><circle cx="160" cy="292" r="5"/></g>
    <g ${t}>
      <circle cx="113" cy="43" r="4.5" fill="#e5484d"/><text x="123" y="47" font-size="11" fill="#a7afbc" letter-spacing="1">ANALYSE</text>
      <rect x="190" y="28" width="64" height="46" rx="10" fill="rgba(0,0,0,.45)"/>
      <text x="200" y="45" font-size="11" fill="#a7afbc" letter-spacing="1">REP</text><text x="200" y="67" font-size="22" font-weight="700" fill="#fff">3<tspan fill="#a7afbc" font-size="15">/5</tspan></text>
      <rect x="100" y="152" width="54" height="24" rx="7" fill="#0aac23"/><text x="127" y="169" font-size="13" font-weight="700" fill="#0b0d11" text-anchor="middle">buste 34°</text>
      <rect x="202" y="196" width="58" height="24" rx="7" fill="#3f5efb"/><text x="231" y="213" font-size="13" font-weight="700" fill="#fff" text-anchor="middle">genou 92°</text>
    </g>
    <g transform="translate(222 244)" ${t}>
      <rect width="132" height="92" rx="18" fill="#14171d" stroke="#323a48"/>
      <circle cx="44" cy="46" r="27" fill="none" stroke="#2a3039" stroke-width="7"/>
      <circle cx="44" cy="46" r="27" fill="none" stroke="#0aac23" stroke-width="7" stroke-linecap="round" stroke-dasharray="139 170" transform="rotate(-90 44 46)"/>
      <text x="44" y="54" text-anchor="middle" font-size="24" font-weight="700" fill="#fff">82</text>
      <text x="80" y="40" font-size="11" fill="#a7afbc" letter-spacing="1">SCORE</text><text x="80" y="62" font-size="20" font-weight="700" fill="#fff">Bien</text>
    </g>
  </svg>`;
}

function itemHTML(r, url) {
  const s = r.summary || {}; const b = band(s.overall);
  const thumb = r.thumb ? url(r.thumb) : '';
  return `<a class="item" href="#/resultat/${r.id}">
    ${thumb ? `<img class="thumb" src="${thumb}" alt="">` : '<div class="thumb"></div>'}
    <div class="meta"><b>${esc(titleOf(s.exerciseIds || [r.exerciseId]))}</b>
      <span class="small muted">${dateFr(r.createdAt, true)}${r.client ? ` · ${esc(r.client)}` : ''}</span>
      <span class="small muted">${s.nSeries ?? '?'} série${s.nSeries > 1 ? 's' : ''} · ${s.reps ?? 0} reps</span></div>
    <div class="score"><small>${b.label}</small>${ring(s.overall ?? null, 54, { label: false })}</div>${icon('next', 'chev')}</a>`;
}
function urlKeeper() {
  const urls = []; onLeave(() => urls.forEach((u) => URL.revokeObjectURL(u)));
  return (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
}

async function viewHome() {
  const list = await store.list();
  const url = urlKeeper();
  view.innerHTML = `
  <section class="hero${list.length ? ' returning' : ''}">
    <div>
      <p class="eyebrow">Analyse vidéo · musculation</p>
      <h1>Votre technique, <em>mesurée</em> rep par rep</h1>
      <p class="lead">Filmez une série avec votre téléphone. L'application reconnaît l'exercice, compte les répétitions, mesure les angles et le tempo, puis donne un score sur 100 avec des conseils simples à appliquer.</p>
      <div class="hero-actions">
        <a class="btn primary lg" href="#/nouvelle">${icon('plus')}Nouvelle analyse</a>
        <button class="btn lg hidden" data-install>${icon('install')}Installer l'application</button>
      </div>
      <ul class="facts">
        <li><b>${EXERCISES.length - 1}</b><span>exercices reconnus</span></li>
        <li><b>/100</b><span>score de technique</span></li>
        <li><b>100 %</b><span>analysé sur l'appareil</span></li>
      </ul>
    </div>
    ${heroArt()}
  </section>
  <div id="jobBanner"></div>
  <section class="section">
    <div class="section-head"><h2>Dernières analyses</h2>${list.length ? '<a href="#/historique">Tout voir</a>' : ''}</div>
    ${list.length ? `<div class="list">${list.slice(0, 5).map((r) => itemHTML(r, url)).join('')}</div>`
    : `<div class="empty">${icon('video')}<p>Aucune analyse pour l'instant.</p><a class="btn primary" href="#/nouvelle">${icon('plus')}Filmer une première série</a></div>`}
  </section>
  <section class="section">
    <h2>Comment ça marche</h2>
    <div class="steps">
      <div class="step"><b class="n">01</b><div><h3>Filmez</h3><p class="small muted">Téléphone posé, tout le corps visible. ${EXERCISES.length - 1} exercices reconnus.</p></div></div>
      <div class="step"><b class="n">02</b><div><h3>Analysez</h3><p class="small muted">Squelette, angles, tempo et répétitions, image par image.</p></div></div>
      <div class="step"><b class="n">03</b><div><h3>Progressez</h3><p class="small muted">Score sur 100, vidéo annotée et rapport à partager.</p></div></div>
    </div>
  </section>`;
  paintJobBanner();
  setupInstall();
}

function paintJobBanner() {
  const el = document.getElementById('jobBanner'); if (!el) return;
  if (!job) { el.innerHTML = ''; return; }
  const pct = job.total ? Math.round((100 * job.done) / job.total) : 0;
  el.innerHTML = `<a class="banner section" href="#/analyse" style="text-decoration:none;color:inherit;align-items:center">
    ${job.error ? icon('alert') : '<div class="spinner" style="width:22px;height:22px;margin:0"></div>'}
    <div><b>${job.error ? 'L\'analyse a échoué' : `Analyse en cours : ${pct} %`}</b><div class="small muted">${esc(job.exName)} · ${esc(job.fileName)}</div></div></a>`;
}

// ---------------------------------------------------------------- new analysis
// Filming advice when the exercise is not known yet (automatic detection).
const FILM_TIPS = [
  'Filmez de profil pour la plupart des exercices ; de face pour les tractions, le tirage vertical, les shrugs et les élévations latérales.',
  'Téléphone posé (pas tenu à la main), à 2–4 m, tout le corps dans l\'image.',
  'Bonne lumière, sans contre-jour. Évitez qu\'une autre personne passe devant.',
  'Plusieurs séries ou plusieurs exercices dans la même vidéo ? Chaque changement de plan devient une série, reconnue séparément.',
];

function viewNew() {
  const st = settings.get();
  const coarse = matchMedia('(pointer: coarse)').matches;
  view.innerHTML = `
  <div class="page-head"><p class="eyebrow">En 2 étapes</p><h1>Nouvelle analyse</h1></div>
  <section class="card" id="step1">
    <h2 class="step-title"><span class="n">1</span>Votre vidéo</h2>
    <div class="banner" id="tips"></div>
    <div class="file-drop" style="margin-top:16px;${coarse ? '' : 'grid-template-columns:1fr'}">
      ${coarse ? `<label class="drop-tile">${icon('video')}Filmer maintenant<small>Caméra arrière</small><input type="file" accept="video/*" capture="environment" hidden data-file></label>` : ''}
      <label class="drop-tile">${icon('upload')}Choisir une vidéo<small>${coarse ? 'Dans la galerie' : 'ou la glisser ici · MP4, MOV, WebM'}</small><input type="file" accept="video/*" hidden data-file></label>
    </div>
    <div id="chosen" style="margin-top:12px"></div>
  </section>
  <section class="card section" id="step2">
    <h2 class="step-title"><span class="n">2</span>Quel exercice ?</h2>
    <div class="mode-pick" role="radiogroup" aria-label="Choix de l'exercice">
      <label class="mode-opt"><input type="radio" name="mode" value="auto" ${draft.mode === 'auto' ? 'checked' : ''}>
        <span class="mode-ic">${icon('scan')}</span>
        <span><b>Détection automatique</b><span class="badge">Recommandé</span>
          <small>L'application reconnaît l'exercice de chaque série. Vous pourrez le corriger après l'analyse.</small></span>
        <span class="tick">${icon('check')}</span></label>
      <label class="mode-opt"><input type="radio" name="mode" value="manual" ${draft.mode === 'manual' ? 'checked' : ''}>
        <span class="mode-ic">${icon('list')}</span>
        <span><b>Je choisis l'exercice</b>
          <small>Pour une variante, ou si la détection s'est trompée sur une vidéo semblable.</small></span>
        <span class="tick">${icon('check')}</span></label>
    </div>
    <div id="manual" class="${draft.mode === 'manual' ? '' : 'hidden'}" style="margin-top:16px">
      <div class="search">${icon('search')}<input type="search" id="q" placeholder="Rechercher : squat, rowing, curl…" value="${esc(draft.q)}" aria-label="Rechercher un exercice"></div>
      <div class="pill-group" id="cats" style="margin:12px 0">${['Tous', ...CATEGORIES].map((c) => `<button data-c="${c}" aria-pressed="${c === draft.cat}">${c}</button>`).join('')}</div>
      <div class="grid cols-3" id="exgrid"></div>
    </div>
    <div class="grid cols-2" style="margin-top:20px">
      <label class="field"><span>Client (facultatif)</span><input type="text" id="client" value="${esc(draft.client)}" placeholder="Prénom ou nom" autocomplete="off"></label>
      <label class="field"><span>Charge (facultatif)</span><div class="inline-field"><input type="number" id="load" min="0" step="0.5" inputmode="decimal" value="${esc(draft.load)}">
        <select id="unit" aria-label="Unité"><option ${draft.unit === 'kg' ? 'selected' : ''}>kg</option><option ${draft.unit === 'lb' ? 'selected' : ''}>lb</option></select></div></label>
    </div>
    <label class="field" style="margin-top:12px"><span>Notes (facultatif)</span><textarea id="notes" placeholder="Ressenti, objectif de la séance…">${esc(draft.notes)}</textarea></label>
    <button class="btn primary lg block" id="go" style="margin-top:16px" aria-describedby="goHint">Lancer l'analyse</button>
    <p class="small muted" id="goHint" style="margin-top:8px"></p>
    <p class="small muted" style="margin-top:4px">Précision « ${{ lite: 'Rapide', full: 'Standard', heavy: 'Précise' }[st.precision]} » (modifiable dans Réglages). L'analyse prend environ 1 à 3 fois la durée de la vidéo selon l'appareil.</p>
  </section>`;

  const chosenEx = () => (draft.mode === 'manual' && draft.exerciseId ? byId(draft.exerciseId) : null);
  const paintTips = () => {
    const ex = chosenEx();
    $('#tips').innerHTML = `${icon('camera')}<div><b>${ex ? `Comment filmer : ${esc(ex.name)}` : 'Comment filmer'}</b>
      <ul class="checklist small">${(ex ? [ex.viewHelp, ...FILM_TIPS.slice(1)] : FILM_TIPS).map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}</ul></div>`;
  };
  const paintGo = () => {
    const missing = !draft.file ? 'Choisissez d\'abord une vidéo.' : draft.mode === 'manual' && !draft.exerciseId ? 'Choisissez l\'exercice dans la liste, ou la détection automatique.' : '';
    $('#go').disabled = !!missing;
    $('#goHint').textContent = missing || (draft.mode === 'auto' ? 'L\'exercice sera reconnu pendant l\'analyse.' : `Exercice : ${byId(draft.exerciseId).name}.`);
  };

  // step 1: the video
  const s1 = $('#step1'), chosen = $('#chosen');
  const paintFile = () => {
    if (!draft.file) { chosen.innerHTML = ''; paintGo(); return; }
    const u = URL.createObjectURL(draft.file); onLeave(() => URL.revokeObjectURL(u));
    chosen.innerHTML = `<video class="preview-video" src="${u}" controls muted playsinline preload="metadata"></video>
      <p class="small muted" id="finfo" style="margin-top:6px">${esc(draft.file.name)} · ${(draft.file.size / 1e6).toFixed(1).replace('.', ',')} Mo</p>`;
    $('video', chosen).addEventListener('loadedmetadata', (e) => {
      const d = e.target.duration;
      $('#finfo').textContent += ` · ${mmss(d)}${d > 90 ? ' · vidéo longue : analyse à 15 images/s' : ''}`;
    });
    paintGo();
  };
  $$('[data-file]', s1).forEach((inp) => inp.addEventListener('change', () => { if (inp.files[0]) { draft.file = inp.files[0]; paintFile(); } }));
  const tiles = $$('.drop-tile', s1);
  s1.addEventListener('dragover', (e) => { e.preventDefault(); tiles.forEach((t) => t.classList.add('over')); });
  s1.addEventListener('dragleave', (e) => { if (!s1.contains(e.relatedTarget)) tiles.forEach((t) => t.classList.remove('over')); });
  s1.addEventListener('drop', (e) => { e.preventDefault(); tiles.forEach((t) => t.classList.remove('over')); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('video/')); if (f) { draft.file = f; paintFile(); } });

  // step 2: automatic detection, or the exercise list
  const grid = $('#exgrid');
  const paintGrid = () => {
    const q = norm(draft.q.trim());
    const list = EXERCISES.filter((e) => (draft.cat === 'Tous' || e.category === draft.cat) && (!q || norm(`${e.name} ${e.equipment} ${e.category}`).includes(q)));
    grid.innerHTML = list.length ? list.map((e) => `<button class="ex-card" data-id="${e.id}" aria-pressed="${e.id === draft.exerciseId}">
      <span class="tick">${icon('check')}</span><b>${esc(e.name)}</b><span class="muted">${esc(e.equipment)}</span><span class="badge">${icon('camera')}Filmer ${VIEWS_FR[e.view]}</span></button>`).join('')
      : '<div class="empty">Aucun exercice trouvé. Choisissez « Autre mouvement » pour un exercice non listé.</div>';
  };
  paintGrid();
  $$('input[name="mode"]').forEach((r) => r.addEventListener('change', () => {
    draft.mode = r.value;
    $('#manual').classList.toggle('hidden', draft.mode !== 'manual');
    paintTips(); paintGo();
  }));
  $('#q').addEventListener('input', (e) => { draft.q = e.target.value; paintGrid(); });
  $('#cats').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    draft.cat = b.dataset.c; $$('#cats button').forEach((x) => x.setAttribute('aria-pressed', x === b)); paintGrid();
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.ex-card'); if (!b) return;
    draft.exerciseId = b.dataset.id;
    $$('.ex-card', grid).forEach((x) => x.setAttribute('aria-pressed', x === b));
    paintTips(); paintGo();
  });
  $('#client').addEventListener('input', (e) => { draft.client = e.target.value; });
  $('#load').addEventListener('input', (e) => { draft.load = e.target.value; });
  $('#unit').addEventListener('change', (e) => { draft.unit = e.target.value; });
  $('#notes').addEventListener('input', (e) => { draft.notes = e.target.value; });
  $('#go').addEventListener('click', () => startAnalysis());
  paintTips(); paintFile();
}

async function startAnalysis() {
  if (job && !job.error) { location.hash = '#/analyse'; return; }
  const d = draft; const st = settings.get();
  const ctrl = new AbortController();
  const auto = d.mode !== 'manual' || !d.exerciseId;
  job = { status: 'Préparation…', done: 0, total: 0, eta: null, ctrl, error: null, exName: auto ? 'Détection automatique' : byId(d.exerciseId).name, fileName: d.file.name };
  location.hash = '#/analyse';
  let wake = null;
  try { wake = await navigator.wakeLock?.request('screen'); } catch (_) { /* optional */ }
  try {
    const pose = await extractPose(d.file, {
      precision: st.precision, maxFps: st.maxFps, signal: ctrl.signal,
      onStatus: (s) => { job.status = s; paintJob(); },
      onProgress: (p) => { Object.assign(job, p); paintJob(); },
    });
    const cuts = detectSeries(pose);
    let defs;
    if (auto) {
      job.status = 'Reconnaissance de l\'exercice…'; job.eta = null; paintJob();
      await new Promise((r) => setTimeout(r, 0)); // let the status show
      defs = recognize(pose, cuts).map((s) => ({ start: s.start, end: s.end, exerciseId: s.exerciseId,
        auto: { id: s.auto.id, confidence: s.auto.confidence, level: s.auto.level, alternatives: s.auto.alternatives } }));
      job.exName = titleOf([...new Set(defs.map((s) => s.exerciseId))]);
    } else defs = cuts.map((s) => ({ start: s.start, end: s.end, exerciseId: d.exerciseId }));
    job.status = 'Calcul du score…'; job.eta = null; paintJob();
    const A = analyze(pose, defs);
    const id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const rec = {
      id, createdAt: Date.now(), exerciseId: auto ? mainExercise(defs) : d.exerciseId, detected: auto, client: d.client.trim(), load: d.load, unit: d.unit, notes: d.notes.trim(), fileName: d.file.name,
      video: st.keepVideo ? d.file : null,
      pose: { fps: pose.fps, videoFps: pose.videoFps, n: pose.n, W: pose.W, H: pose.H, duration: pose.duration, precision: pose.precision, delegate: pose.delegate, p2: pose.p2, p3: pose.p3, diff: pose.diff },
      series: defs, summary: summarize(A),
    };
    const comp = new Compositor(A, pose, rec);
    job.status = 'Préparation des images…'; paintJob();
    Object.assign(rec, await captureFrames(d.file, pose, A, comp, !st.keepVideo));
    await store.put(rec);
    current = { id, rec, pose, A, comp, reports: {} };
    job = null; draft = newDraft();
    location.hash = `#/resultat/${id}`;
  } catch (e) {
    if (e.name === 'AbortError') { job = null; if (location.hash === '#/analyse') location.hash = '#/nouvelle'; return; }
    console.error(e);
    if (job) { job.error = await analysisError(e); paintJob(); paintJobBanner(); }
  } finally { try { await wake?.release(); } catch (_) { /* ignore */ } }
}

/** The exercise of most of the video (for a record with several séries). */
function mainExercise(defs) {
  const len = {};
  defs.forEach((s) => { if (s.exerciseId !== 'skip') len[s.exerciseId] = (len[s.exerciseId] || 0) + s.end - s.start; });
  const ids = Object.keys(len).sort((a, b) => (a === 'generic') - (b === 'generic') || len[b] - len[a]);
  return ids[0] || 'generic';
}

function toJpeg(src, q, maxW) {
  const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, s = Math.min(1, maxW / sw);
  const c = document.createElement('canvas'); c.width = Math.round(sw * s); c.height = Math.round(sh * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', q));
}
function cropSquare(c) {
  const s = Math.min(c.width, c.height); const o = document.createElement('canvas'); o.width = o.height = s;
  o.getContext('2d').drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 0, 0, s, s); return o;
}
/** Thumbnail, plus raw key frames when the video itself is not kept (so reports still have pictures). */
async function captureFrames(file, pose, A, comp, raw) {
  const url = URL.createObjectURL(file);
  try {
    const v = await loadVideo(url);
    const at = (i) => seek(v, Math.min(pose.duration - 0.001, (i + 0.5) / pose.fps));
    const s0 = A.series.find((s) => s.reps.length) || A.series[0];
    const r0 = s0 && medianRep(s0); const ti = r0 ? r0.turn : Math.floor(pose.n / 2);
    await at(ti);
    const full = document.createElement('canvas'); full.width = pose.W; full.height = pose.H;
    comp.draw(full.getContext('2d'), v, ti, { panel: false, callout: false });
    const thumb = await toJpeg(cropSquare(full), 0.8, 240);
    let rawFrames = null;
    if (raw) {
      const idx = new Set();
      A.series.forEach((s) => { idx.add(Math.floor((s.start + s.end) / 2)); s.reps.forEach((r) => { idx.add(r.start); idx.add(r.turn); }); });
      rawFrames = [];
      for (const i of [...idx].sort((a, b) => a - b)) { await at(i); rawFrames.push({ i, blob: await toJpeg(v, 0.82, 720) }); }
    }
    v.removeAttribute('src');
    return { thumb, rawFrames };
  } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- progress
function viewProgress() {
  if (!job) { location.hash = '#/'; return; }
  view.innerHTML = `<div class="analyse-box card" id="job">
    <p class="eyebrow">${esc(job.exName)}</p>
    <h1>Analyse en cours</h1>
    <p class="muted">${esc(job.fileName)}</p>
    <div class="big" id="jpct" aria-live="off">0<small>%</small></div>
    <div class="progress"><div id="jbar"></div></div>
    <p class="muted" id="jstatus" style="margin-top:12px"></p>
    <p class="small muted">Gardez cette page ouverte. L'analyse se fait sur votre appareil : la vidéo n'est envoyée nulle part.</p>
    <div class="row" style="justify-content:center" id="jbtns"><button class="btn" id="jcancel">Annuler</button></div>
  </div>`;
  $('#jcancel').onclick = () => job?.ctrl.abort();
  paintJob();
}
function paintJob() {
  paintJobBanner();
  const box = document.getElementById('job'); if (!box || !job) return;
  const pct = job.total ? Math.round((100 * job.done) / job.total) : 0;
  $('#jpct').innerHTML = `${pct}<small>%</small>`;
  $('#jbar').style.width = `${pct}%`;
  $('#jstatus').textContent = [job.status, job.total ? `image ${job.done} sur ${job.total}` : '', etaTxt(job.eta)].filter(Boolean).join(' · ');
  if (job.error) {
    $('h1', box).textContent = 'L\'analyse a échoué';
    $('#jstatus').innerHTML = `<span class="banner bad" style="text-align:left">${icon('alert')}<span>${esc(job.error)}</span></span>`;
    $('#jbtns').innerHTML = '<button class="btn primary" id="jretry">Réessayer</button><a class="btn" href="#/nouvelle" id="jback">Retour</a>';
    $('#jretry').onclick = () => { job = null; startAnalysis(); };
    $('#jback').onclick = () => { job = null; };
  }
}

// ---------------------------------------------------------------- result
const TABS = [['resume', 'Résumé'], ['video', 'Vidéo'], ['rapport', 'Rapport'], ['donnees', 'Données']];

async function viewResult(id, tab) {
  const prevScroll = view.dataset.result === id ? window.scrollY : 0;
  if (view.dataset.result !== id) view.innerHTML = '<div class="spinner" style="margin-top:60px"></div>';
  const cur = await loadCurrent(id);
  if (!cur) { view.dataset.result = ''; view.innerHTML = '<div class="empty">Analyse introuvable. Elle a peut-être été supprimée.</div>'; return; }
  view.dataset.result = id;
  onLeave(() => { if (!location.hash.startsWith(`#/resultat/${id}`)) view.dataset.result = ''; });
  const { rec, A } = cur;
  view.innerHTML = `
    <div class="result-head">
      <div>${ring(A.overall, 136)}</div>
      <div><p class="small muted" style="margin:0">${dateFr(rec.createdAt, true)}${rec.client ? ` · ${esc(rec.client)}` : ''}</p>
        <h1>${esc(titleOf(rec.summary.exerciseIds))}</h1>
        <div class="row">${scoreChip(A.overall, { solid: true, text: band(A.overall).label })}${rec.series.some((s) => s.auto && s.exerciseId === s.auto.id && s.exerciseId !== 'skip') ? `<span class="badge">${icon('scan')}Exercice détecté automatiquement</span>` : ''}</div></div>
      <div class="kpis">
        <div><b>${rec.summary.nSeries}</b><span>série${rec.summary.nSeries > 1 ? 's' : ''}</span></div>
        <div><b>${A.repsTotal}</b><span>répétition${A.repsTotal > 1 ? 's' : ''}</span></div>
        <div><b>${A.findings.issues.length}</b><span>à corriger</span></div>
        <div><b>${A.findings.strengths.length}</b><span>point${A.findings.strengths.length > 1 ? 's' : ''} fort${A.findings.strengths.length > 1 ? 's' : ''}</span></div>
      </div>
    </div>
    <nav class="tabs" aria-label="Sections du résultat">${TABS.map(([k, l]) => `<a href="#/resultat/${id}/${k}" class="${k === tab ? 'active' : ''}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
    <div id="tab"></div>`;
  const el = $('#tab');
  await ({ resume: tabSummary, video: tabVideo, rapport: tabReport, donnees: tabData }[tab] || tabSummary)(el, cur);
  if (prevScroll) window.scrollTo(0, prevScroll);
}

function seriesNames(idx) { return idx.map((k) => `S${k + 1}`).join(', '); }

function tabSummary(el, cur) {
  const { rec, A, pose } = cur; const F = A.findings;
  const issues = F.issues;
  const warn = [];
  A.series.forEach((s, k) => { if (!s.skipped && !s.reliable) warn.push(`Série ${k + 1} : une partie du corps est cachée, la série n'est pas notée. Conseil : ${s.ex.viewHelp}`); });
  const viewMiss = new Set();
  A.series.forEach((s) => s.crits.forEach((x) => { if (!x.measured && /Nécessite/.test(x.reason)) viewMiss.add(`${x.label} (${x.reason.replace('Nécessite une vidéo ', 'vidéo ')})`); }));
  if (viewMiss.size) warn.push(`Non mesuré avec cet angle de caméra : ${[...viewMiss].join(', ')}.`);
  const offView = A.series.map((s, k) => ({ s, k })).filter(({ s }) => !s.skipped && s.reliable && ((s.view === 'face' && s.ex.view === 'profil') || (s.view === 'profil' && s.ex.view === 'face')));
  if (offView.length) {
    const ex = offView[0].s.ex;
    warn.push(`${offView.length > 1 ? 'Séries' : 'Série'} ${offView.map(({ k }) => k + 1).join(', ')} filmée${offView.length > 1 ? 's' : ''} ${VIEWS_FR[offView[0].s.view]} : pour « ${ex.name} », la vue conseillée est ${VIEWS_FR[ex.view]}. Les angles mesurés sont moins fiables.`);
  }
  const fault = (e) => {
    const x = e.worst.x, c = x.c, s = c.simple, st = e.ratio < 0.6 ? 'bad' : 'warn';
    const where = e.series.filter((k) => { const q = A.series[k].crits.find((z) => z.id === e.id); return q && q.points / q.weight < 0.8; });
    return `<div class="finding"><div class="ic ${st}">${icon('alert')}</div><div><b>${esc(s.faultTitle || c.label)}</b>
      <div class="small muted">${esc(c.tech.fault ? c.tech.fault(x.value) : c.label)}${where.length ? ` · ${seriesNames(where)}` : ''}</div>
      ${s.fix?.length ? `<ul class="small">${s.fix.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
      ${s.tip ? `<div class="tip"><b>Astuce</b>${esc(s.tip)}</div>` : ''}</div></div>`;
  };
  const good = (e) => {
    const x = e.best.x, c = x.c;
    return `<div class="finding"><div class="ic good">${icon('check')}</div><div><b>${esc(c.simple.goodTitle || c.label)}</b>
      <div class="small muted">${esc(c.tech.good ? c.tech.good(x.value) : '')}</div></div></div>`;
  };
  const exIds = [...new Set(rec.series.map((s) => s.exerciseId).filter((x) => x !== 'skip'))];
  const unsure = rec.series.map((s, k) => ({ s, k })).filter(({ s }) => s.auto && s.exerciseId === s.auto.id && s.auto.level !== 'haute');
  const check = unsure.length ? `<div class="banner warn" style="margin-bottom:12px">${icon('scan')}<div><b>Vérifiez l'exercice ${unsure.length > 1 ? `des séries ${listFr(unsure.map(({ k }) => k + 1))}` : `de la série ${unsure[0].k + 1}`}</b>
      <p class="small" style="margin:2px 0 8px">${unsure.some(({ s }) => s.exerciseId === 'generic') ? 'Exercice non reconnu' : 'Reconnaissance incertaine'} : s'il n'est pas juste, corrigez-le, le score est recalculé tout de suite.</p>
      <a class="btn sm" href="#series" id="goSeries">Vérifier les séries</a></div></div>` : '';
  el.innerHTML = `
    ${check}
    ${warn.length ? `<div class="banner warn">${icon('info')}<div>${warn.map((w) => `<p class="small" style="margin:0 0 4px">${esc(w)}</p>`).join('')}</div></div>` : ''}
    <div class="grid cols-2" style="margin-top:16px">
      <section class="card"><h2 class="card-title">À corriger <span class="count">${issues.length}</span></h2>${issues.length ? issues.map(fault).join('') : `<p class="muted">${A.overall == null ? 'Aucune série notée.' : 'Rien d\'important à corriger. Bravo !'}</p>`}</section>
      <section class="card"><h2 class="card-title">Points forts <span class="count">${F.strengths.length}</span></h2>${F.strengths.length ? F.strengths.map(good).join('') : '<p class="muted">Pas encore de point fort mesuré.</p>'}</section>
    </div>
    <section class="section" id="series" tabindex="-1">
      <div class="section-head"><h2>Séries détectées</h2></div>
      <div class="card">
        <label class="field"><span>Exercice pour toutes les séries</span><select id="exAll">${exIds.length > 1 ? '<option value="" selected>Plusieurs exercices</option>' : ''}${exOptions(exIds.length === 1 ? exIds[0] : '', false)}</select></label>
        <p class="small muted" style="margin-top:8px">Chaque changement de plan dans la vidéo crée une série. Si l'exercice d'une série n'est pas le bon, changez-le : le score est recalculé tout de suite.</p>
        ${A.series.map((s, k) => serieHTML(s, k, cur)).join('')}
      </div>
    </section>
    <section class="section card">
      <h2>Informations</h2>
      <div class="grid cols-2">
        <label class="field"><span>Client</span><input type="text" data-info="client" value="${esc(rec.client)}" autocomplete="off"></label>
        <label class="field"><span>Charge</span><div class="inline-field"><input type="number" data-info="load" min="0" step="0.5" inputmode="decimal" value="${esc(rec.load)}">
          <select data-info="unit" aria-label="Unité"><option ${rec.unit === 'kg' ? 'selected' : ''}>kg</option><option ${rec.unit === 'lb' ? 'selected' : ''}>lb</option></select></div></label>
      </div>
      <label class="field" style="margin-top:12px"><span>Notes</span><textarea data-info="notes">${esc(rec.notes)}</textarea></label>
      <p class="small muted" style="margin-top:8px">Vidéo : ${esc(rec.fileName)} · ${fmt(pose.duration, 1)} s · ${Math.round(pose.fps)} images/s analysées · modèle ${esc(pose.precision)}${rec.video ? '' : ' · vidéo non conservée'}</p>
    </section>`;
  const rescore = async () => { reanalyze(); await store.put(cur.rec); viewResult(cur.id, 'resume'); };
  $('#exAll').addEventListener('change', (e) => {
    if (!e.target.value) return;
    cur.rec.series.forEach((s) => { if (s.exerciseId !== 'skip') s.exerciseId = e.target.value; });
    cur.rec.exerciseId = e.target.value; rescore();
  });
  $$('.exSel', el).forEach((sel) => sel.addEventListener('change', () => { cur.rec.series[+sel.dataset.k].exerciseId = sel.value; rescore(); }));
  $$('[data-alt]', el).forEach((b) => b.addEventListener('click', () => {
    const k = +b.dataset.k; cur.rec.series[k].exerciseId = b.dataset.alt;
    toast(`Série ${k + 1} : ${byId(b.dataset.alt).name}.`); rescore();
  }));
  $('#goSeries')?.addEventListener('click', (e) => {
    e.preventDefault(); const t = $('#series');
    t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); t.focus({ preventScroll: true });
  });
  $$('[data-info]', el).forEach((inp) => inp.addEventListener('change', async () => {
    cur.rec[inp.dataset.info] = inp.value.trim(); cur.reports = {};
    await store.put(cur.rec); toast('Informations enregistrées.');
  }));
}

function serieHTML(s, k, cur) {
  const fps = cur.pose.fps, rec = cur.rec;
  const meta = s.skipped ? 'ignorée' : `${s.reps.length} rep${s.reps.length > 1 ? 's' : ''} · vue ${VIEWS_FR[s.view] || s.view}`;
  const rows = s.crits.map((x) => {
    if (!x.measured) return `<tr><td>${esc(x.label)}</td><td colspan="3" class="muted">${esc(x.reason)}</td></tr>`;
    const fr = x.points / x.weight; const col = `var(--st-${band(fr * 100).key})`;
    return `<tr><td>${esc(x.label)}</td><td><b>${fmt(x.value, x.c.dec)}${x.c.unit}</b></td><td class="small muted">${esc(x.c.target(x.c))}</td>
      <td style="white-space:nowrap"><span class="bar"><i style="width:${Math.round(fr * 100)}%;background:${col}"></i></span> ${Math.round(x.points)}/${x.weight}</td></tr>`;
  }).join('');
  return `<div class="serie">
    <div class="serie-head"><b>Série ${k + 1}</b><span class="muted small">${mmss(s.start / fps)} → ${mmss(s.end / fps)} · ${meta}</span><span class="spacer"></span>${scoreChip(s.score)}</div>
    ${detectionHTML(rec.series[k], k)}
    <div class="row" style="margin-top:10px"><select class="exSel" data-k="${k}" aria-label="Exercice de la série ${k + 1}">${exOptions(rec.series[k].exerciseId, true)}</select>
      ${rec.video ? `<a class="btn" href="#/resultat/${cur.id}/video?t=${(s.start / fps).toFixed(2)}">${icon('play')}Voir</a>` : ''}</div>
    ${s.skipped ? '' : `<details><summary>Détail des critères</summary><div class="scroll-x"><table class="crit-table"><thead><tr><th>Critère</th><th>Mesure</th><th>Cible</th><th>Points</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${s.partial ? '<p class="small muted">Score partiel : moins de 60 % des critères ont pu être mesurés.</p>' : ''}
      ${s.reps.length ? `<p class="small muted">Tempo médian : ${fmt(s.conc, 1)} s ${esc(s.ex.phases.conc.toLowerCase())} · ${fmt(s.ecc, 1)} s ${esc(s.ex.phases.ecc.toLowerCase())}</p>` : ''}</details>`}
  </div>`;
}

const LEVEL_FR = { haute: 'élevée', moyenne: 'moyenne', faible: 'faible' };
/** What the automatic detection found for one série, and one-tap corrections when it is unsure. */
function detectionHTML(sd, k) {
  const a = sd.auto; if (!a) return '';
  if (sd.exerciseId !== a.id) {
    return `<p class="det small muted">${icon('check')}<span>Exercice choisi à la main${a.id === 'generic' ? '' : ` · la détection proposait ${esc(byId(a.id).name)}`}</span></p>`;
  }
  const alts = a.level === 'haute' ? [] : a.alternatives.filter((id) => id !== 'generic').slice(0, a.id === 'generic' ? 3 : 2);
  return `<p class="det small ${a.level}">${icon('scan')}<span>${a.id === 'generic' ? 'Exercice non reconnu : choisissez-le pour un score complet' : `Détecté automatiquement · fiabilité ${LEVEL_FR[a.level]}`}</span></p>
    ${alts.length ? `<div class="alt-row"><span class="small muted">${a.id === 'generic' ? 'Peut-être :' : 'Ou plutôt :'}</span>${alts.map((id) => `<button class="btn sm" data-alt="${id}" data-k="${k}">${esc(byId(id).name)}</button>`).join('')}</div>` : ''}`;
}

function tabVideo(el, cur) {
  const { rec, pose, A } = cur;
  if (!rec.video) {
    el.innerHTML = '<div class="empty">La vidéo n\'a pas été conservée (réglage « Conserver les vidéos » désactivé). Les mesures et les rapports restent disponibles.</div>';
    return;
  }
  const t0 = +(new URLSearchParams(location.hash.split('?')[1] || '').get('t') || 0);
  el.innerHTML = `
    <div class="player"><canvas id="pc" aria-label="Vidéo annotée"></canvas></div>
    <div class="controls">
      <button class="btn icon-btn" id="pp" aria-label="Lecture">${icon('play')}</button>
      <button class="btn icon-btn" id="fb" aria-label="Image précédente">${icon('prev')}</button>
      <button class="btn icon-btn" id="ff" aria-label="Image suivante">${icon('next')}</button>
      <input type="range" id="scrub" min="0" max="1000" value="0" aria-label="Position dans la vidéo">
      <span class="time" id="tm">0:00 / ${mmss(pose.duration)}</span>
    </div>
    <div class="controls">
      <select id="spd" aria-label="Vitesse"><option value="0.25">0,25×</option><option value="0.5">0,5×</option><option value="1" selected>1×</option></select>
      <label class="row small" style="gap:6px"><input type="checkbox" id="pan" ${innerWidth >= 600 ? 'checked' : ''}> Panneau de mesures</label>
      <span class="spacer"></span>
      <div class="pill-group" id="jumps" aria-label="Aller à une série">${A.series.map((s, k) => `<button data-t="${s.start / pose.fps}">S${k + 1}</button>`).join('')}</div>
    </div>
    <section class="card section">
      <h2>Exporter la vidéo annotée</h2>
      ${recordingSupported() ? `<p class="muted small">La vidéo est rejouée une fois en temps réel (${mmss(pose.duration)}) pour être enregistrée. Gardez cet onglet au premier plan.</p>
      <div class="row"><label class="row small" style="gap:6px"><input type="checkbox" id="xpan" checked> Avec le panneau de mesures</label>
        <label class="row small" style="gap:6px"><input type="checkbox" id="xaud"> Avec le son</label></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="xgo">${icon('download')}Exporter la vidéo</button><button class="btn hidden" id="xcancel">Annuler</button></div>
      <div class="progress hidden" id="xprog" style="margin-top:12px"><div></div></div>
      <div id="xout" class="row" style="margin-top:12px"></div>` : '<p class="muted">L\'export vidéo n\'est pas pris en charge par ce navigateur. Essayez Chrome, Edge ou Safari récent.</p>'}
    </section>`;
  const video = document.createElement('video');
  const url = URL.createObjectURL(rec.video);
  video.src = url; video.playsInline = true; video.preload = 'auto';
  const cv = $('#pc'), ctx = cv.getContext('2d');
  let panel = innerWidth >= 600; // on phones the panel text would be too small next to the video
  const resize = () => { const { w, h } = cur.comp.size(panel); cv.width = w; cv.height = h; };
  const draw = () => {
    cur.comp.draw(ctx, video, cur.comp.frameIndex(video.currentTime), { panel });
    $('#tm').textContent = `${mmss(video.currentTime)} / ${mmss(pose.duration)}`;
    if (document.activeElement !== $('#scrub')) $('#scrub').value = Math.round((1000 * video.currentTime) / pose.duration);
  };
  const rvfc = 'requestVideoFrameCallback' in video;
  const tick = () => { draw(); if (!video.paused && !video.ended) schedule(); };
  const schedule = () => (rvfc ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick));
  video.addEventListener('play', () => { $('#pp').innerHTML = icon('pause'); $('#pp').setAttribute('aria-label', 'Pause'); schedule(); });
  video.addEventListener('pause', () => { $('#pp').innerHTML = icon('play'); $('#pp').setAttribute('aria-label', 'Lecture'); draw(); });
  video.addEventListener('ended', () => { $('#pp').innerHTML = icon('play'); });
  video.addEventListener('seeked', draw);
  video.addEventListener('loadeddata', () => { resize(); if (t0) video.currentTime = t0 + 0.01; draw(); }, { once: true });
  resize();
  const stepFrame = (d) => { video.pause(); video.currentTime = Math.max(0, Math.min(pose.duration - 0.001, video.currentTime + d / pose.fps)); };
  $('#pp').onclick = () => (video.paused || video.ended ? video.play() : video.pause());
  $('#fb').onclick = () => stepFrame(-1);
  $('#ff').onclick = () => stepFrame(1);
  $('#scrub').addEventListener('input', (e) => { video.currentTime = (e.target.value / 1000) * pose.duration; });
  $('#spd').addEventListener('change', (e) => { video.playbackRate = +e.target.value; });
  $('#pan').addEventListener('change', (e) => { panel = e.target.checked; resize(); draw(); });
  $('#jumps').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { video.currentTime = +b.dataset.t + 0.01; } });
  const onKey = (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range') return;
    if (e.key === ' ') { e.preventDefault(); $('#pp').click(); } else if (e.key === 'ArrowLeft') stepFrame(-1); else if (e.key === 'ArrowRight') stepFrame(1);
  };
  document.addEventListener('keydown', onKey);
  let exportCtrl = null;
  onLeave(() => { document.removeEventListener('keydown', onKey); video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); exportCtrl?.abort(); });

  if (!recordingSupported()) return;
  $('#xgo').onclick = async () => {
    exportCtrl = new AbortController();
    video.pause();
    const bar = $('#xprog div'); $('#xprog').classList.remove('hidden'); bar.style.width = '0%';
    $('#xgo').disabled = true; $('#xcancel').classList.remove('hidden'); $('#xout').innerHTML = '<span class="small muted">Enregistrement en cours…</span>';
    $('#xcancel').onclick = () => exportCtrl.abort();
    try {
      const { blob, ext } = await exportVideo({ videoBlob: rec.video, comp: cur.comp, panel: $('#xpan').checked, audio: $('#xaud').checked, signal: exportCtrl.signal,
        onProgress: (f) => { bar.style.width = `${Math.round(f * 100)}%`; } });
      const name = `${fileBase(rec)}-annotee.${ext}`;
      const file = new File([blob], name, { type: blob.type });
      const u = URL.createObjectURL(blob); onLeave(() => URL.revokeObjectURL(u));
      $('#xout').innerHTML = `<a class="btn primary" href="${u}" download="${name}">${icon('download')}Télécharger (${(blob.size / 1e6).toFixed(1).replace('.', ',')} Mo, ${ext.toUpperCase()})</a>
        ${canShareFiles(file) ? `<button class="btn" id="xshare">${icon('share')}Partager</button>` : ''}`;
      $('#xshare')?.addEventListener('click', () => shareFile(file, 'Vidéo annotée'));
    } catch (e) {
      $('#xout').innerHTML = '';
      if (e.name === 'AbortError') toast('Export annulé.'); else { console.error(e); toast(`Export impossible : ${e.message}`); }
    } finally {
      if ($('#xgo')) { $('#xgo').disabled = false; $('#xcancel').classList.add('hidden'); $('#xprog').classList.add('hidden'); }
      exportCtrl = null;
    }
  };
}

/** Frames for the reports: from the kept video, or from the stored key frames. */
async function frameSource(cur) {
  const { rec, pose } = cur;
  const paint = (img, i) => { const c = document.createElement('canvas'); c.width = pose.W; c.height = pose.H; cur.comp.draw(c.getContext('2d'), img, i, { panel: false, callout: false }); return c; };
  if (rec.video) {
    const url = URL.createObjectURL(rec.video); const v = await loadVideo(url);
    return { async get(i) { await seek(v, Math.min(pose.duration - 0.001, (i + 0.5) / pose.fps)); return { img: paint(v, i), i }; },
      close() { v.removeAttribute('src'); URL.revokeObjectURL(url); } };
  }
  if (rec.rawFrames?.length) {
    return { async get(i) {
      let best = rec.rawFrames[0]; for (const f of rec.rawFrames) if (Math.abs(f.i - i) < Math.abs(best.i - i)) best = f;
      const bmp = await createImageBitmap(best.blob); const c = paint(bmp, best.i); bmp.close?.(); return { img: c, i: best.i };
    }, close() {} };
  }
  return null;
}

async function tabReport(el, cur) {
  let kind = sessionStorage.getItem('am-report') || 'client';
  el.innerHTML = `
    <div class="row">
      <div class="segmented" role="group" aria-label="Type de rapport"><button data-k="client">Client (simple)</button><button data-k="tech">Technique (coach)</button></div>
      <span class="spacer"></span>
      <button class="btn" id="rdl" disabled>${icon('download')}Télécharger</button>
      <button class="btn hidden" id="rsh">${icon('share')}Partager</button>
    </div>
    <p class="small muted" id="rdesc" style="margin-top:10px"></p>
    <div class="report-preview" id="rprev"></div>`;
  const desc = { client: 'Pour votre client : des mots simples, peu de chiffres, les corrections prioritaires avec photos et un plan pour la prochaine séance.',
    tech: 'Pour le coach : mesures clés, graphiques, tableau par série, calcul du score critère par critère et images annotées.' };
  let token = 0;
  const gen = async () => {
    const my = ++token;
    $$('.segmented button', el).forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === kind));
    $('#rdesc').textContent = desc[kind];
    $('#rdl').disabled = true; $('#rsh').classList.add('hidden');
    const prev = $('#rprev'); prev.innerHTML = '<div class="spinner" style="margin:40px auto"></div><p class="small muted" style="text-align:center">Préparation du rapport…</p>';
    try {
      let out = cur.reports[kind];
      if (!out) {
        const src = await frameSource(cur);
        const frames = new Map();
        if (src) { for (const i of framesNeeded(kind, cur.A)) frames.set(i, await src.get(i)); src.close(); }
        const canvas = renderReport(kind, { A: cur.A, pose: cur.pose, record: cur.rec, settings: settings.get(), frames });
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        out = cur.reports[kind] = { blob, name: `${fileBase(cur.rec)}-rapport-${kind === 'client' ? 'client' : 'technique'}.png` };
      }
      if (my !== token || !document.body.contains(prev)) return;
      const u = URL.createObjectURL(out.blob); onLeave(() => URL.revokeObjectURL(u));
      prev.innerHTML = `<img src="${u}" alt="Rapport ${kind === 'client' ? 'client' : 'technique'}">`;
      $('#rdl').disabled = false; $('#rdl').onclick = () => download(out.blob, out.name);
      const file = new File([out.blob], out.name, { type: 'image/png' });
      if (canShareFiles(file)) { $('#rsh').classList.remove('hidden'); $('#rsh').onclick = () => shareFile(file, 'Rapport d\'analyse'); }
    } catch (e) { console.error(e); prev.innerHTML = `<div class="banner bad">${icon('alert')}<span>Rapport impossible : ${esc(e.message)}</span></div>`; }
  };
  $$('.segmented button', el).forEach((b) => b.addEventListener('click', () => { kind = b.dataset.k; sessionStorage.setItem('am-report', kind); gen(); }));
  gen();
}

function tabData(el, cur) {
  const { A, pose, rec } = cur; const fps = pose.fps;
  const amp = (s, r) => (s.signal && /Y$/.test(s.signal) ? `${Math.round(r.rom * 100)} %` : `${Math.round(r.rom)}°`);
  const blocks = A.series.map((s, k) => {
    if (s.skipped) return `<h3 class="section">Série ${k + 1} · ignorée</h3>`;
    const pc = s.crits.filter((x) => x.perRep);
    const head = `<tr><th>Rep</th><th>Début</th><th>${esc(s.ex.phases.conc.toLowerCase())}</th><th>${esc(s.ex.phases.ecc.toLowerCase())}</th><th>Amplitude</th>${pc.map((x) => `<th>${esc(x.label)}</th>`).join('')}</tr>`;
    const body = s.reps.map((r, j) => `<tr><td>${j + 1}</td><td>${fmt(r.start / fps, 1)} s</td><td>${fmt(r.conc, 2)} s</td><td>${fmt(r.ecc, 2)} s</td><td>${amp(s, r)}</td>
      ${pc.map((x) => `<td>${fmt(x.perRep[j], x.c.dec)}${x.c.unit}</td>`).join('')}</tr>`).join('');
    return `<h3 class="section">Série ${k + 1} · ${esc(s.ex.name)}</h3>
      ${s.reps.length ? `<div class="scroll-x card" style="padding:8px 12px"><table class="data-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>` : '<p class="muted small">Aucune répétition détectée.</p>'}`;
  }).join('');
  el.innerHTML = `
    <div class="row"><button class="btn" id="csv">${icon('download')}Répétitions (CSV)</button><button class="btn" id="json">${icon('download')}Mesures complètes (JSON)</button>
      <span class="spacer"></span><button class="btn danger" id="del">${icon('trash')}Supprimer l'analyse</button></div>
    ${blocks}
    <p class="small muted section">Amplitude : déplacement du repère suivi (en % de la longueur du buste) ou de l'angle (en °). Les valeurs par rep sont celles utilisées pour le score (médiane sur la série).</p>`;
  $('#csv').onclick = () => {
    const labels = [...new Set(A.series.flatMap((s) => s.crits.filter((x) => x.perRep).map((x) => `${x.label} (${x.c.unit.trim()})`)))];
    const n = (v, d = 2) => (isFinite(v) ? v.toFixed(d).replace('.', ',') : '');
    const lines = [['serie', 'exercice', 'rep', 'debut_s', 'phase1_s', 'phase2_s', 'amplitude', ...labels].join(';')];
    A.series.forEach((s, k) => s.reps.forEach((r, j) => {
      const vals = labels.map((l) => { const x = s.crits.find((q) => q.perRep && `${q.label} (${q.c.unit.trim()})` === l); return x ? n(x.perRep[j]) : ''; });
      lines.push([k + 1, `"${s.ex.name}"`, j + 1, n(r.start / fps), n(r.conc), n(r.ecc), n(r.rom, 3), ...vals].join(';'));
    }));
    download(new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), `${fileBase(rec)}-repetitions.csv`);
  };
  $('#json').onclick = () => {
    const out = {
      application: 'Analyse Muscu', version: APP_VERSION, date: new Date(rec.createdAt).toISOString(), client: rec.client, charge: rec.load ? `${rec.load} ${rec.unit}` : null,
      notes: rec.notes, video: rec.fileName, images_par_seconde: fps, modele: pose.precision, score_global: A.overall,
      series: A.series.map((s, k) => ({
        serie: k + 1, exercice: s.skipped ? null : s.ex.name, ignoree: !!s.skipped,
        detection: rec.series[k]?.auto ? { exercice: byId(rec.series[k].auto.id).name, fiabilite: LEVEL_FR[rec.series[k].auto.level], corrigee: rec.series[k].exerciseId !== rec.series[k].auto.id } : null, debut_s: +(s.start / fps).toFixed(2), fin_s: +(s.end / fps).toFixed(2), vue: s.view, score: s.score,
        repetitions: s.reps.map((r) => ({ debut_s: +(r.start / fps).toFixed(2), point_cle_s: +(r.turn / fps).toFixed(2), fin_s: +(r.end / fps).toFixed(2), phase1_s: +r.conc.toFixed(2), phase2_s: +r.ecc.toFixed(2), amplitude: +r.rom.toFixed(4) })),
        criteres: s.crits.map((x) => ({ id: x.id, critere: x.label, mesure: x.measured, valeur: x.measured ? +x.value.toFixed(3) : null, unite: x.c.unit.trim(), points: x.measured ? +x.points.toFixed(2) : null, max: x.weight, raison: x.reason || null })),
      })),
    };
    download(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), `${fileBase(rec)}-mesures.json`);
  };
  $('#del').onclick = async () => {
    if (!confirm('Supprimer définitivement cette analyse (vidéo, mesures et rapports) ? Cette action est irréversible.')) return;
    await store.del(rec.id); current = null; toast('Analyse supprimée.'); location.hash = '#/historique';
  };
}

// ---------------------------------------------------------------- history
async function viewHistory() {
  const list = await store.list();
  const url = urlKeeper();
  const exIds = [...new Set(list.flatMap((r) => r.summary?.exerciseIds || [r.exerciseId]))];
  const st = { ex: '', q: '' };
  view.innerHTML = `
    <div class="page-head"><p class="eyebrow">${list.length} analyse${list.length > 1 ? 's' : ''}</p><h1>Historique</h1></div>
    ${list.length ? `<div class="grid cols-2">
      <label class="field"><span>Exercice</span><select id="hex"><option value="">Tous les exercices</option>${exIds.map((id) => `<option value="${id}">${esc(byId(id).name)}</option>`).join('')}</select></label>
      <label class="field"><span>Client</span><input type="search" id="hq" placeholder="Rechercher un client" autocomplete="off"></label></div>
    <section class="card section"><h2>Score global au fil du temps</h2><div id="chart"></div></section>
    <section class="section"><div class="list" id="hlist"></div></section>` : `<div class="empty">${icon('clock')}<p>Aucune analyse enregistrée.</p><a class="btn primary" href="#/nouvelle">${icon('plus')}Faire une première analyse</a></div>`}`;
  if (!list.length) return;
  const paint = () => {
    const q = norm(st.q.trim());
    const f = list.filter((r) => (!st.ex || (r.summary?.exerciseIds || [r.exerciseId]).includes(st.ex)) && (!q || norm(r.client || '').includes(q)));
    $('#hlist').innerHTML = f.length ? f.map((r) => itemHTML(r, url)).join('') : '<div class="empty">Aucune analyse ne correspond.</div>';
    const box = $('#chart'), pts = f.filter((r) => r.summary?.overall != null).sort((a, b) => a.createdAt - b.createdAt);
    historyChart(box, pts);
    let w0 = box.clientWidth;
    new ResizeObserver(() => { if (box.isConnected && Math.abs(box.clientWidth - w0) > 24) { w0 = box.clientWidth; historyChart(box, pts); } }).observe(box);
  };
  $('#hex').addEventListener('change', (e) => { st.ex = e.target.value; paint(); });
  $('#hq').addEventListener('input', (e) => { st.q = e.target.value; paint(); });
  paint();
}

function historyChart(box, pts) {
  if (pts.length < 2) { box.innerHTML = '<p class="muted small">Faites au moins deux analyses notées pour voir votre progression.</p>'; return; }
  // Drawn at the container's own width so axis text stays 12px on a phone instead of shrinking with the viewBox.
  const W = Math.max(300, Math.round(box.clientWidth || 800)), narrow = W < 560;
  const H = narrow ? 220 : 260, L = 36, R = narrow ? 78 : 96, T = 16, B = 36;
  const t0 = pts[0].createdAt, t1 = pts[pts.length - 1].createdAt;
  const X = (t) => (t1 === t0 ? (L + W - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
  const Y = (v) => T + (1 - v / 100) * (H - T - B);
  const P = pts.map((r) => [X(r.createdAt), Y(r.summary.overall), r]);
  const zone = (a, b, k) => `<rect x="${L}" y="${Y(b)}" width="${W - L - R}" height="${Y(a) - Y(b)}" fill="var(--st-${k})" opacity=".07"/>`;
  const grid = zone(80, 100, 'good') + zone(60, 80, 'warn') + zone(0, 60, 'bad') + [0, 20, 40, 60, 80, 100].map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" ${v === 60 || v === 80 ? 'stroke-dasharray="4 4"' : ''}/>
    <text class="ax" x="${L - 8}" y="${Y(v)}" text-anchor="end" dominant-baseline="middle">${v}</text>`).join('');
  const sameDay = new Date(t0).toDateString() === new Date(t1).toDateString();
  const short = (ts) => (sameDay ? new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
  const xl = [[P[0][0], pts[0]], [P[P.length - 1][0], pts[pts.length - 1]]].map(([x, r], k) => `<text x="${x}" y="${H - 10}" text-anchor="${k ? 'end' : 'start'}" class="ax">${narrow ? short(r.createdAt) : dateFr(r.createdAt, sameDay)}</text>`).join('');
  box.innerHTML = `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution du score global, de ${pts[0].summary.overall} à ${pts[pts.length - 1].summary.overall} sur ${pts.length} analyses">
    ${grid}${xl}
    <text class="ax" x="${W - R + 8}" y="${Y(90)}" dominant-baseline="middle">bien</text>
    <text class="ax" x="${W - R + 8}" y="${Y(70)}" dominant-baseline="middle">à améliorer</text>
    <text class="ax" x="${W - R + 8}" y="${Y(30)}" dominant-baseline="middle">à corriger</text>
    <polyline fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${P.map(([x, y]) => `${x},${y}`).join(' ')}"/>
    ${P.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="6.5" fill="var(--st-${band(r.summary.overall).key})" stroke="var(--surface)" stroke-width="2.5"/>`).join('')}
    <line id="hx" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--text-2)" stroke-width="1" visibility="hidden"/>
    <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" id="hit"/></svg><div class="chart-tip hidden" id="htip"></div></div>`;
  const svg = $('svg', box), tip = $('#htip', box), hx = $('#hx', box);
  const move = (e) => {
    const rc = svg.getBoundingClientRect(); const sx = ((e.clientX - rc.left) / rc.width) * W;
    let best = P[0]; for (const p of P) if (Math.abs(p[0] - sx) < Math.abs(best[0] - sx)) best = p;
    const [x, y, r] = best;
    hx.setAttribute('x1', x); hx.setAttribute('x2', x); hx.setAttribute('visibility', 'visible');
    tip.classList.remove('hidden');
    tip.style.left = `${(x / W) * rc.width}px`; tip.style.top = `${(y / H) * rc.height}px`;
    tip.innerHTML = `<b>${r.summary.overall} / 100</b> · ${esc(band(r.summary.overall).label)}<br><span class="muted">${dateFr(r.createdAt)} · ${esc(titleOf(r.summary.exerciseIds))}${r.client ? ` · ${esc(r.client)}` : ''}</span>`;
  };
  const hide = () => { tip.classList.add('hidden'); hx.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', hide);
}

// ---------------------------------------------------------------- settings
async function viewSettings() {
  const st = settings.get();
  const info = await storageInfo();
  const n = (await store.list()).length;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const precDesc = { lite: 'Plus rapide, un peu moins précis. Pour les appareils anciens.', full: 'Bon équilibre entre vitesse et précision. Recommandé.', heavy: 'Le plus précis, 2 à 3 fois plus lent. Le modèle (30 Mo) est chargé une seule fois.' };
  const offline = await offlineStatus();
  view.innerHTML = `
    <div class="page-head"><h1>Réglages</h1></div>
    <section class="card"><h2>Apparence</h2>
      <div class="segmented" id="theme" role="group" aria-label="Thème">${[['dark', 'Sombre'], ['light', 'Clair'], ['auto', 'Automatique']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${st.theme === v}">${l}</button>`).join('')}</div>
      <p class="small muted" style="margin:8px 0 0">Automatique : suit le réglage clair ou sombre de l'appareil.</p>
    </section>
    <section class="card"><h2>Rapports</h2>
      <label class="field"><span>Nom du coach ou de la salle</span><input type="text" id="coach" value="${esc(st.coach)}" placeholder="Affiché en bas des rapports" autocomplete="off"></label>
      <p style="margin:14px 0 6px"><b>Unité de charge par défaut</b></p>
      <div class="segmented" id="unit">${['kg', 'lb'].map((u) => `<button data-v="${u}" aria-pressed="${st.unit === u}">${u}</button>`).join('')}</div>
    </section>
    <section class="card"><h2>Analyse</h2>
      <p style="margin:0 0 6px"><b>Précision</b></p>
      <div class="segmented" id="prec">${[['lite', 'Rapide'], ['full', 'Standard'], ['heavy', 'Précise']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${st.precision === v}">${l}</button>`).join('')}</div>
      <p class="small muted" id="precDesc" style="margin-top:6px">${precDesc[st.precision]}</p>
      <p style="margin:14px 0 6px"><b>Images analysées par seconde</b></p>
      <div class="segmented" id="fps">${[15, 30].map((v) => `<button data-v="${v}" aria-pressed="${st.maxFps === v}">${v}</button>`).join('')}</div>
      <p class="small muted" style="margin-top:6px">30 : tempo plus précis. 15 : deux fois plus rapide. Les vidéos de plus de 90 s sont toujours analysées à 15.</p>
      <label class="switch" style="margin-top:8px"><span><b>Conserver les vidéos</b><br><span class="small muted">Nécessaire pour revoir et exporter la vidéo annotée. Désactivé : seules les mesures et quelques images sont gardées.</span></span>
        <input type="checkbox" id="keep" ${st.keepVideo ? 'checked' : ''}></label>
    </section>
    <section class="card"><h2>Stockage</h2>
      <p>${n} analyse${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''}${info ? ` · ${(info.usage / 1e6).toFixed(0)} Mo utilisés sur ${(info.quota / 1e9).toFixed(1).replace('.', ',')} Go disponibles` : ''}.</p>
      <p class="small muted">${info?.persisted ? 'Vos données sont protégées : le navigateur ne les effacera pas pour libérer de la place.' : 'Le navigateur peut effacer les données s\'il manque de place. Protégez-les pour éviter cela.'}</p>
      <div class="row">${info && !info.persisted && navigator.storage?.persist ? '<button class="btn" id="persist">Protéger mes données</button>' : ''}
        <button class="btn danger" id="wipe" ${n ? '' : 'disabled'}>${icon('trash')}Tout effacer</button></div>
    </section>
    <section class="card"><h2>Application</h2>
      <p id="offlineStatus" aria-live="polite">${OFFLINE_TEXT[offline]}</p>
      ${standalone ? '<p class="small muted">Application installée.</p>' : `<button class="btn hidden" data-install>${icon('install')}Installer l'application</button>
      ${isIOS ? '<p class="small muted">Sur iPhone ou iPad : bouton Partager, puis « Sur l\'écran d\'accueil ».</p>' : ''}`}
      <p class="small muted" style="margin-top:10px">Version ${APP_VERSION} · détection de posture : MediaPipe Pose Landmarker (Google, licence Apache 2.0).</p>
    </section>
    <section class="card"><h2>Confidentialité</h2>
      <ul class="tips small">
        <li>Vos vidéos et vos mesures restent sur cet appareil, dans le stockage du navigateur. Rien n'est envoyé à un serveur.</li>
        <li>La bibliothèque MediaPipe tente d'envoyer à Google des statistiques techniques d'utilisation. L'application bloque ces envois.</li>
        <li>Si vous filmez un client, demandez son accord avant de filmer et avant de partager son rapport.</li>
      </ul>
    </section>
    <section class="card"><h2>Limites de l'analyse</h2>
      <ul class="tips small">
        <li>Une seule caméra : les angles sont des estimations, avec une marge d'environ 5 à 10°.</li>
        <li>Le score évalue la forme du mouvement, pas la charge soulevée.</li>
        <li>Une partie du corps cachée à la caméra ne peut pas être mesurée : les critères concernés sont retirés du score.</li>
        <li>Ce n'est pas un avis médical. En cas de douleur, arrêtez et consultez un professionnel de santé.</li>
      </ul>
    </section>`;
  $('#coach').addEventListener('change', (e) => { settings.set({ coach: e.target.value.trim() }); if (current) current.reports = {}; toast('Enregistré.'); });
  const seg = (id, key, cast = (v) => v, after) => $(`#${id}`).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    settings.set({ [key]: cast(b.dataset.v) }); $$(`#${id} button`).forEach((x) => x.setAttribute('aria-pressed', x === b)); after?.(b.dataset.v);
  });
  seg('unit', 'unit', String, (v) => { draft.unit = v; });
  seg('prec', 'precision', String, (v) => {
    $('#precDesc').textContent = precDesc[v];
    warmEngine();
    offlineStatus().then((o) => { const el = $('#offlineStatus'); if (el) el.textContent = OFFLINE_TEXT[o]; });
  });
  seg('fps', 'maxFps', Number);
  seg('theme', 'theme', String, (v) => applyTheme(v));
  $('#keep').addEventListener('change', (e) => settings.set({ keepVideo: e.target.checked }));
  $('#persist')?.addEventListener('click', async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Données protégées.' : 'Le navigateur a refusé. Installez l\'application puis réessayez.'); viewSettings(); });
  $('#wipe').addEventListener('click', async () => {
    if (!confirm(`Effacer définitivement les ${n} analyses (vidéos, mesures et rapports) ? Cette action est irréversible.`)) return;
    await store.clear(); current = null; toast('Toutes les analyses ont été effacées.'); viewSettings();
  });
  setupInstall();
}

// ---------------------------------------------------------------- install, service worker, first run
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; setupInstall(); });
function setupInstall() {
  $$('[data-install]').forEach((b) => {
    b.classList.toggle('hidden', !deferredPrompt);
    b.onclick = async () => { if (!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; setupInstall(); };
  });
}

// Offline analysis: the engine and the model of the chosen precision download in the background once the
// service worker is active (sw.js, 'cache-engine'), so the first visit never waits for them.
const ENGINE_CACHE = 'am-engine-1';
const ENGINE_CORE = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm'];
const OFFLINE_TEXT = {
  none: "Mode hors ligne en cours de préparation : gardez l'application ouverte un instant avec une connexion.",
  shell: "L'application s'ouvre sans connexion. Le moteur d'analyse (20 à 45 Mo selon la précision) se télécharge en arrière-plan : gardez-la ouverte un moment avec une connexion pour pouvoir aussi analyser hors ligne.",
  full: "Disponible hors ligne, analyse comprise : l'application fonctionne sans connexion.",
};
async function offlineStatus() {
  if (!navigator.serviceWorker?.controller || !('caches' in window)) return 'none';
  const c = await caches.open(ENGINE_CACHE);
  const need = [...ENGINE_CORE, `models/pose_landmarker_${settings.get().precision}.task`].map((f) => new URL(f, document.baseURI).href);
  return (await Promise.all(need.map((u) => c.match(u)))).every(Boolean) ? 'full' : 'shell';
}
// An engine file could not be loaded: most often the device is offline before the background download ended.
async function analysisError(e) {
  const msg = e?.message || String(e);
  if (!/fetch|wasm|network|aborted\(/i.test(msg)) return msg;
  if ((await offlineStatus().catch(() => 'none')) === 'full') return msg;
  return "Le moteur d'analyse n'est pas encore sur cet appareil. Connectez-vous à Internet le temps qu'il se télécharge (20 à 45 Mo selon la précision), puis relancez l'analyse.";
}
function warmEngine() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: 'cache-engine', precision: settings.get().precision })).catch(() => {});
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  warmEngine();
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type !== 'engine-cached') return;
    const el = $('#offlineStatus');
    if (el) offlineStatus().then((o) => { el.textContent = OFFLINE_TEXT[o]; });
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    let offered = null; // the waiting worker already offered (the page can hear about it twice)
    const onWaiting = () => {
      if (!reg.waiting || offered === reg.waiting) return;
      offered = reg.waiting;
      toast('Une nouvelle version est disponible.', 'Mettre à jour', () => reg.waiting?.postMessage('skipWaiting'));
    };
    if (reg.waiting && hadController) onWaiting();
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) onWaiting(); });
    });
  }).catch((e) => console.warn('Service worker', e));
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController || reloaded || job) return; reloaded = true; location.reload(); });
}

window.addEventListener('beforeunload', (e) => { if (job && !job.error) { e.preventDefault(); e.returnValue = ''; } });

function welcome() {
  if (settings.get().privacyAck) return;
  const d = document.createElement('dialog');
  d.innerHTML = `<h2>Bienvenue</h2>
    <ul class="small">
      <li>Filmez une série : l'application reconnaît l'exercice, compte les répétitions, mesure les angles et le tempo, et calcule un score sur 100.</li>
      <li>Tout est analysé sur votre appareil. Vos vidéos ne sont envoyées nulle part.</li>
      <li>Les angles sont des estimations à partir d'une seule caméra : servez-vous du score comme d'un guide, pas comme d'un verdict.</li>
    </ul>
    <form method="dialog"><button class="btn primary block" value="ok">Commencer</button></form>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => { settings.set({ privacyAck: true }); d.remove(); });
  d.showModal();
}

// A video arriving from outside the app: the phone's share menu (share_target + sw.js) or
// "Ouvrir avec" on a computer (file_handlers + launchQueue). It goes straight into the new-analysis draft.
function receiveVideo(file) {
  if (!file || job) return;
  draft.file = file;
  toast(draft.mode === 'manual' && !draft.exerciseId ? 'Vidéo reçue : choisissez l\'exercice.' : 'Vidéo reçue : lancez l\'analyse.');
  if (location.hash.startsWith('#/nouvelle')) route(); else location.hash = '#/nouvelle';
}
async function takeSharedVideo() {
  if (!('caches' in window)) return;
  const c = await caches.open('am-share');
  const res = await c.match('shared-video');
  if (!res) return;
  await c.delete('shared-video');
  const blob = await res.blob();
  receiveVideo(new File([blob], decodeURIComponent(res.headers.get('X-Name') || 'video.mp4'), { type: blob.type || 'video/mp4' }));
}
if ('launchQueue' in window) window.launchQueue.setConsumer(async (p) => { const h = p.files?.[0]; if (h) receiveVideo(await h.getFile()); });

window.addEventListener('hashchange', route);
route();
welcome();
takeSharedVideo().catch((e) => console.warn('Partage', e));
