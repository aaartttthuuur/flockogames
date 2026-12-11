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
- `/tycoon/` : **Flocko Factory**, tycoon 3D protégé par le code d’accès `0000` par défaut (variable `TYCOON_ACCESS_CODE`). Inspiré des tycoons Roblox, des jeux de collection et des systèmes d’échange : les pets Flocko pilotent des chaînes de fabrication, les colis s’accumulent dans l’entrepôt puis sont vendus au quai d’expédition. Les capsules permettent de collectionner 28 compagnons dérivés du même modèle 3D GLB (couleurs, couronnes, ailes, cornes, auras), avec 6 raretés. Le jeu comprend l’amélioration des lignes, les contrats, les boosts de surcadence, les caisses surprises, les récompenses quotidiennes, les renaissances et un système d’échange entre joueurs : demande, choix des pets disponibles, double confirmation et validation serveur. Multijoueur jusqu’à 12 joueurs par salon (salons publics, privés par code ou lien `?salon=CODE`, Socket.IO `/tycoon`), collection locale et classement mondial (`/api/tycoon/*`). **Jeux de la place** : trois stands en bordure de la place centrale (roue de la chance, attrape-colis dans une arène 3D, memory Flocko) qui rapportent de l’argent, des capsules offertes et de la surcadence ×2 ; 20 succès à récupérer ; fusion de doublons (3 pets identiques → 1 de la rareté au-dessus), ouverture ×5/×10, vente automatique des doublons, confettis et secousse d’écran sur les raretés élevées. `/toilettes/` redirige vers `/tycoon/`.

**Comptes et sauvegardes :** la fenêtre de connexion liste tous les comptes existants ; un compte sans mot de passe enregistre celui qui est saisi à sa première connexion, puis ce mot de passe (haché côté serveur) est exigé. On peut aussi créer un nouveau compte (pseudo + mot de passe). session HttpOnly, sauvegarde automatique de l’usine, des pets, du pseudo, des points et des records. La progression se retrouve sur un autre appareil après connexion au même compte. Le stockage de compte utilise le fichier `tycoon-accounts.json` : sur Northflank, monter un volume persistant sur `/data` et définir `TYCOON_DATA_DIR=/data` avant de permettre les inscriptions (voir `DEPLOY-NORTHFLANK.md`). Sans volume persistant, les fichiers de compte peuvent être perdus au redéploiement.

**Échanges :** le serveur vérifie les quantités non équipées, verrouille les offres pendant l’échange et ne transfère les pets qu’après confirmation des deux joueurs.

## Structure du dépôt
- `public/index.html` et `public/home.css` : accueil et ses styles.
- `public/assets/` : illustrations et fonds animés.
- `public/jack/` : interface et client FlockoJack, dont son thème.
- `public/bourse/` : interface Flocko Bourse.
- `public/infection/` : intégration FPS et Ragdoll Foot.
- `lib/` : logique des salons et moteurs de jeu.
- `tools/` : scripts de préparation et d’hébergement local.
- `test/` : tests du serveur et des moteurs.
