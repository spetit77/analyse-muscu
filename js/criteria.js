// Scoring criteria templates. Each criterion turns measured kinematics into points, and carries the
// wording used by the reports: technical (coach) and simple (beginner client).
import { H, J } from './kinematics.js';

export const fmt = (v, d = 0) => (isFinite(v) ? v.toFixed(d).replace('.', ',') : '–');
const TRUNK = [J.lSh, J.rSh, J.lHip, J.rHip];
const ARMS = [J.lSh, J.rSh, J.lEl, J.rEl, J.lWr, J.rWr];
const LEGS = [J.lHip, J.rHip, J.lKn, J.rKn, J.lAn, J.rAn];
const WRISTS = [J.lWr, J.rWr];

function make(base, o = {}) {
  const c = { minReps: 1, view: 'any', dec: 0, unit: '°', agg: 'median', higherBetter: false, ...base, ...o };
  c.simple = { ...(base.simple || {}), ...(o.simple || {}) };
  c.tech = { ...(base.tech || {}), ...(o.tech || {}) };
  if (o.weight != null) c.weight = o.weight;
  return c;
}

export const C = {
  trunkStability: (o) => make({
    id: 'trunkStab', label: 'Stabilité du buste', weight: 30, needs: TRUNK, metric: 'trunk', best: 12, worst: 40,
    perRep: (r, F) => H.range(F.trunk, r.start, r.end),
    target: (c) => `variation ≤ ${c.best}° par rep (0 pt à ${c.worst}°)`,
    tech: { good: (v) => `Buste stable (±${fmt(v)}°)`, fault: (v) => `Le buste bouge de ~${fmt(v)}° par rep : élan / compensation`,
      fix: 'Gainer avant chaque rep et garder l\'angle du buste à ±15° ; réduire la charge si nécessaire.' },
    simple: { goodTitle: 'Buste stable', goodText: 'Votre buste reste bien en place pendant le mouvement.',
      faultTitle: 'Votre buste bouge pendant le mouvement',
      seen: (v) => `À chaque répétition, votre buste change d'angle d'environ ${fmt(v)}°. Vous prenez de l'élan au lieu de laisser travailler les muscles visés.`,
      why: 'Avec l\'élan, les muscles ciblés travaillent moins et le mouvement est moins contrôlé.',
      fix: ['Placez-vous, puis bloquez la position du buste avant de commencer.', 'Seuls les membres qui travaillent bougent : le buste reste immobile.',
        'Si vous n\'y arrivez pas, la charge est trop lourde : enlevez un peu de poids.'],
      tip: 'Imaginez un verre d\'eau posé sur votre dos : il ne doit pas tomber.', short: 'garder le buste immobile',
      check: 'Avant chaque répétition : ventre serré, buste bloqué.', reduceLoad: true },
  }, o),

  tempoEcc: (o = {}) => {
    const noun = o.noun || 'la descente';
    return make({
      id: 'tempoEcc', label: `Contrôle de ${noun}`, weight: 25, needs: [], best: 1.5, worst: 0.5, higherBetter: true, unit: ' s', dec: 1, tempo: true,
      perRep: (r) => r.ecc,
      target: (c) => `≥ ${fmt(c.best, 1)} s (0 pt à ${fmt(c.worst, 1)} s)`,
      tech: { good: (v) => `Phase excentrique contrôlée (${fmt(v, 1)} s)`, fault: (v) => `Phase excentrique en ${fmt(v, 1)} s : visez ≥ 1,5 s`,
        fix: 'Contrôler l\'excentrique sur 2 s, courte pause avant la rep suivante.' },
      simple: { goodTitle: 'Mouvement contrôlé', goodText: `Vous freinez bien ${noun}.`,
        faultTitle: o.title || 'Vous redescendez trop vite',
        seen: (v) => `Aujourd'hui, ${noun} dure environ ${fmt(v, 1)} seconde${v >= 2 ? 's' : ''}. Objectif : environ 2 secondes.`,
        why: `${noun[0].toUpperCase() + noun.slice(1)} fait aussi travailler les muscles. En la freinant, chaque répétition devient plus efficace.`,
        fix: [`Freinez la charge pendant toute ${noun}.`, 'Marquez un court arrêt avant la répétition suivante.'],
        tip: 'Effort en comptant « 1 », retour en comptant « 1… 2 ».', short: `ralentir ${noun}`, check: `Freinez ${noun} en comptant « 1… 2 ».` },
    }, o);
  },

  consistency: (o) => make({
    id: 'consistency', label: 'Régularité des répétitions', weight: 15, needs: [], best: 5, worst: 25, unit: ' %', minReps: 3,
    serie: (reps) => { const r = reps.map((x) => x.rom); const m = r.reduce((a, b) => a + b, 0) / r.length; const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / r.length); return (100 * sd) / (Math.abs(m) + 1e-9); },
    target: (c) => `amplitude ±${c.best} % (0 pt à ${c.worst} %)`,
    tech: { good: (v) => `Amplitude régulière (${fmt(v)} % d'écart)`, fault: (v) => `L'amplitude varie de ${fmt(v)} % entre les reps`,
      fix: 'Fixer un repère d\'amplitude et l\'atteindre à chaque rep ; stopper la série quand l\'amplitude chute.' },
    simple: { goodTitle: 'Gestes réguliers', goodText: 'Chaque répétition ressemble à la précédente.',
      faultTitle: 'Vos répétitions ne se ressemblent pas',
      seen: (v) => `L'amplitude change d'une répétition à l'autre (environ ${fmt(v)} % d'écart).`,
      why: 'Une amplitude constante fait travailler les mêmes muscles à chaque fois et permet de mesurer vos progrès.',
      fix: ['Choisissez un repère et atteignez-le à chaque répétition.', 'Arrêtez la série quand vous ne pouvez plus garder la même amplitude.'],
      tip: 'Une répétition = un même trajet, du début à la fin de la série.', short: 'garder la même amplitude', check: 'Même trajet à chaque répétition.' },
  }, o),

  barLevel: (o) => make({
    id: 'barLevel', label: 'Barre à niveau', weight: 10, needs: WRISTS, view: 'face', best: 3, worst: 12,
    serie: (reps, F) => { const a = reps[0].start, b = reps[reps.length - 1].end; return H.meanAbs(F.tilt, a, b); },
    target: (c) => `inclinaison ≤ ${c.best}° (0 pt à ${c.worst}°)`,
    tech: { good: (v) => `Barre de niveau (${fmt(v)}° d'inclinaison)`, fault: (v) => `La barre penche de ${fmt(v)}° en moyenne`,
      fix: 'Vérifier la prise (mains équidistantes) et l\'effort symétrique.' },
    simple: { goodTitle: 'Barre bien droite', goodText: 'Vos deux mains montent à la même hauteur.',
      faultTitle: 'Votre barre penche d\'un côté', seen: (v) => `La barre penche en moyenne de ${fmt(v)}°.`,
      why: 'Quand la barre penche, un côté du corps travaille plus que l\'autre.',
      fix: ['Placez les mains à égale distance du centre de la barre.', 'Poussez ou tirez avec la même force des deux côtés.'],
      tip: 'Imaginez un niveau à bulle posé sur la barre.', short: 'garder la barre droite', check: 'Mains à égale distance du centre de la barre.' },
  }, o),

  symmetry: (o) => make({
    id: 'symmetry', label: 'Symétrie gauche / droite', weight: 15, needs: WRISTS, view: 'face', best: 5, worst: 25, unit: ' %',
    perRep: (r, F) => 100 * Math.abs(F.wristLY[r.turn] - F.wristRY[r.turn]),
    target: (c) => `écart ≤ ${c.best} % du buste (0 pt à ${c.worst} %)`,
    tech: { good: () => 'Mouvement symétrique', fault: (v) => `Écart gauche/droite de ${fmt(v)} % de la longueur du buste`, fix: 'Travailler l\'équilibre des deux côtés, charge plus légère.' },
    simple: { goodTitle: 'Côtés équilibrés', goodText: 'Vos deux bras travaillent de la même façon.',
      faultTitle: 'Un côté monte moins que l\'autre', seen: () => 'En haut du mouvement, une main est plus basse que l\'autre.',
      why: 'Un déséquilibre gauche/droite s\'accentue si on ne le corrige pas.',
      fix: ['Regardez-vous dans un miroir et montez les deux mains à la même hauteur.', 'Prenez une charge un peu plus légère pour y arriver.'],
      tip: 'Imaginez une règle horizontale entre vos deux mains.', short: 'équilibrer gauche et droite', check: 'Les deux mains à la même hauteur.' },
  }, o),

  kneeValgus: (o) => make({
    id: 'kneeValgus', label: 'Genoux dans l\'axe', weight: 15, needs: LEGS, view: 'face', best: 4, worst: 15, unit: ' %',
    perRep: (r, F) => 100 * Math.max(0, H.max(F.valgus, r.start, r.end)),
    target: (c) => `écart ≤ ${c.best} % de la jambe (0 pt à ${c.worst} %)`,
    tech: { good: () => 'Genoux alignés avec les pieds', fault: (v) => `Valgus du genou (${fmt(v)} % de la longueur de jambe)`, fix: 'Pousser les genoux vers l\'extérieur, renforcer les fessiers.' },
    simple: { goodTitle: 'Genoux bien alignés', goodText: 'Vos genoux suivent la direction des pieds.',
      faultTitle: 'Vos genoux rentrent vers l\'intérieur', seen: () => 'Pendant l\'effort, vos genoux se rapprochent l\'un de l\'autre.',
      why: 'Quand les genoux rentrent, ils sont moins bien alignés et vous perdez de la force.',
      fix: ['Poussez les genoux vers l\'extérieur, dans l\'axe des pieds.', 'Gardez tout le pied au sol, poids sur le milieu du pied.'],
      tip: 'Imaginez que vous écartez le sol avec vos pieds.', short: 'garder les genoux dans l\'axe des pieds', check: 'Genoux poussés vers l\'extérieur.' },
  }, o),

  stableKnees: (o) => make({
    id: 'stableKnees', label: 'Genoux fixes', weight: 5, needs: LEGS, metric: 'knee', best: 10, worst: 30,
    perRep: (r, F) => H.spread(F.knee, r.start, r.end),
    target: (c) => `variation ≤ ${c.best}° (0 pt à ${c.worst}°)`,
    tech: { good: (v) => `Genoux stables (±${fmt(v)}°)`, fault: (v) => `Les genoux bougent de ${fmt(v)}° par rep (impulsion des jambes)`, fix: 'Fléchir légèrement les genoux au départ puis les verrouiller.' },
    simple: { goodTitle: 'Genoux bien placés', goodText: 'Légèrement pliés et stables pendant toute la série.',
      faultTitle: 'Vos genoux bougent pendant le mouvement', seen: (v) => `Vos genoux se plient et se tendent d'environ ${fmt(v)}° à chaque répétition.`,
      why: 'Les jambes aident à lancer la charge : le mouvement devient moins strict.',
      fix: ['Pliez légèrement les genoux au départ, puis ne les bougez plus.'], tip: 'Vos jambes sont des piliers : elles ne bougent pas.',
      short: 'garder les genoux fixes', check: 'Genoux légèrement pliés et fixes.' },
  }, o),

  /** Smallest angle reached (lower is better): depth of a squat, elbow bend at the top of a row… */
  angleMin: (o) => make({
    id: o.id, label: o.label, weight: o.weight, needs: o.needs || LEGS, metric: o.metric, best: o.best, worst: o.worst,
    perRep: (r, F) => H.min(F[o.metric], r.start, r.end),
    target: (c) => `≤ ${c.best}° (0 pt à ${c.worst}°)`,
  }, o),
  /** Largest angle reached (higher is better): lockout, full stretch… */
  angleMax: (o) => make({
    id: o.id, label: o.label, weight: o.weight, needs: o.needs || LEGS, metric: o.metric, best: o.best, worst: o.worst, higherBetter: true,
    perRep: (r, F) => H.max(F[o.metric], r.start, r.end),
    target: (c) => `≥ ${c.best}° (0 pt à ${c.worst}°)`,
  }, o),
  /** Smallest angle stays high (higher is better): arms stay straight during shrugs, lateral raises… */
  angleKeepHigh: (o) => make({
    id: o.id, label: o.label, weight: o.weight, needs: o.needs || ARMS, metric: o.metric, best: o.best, worst: o.worst, higherBetter: true,
    perRep: (r, F) => H.min(F[o.metric], r.start, r.end),
    target: (c) => `reste ≥ ${c.best}° (0 pt à ${c.worst}°)`,
  }, o),
  /** Largest angle stays low (lower is better): forward lean, elbow flare… */
  angleKeepLow: (o) => make({
    id: o.id, label: o.label, weight: o.weight, needs: o.needs || TRUNK, metric: o.metric, best: o.best, worst: o.worst,
    perRep: (r, F) => H.max(F[o.metric], r.start, r.end),
    target: (c) => `≤ ${c.best}° (0 pt à ${c.worst}°)`,
  }, o),

  upperArmStill: (o) => make({
    id: 'upperArm', label: 'Coudes fixes', weight: 25, needs: ARMS, metric: 'shoulderActive', best: 12, worst: 35,
    perRep: (r, F) => H.spread(F.shoulderActive, r.start, r.end),
    target: (c) => `bras ±${c.best}° (0 pt à ${c.worst}°)`,
    tech: { good: (v) => `Bras fixe (±${fmt(v)}°)`, fault: (v) => `Le bras bouge de ${fmt(v)}° à l'épaule : compensation`, fix: 'Coudes collés au corps, seul l\'avant-bras bouge.' },
    simple: { goodTitle: 'Coudes bien fixes', goodText: 'Vos coudes restent en place : ce sont bien les bras qui travaillent.',
      faultTitle: 'Vos coudes bougent pendant le mouvement', seen: (v) => `Votre bras bouge d'environ ${fmt(v)}° au niveau de l'épaule à chaque répétition.`,
      why: 'Quand le coude bouge, l\'épaule aide et le muscle visé travaille moins.',
      fix: ['Collez les coudes contre les côtes et ne les bougez plus.', 'Seuls les avant-bras se déplacent.'],
      tip: 'Imaginez que vos coudes sont vissés sur vos hanches.', short: 'garder les coudes fixes', check: 'Coudes collés au corps.' },
  }, o),

  bodyLine: (o) => make({
    id: 'bodyLine', label: 'Corps aligné (gainage)', weight: 30, needs: [...TRUNK, J.lAn, J.rAn], metric: 'bodyLine', best: 168, worst: 150, higherBetter: true,
    perRep: (r, F) => H.min(F.bodyLine, r.start, r.end),
    target: (c) => `≥ ${c.best}° (0 pt à ${c.worst}°)`,
    tech: { good: (v) => `Alignement épaules-hanches-chevilles (${fmt(v)}°)`, fault: (v) => `Alignement cassé : ${fmt(v)}° (hanches qui tombent ou montent)`, fix: 'Rétroversion du bassin, fessiers et abdos contractés.' },
    simple: { goodTitle: 'Corps bien gainé', goodText: 'Épaules, hanches et chevilles restent alignées.',
      faultTitle: 'Vos hanches ne restent pas alignées', seen: (v) => `Votre corps forme un angle d'environ ${fmt(v)}° au lieu d'une ligne droite.`,
      why: 'Un corps bien droit rend l\'exercice plus efficace et ménage le bas du dos.',
      fix: ['Serrez les fessiers et le ventre pendant toute la série.', 'Gardez le corps droit comme une planche.'],
      tip: 'Imaginez une règle posée de vos épaules à vos chevilles.', short: 'garder le corps gainé', check: 'Fessiers et ventre serrés.' },
  }, o),

  barPath: (o) => make({
    id: 'barPath', label: 'Trajectoire de la barre', weight: 15, needs: [...WRISTS, J.lAn, J.rAn], view: 'profil', best: 10, worst: 35, unit: ' %',
    perRep: (r, F) => 100 * H.range(F.barDrift, r.start, r.end),
    target: (c) => `écart horizontal ≤ ${c.best} % du buste (0 pt à ${c.worst} %)`,
    tech: { good: () => 'Trajectoire de barre verticale', fault: (v) => `La barre dérive horizontalement (${fmt(v)} % de la longueur du buste)`, fix: 'Garder la barre au-dessus du milieu du pied, au contact du corps.' },
    simple: { goodTitle: 'Barre bien verticale', goodText: 'La barre monte et descend en ligne droite.',
      faultTitle: 'Votre barre fait des détours', seen: () => 'La barre s\'éloigne du corps pendant le mouvement.',
      why: 'Plus la barre s\'éloigne du corps, plus elle paraît lourde et plus le dos travaille.',
      fix: ['Gardez la barre au-dessus du milieu du pied.', 'Laissez la barre frôler le corps pendant tout le trajet.'],
      tip: 'Imaginez un rail vertical que la barre doit suivre.', short: 'garder la barre près du corps', check: 'Barre près du corps, en ligne droite.' },
  }, o),

  hipsEarly: (o) => make({
    id: 'hipsEarly', label: 'Hanches et épaules ensemble', weight: 25, needs: TRUNK, metric: 'trunk', best: 3, worst: 15,
    perRep: (r, F) => { const conc0 = r.start, conc1 = r.turn; const e = Math.round(conc0 + 0.35 * (conc1 - conc0)); return Math.max(0, H.max(F.trunk, conc0, e) - F.trunk[conc0]); },
    target: (c) => `buste qui se penche ≤ ${c.best}° au départ (0 pt à ${c.worst}°)`,
    tech: { good: () => 'Départ coordonné hanches/épaules', fault: (v) => `Les hanches montent en premier (le buste se penche de ${fmt(v)}° au décollage)`, fix: 'Pousser le sol avec les jambes, garder l\'angle du dos jusqu\'aux genoux.' },
    simple: { goodTitle: 'Départ bien coordonné', goodText: 'Hanches et épaules montent ensemble au départ.',
      faultTitle: 'Vos hanches montent avant vos épaules', seen: () => 'Au départ, vos fesses montent en premier et votre buste se penche encore plus.',
      why: 'Le bas du dos fait alors une grande partie du travail.',
      fix: ['Poussez le sol avec les jambes au départ.', 'Gardez le même angle de dos jusqu\'à ce que la barre passe les genoux.'],
      tip: 'Pensez « pousser le sol » plutôt que « tirer la barre ».', short: 'monter hanches et épaules ensemble', check: 'Pousser le sol avec les jambes au départ.' },
  }, o),

  /** Distance from a target angle at the turning point (lower is better): knees at 90° at the top of a hip thrust… */
  nearAtTurn: (o) => make({
    id: o.id, label: o.label, weight: o.weight, needs: o.needs, metric: o.metric, best: o.best, worst: o.worst,
    perRep: (r, F) => Math.abs(F[o.metric][r.turn] - o.target),
    target: (c) => `${o.target}° ±${c.best}° (0 pt à ±${c.worst}°)`,
  }, o),

  stillPoint: (o) => make({
    id: o.id, label: o.label, weight: o.weight, needs: o.needs || TRUNK, best: o.best, worst: o.worst, unit: ' %', view: o.view || 'any',
    perRep: (r, F) => 100 * H.range(F[o.signal], r.start, r.end),
    target: (c) => `déplacement ≤ ${c.best} % (0 pt à ${c.worst} %)`,
  }, o),
};

/** Linear points: full at best, zero at worst. */
export function points(c, v) {
  if (!isFinite(v)) return NaN;
  const t = (c.worst - v) / (c.worst - c.best);
  return Math.max(0, Math.min(1, t)) * c.weight;
}
