# Améliorations apportées à FlockoJack

## Bugs corrigés
1. **Déconnexion pendant un tour** : le joueur était retiré avant la recherche de son index (`findIndex` → -1), le tour ne passait plus et la partie se bloquait. Désormais le tour est repris proprement.
2. **Carte cachée du croupier** : le serveur envoyait la main complète à tous les clients (visible dans l'onglet Réseau). Elle n'est maintenant envoyée qu'à la fin de la manche.
3. **Mélange biaisé** : `sort(() => Math.random() - .5)` remplacé par Fisher-Yates avec `crypto.randomInt`.
4. **Surbrillance du mauvais joueur** côté client : la mise en évidence suivait « mon » siège au lieu du joueur dont c'est le tour.
5. **README** : bloc de code mal fermé.
6. **Sabot** : un seul sabot de 52 cartes sans re-mélange (risque de crash si il se vide) ; passage à 2 sabots avec re-mélange automatique.
7. **Mise** qui revenait à 50 à chaque manche : la dernière mise est conservée.
8. **Animation** qui rejouait pour toutes les cartes à chaque mise à jour : seules les nouvelles cartes s'animent.

## Règles de jeu
- Blackjack naturel payé 3:2 (avant, 21 en deux cartes = victoire simple).
- Blackjack du croupier détecté tout de suite, égalité (push) correcte avec blackjack.
- Doublement (« Doubler »).
- Le croupier ne tire pas si tous les joueurs sont brûlés ou ont un blackjack.
- Minuteur de 30 s par tour (reste automatique), avec barre de temps.
- Recave automatique à 1000 jetons pour un joueur ruiné.
- Arrivée en cours de manche : spectateur jusqu'à la manche suivante (avant : refusé).
- Pseudos en double automatiquement différenciés.

## Réseau et robustesse
- **Reprise de session** : jeton secret par joueur, on retrouve sa place après un rechargement ou une coupure (30 s de grâce).
- Bannière de reconnexion côté client.
- Joueur déconnecté : passé automatiquement, l'hôte est réattribué.
- Bouton « Quitter ».
- Salons inactifs ou vides supprimés automatiquement, limite de 200 salons.
- Anti-spam par socket (40 événements / 10 s), taille de message limitée.
- Validation et nettoyage des pseudos et des codes de salon.
- Arrêt propre sur SIGTERM (Render).

## Sécurité
- En-têtes : Content-Security-Policy stricte, nosniff, X-Frame-Options, Referrer-Policy.
- `x-powered-by` désactivé.
- Rendu client par `textContent` / DOM (plus de `innerHTML`), donc pas de XSS via les pseudos.
- Les jetons de session ne sont jamais diffusés aux autres joueurs.

## Interface
- Lien de partage `?room=CODE`, bouton « Copier le lien ».
- Pseudo mémorisé, raccourcis clavier (H / S / D), Entrée pour valider.
- Mises rapides (10 / 50 / 100 / 250 / Max).
- Résultats colorés avec gain/perte, indication de l'hôte et de « toi ».
- Accessibilité : labels, `aria-live` sur les messages, focus visible, `prefers-reduced-motion`.
- Dos de carte pour la carte cachée, favicon.

## Qualité et déploiement
- Code découpé : `lib/game.js` (logique pure), `lib/room.js` (état du salon), `server.js` (réseau).
- 25 tests automatisés (`npm test`), dont un parcours complet à deux joueurs via Socket.IO.
- GitHub Actions (tests à chaque push), `render.yaml`, `.nvmrc`, `.gitignore`, `package-lock.json`.
- `engines` Node >= 18, scripts `dev` et `test`.

## Idées pour la suite (non faites)
- Persistance (Postgres/Redis sur Render) pour garder soldes et salons après un redémarrage.
- Split (séparer une paire), assurance, plusieurs mains.
- Chat et réactions, sons, classement.
- Plusieurs salons publics avec liste.
- Auto-hébergement des polices (plus de dépendance à Google Fonts).
