# FlockoGames

Plateforme multijeux réunissant FlockoJack (Blackjack et Texas Hold'em), Flocko Bourse, Infection Survival et Ragdoll Flocko.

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


## Hôte local Ragdoll Flocko

Sur Windows, lance `host-flocko-foot.bat` à la racine du dépôt. Ouvre sur le PC hôte l'une des adresses LAN affichées (pas `localhost`) puis partage le lien du salon aux joueurs du même réseau. En ligne de commande : `npm run host:foot:local`. Les détails et limites réseau sont dans [HOST-LOCAL-FLOCKO-FOOT.md](HOST-LOCAL-FLOCKO-FOOT.md).

Le mode local sort les parties du serveur Render, force les snapshots à 60 Hz et active TCP_NODELAY. Le jeu affiche le RTT réellement mesuré : aucune liaison réseau ne garantit un ping de 0 ms.


## Routes
- `/infection/` : Infection Survival / Spike.
- `/ragdoll-flocko/` : Ragdoll Flocko, football 3D multijoueur avec ragdolls.
- `/toilettes/` : Toilettes Flocko, jeu solo délirant (caca, perso 3D à câliner, boutique d'améliorations).

## Structure du dépôt
- `public/index.html` et `public/home.css` : accueil et ses styles.
- `public/assets/` : illustrations et fonds animés.
- `public/jack/` : interface et client FlockoJack, dont son thème.
- `public/bourse/` : interface Flocko Bourse.
- `public/infection/` : intégration FPS et Ragdoll Flocko.
- `lib/` : logique des salons et moteurs de jeu.
- `tools/` : scripts de préparation et d’hébergement local.
- `test/` : tests du serveur et des moteurs.


## Ragdoll Flocko séparé d'Infection

Le jeu de football est préparé dans un runtime distinct de celui d'Infection Survival. Au démarrage, `prepare-infection.cjs` extrait l'archive source historique, déplace les fichiers du football vers `public/ragdoll-flocko-runtime/`, adapte ses imports et son WebSocket, puis supprime les fichiers football du runtime Infection.

- Route : `/ragdoll-flocko/`
- WebSocket : `/ragdoll-flocko-ws`
- Ancienne route : `/infection/foot/` redirigée vers le nouveau chemin.

Le modèle de gardien Meshy riggé est conservé séparément dans l'archive de travail locale. Il n'est pas encore chargé par le client du jeu : le gardien procédural existant reste utilisé en jeu.
