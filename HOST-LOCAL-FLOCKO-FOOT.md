# Héberger Flocko Foot sur son PC (réseau local)

Ce mode fait tourner l'arbitre et la simulation du match sur le PC de l'hôte plutôt que sur Render. Les joueurs du même réseau Wi-Fi ou Ethernet se connectent directement à cette machine. Le ping n'est pas littéralement nul : il dépend du réseau local, du Wi-Fi, du routeur et des appareils.

## Windows

1. Clone ou télécharge le dépôt `aaartttthuuur/flockojack`.
2. Double-clique sur `host-flocko-foot.bat`.
3. Au premier lancement, autorise Node.js sur le réseau privé dans le pare-feu Windows si Windows le demande.
4. Sur le PC hôte, ouvre l'une des adresses LAN affichées (par exemple `http://192.168.1.20:3000/infection/foot/`). N'utilise pas `localhost` pour créer le salon si tu veux partager le lien avec les autres.
5. Les autres joueurs ouvrent la même adresse LAN sur leur appareil, puis rejoignent le salon avec le lien copié dans le jeu.
6. L'hôte crée le salon, puis partage le lien d'invitation depuis l'interface du jeu.

## Ligne de commande

À la racine du dépôt :

```bash
npm install
npm run host:foot:local
```

## Optimisations incluses

- Le serveur de match tourne sur le PC de l'hôte ; les paquets ne transitent pas par Render.
- Les mises à jour serveur sont émises à 60 Hz en mode hôte local.
- TCP_NODELAY est activé pour ne pas retarder les petits paquets en attente d'agrégation.
- Les contrôles locaux restent prédits immédiatement par le navigateur ; les autres joueurs reçoivent des corrections serveur fréquentes.
- Le badge en haut à droite affiche le RTT mesuré et indique LAN quand l'adresse utilisée est locale.
- Les entrées maintenues sont renvoyées à 30 Hz ; le client continue de prédire ses propres mouvements à chaque image de simulation.

## Limites réseau

- Tous les participants doivent être sur le même réseau local pour utiliser l'adresse privée (généralement `192.168.x.x` ou `10.x.x.x`).
- Pour des amis hors du réseau local, il faut configurer une redirection du port TCP 3000 sur le routeur ou mettre en place un tunnel réseau. Ce n'est pas activé automatiquement.
- Une connexion Wi-Fi chargée ou un PC hôte lent peut encore provoquer de la latence. Le mode local réduit le trajet réseau, mais ne peut pas garantir 0 ms.
- Garde le serveur ouvert et ne partage le lien qu'avec les personnes auxquelles tu fais confiance.
