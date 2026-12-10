# FlockoGames

Plateforme multijeux réunissant FlockoJack (Blackjack et Texas Hold'em), Flocko Bourse, Infection Survival et Ragdoll Foot.

## Déploiement unique
- URL : https://flockogames.onrender.com
- Accueil : /
- FlockoJack : /jack/
- Flocko Bourse : /bourse/
- API bourse sur le même domaine : /bourse-api/*
- API bourse amont : flocko-bourse-api.onrender.com (PostgreSQL et flux Binance existants)

## Développement
~~~bash
npm install
npm start
~~~
Ouvrir http://localhost:3000.

## Fonctionnalités
- Blackjack multijoueur avec élimination, split et double.
- Poker Texas Hold'em, cartes masquées par défaut, touche R pour les révéler/masquer, probabilités de victoire estimées par simulation, joueurs disposés autour d'une table et présélections de relance.
- Liste filtrable des salons publics Blackjack/Poker.
- Simulation boursière multijoueur avec cotations et chandeliers Binance Spot en direct.
- L'API Flocko Bourse conserve sa base PostgreSQL existante ; ses appels passent par le proxy /bourse-api.

## Render
- Runtime : Node.js >=20
- Build : npm install
- Start : npm start
- Déploiement automatique sur main.

Le moteur de jeu conserve les salons en mémoire : ils sont réinitialisés lors d'un redémarrage. Les données boursières et les journaux de transactions restent dans PostgreSQL.


## Hôte local Flocko Foot

Sur Windows, lance `host-flocko-foot.bat` à la racine du dépôt. Ouvre sur le PC hôte l'une des adresses LAN affichées (pas `localhost`) puis partage le lien du salon aux joueurs du même réseau. En ligne de commande : `npm run host:foot:local`. Les détails et limites réseau sont dans [HOST-LOCAL-FLOCKO-FOOT.md](HOST-LOCAL-FLOCKO-FOOT.md).

Le mode local sort les parties du serveur Render, force les snapshots à 60 Hz et active TCP_NODELAY. Le jeu affiche le RTT réellement mesuré : aucune liaison réseau ne garantit un ping de 0 ms.


## Routes
- `/infection/` : Infection Survival / Spike.
- `/infection/foot/` : Ragdoll Foot, football 3D multijoueur avec ragdolls.
- `/tycoon/` : **Flocko Packs** (ex-Toilettes Tycoon), protégé par un code d'accès (`0000` par défaut, variable `TYCOON_ACCESS_CODE`, vérifié par `POST /api/tycoon/access`, `lib/tycoon-access.js`, et exigé pour rejoindre un salon en ligne). Inspiré des jeux Roblox à packs (Steal a Brainrot, Pet Simulator) : on ouvre des packs (Bois, Or, Cosmique + un pack gratuit toutes les 4 min), on tire 20 variantes de Flocko (le perso : rouge, bébé, grand, glace, lave, voiture, doré, arc-en-ciel, roi…) de 6 raretés, on les place sur ses 8 toilettes où ils mangent les cacas et rapportent de l'argent ; ouverture ×5/×10, doublons vendables ou fusionnables (3 identiques → 1 de la rareté au-dessus, vente auto en option), bonus de collection, améliorations, quêtes, 20 succès à récupérer, récompense quotidienne avec série de 7 jours, boosts de gains temporaires, renaissances. **Mini-jeux** sur la place centrale (stands 3D `arcade.js`) : roue de la chance (1 tour / 5 min), attrape-cacas (arène 3D de 30 s, cacas dorés et verts, 2 min de recharge) et memory Flocko (6 paires en 45 s) ; ils rapportent argent, packs et boosts selon les étoiles (logique dans `public/tycoon/data.js`, testée dans `test/packs.test.js`). 3D multijoueur jusqu'à 12 joueurs par salon (salons publics auto, privés par code ou lien `?salon=CODE`, Socket.IO `/tycoon` dans `lib/tycoon-lobby.js`, en mémoire), chaque joueur a sa base autour d'une statue géante du perso, avatar soldat du mode Infection, chien fou de compagnie, classement mondial (`/api/tycoon/*`, fichier `data/tycoon-board.json` ou `TYCOON_BOARD_FILE`, modération via `TYCOON_ADMIN_KEY`). `/toilettes/` redirige vers `/tycoon/`.

## Structure du dépôt
- `public/index.html` et `public/home.css` : accueil et ses styles.
- `public/assets/` : illustrations et fonds animés.
- `public/jack/` : interface et client FlockoJack, dont son thème.
- `public/bourse/` : interface Flocko Bourse.
- `public/infection/` : intégration FPS et Ragdoll Foot.
- `lib/` : logique des salons et moteurs de jeu.
- `tools/` : scripts de préparation et d’hébergement local.
- `test/` : tests du serveur et des moteurs.
