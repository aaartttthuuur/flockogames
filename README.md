# FlockoJack

Blackjack multijoueur en temps réel, jusqu'à 6 joueurs par salon.

## Lancer en local
```bash
npm install
npm start
``
Ouvrir http://localhost:3000. Créer une table puis partager le code du salon.

## Déploiement Render
- Runtime : Node
- Build command : `npm install`
- Start command : `npm start`
- Health check : `/health`

Les jetons sont virtuels. Les salons et les soldes sont conservés en mémoire et sont réinitialisés au redémarrage du serveur.
