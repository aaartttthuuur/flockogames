# FlockoJack

Blackjack multijoueur en temps réel, jusqu'à 6 joueurs par salon.

## Règles

- 2 sabots mélangés (Fisher-Yates, aléa cryptographique) à chaque manche.
- Le croupier tire jusqu'à 17 et reste sur tous les 17.
- Blackjack naturel payé 3:2, égalité = mise rendue.
- Doublement possible sur les deux premières cartes.
- 30 secondes par tour, ensuite le joueur reste automatiquement.
- Mise de 1 à 500 jetons, 1000 jetons au départ, recave automatique si on est ruiné.
- Quelqu'un arrive en cours de manche : il regarde et joue à la suivante.

## Lancer en local

```bash
npm install
npm start
```

Ouvrir http://localhost:3000. Créer une table, puis partager le code ou le lien du salon.
Pour tester seul, ouvre deux onglets (chaque onglet est un joueur distinct).

Autres commandes : `npm run dev` (rechargement auto), `npm test` (25 tests).

## Raccourcis clavier

`H` tirer · `S` rester · `D` doubler

## Déploiement Render

- Runtime : Node (22 recommandé, voir `.nvmrc`)
- Build command : `npm ci --omit=dev` (ou `npm install`)
- Start command : `npm start`
- Health check : `/health`

Un fichier `render.yaml` (Blueprint) est fourni pour recréer le service en un clic.

Les salons et les soldes sont conservés en mémoire : ils sont perdus au redémarrage du serveur.
Sur le plan gratuit, Render met le service en veille après un moment d'inactivité, et le premier
chargement suivant est lent.

## Structure

```
server.js        HTTP, Socket.IO, validation, anti-spam, ménage des salons
lib/game.js      Logique pure : sabot, valeur des mains, résultats
lib/room.js      Salon : joueurs, tours, minuteur, reconnexion
public/          Client (HTML, CSS, JS sans dépendance)
test/            Tests (node:test + socket.io-client)
```
