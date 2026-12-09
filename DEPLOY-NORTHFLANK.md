# Déployer FlockoGames sur Northflank

Cette configuration déploie l'application complète (frontend servi par Express + Socket.IO) dans un seul service Node.js. Le domaine reste enregistré chez IONOS.

## 1. Créer le service

1. Créer un compte Northflank : https://app.northflank.com/
2. Choisir le plan **Developer Sandbox** (gratuit).
3. Créer un projet dans une région européenne.
4. Connecter GitHub et autoriser le dépôt `aaartttthuuur/flockogames`.
5. Créer un **Combined Service** depuis ce dépôt, branche `main`.
6. Choisir la construction par **Dockerfile**, à la racine du dépôt.
7. Configurer le port public **3000**, protocole **HTTP**. Les WebSockets Socket.IO passent par ce même endpoint.
8. Définir le health check HTTP sur `/health`.
9. Déployer.

Le Dockerfile utilise Node.js 20, installe les dépendances de production et démarre `npm start`. Le script `prestart` existant prépare les ressources du jeu Infection.

## 2. Sauvegardes de comptes Flocko (obligatoire pour la progression multi-appareils)

Flocko Factory stocke les comptes, les sessions et les sauvegardes dans un fichier JSON serveur. Pour que ces données survivent aux redéploiements :

1. Dans le service Northflank, ouvrir **Volumes** puis **Add volume**.
2. Créer un volume persistant en mode **Single Read/Write** (2 Go suffisent pour commencer).
3. Le monter dans le conteneur sur le chemin **/data**.
4. Ajouter la variable d'environnement **TYCOON_DATA_DIR=/data**.
5. Conserver le service à **une seule instance** avec ce volume Single Read/Write.

Ne pas utiliser le disque éphémère du conteneur pour les comptes : il est effacé lors d'un redémarrage ou remplacement du conteneur. Un volume Single Read/Write ne doit pas être partagé par plusieurs instances. Faire cette configuration avant d'ouvrir l'inscription des joueurs.

## 2. Variables d'environnement

Variables recommandées : `BOURSE_API_URL` et, pour les comptes Flocko, `TYCOON_DATA_DIR=/data` après montage du volume persistant.

La variable facultative `BOURSE_API_URL` permet de choisir l'URL de l'API Flocko Bourse. Sans cette variable, l'application conserve sa valeur par défaut actuelle :
`https://flocko-bourse-api.onrender.com`.

**Important :** ce déploiement déplace le site et le serveur de jeux FlockoGames. L'API Flocko Bourse et sa base de données restent sur leur hébergement actuel tant qu'elles n'ont pas été migrées séparément.

## 3. Vérifier le déploiement

Ouvrir l'URL publique générée par Northflank, puis vérifier :

- `/health` renvoie un JSON avec `ok: true`.
- La page d'accueil s'affiche.
- Les connexions Socket.IO fonctionnent en ouvrant une partie depuis deux navigateurs.
- Les jeux et leurs ressources se chargent correctement.

## 4. Connecter flocko-games.fr chez IONOS

Ne modifier les DNS qu'après avoir obtenu l'URL publique et les instructions de domaine personnalisé fournies par Northflank.

Dans IONOS, ouvrir les réglages DNS de `flocko-games.fr`, puis ajouter/modifier uniquement les enregistrements demandés par Northflank pour le domaine racine et, si nécessaire, `www`.

Ne pas supprimer les enregistrements MX, TXT ou autres enregistrements liés aux e-mails et services existants. Attendre la validation du domaine et du certificat HTTPS avant de considérer la migration terminée.

## 5. Limites du plan gratuit

Le plan Sandbox Northflank est destiné aux projets de développement et d'essai. Il impose des quotas de ressources et demande un moyen de paiement pour vérifier le compte. Vérifier les limites affichées dans le tableau de bord avant le déploiement. Ne pas sélectionner un plan pay-as-you-go.

Ne pas supprimer le service Render existant avant d'avoir testé le site, les WebSockets, les jeux et l'API Bourse sur la nouvelle URL.
