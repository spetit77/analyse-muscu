# Analyse Muscu

Application web installable (PWA) qui analyse la technique d'un mouvement de musculation à partir d'une vidéo, puis produit :

- une **vidéo annotée** : squelette, angles, trajectoire, compteur de répétitions et panneau de mesures ;
- un **rapport client** en langage simple : score sur 100 avec code couleur, points forts, 3 corrections prioritaires avec photos et astuces, plan pour la prochaine séance ;
- un **rapport technique** pour le coach : chiffres clés, graphiques, tableau par série, calcul du score critère par critère, images clés ;
- un **historique** avec la courbe des scores, filtrable par exercice et par client.

Toute l'analyse se fait sur l'appareil. Aucune vidéo n'est envoyée à un serveur.

**Adresse en ligne** : https://spetit77.github.io/analyse-muscu/ (à ouvrir sur le téléphone pour installer l'application).

## Lancer l'application

### Sur l'ordinateur

Il faut Python 3. Dans ce dossier :

```
python serve.py
```

Ouvrez ensuite http://localhost:8080 dans Chrome ou Edge, puis cliquez sur **Installer l'application** (page d'accueil ou Réglages) ou sur l'icône d'installation de la barre d'adresse. L'application s'ouvre alors dans sa propre fenêtre, avec une icône dans le menu Démarrer et sur le bureau.

Une fois installée, elle fonctionne même quand `serve.py` est arrêté : les fichiers sont gardés en cache. Un clic droit sur l'icône donne les raccourcis « Nouvelle analyse » et « Historique ». Sur une vidéo, « Ouvrir avec › Analyse Muscu » l'ouvre directement dans une nouvelle analyse.

### Sur un téléphone

Le service worker et l'installation exigent une adresse en **HTTPS**. Déposez le contenu du dossier sur n'importe quel hébergement de fichiers statiques en HTTPS : Netlify, Cloudflare Pages, GitHub Pages ou votre propre serveur. Aucun réglage serveur particulier n'est nécessaire, à condition que :

- les fichiers `.js` et `.mjs` soient servis en `text/javascript` ;
- les fichiers `.wasm` soient servis en `application/wasm`.

Sur le téléphone, ouvrez l'adresse, puis :

- iPhone : Partager, puis « Sur l'écran d'accueil » ;
- Android : bouton « Installer l'application », ou menu puis « Installer l'application ».

Après la première visite, l'application s'ouvre hors ligne. Le moteur d'analyse (20 à 45 Mo selon la précision choisie) se télécharge ensuite en arrière-plan, sans bloquer l'application : la page **Réglages** indique quand l'analyse fonctionne, elle aussi, sans connexion. Sur Android, une fois installée, elle apparaît dans le menu **Partager** de la galerie : partagez une vidéo vers « Analyse Muscu », choisissez l'exercice, et l'analyse est prête à lancer.

Le dossier `screenshots/` contient les captures montrées dans la fenêtre d'installation. Le fichier `serve.py` ne sert qu'en local : il n'est pas publié (voir `.gitignore`).

### Publication sur GitHub Pages

Le site est publié par le workflow `.github/workflows/pages.yml` à chaque `git push` sur `main`. Les trois gros fichiers du moteur (moteur WebAssembly, modèles Standard et Précis, environ 55 Mo) ne sont pas dans le dépôt : le workflow les récupère à leurs sources officielles (Google pour les modèles, paquet npm `@mediapipe/tasks-vision` 1.3.0 pour le moteur) et vérifie leur empreinte SHA-256. Si une source change un jour ses fichiers, la vérification échoue et le site déjà en ligne reste inchangé : mettez alors à jour l'empreinte dans le workflow après avoir testé le nouveau fichier.

## Utilisation

1. **Analyser** : choisissez l'exercice (21 mouvements, ou « Autre mouvement » pour les autres), puis la vidéo. Le nom du client, la charge et des notes sont facultatifs.
2. L'analyse prend environ 2 à 3 fois la durée de la vidéo (réglage « Standard », 30 images/s).
3. Le résultat comporte quatre onglets :
   - **Résumé** : défauts, points forts, détail par série. Si une vidéo enchaîne plusieurs exercices, vous pouvez changer l'exercice de chaque série ou ignorer une série.
   - **Vidéo** : lecture image par image et export MP4.
   - **Rapport** : version client ou technique, à télécharger en PNG ou à partager.
   - **Données** : tableaux par répétition, export CSV ou JSON.

Une vidéo contenant plusieurs séries filmées séparément (coupes de montage) est découpée automatiquement.

### Bien filmer

- Le corps entier doit être visible, téléphone posé et immobile.
- Utilisez l'angle indiqué sous chaque exercice (profil, face ou 3/4).
- Cadrez une seule personne, avec une bonne lumière.

## Exercices pris en charge

| Catégorie | Exercices |
| --- | --- |
| Jambes | squat barre, squat avant, squat goblet, soulevé de terre, soulevé de terre roumain, hip thrust, fentes, squat bulgare |
| Dos | rowing barre buste penché, rowing haltère à un bras, tractions, tirage vertical, shrugs |
| Pectoraux | développé couché, pompes, dips |
| Épaules | développé militaire, élévations latérales |
| Bras | curl biceps, curl marteau, extension triceps à la poulie |
| Autre | autre mouvement : compte les répétitions, note la vitesse de retour, la régularité, la stabilité du buste et la symétrie |

Chaque exercice a ses propres critères, pondérés. Exemples : stabilité du buste, profondeur, contrôle de la descente, amplitude, régularité, symétrie, genoux.

## Le score

- Chaque critère rapporte des points selon la mesure, entre une valeur idéale et une valeur limite.
- Un critère impossible à mesurer est retiré du calcul, et le score est ramené sur 100. C'est le cas quand l'angle de caméra ne convient pas, quand un membre est caché ou quand il y a trop peu de répétitions.
- Le score global est la moyenne des séries notées, pondérée par le nombre de répétitions.

| Score | Signification |
| --- | --- |
| 80 et plus | bien (vert) |
| 60 à 79 | à améliorer (orange) |
| moins de 60 | à corriger (rouge) |

## Limites

- **Une seule caméra** : les angles sont des estimations, avec une marge d'environ 5 à 10°.
- **Le score juge la forme du mouvement, pas la charge** : il ne vérifie pas le poids soulevé.
- **Ce n'est pas un avis médical.**
- **Taille des vidéos** : les vidéos longues (plus de 90 s) sont analysées à 15 images/s, et les vidéos sont stockées dans le navigateur. Dans les réglages, « Protéger mes données » évite qu'elles soient effacées par manque de place.
- **Navigateurs** : l'export vidéo fonctionne dans Chrome, Edge et Safari récents.

## Confidentialité

La détection de posture utilise MediaPipe Pose Landmarker (Google, licence Apache 2.0, fichiers dans `vendor/` et `models/`). La bibliothèque tente d'envoyer des statistiques d'utilisation à Google. L'application bloque ces envois de deux façons : par sa politique de sécurité (CSP) et par le service worker.

Si vous filmez un client, demandez son accord avant de filmer et avant de partager son rapport.

## Design

- **Thème** : sombre par défaut (lisible en salle, sous les néons), clair ou automatique dans **Réglages › Apparence**.
- **Couleurs** : un seul bleu pour les actions. Le vert, l'orange et le rouge sont réservés au score (Bien, À améliorer, À corriger) et toujours accompagnés d'un mot ou d'une icône.
- **Typographie** : titres et chiffres en police condensée. L'application utilise Bahnschrift (fournie avec Windows) ou une police condensée du système ; aucune police n'est téléchargée. Pour un rendu identique sur tous les appareils, placez Barlow Condensed dans `fonts/` et déclarez-la en tête de `css/app.css`.
- **Accessibilité** : contraste du texte d'au moins 4,5:1 dans les deux thèmes, zones tactiles de 44 px, lien « Aller au contenu », focus clavier visible, animations réduites si l'appareil le demande.

## Structure

```
index.html, manifest.webmanifest, sw.js   coquille de l'application, installation, mode hors ligne, partage de vidéo
icons/, screenshots/                      icônes, raccourcis et captures de la fenêtre d'installation
css/app.css                               design system : couleurs, typographie, composants (thèmes sombre et clair)
js/app.js                                 écrans, navigation, historique, réglages
js/pose.js                                lecture de la vidéo et détection de posture (MediaPipe)
js/kinematics.js                          lissage, découpage en séries, angles, répétitions
js/exercises.js, js/criteria.js           bibliothèque d'exercices et critères de notation
js/scoring.js                             calcul des scores, points forts et défauts
js/overlay.js, js/recorder.js             dessin sur la vidéo et export MP4
js/report.js                              rapports client et technique (PNG)
js/db.js                                  stockage local (IndexedDB)
models/                                   modèles de posture : rapide, standard, précis
```

**Ajouter un exercice** : ajoutez une entrée dans `js/exercises.js` (vue conseillée, signal de répétition, critères). Les modèles de critères sont dans `js/criteria.js`.

**Publier une mise à jour** : changez `VERSION` dans `sw.js` (et `APP_VERSION` dans `js/app.js`). Les utilisateurs voient alors « Une nouvelle version est disponible » avec un bouton « Mettre à jour ». Ensuite `git commit -am "…"` puis `git push` sur `main` : le workflow republie le site en une à deux minutes.
