# Uchronie — version 2

Jeu gratuit de stratégie et d'histoire alternative, dans le navigateur. Tu diriges un pays sur la vraie carte du monde, puis tu le gouvernes, fais la guerre ou la paix et réécris l'Histoire.

## Jouer en local

Il faut un petit serveur, car les modules JavaScript ne marchent pas en ouvrant le fichier directement :

```powershell
python -m http.server 8765
```

Puis ouvre http://127.0.0.1:8765/

## Installer sur un PC

Ouvre https://snow17044.github.io/uchronie-v2/ dans Chrome ou Edge, puis clique sur « Installer le jeu sur ce PC » sur l'accueil (ou sur l'icône d'installation dans la barre d'adresse). Le jeu s'ouvre alors dans sa propre fenêtre, avec une icône dans le menu Démarrer, et marche aussi sans Internet après une première partie.

## Mettre en ligne gratuitement

C'est un site statique, sans serveur ni base de données : il suffit de déposer le dossier sur Vercel, Netlify ou GitHub Pages.

## Ce qu'il y a dedans

- **Carte** : tous les pays du monde, avec le zoom, deux vues (pays, relations) et l'occupation hachurée en temps de guerre.
- **15 scénarios** : le monde de 2025, la Troisième Guerre mondiale, la crise du détroit de Taïwan, la fin de l'OTAN, la guerre du Cachemire, et des mondes où sont nés (ou ont survécu) la Fédération européenne, l'URSS, la Grande Colombie, le Maghreb uni, la République arabe unie, la Fédération ouest-africaine, la Yougoslavie, l'Union nordique, la Corée réunifiée et l'Autriche-Hongrie.
- **Gouverner** : aucune limite d'actions par tour, seul le trésor compte (recruter, investir, faire de la recherche, stabiliser, démobiliser), plus des ordres écrits librement.
- **Diriger une organisation** : au lieu d'un pays, dirige une entreprise, une milice, un parti, un média, une ONG, une agence de renseignement ou une université sans pays d'attache. Tu pars avec 25 Md$ et tu t'implantes où tu veux ; la milice peut tenter des coups d'État et le parti gagner des élections pour contrôler des pays.
- **Organisations** : fonde des entreprises, des milices, des partis politiques, des médias, des universités, des réseaux d'espions et des ONG, chez toi ou à l'étranger, puis développe-les sans limite de niveau. Elles agissent chaque mois (argent, soldats, technologie, influence, sabotage) ; les activités secrètes peuvent être démasquées, et une entreprise installée chez un ennemi est nationalisée. Bouton « Fonder une organisation » dans l'onglet « Pays », sur la fiche d'un pays, ou par un ordre écrit (« je crée une milice en Ukraine »).
- **Diplomatie** : alliances, accords commerciaux, aide, sanctions, paix, déclarations de guerre, et discussion par messages avec chaque pays.
- **Guerre** : l'occupation progresse province par province ; à la paix, les territoires occupés à 60 % ou plus sont cédés. Les alliés entrent en guerre, il y a des contre-attaques et des débarquements.
- **Monde vivant** : les pays dirigés par l'ordinateur s'arment face aux menaces, font des réformes quand ils vacillent, investissent dans la recherche, signent des accords, des alliances et des sanctions, et demandent la paix quand ils perdent contre toi (bouton « Accepter sa demande de paix »). Ils font aussi la guerre et la paix entre eux, et le jeu génère des crises, des révoltes, des indépendances et des événements aléatoires.
- **Nouvelle partie** : bouton sur l'accueil et en jeu ; la partie en cours est gardée dans « Partie précédente ».
- **Journal** : l'onglet « Journal » résume chaque tour, avec tes décisions (et tes ordres) d'un côté et celles des autres pays de l'autre (guerres, paix, conquêtes, alliances, accords commerciaux, sanctions, armée, économie) ; « Tous les événements » garde le fil complet.
- **Sauvegardes** : sauvegarde automatique, emplacements nommés, et export/import en fichier `.json`.
- **Conseiller** (onglet « Conseiller ») : il connaît toute la situation (armées, guerres, voisins, alliés, trésor) et te conseille ; boutons « Point de situation », « Menaces », « Alliances ».
- **Conseil des alliés** (onglet « Alliés ») : tu parles à tous tes alliés à la fois, les plus concernés répondent chacun avec leurs intérêts.
- **Vraies IA gratuites** (clé Syrius à coller une fois, depuis l'onglet « Conseiller » si l'IA n'est pas encore active) : les pays, ton conseiller et tes alliés répondent vraiment, tes ordres écrits sont compris et chaque tour est raconté par l'IA. Le jeu passe par l'API publique de Syrius, qui répond avec toutes ses IA (Groq, OpenRouter, Mistral, Gemini…) : leurs clés restent cachées chez Vercel. Il suffit de coller une fois une clé « site » de Syrius (limitée à `https://snow17044.github.io`), gardée dans le navigateur du joueur et jamais dans le code du site.
- **Le monde réagit** (avec l'IA) : à chaque tour, l'IA fait réagir les autres pays à tes décisions (aides, sanctions, alliances, ruptures, crises), toujours vérifiées par les règles du jeu. Les diplomates IA se souviennent de ce qui s'est passé entre vous, connaissent vos alliés et ennemis, et marchandent avec le caractère de leur pays.
- **Conteur intégré** : sans IA, ou si Syrius ne répond pas, chaque tour est quand même raconté, les pays répondent et le conseiller donne une analyse simple.
- **Strictement gratuit** : aucun compte obligatoire, aucun service payant (l'IA passe par les offres gratuites de Syrius). Seules la carte, les polices et les bibliothèques sont chargées depuis des sites gratuits (jsDelivr, Google Fonts).

## Fichiers

- `js/donnees.js` : chiffres de départ, blocs d'alliances, scénarios
- `js/jeu.js` : règles (économie, diplomatie, combat, tours)
- `js/carte.js` : carte du monde (d3 + world-atlas)
- `js/conteur.js` : chronique des tours et réponses des diplomates sans IA
- `js/patron.js` : mode « Diriger une organisation »
- `js/organisations.js` : entreprises, milices, partis, médias, universités, espions et ONG
- `js/ia.js` : IA via Syrius (diplomates, conseiller, alliés, ordres, chronique)
- `images/ecran-titre.png` : écran titre créé avec Canva
- `js/ui.js` : interface
