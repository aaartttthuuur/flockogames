# Intégration Infection Survival + Flocko Foot dans FlockoGames

Ce paquet contient l'intégration pour le dépôt `aaartttthuuur/flockojack`.

## Contenu

- `server.js` : serveur FlockoGames combinant les routes existantes Blackjack / Texas Hold'em / Bourse avec les nouveaux serveurs WebSocket.
- `infection-integration.js` : montage statique isolé sous `/infection/`, socket FPS `/infection/ws`, socket football `/infection/foot-ws`.
- `infection-source/part-XXX.b64` : source compressée du jeu, en blocs vérifiables.
- `tools/prepare-infection.cjs` : vérifie le SHA-256 puis extrait le runtime au démarrage.
- `package.json` : ajoute Three.js et ws pour le nouveau runtime.
- `home-cards.html` et `home-infection.css` : deux cartes d'accueil et leur style.
- `apply-flockogames-integration.cjs` : script d'application des fichiers et des cartes au dépôt existant.

## Installation dans un clone du dépôt

1. Décompresser ce paquet dans un dossier, puis placer le contenu du paquet à portée du clone.
2. Depuis la racine du clone `aaartttthuuur/flockojack`, lancer :

   ```bash
   node /chemin/vers/ce-paquet/apply-flockogames-integration.cjs
   npm install
   npm start
   ```

3. Vérifier en local les deux pages :
   - `http://localhost:3000/infection/`
   - `http://localhost:3000/infection/foot/`
4. Commit/push sur `main`. Le service Render `flockogames` a l'auto-déploiement activé.

## Routes une fois déployées

- `https://flockogames.onrender.com/infection/`
- `https://flockogames.onrender.com/infection/foot/`

La racine, `/jack/`, `/bourse/` et le proxy `/bourse-api/` restent conservés.

## Modèles 3D

`infection-assets/models/` contient les personnages (Mixamo) et les vraies armes 3D (pack CC0 « Guns & Explosives ») ; `tools/prepare-infection.cjs` les copie dans le runtime au démarrage.

## Limites du paquet

Le démarrage reconstruit `infection-runtime/` à partir des blocs de `infection-source/` ; il vérifie d'abord le SHA-256 `ce383a5770f7c3a0cb3d8a67b479c3ae63a651bd2d109df63e2bf917115c97be`.

La validation réalisée ici couvre l'intégrité de l'archive, l'extraction, la syntaxe des modules JavaScript et le chargement ESM des modules serveur. Elle ne remplace pas un test de partie complet dans un navigateur.
