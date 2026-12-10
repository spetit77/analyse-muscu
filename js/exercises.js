// Exercise library: how to count reps, what to draw, and which criteria score the movement.
import { C } from './criteria.js';
import { J } from './kinematics.js';

const LEGS = [J.lHip, J.rHip, J.lKn, J.rKn, J.lAn, J.rAn];
const ARMS = [J.lSh, J.rSh, J.lEl, J.rEl, J.lWr, J.rWr];
const STANDING_TIP = { simple: { tip: 'Imaginez que votre dos est collé contre un mur invisible.' } };

export const CATEGORIES = ['Jambes', 'Dos', 'Pectoraux', 'Épaules', 'Bras', 'Autre'];

export const METRIC_LABELS = {
  trunk: 'buste', knee: 'genou', kneeMin: 'genou avant', hip: 'hanche', elbow: 'coude', elbowActive: 'coude',
  shoulder: 'bras / buste', shoulderActive: 'bras / buste', bodyLine: 'alignement', ankle: 'cheville',
};

const depthTexts = (what = 'les cuisses') => ({
  label: 'Profondeur', tech: { good: (v) => `Profondeur atteinte (genou ${Math.round(v)}°)`, fault: (v) => `Profondeur insuffisante : genou à ${Math.round(v)}° en bas (parallèle ≈ 90°)`, fix: 'Descendre jusqu\'à la parallèle en gardant le dos neutre.' },
  simple: { goodTitle: 'Bonne profondeur', goodText: 'Vous descendez assez bas à chaque répétition.', faultTitle: 'Vous ne descendez pas assez bas',
    seen: (v) => `En bas du mouvement, votre genou reste plié à environ ${Math.round(v)}° : ${what} n'atteignent pas l'horizontale.`,
    why: 'Une descente plus profonde fait travailler davantage les cuisses et les fessiers.',
    fix: ['Descendez jusqu\'à ce que le haut des cuisses soit à l\'horizontale.', 'Si vous perdez l\'équilibre, écartez un peu plus les pieds.'],
    tip: 'Imaginez que vous allez vous asseoir sur une chaise basse.', short: 'descendre plus bas', check: 'Descendre jusqu\'à cuisses à l\'horizontale.' },
});
const lockoutTexts = (joint, part, verb) => ({
  tech: { good: (v) => `Verrouillage complet (${joint} ${Math.round(v)}°)`, fault: (v) => `Verrouillage incomplet : ${joint} à ${Math.round(v)}° en fin de mouvement`, fix: `Terminer chaque rep en ${verb} complètement.` },
  simple: { goodTitle: 'Mouvement terminé', goodText: `Vous ${verb.replace('tendant', 'tendez').replace('redressant', 'redressez')} bien en fin de répétition.`,
    faultTitle: `Vous ne finissez pas le mouvement`, seen: (v) => `En fin de répétition, ${part} reste plié à environ ${Math.round(v)}° au lieu d'être tendu.`,
    why: 'Finir le mouvement fait travailler le muscle sur toute sa longueur.',
    fix: [`Terminez chaque répétition en ${verb} complètement.`], tip: 'Finissez « grand » à chaque répétition.', short: 'finir chaque répétition', check: `Finir chaque répétition en ${verb} complètement.` },
});
const contractTexts = (title, seenPart, fix, tip, short) => ({
  tech: { good: (v) => `Contraction complète (coude ${Math.round(v)}°)`, fault: (v) => `Amplitude incomplète : coude à ${Math.round(v)}° au point haut`, fix },
  simple: { goodTitle: 'Amplitude complète', goodText: 'Vous allez au bout du mouvement.', faultTitle: title,
    seen: (v) => `${seenPart} (coude à environ ${Math.round(v)}°).`, why: 'Aller au bout du mouvement fait travailler tout le muscle.',
    fix: [fix], tip, short, check: fix },
});
const stretchTexts = (title, fix) => ({
  tech: { good: (v) => `Extension complète (coude ${Math.round(v)}°)`, fault: (v) => `Extension incomplète : coude à ${Math.round(v)}° au point bas`, fix },
  simple: { goodTitle: 'Bras bien tendus', goodText: 'Vous revenez bras tendus à chaque répétition.', faultTitle: title,
    seen: (v) => `Au retour, vos bras restent pliés à environ ${Math.round(v)}°.`, why: 'Revenir bras tendus fait travailler le muscle sur toute sa longueur.',
    fix: [fix], tip: 'Bras longs en bas, à chaque répétition.', short: 'tendre les bras au retour', check: fix },
});
const trunkLeanTexts = (title, seen, fix, tip) => ({
  tech: { good: (v) => `Inclinaison du buste maîtrisée (${Math.round(v)}°)`, fault: (v) => `Buste trop incliné : ${Math.round(v)}° par rapport à la verticale`, fix },
  simple: { goodTitle: 'Buste bien placé', goodText: 'Votre buste garde une bonne inclinaison.', faultTitle: title, seen, why: 'Trop d\'inclinaison déplace l\'effort vers le bas du dos.', fix: [fix], tip, short: 'garder le buste plus droit', check: fix },
});

const SQUAT_BASE = (id, name, trunkBest, trunkWorst, equipment) => ({
  id, name, category: 'Jambes', equipment, view: 'profil',
  viewHelp: 'De profil (ou de 3/4), caméra à hauteur de hanche, tout le corps visible. Filmez aussi de face pour vérifier les genoux.',
  rep: { signal: 'hipY', dir: 1, first: 'ecc' }, phases: { conc: 'REMONTÉE', ecc: 'DESCENTE' },
  gauge: 'knee', overlay: ['knee', 'hip', 'trunk'], trail: 'hips',
  criteria: [
    C.angleMin({ id: 'depth', metric: 'knee', weight: 25, best: 95, worst: 135, needs: LEGS, ...depthTexts() }),
    C.angleMax({ id: 'lockout', label: 'Extension en haut', metric: 'knee', weight: 10, best: 168, worst: 150, needs: LEGS, ...lockoutTexts('genou', 'votre genou', 'vous redressant') }),
    C.angleKeepLow({ id: 'trunkLean', label: 'Buste redressé', metric: 'trunk', weight: 15, best: trunkBest, worst: trunkWorst,
      ...trunkLeanTexts('Votre buste plonge vers l\'avant', (v) => `En bas, votre buste est penché d'environ ${Math.round(v)}° vers l'avant.`, 'Gardez la poitrine haute et le regard droit devant.', 'Montrez votre logo de t-shirt au mur d\'en face.') }),
    C.kneeValgus({ weight: 15 }),
    C.barPath({ weight: 10, simple: { fix: ['Gardez le poids sur le milieu du pied.', 'Descendez droit, sans basculer vers l\'avant.'] } }),
    C.tempoEcc({ weight: 15, noun: 'la descente', title: 'Vous descendez trop vite' }),
    C.consistency({ weight: 10 }),
  ],
});

export const EXERCISES = [
  SQUAT_BASE('squat', 'Squat barre', 50, 70, 'Barre'),
  SQUAT_BASE('frontsquat', 'Squat avant (front squat)', 32, 50, 'Barre'),
  SQUAT_BASE('goblet', 'Squat goblet', 38, 55, 'Haltère / kettlebell'),
  {
    id: 'deadlift', name: 'Soulevé de terre', category: 'Jambes', equipment: 'Barre', view: 'profil',
    viewHelp: 'De profil, caméra à hauteur de hanche, barre et pieds visibles.',
    rep: { signal: 'wristY', dir: 1, first: 'conc' }, phases: { conc: 'MONTÉE', ecc: 'DESCENTE' },
    gauge: 'trunk', overlay: ['hip', 'knee', 'trunk'], trail: 'wrists',
    criteria: [
      C.hipsEarly({ weight: 25 }),
      C.angleMax({ id: 'lockout', label: 'Verrouillage des hanches', metric: 'hip', weight: 15, best: 168, worst: 150, ...lockoutTexts('hanche', 'votre hanche', 'vous redressant') }),
      C.barPath({ weight: 20 }),
      C.tempoEcc({ weight: 10, best: 1.0, worst: 0.4, noun: 'la descente' }),
      C.consistency({ weight: 10 }), C.barLevel({ weight: 10 }), C.kneeValgus({ weight: 10 }),
    ],
  },
  {
    id: 'rdl', name: 'Soulevé de terre roumain', category: 'Jambes', equipment: 'Barre / haltères', view: 'profil',
    viewHelp: 'De profil, caméra à hauteur de hanche.',
    rep: { signal: 'wristY', dir: 1, first: 'ecc' }, phases: { conc: 'REMONTÉE', ecc: 'DESCENTE' },
    gauge: 'trunk', overlay: ['hip', 'knee', 'trunk'], trail: 'wrists',
    criteria: [
      C.stableKnees({ weight: 20, best: 12, worst: 30 }),
      C.angleMax({ id: 'hinge', label: 'Flexion de hanche', metric: 'trunk', weight: 20, best: 65, worst: 40, needs: [J.lSh, J.rSh, J.lHip, J.rHip],
        tech: { good: (v) => `Bonne flexion de hanche (buste à ${Math.round(v)}°)`, fault: (v) => `Flexion de hanche limitée (buste à ${Math.round(v)}°)`, fix: 'Pousser les fesses vers l\'arrière jusqu\'à l\'étirement des ischios.' },
        simple: { goodTitle: 'Bonne bascule', goodText: 'Vous basculez bien le buste vers l\'avant.', faultTitle: 'Vous ne basculez pas assez',
          seen: (v) => `Votre buste ne descend qu'à environ ${Math.round(v)}° de la verticale.`, why: 'C\'est la bascule qui étire et fait travailler l\'arrière des cuisses.',
          fix: ['Poussez les fesses vers l\'arrière comme pour fermer une porte avec.'], tip: 'Fesses en arrière, dos plat, barre qui glisse le long des cuisses.', short: 'basculer davantage', check: 'Fesses vers l\'arrière, dos plat.' } }),
      C.angleMax({ id: 'lockout', label: 'Verrouillage des hanches', metric: 'hip', weight: 10, best: 168, worst: 150, ...lockoutTexts('hanche', 'votre hanche', 'vous redressant') }),
      C.barPath({ weight: 20 }), C.tempoEcc({ weight: 20 }), C.consistency({ weight: 10 }),
    ],
  },
  {
    id: 'hipthrust', name: 'Hip thrust', category: 'Jambes', equipment: 'Barre / banc', view: 'profil',
    viewHelp: 'De profil, caméra au niveau du banc, hanches et genoux visibles.',
    rep: { signal: 'hipY', dir: 1, first: 'conc' }, phases: { conc: 'POUSSÉE', ecc: 'DESCENTE' },
    gauge: 'hip', overlay: ['hip', 'knee'], trail: 'hips',
    criteria: [
      C.angleMax({ id: 'lockout', label: 'Extension des hanches', metric: 'hip', weight: 30, best: 168, worst: 148, ...lockoutTexts('hanche', 'votre hanche', 'tendant les hanches') }),
      C.nearAtTurn({ id: 'kneeTop', label: 'Genoux à 90° en haut', metric: 'knee', target: 90, weight: 15, best: 10, worst: 30, needs: LEGS,
        tech: { good: () => 'Tibias verticaux en haut', fault: (v) => `Angle du genou à ±${Math.round(v)}° de 90° en haut`, fix: 'Ajuster la position des pieds pour des tibias verticaux en haut.' },
        simple: { goodTitle: 'Pieds bien placés', goodText: 'En haut, vos genoux forment un angle droit.', faultTitle: 'Vos pieds sont mal placés', seen: () => 'En haut du mouvement, vos genoux ne forment pas un angle droit.',
          why: 'Des pieds trop loin ou trop près déplacent le travail vers les cuisses au lieu des fessiers.', fix: ['Placez les pieds pour que vos tibias soient verticaux en haut.'], tip: 'En haut, vos tibias sont comme deux pieds de table.', short: 'mieux placer les pieds', check: 'Tibias verticaux en haut.' } }),
      C.tempoEcc({ weight: 20 }), C.consistency({ weight: 15 }), C.barLevel({ weight: 10 }), C.kneeValgus({ weight: 10 }),
    ],
  },
  {
    id: 'lunge', name: 'Fentes', category: 'Jambes', equipment: 'Poids du corps / haltères', view: 'profil',
    viewHelp: 'De profil, tout le corps visible, sur la longueur du pas.',
    rep: { signal: 'hipY', dir: 1, first: 'ecc' }, phases: { conc: 'REMONTÉE', ecc: 'DESCENTE' },
    gauge: 'kneeMin', overlay: ['kneeMin', 'trunk'], trail: 'hips',
    criteria: [
      C.angleMin({ id: 'depth', metric: 'kneeMin', weight: 25, best: 95, worst: 130, needs: LEGS, ...depthTexts('la cuisse avant') }),
      C.angleKeepLow({ id: 'trunkLean', label: 'Buste droit', metric: 'trunk', weight: 20, best: 15, worst: 35,
        ...trunkLeanTexts('Votre buste penche vers l\'avant', (v) => `Votre buste penche d'environ ${Math.round(v)}° vers l'avant.`, 'Gardez le buste droit, épaules au-dessus des hanches.', 'Descendez comme dans un ascenseur : tout droit.') }),
      C.kneeValgus({ weight: 15 }), C.tempoEcc({ weight: 15 }), C.consistency({ weight: 10 }),
      C.stillPoint({ id: 'balance', label: 'Équilibre latéral', weight: 15, signal: 'hipX', best: 10, worst: 30, view: 'face',
        tech: { good: () => 'Bassin stable latéralement', fault: (v) => `Le bassin se déplace latéralement (${Math.round(v)} %)`, fix: 'Élargir légèrement l\'écart latéral des pieds.' },
        simple: { goodTitle: 'Bon équilibre', goodText: 'Votre bassin reste bien centré.', faultTitle: 'Vous perdez l\'équilibre sur le côté', seen: () => 'Votre bassin part sur le côté pendant la descente.',
          why: 'Un bassin stable permet de pousser plus fort.', fix: ['Écartez un peu plus les pieds sur la largeur.'], tip: 'Marchez sur deux rails, pas sur une ligne.', short: 'rester centré', check: 'Pieds sur deux rails.' } }),
    ],
  },
  {
    id: 'bulgarian', name: 'Squat bulgare', category: 'Jambes', equipment: 'Banc / haltères', view: 'profil',
    viewHelp: 'De profil, banc et pieds visibles.',
    rep: { signal: 'hipY', dir: 1, first: 'ecc' }, phases: { conc: 'REMONTÉE', ecc: 'DESCENTE' },
    gauge: 'kneeMin', overlay: ['kneeMin', 'trunk'], trail: 'hips',
    criteria: [
      C.angleMin({ id: 'depth', metric: 'kneeMin', weight: 30, best: 95, worst: 130, needs: LEGS, ...depthTexts('la cuisse avant') }),
      C.angleKeepLow({ id: 'trunkLean', label: 'Buste maîtrisé', metric: 'trunk', weight: 15, best: 25, worst: 45,
        ...trunkLeanTexts('Votre buste plonge vers l\'avant', (v) => `Votre buste penche d'environ ${Math.round(v)}°.`, 'Gardez la poitrine haute.', 'Descendez tout droit, comme dans un ascenseur.') }),
      C.kneeValgus({ weight: 20 }), C.tempoEcc({ weight: 20 }), C.consistency({ weight: 15 }),
    ],
  },
  {
    id: 'row', name: 'Rowing barre buste penché', category: 'Dos', equipment: 'Barre / barre EZ', view: '45',
    viewHelp: 'De 3/4 ou de profil pour le buste ; de face pour vérifier que la barre reste droite.',
    rep: { signal: 'wristY', dir: 1, first: 'conc' }, phases: { conc: 'TIRAGE', ecc: 'DESCENTE' },
    gauge: 'trunk', overlay: ['elbow', 'knee', 'trunk'], trail: 'wrists',
    criteria: [
      C.trunkStability({ weight: 30, best: 15, worst: 45 }),
      C.tempoEcc({ weight: 25 }),
      C.angleMin({ id: 'pullTop', label: 'Tirage complet', metric: 'elbow', weight: 15, best: 90, worst: 130, needs: ARMS,
        ...contractTexts('Vous ne tirez pas assez haut', 'En haut, vos coudes s\'arrêtent un peu tôt', 'Amenez la barre jusqu\'au nombril, coudes vers l\'arrière.', 'Serrez les omoplates comme pour pincer un crayon entre elles.', 'tirer plus haut') }),
      C.consistency({ weight: 15 }), C.barLevel({ weight: 10 }), C.stableKnees({ weight: 5 }),
    ],
  },
  {
    id: 'dbrow', name: 'Rowing haltère à un bras', category: 'Dos', equipment: 'Haltère / banc', view: 'profil',
    viewHelp: 'De profil, côté du bras qui tire face à la caméra.',
    rep: { signal: 'wristActiveY', dir: 1, first: 'conc' }, phases: { conc: 'TIRAGE', ecc: 'DESCENTE' },
    gauge: 'elbowActive', overlay: ['elbowActive', 'trunk'], trail: 'activeWrist',
    criteria: [
      C.trunkStability({ weight: 30, best: 10, worst: 30 }),
      C.tempoEcc({ weight: 25 }),
      C.angleMin({ id: 'pullTop', label: 'Tirage complet', metric: 'elbowActive', weight: 20, best: 90, worst: 125, needs: ARMS,
        ...contractTexts('Vous ne tirez pas assez haut', 'En haut, votre coude s\'arrête un peu tôt', 'Tirez l\'haltère vers la hanche, coude qui passe derrière le dos.', 'Imaginez que vous démarrez une tondeuse.', 'tirer plus haut') }),
      C.consistency({ weight: 15 }), C.stableKnees({ weight: 10 }),
    ],
  },
  {
    id: 'pullup', name: 'Tractions', category: 'Dos', equipment: 'Barre fixe', view: 'face',
    viewHelp: 'De face ou de dos, tout le corps visible, barre dans le cadre.',
    rep: { signal: 'shoulderY', dir: 1, first: 'conc' }, phases: { conc: 'MONTÉE', ecc: 'DESCENTE' },
    gauge: 'elbow', overlay: ['elbow'], trail: 'shoulders',
    criteria: [
      C.angleMin({ id: 'pullTop', label: 'Monter assez haut', metric: 'elbow', weight: 25, best: 70, worst: 110, needs: ARMS,
        ...contractTexts('Vous ne montez pas assez haut', 'En haut, vos bras restent trop tendus', 'Montez jusqu\'à ce que le menton passe la barre.', 'Tirez les coudes vers les poches arrière.', 'monter plus haut') }),
      C.angleMax({ id: 'hang', label: 'Bras tendus en bas', metric: 'elbow', weight: 20, best: 158, worst: 135, needs: ARMS, ...stretchTexts('Vous ne redescendez pas bras tendus', 'Redescendez jusqu\'à avoir les bras presque tendus.') }),
      C.stillPoint({ id: 'kipping', label: 'Sans balancement', weight: 20, signal: 'hipX', best: 12, worst: 45,
        tech: { good: () => 'Pas de kipping', fault: (v) => `Balancement du bassin (${Math.round(v)} % du buste)`, fix: 'Gainage creux, jambes serrées, départ bras tendus immobile.' },
        simple: { goodTitle: 'Corps immobile', goodText: 'Vous montez sans vous balancer.', faultTitle: 'Vous vous balancez pour monter', seen: () => 'Votre bassin part d\'avant en arrière pendant les répétitions.',
          why: 'Le balancement fait monter le corps à la place des muscles du dos.', fix: ['Serrez les jambes et le ventre, partez bras tendus sans élan.'], tip: 'Corps gainé comme un bâton.', short: 'monter sans élan', check: 'Ventre et jambes serrés, sans élan.' } }),
      C.tempoEcc({ weight: 20 }), C.consistency({ weight: 15 }),
    ],
  },
  {
    id: 'pulldown', name: 'Tirage vertical (poulie haute)', category: 'Dos', equipment: 'Poulie', view: 'face',
    viewHelp: 'De face ou de 3/4, assis, bras et barre visibles.',
    rep: { signal: 'wristY', dir: -1, first: 'conc' }, phases: { conc: 'TIRAGE', ecc: 'REMONTÉE' },
    gauge: 'elbow', overlay: ['elbow', 'trunk'], trail: 'wrists',
    criteria: [
      C.angleMin({ id: 'pullTop', label: 'Tirage complet', metric: 'elbow', weight: 20, best: 80, worst: 115, needs: ARMS,
        ...contractTexts('Vous ne tirez pas assez bas', 'En bas, vos coudes s\'arrêtent un peu tôt', 'Tirez la barre jusqu\'au haut de la poitrine.', 'Coudes vers les poches arrière.', 'tirer plus bas') }),
      C.angleMax({ id: 'stretch', label: 'Bras tendus en haut', metric: 'elbow', weight: 15, best: 155, worst: 130, needs: ARMS, ...stretchTexts('Vous ne remontez pas bras tendus', 'Laissez remonter la barre jusqu\'à avoir les bras presque tendus.') }),
      C.trunkStability({ weight: 25, best: 10, worst: 30, simple: { tip: 'Restez assis comme collé au siège : seuls les bras bougent.' } }),
      C.tempoEcc({ weight: 20, noun: 'la remontée', title: 'Vous laissez remonter la barre trop vite' }), C.consistency({ weight: 10 }), C.barLevel({ weight: 10 }),
    ],
  },
  {
    id: 'shrug', name: 'Shrugs (haussements d\'épaules)', category: 'Dos', equipment: 'Barre / haltères', view: 'face',
    viewHelp: 'De face, buste et bras visibles.',
    rep: { signal: 'shoulderY', dir: 1, first: 'conc' }, phases: { conc: 'MONTÉE', ecc: 'DESCENTE' },
    gauge: 'trunk', overlay: ['elbow', 'trunk'], trail: 'shoulders',
    criteria: [
      C.trunkStability({ weight: 30, best: 15, worst: 45, ...STANDING_TIP }),
      C.tempoEcc({ weight: 25 }),
      C.angleKeepHigh({ id: 'straightArms', label: 'Bras tendus', metric: 'elbow', weight: 15, best: 145, worst: 120,
        tech: { good: (v) => `Bras tendus (${Math.round(v)}°)`, fault: (v) => `Les coudes se plient (${Math.round(v)}°) : les biceps aident`, fix: 'Bras tendus, mouvement uniquement des épaules.' },
        simple: { goodTitle: 'Bras bien tendus', goodText: 'Seules les épaules montent : c\'est exactement ça.', faultTitle: 'Vos bras se plient', seen: (v) => `Vos coudes se plient jusqu'à environ ${Math.round(v)}°.`,
          why: 'Quand les bras plient, ce ne sont plus seulement les trapèzes qui travaillent.', fix: ['Gardez les bras tendus, montez uniquement les épaules vers les oreilles.'], tip: 'Vos bras sont des cordes : ils ne plient pas.', short: 'garder les bras tendus', check: 'Bras tendus, seules les épaules montent.' } }),
      C.consistency({ weight: 15 }), C.barLevel({ weight: 10 }), C.stableKnees({ weight: 5 }),
    ],
  },
  {
    id: 'bench', name: 'Développé couché', category: 'Pectoraux', equipment: 'Barre / banc', view: 'profil',
    viewHelp: 'De profil, caméra à hauteur du banc, barre et bras visibles.',
    rep: { signal: 'wristY', dir: 1, first: 'ecc' }, phases: { conc: 'POUSSÉE', ecc: 'DESCENTE' },
    gauge: 'elbow', overlay: ['elbow', 'shoulder'], trail: 'wrists',
    criteria: [
      C.angleMin({ id: 'depth', label: 'Amplitude (barre à la poitrine)', metric: 'elbow', weight: 20, best: 90, worst: 120, needs: ARMS,
        tech: { good: (v) => `Bonne amplitude (coude ${Math.round(v)}°)`, fault: (v) => `Amplitude courte : coude à ${Math.round(v)}° en bas`, fix: 'Descendre la barre jusqu\'au contact de la poitrine.' },
        simple: { goodTitle: 'Bonne amplitude', goodText: 'La barre descend bien jusqu\'à la poitrine.', faultTitle: 'La barre ne descend pas assez', seen: (v) => `En bas, vos coudes restent à environ ${Math.round(v)}°.`,
          why: 'Une amplitude complète fait travailler tout le pectoral.', fix: ['Descendez la barre jusqu\'à toucher légèrement la poitrine.'], tip: 'La barre vient effleurer votre t-shirt.', short: 'descendre la barre plus bas', check: 'Barre jusqu\'à la poitrine.' } }),
      C.angleMax({ id: 'lockout', label: 'Bras tendus en haut', metric: 'elbow', weight: 15, best: 162, worst: 145, needs: ARMS, ...lockoutTexts('coude', 'votre coude', 'tendant les bras') }),
      C.angleKeepLow({ id: 'flare', label: 'Coudes pas trop écartés', metric: 'shoulder', weight: 15, best: 72, worst: 90, needs: ARMS,
        tech: { good: (v) => `Coudes à ${Math.round(v)}° du buste`, fault: (v) => `Coudes trop écartés (${Math.round(v)}° du buste)`, fix: 'Rentrer les coudes à 45–70° du buste.' },
        simple: { goodTitle: 'Coudes bien placés', goodText: 'Vos coudes restent à bonne distance du corps.', faultTitle: 'Vos coudes s\'écartent trop', seen: () => 'En bas, vos coudes sont presque à angle droit avec le buste.',
          why: 'Des coudes trop écartés sollicitent beaucoup l\'avant de l\'épaule.', fix: ['Rapprochez un peu les coudes du corps.'], tip: 'Vos bras et votre buste forment une flèche, pas un T.', short: 'rapprocher les coudes', check: 'Coudes rentrés, en flèche.' } }),
      C.tempoEcc({ weight: 25 }), C.consistency({ weight: 15 }),
      C.stillPoint({ id: 'hipsDown', label: 'Fessiers sur le banc', weight: 10, signal: 'hipY', best: 5, worst: 20,
        tech: { good: () => 'Bassin stable sur le banc', fault: (v) => `Le bassin décolle (${Math.round(v)} %)`, fix: 'Fessiers collés au banc, pieds ancrés.' },
        simple: { goodTitle: 'Bassin bien posé', goodText: 'Vos fessiers restent sur le banc.', faultTitle: 'Vos fesses décollent du banc', seen: () => 'Votre bassin se soulève pendant la poussée.',
          why: 'Décoller les fesses aide à pousser mais rend l\'exercice moins stable.', fix: ['Gardez les fessiers collés au banc, poussez avec les pieds au sol.'], tip: 'Les fesses sont scotchées au banc.', short: 'garder les fesses sur le banc', check: 'Fessiers collés au banc.' } }),
    ],
  },
  {
    id: 'pushup', name: 'Pompes', category: 'Pectoraux', equipment: 'Poids du corps', view: 'profil',
    viewHelp: 'De profil, caméra au sol, tout le corps visible.',
    rep: { signal: 'shoulderY', dir: 1, first: 'ecc' }, phases: { conc: 'POUSSÉE', ecc: 'DESCENTE' },
    gauge: 'bodyLine', overlay: ['elbow', 'bodyLine'], trail: 'shoulders',
    criteria: [
      C.bodyLine({ weight: 30 }),
      C.angleMin({ id: 'depth', label: 'Descente', metric: 'elbow', weight: 20, best: 90, worst: 120, needs: ARMS,
        tech: { good: (v) => `Bonne amplitude (coude ${Math.round(v)}°)`, fault: (v) => `Amplitude courte : coude à ${Math.round(v)}° en bas`, fix: 'Descendre la poitrine à quelques cm du sol.' },
        simple: { goodTitle: 'Bonne descente', goodText: 'Vous descendez bien près du sol.', faultTitle: 'Vous ne descendez pas assez', seen: (v) => `En bas, vos coudes restent à environ ${Math.round(v)}°.`,
          why: 'Descendre plus bas fait travailler davantage les pectoraux.', fix: ['Descendez jusqu\'à ce que la poitrine frôle le sol.'], tip: 'Votre poitrine vient embrasser le sol.', short: 'descendre plus près du sol', check: 'Poitrine près du sol.' } }),
      C.angleMax({ id: 'lockout', label: 'Bras tendus en haut', metric: 'elbow', weight: 10, best: 160, worst: 140, needs: ARMS, ...lockoutTexts('coude', 'votre coude', 'tendant les bras') }),
      C.tempoEcc({ weight: 20 }), C.consistency({ weight: 10 }),
      C.angleKeepLow({ id: 'flare', label: 'Coudes pas trop écartés', metric: 'shoulder', weight: 10, best: 65, worst: 85, needs: ARMS,
        tech: { good: () => 'Coudes en flèche', fault: (v) => `Coudes écartés (${Math.round(v)}°)`, fix: 'Coudes à 45° du buste.' },
        simple: { goodTitle: 'Coudes bien placés', goodText: 'Vos coudes restent proches du corps.', faultTitle: 'Vos coudes s\'écartent trop', seen: () => 'Vos coudes partent sur les côtés en descendant.',
          why: 'Des coudes trop écartés chargent l\'avant de l\'épaule.', fix: ['Gardez les coudes à environ 45° du corps.'], tip: 'Vu d\'en haut, votre corps forme une flèche.', short: 'rapprocher les coudes', check: 'Coudes en flèche.' } }),
    ],
  },
  {
    id: 'dips', name: 'Dips', category: 'Pectoraux', equipment: 'Barres parallèles', view: 'profil',
    viewHelp: 'De profil, tout le corps visible.',
    rep: { signal: 'shoulderY', dir: 1, first: 'ecc' }, phases: { conc: 'POUSSÉE', ecc: 'DESCENTE' },
    gauge: 'elbow', overlay: ['elbow', 'trunk'], trail: 'shoulders',
    criteria: [
      C.angleMin({ id: 'depth', label: 'Descente', metric: 'elbow', weight: 25, best: 90, worst: 115, needs: ARMS,
        tech: { good: (v) => `Bonne amplitude (coude ${Math.round(v)}°)`, fault: (v) => `Amplitude courte : coude à ${Math.round(v)}° en bas`, fix: 'Descendre jusqu\'à ce que les bras soient parallèles au sol.' },
        simple: { goodTitle: 'Bonne descente', goodText: 'Vous descendez assez bas.', faultTitle: 'Vous ne descendez pas assez', seen: (v) => `En bas, vos coudes restent à environ ${Math.round(v)}°.`,
          why: 'Plus d\'amplitude = plus de travail pour les pectoraux et les triceps.', fix: ['Descendez jusqu\'à ce que vos bras soient à l\'horizontale.'], tip: 'Coudes à hauteur d\'épaules en bas.', short: 'descendre plus bas', check: 'Bras à l\'horizontale en bas.' } }),
      C.angleMax({ id: 'lockout', label: 'Bras tendus en haut', metric: 'elbow', weight: 15, best: 162, worst: 145, needs: ARMS, ...lockoutTexts('coude', 'votre coude', 'tendant les bras') }),
      C.tempoEcc({ weight: 25 }), C.consistency({ weight: 15 }), C.trunkStability({ weight: 20, best: 10, worst: 25 }),
    ],
  },
  {
    id: 'ohp', name: 'Développé militaire', category: 'Épaules', equipment: 'Barre / haltères', view: 'profil',
    viewHelp: 'De profil pour le dos et la trajectoire ; de face pour la barre.',
    rep: { signal: 'wristY', dir: 1, first: 'conc' }, phases: { conc: 'POUSSÉE', ecc: 'DESCENTE' },
    gauge: 'elbow', overlay: ['elbow', 'trunk'], trail: 'wrists',
    criteria: [
      C.angleMax({ id: 'lockout', label: 'Bras tendus en haut', metric: 'elbow', weight: 20, best: 165, worst: 145, needs: ARMS, ...lockoutTexts('coude', 'votre coude', 'tendant les bras') }),
      C.angleKeepLow({ id: 'lean', label: 'Dos droit (pas de cambrure)', metric: 'trunk', weight: 25, best: 8, worst: 22,
        ...trunkLeanTexts('Vous vous cambrez en poussant', (v) => `En poussant, votre buste part en arrière d'environ ${Math.round(v)}°.`, 'Serrez les fessiers et le ventre, gardez les côtes basses.', 'Votre corps est une colonne : la barre monte, vous ne bougez pas.') }),
      C.barPath({ weight: 15 }), C.tempoEcc({ weight: 15 }), C.consistency({ weight: 10 }), C.barLevel({ weight: 15 }),
    ],
  },
  {
    id: 'lateral', name: 'Élévations latérales', category: 'Épaules', equipment: 'Haltères / poulie', view: 'face',
    viewHelp: 'De face, bras et buste visibles.',
    rep: { signal: 'wristY', dir: 1, first: 'conc' }, phases: { conc: 'MONTÉE', ecc: 'DESCENTE' },
    gauge: 'shoulder', overlay: ['shoulder', 'elbow'], trail: 'wrists',
    criteria: [
      C.angleMax({ id: 'height', label: 'Hauteur des bras', metric: 'shoulder', weight: 20, best: 80, worst: 55, needs: ARMS,
        tech: { good: (v) => `Bras à ${Math.round(v)}° en haut`, fault: (v) => `Bras à ${Math.round(v)}° seulement en haut (cible ≈ 80–90°)`, fix: 'Monter les coudes jusqu\'à hauteur d\'épaules.' },
        simple: { goodTitle: 'Bonne hauteur', goodText: 'Vous montez les bras jusqu\'à hauteur d\'épaules.', faultTitle: 'Vous ne montez pas assez les bras', seen: (v) => `En haut, vos bras ne sont qu'à environ ${Math.round(v)}° du corps.`,
          why: 'C\'est la fin du mouvement qui fait le plus travailler l\'épaule.', fix: ['Montez les coudes jusqu\'à la hauteur des épaules.'], tip: 'Vos bras dessinent un T en haut.', short: 'monter les bras à l\'horizontale', check: 'Coudes à hauteur d\'épaules.' } }),
      C.trunkStability({ weight: 25, best: 8, worst: 25, ...STANDING_TIP }),
      C.tempoEcc({ weight: 20 }), C.symmetry({ weight: 15 }), C.consistency({ weight: 10 }),
      C.angleKeepHigh({ id: 'softElbows', label: 'Bras presque tendus', metric: 'elbow', weight: 10, best: 145, worst: 115,
        tech: { good: () => 'Coudes légèrement fléchis et fixes', fault: (v) => `Coudes trop pliés (${Math.round(v)}°)`, fix: 'Garder un léger angle fixe au coude.' },
        simple: { goodTitle: 'Bras bien placés', goodText: 'Vos bras restent presque tendus.', faultTitle: 'Vos bras se plient trop', seen: (v) => `Vos coudes se plient jusqu'à environ ${Math.round(v)}°.`,
          why: 'Des bras trop pliés rendent l\'exercice plus facile et moins efficace.', fix: ['Gardez les bras presque tendus, avec une légère flexion fixe.'], tip: 'Vos bras sont deux ailes rigides.', short: 'garder les bras presque tendus', check: 'Bras presque tendus.' } }),
    ],
  },
  {
    id: 'curl', name: 'Curl biceps', category: 'Bras', equipment: 'Barre / haltères', view: 'profil',
    viewHelp: 'De profil (côté du bras filmé), coude et buste visibles.',
    rep: { signal: 'elbowActive', dir: -1, first: 'conc' }, phases: { conc: 'MONTÉE', ecc: 'DESCENTE' },
    gauge: 'elbowActive', overlay: ['elbowActive', 'shoulderActive'], trail: 'activeWrist',
    criteria: [
      C.angleMin({ id: 'top', label: 'Contraction complète', metric: 'elbowActive', weight: 15, best: 50, worst: 85, needs: ARMS,
        ...contractTexts('Vous ne montez pas assez haut', 'En haut, votre coude reste trop ouvert', 'Montez jusqu\'à ce que l\'avant-bras touche presque le biceps.', 'Amenez les poignets vers les épaules.', 'monter plus haut') }),
      C.angleMax({ id: 'bottom', label: 'Bras tendus en bas', metric: 'elbowActive', weight: 15, best: 155, worst: 130, needs: ARMS, ...stretchTexts('Vous ne redescendez pas bras tendus', 'Redescendez jusqu\'à avoir les bras presque tendus.') }),
      C.upperArmStill({ weight: 25 }),
      C.trunkStability({ weight: 15, best: 8, worst: 25, ...STANDING_TIP }),
      C.tempoEcc({ weight: 20 }), C.consistency({ weight: 10 }),
    ],
  },
  {
    id: 'hammer', name: 'Curl marteau', category: 'Bras', equipment: 'Haltères', view: 'profil',
    viewHelp: 'De profil, coude et buste visibles.',
    rep: { signal: 'elbowActive', dir: -1, first: 'conc' }, phases: { conc: 'MONTÉE', ecc: 'DESCENTE' },
    gauge: 'elbowActive', overlay: ['elbowActive', 'shoulderActive'], trail: 'activeWrist',
    criteria: [
      C.angleMin({ id: 'top', label: 'Contraction complète', metric: 'elbowActive', weight: 15, best: 55, worst: 90, needs: ARMS,
        ...contractTexts('Vous ne montez pas assez haut', 'En haut, votre coude reste trop ouvert', 'Montez jusqu\'à ce que l\'avant-bras touche presque le biceps.', 'Amenez les poings vers les épaules.', 'monter plus haut') }),
      C.angleMax({ id: 'bottom', label: 'Bras tendus en bas', metric: 'elbowActive', weight: 15, best: 155, worst: 130, needs: ARMS, ...stretchTexts('Vous ne redescendez pas bras tendus', 'Redescendez jusqu\'à avoir les bras presque tendus.') }),
      C.upperArmStill({ weight: 25 }), C.trunkStability({ weight: 15, best: 8, worst: 25, ...STANDING_TIP }), C.tempoEcc({ weight: 20 }), C.consistency({ weight: 10 }),
    ],
  },
  {
    id: 'pushdown', name: 'Extension triceps à la poulie', category: 'Bras', equipment: 'Poulie', view: 'profil',
    viewHelp: 'De profil, coude et buste visibles.',
    rep: { signal: 'elbowActive', dir: 1, first: 'conc' }, phases: { conc: 'EXTENSION', ecc: 'RETOUR' },
    gauge: 'elbowActive', overlay: ['elbowActive', 'shoulderActive'], trail: 'activeWrist',
    criteria: [
      C.angleMax({ id: 'lockout', label: 'Bras tendus en bas', metric: 'elbowActive', weight: 20, best: 162, worst: 145, needs: ARMS, ...lockoutTexts('coude', 'votre coude', 'tendant les bras') }),
      C.upperArmStill({ weight: 30 }), C.trunkStability({ weight: 15, best: 10, worst: 25, ...STANDING_TIP }),
      C.tempoEcc({ weight: 20, noun: 'la remontée', title: 'Vous laissez remonter trop vite' }), C.consistency({ weight: 15 }),
    ],
  },
  {
    id: 'generic', name: 'Autre mouvement', category: 'Autre', equipment: 'Tout', view: 'any',
    viewHelp: 'Tout le corps visible, caméra fixe, de profil de préférence.',
    rep: { signal: 'auto', dir: 1, first: 'auto' }, phases: { conc: 'MONTÉE', ecc: 'DESCENTE' },
    gauge: 'trunk', overlay: ['elbow', 'knee', 'trunk'], trail: 'wrists',
    criteria: [
      C.tempoEcc({ weight: 30, noun: 'la phase de retour', title: 'Vous revenez trop vite' }), C.consistency({ weight: 30 }),
      C.trunkStability({ weight: 25, best: 10, worst: 30 }), C.symmetry({ weight: 15 }),
    ],
  },
];

export const byId = (id) => EXERCISES.find((e) => e.id === id) || EXERCISES.find((e) => e.id === 'generic');
