# FlockoJack

Club de jeux multijoueur en temps réel : Blackjack et Texas Hold’em, jusqu'à 6 joueurs par salon.

## Jeux

### Blackjack
- 2 sabots mélangés, croupier qui tire jusqu'à 17.
- Blackjack naturel payé 3:2, égalité = mise rendue.
- Doublement et split d'une paire.
- 30 secondes par tour.
- 1 000 jetons au départ, mises de 1 à 500 jetons.
- Un joueur à zéro jeton est éliminé et reste spectateur. Aucune recave automatique.

### Poker — Texas Hold’em
- 2 à 6 joueurs, 1 000 jetons au départ.
- Blindes fixes : 10 / 20.
- Préflop, flop, turn, river et abattage.
- Se coucher, check, suivre, relancer et tapis.
- Les mises sont débitées du tapis et les pots sont distribués à l'abattage, avec gestion des side pots.
- Les cartes privées ne sont envoyées qu'à leur propriétaire pendant la main. Elles sont masquées dans l'interface et se révèlent individuellement au clic.
- Les cartes des joueurs encore en course deviennent disponibles à l'abattage.

## Salons publics et privés

- À la création, choisir Blackjack ou Poker.
- Les salons sont publics par défaut et apparaissent dans le lobby, avec un filtre par jeu.
- Décocher « Visible dans la liste publique » pour créer un salon privé.
- Les salons privés restent accessibles avec leur code.
- Un joueur qui rejoint une partie déjà commencée attend la main suivante.

## Lancer en local

~~~bash
npm install
npm start
~~~

Ouvrir http://localhost:3000. Pour tester à plusieurs, ouvre plusieurs onglets ou navigateurs.

- npm run dev : rechargement automatique.
- npm test : tests automatisés avec node:test.

## Déploiement Render

- Runtime : Node 18 ou supérieur.
- Build : npm install ou npm ci --omit=dev.
- Start : npm start.
- Health check : /health.
- Déploiement automatique à chaque push sur main.

Les salons et les tapis sont conservés en mémoire et sont perdus au redémarrage du serveur.

## Structure

~~~
server.js             HTTP, Socket.IO, lobby public et salons
lib/game.js           Règles et calcul du blackjack
lib/room.js           Salon blackjack de base
lib/room-extension.js Split, bankroll et état public du blackjack
lib/poker.js          Évaluation des mains de poker
lib/poker-room.js     Texas Hold'em multijoueur
public/               Client HTML, CSS et JavaScript
test/                 Tests automatisés
~~~
