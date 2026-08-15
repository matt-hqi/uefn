# Smizox UEFN — site + store + espace propriétaire + onglet VIP Discord

Version **Render** (Node.js/Express) du site. C'est le même site que la
version Netlify, mais les 6 fonctions serverless ont été remplacées par un
petit serveur Express (`server.js` + `routes/api.js`) qui sert à la fois le
site statique et l'API sous `/api/*`, et le stockage Netlify Blobs a été
remplacé par des fichiers JSON + images sur disque (`lib/utils.js`).

---

## 1. Déployer sur Render

### Option A — avec `render.yaml` (le plus simple)

1. Mets ce dossier dans un dépôt Git (GitHub/GitLab).
2. Sur Render : **New → Blueprint**, connecte le dépôt. Render lit
   `render.yaml` et crée automatiquement le service web **et** le disque
   persistant.
3. Render te demande les variables marquées `sync: false`
   (`OWNER_PASSWORD`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`,
   `DISCORD_BOT_TOKEN`) — renseigne-les. `OWNER_SECRET` est généré tout
   seul.
4. Une fois déployé, ajoute `DISCORD_REDIRECT_URI` et `SITE_URL` avec
   l'URL réelle du service (`https://TON-SERVICE.onrender.com`).

### Option B — manuellement

1. **New → Web Service**, connecte le dépôt.
2. Build command : `npm install` — Start command : `npm start`.
3. Dans **Environment**, ajoute les variables listées dans `.env.example`.
4. Dans **Disks**, ajoute un disque (ex. 1 Go) monté sur `/var/data`, puis
   mets `DATA_DIR=/var/data`.

### ⚠️ Important — le disque persistant

Un service Render, seul, a un **système de fichiers éphémère** : tout ce
qui est écrit sur disque disparaît à chaque redéploiement/redémarrage. Le
site continuera de fonctionner sans disque (rien ne plante), mais `data`
(store, projets, avis, annonces, images uploadées) sera **réinitialisé** à
chaque déploiement.

Pour que ça persiste vraiment, attache un **Render Disk** payant et pointe
`DATA_DIR` vers son point de montage — c'est ce que fait déjà
`render.yaml` (`/var/data`, 1 Go). C'est le même arbitrage que celui déjà
fait sur CortexBot : Render sans disque = éphémère, avec disque = payant
mais durable.

---

## 2. Créer l'application Discord (pour l'onglet VIP)

1. Va sur https://discord.com/developers/applications → **New Application**.
2. Onglet **OAuth2 → General** :
   - Copie le **Client ID** → `DISCORD_CLIENT_ID`
   - Clique **Reset Secret**, copie le → `DISCORD_CLIENT_SECRET`
   - Dans **Redirects**, ajoute exactement :
     `https://TON-SERVICE.onrender.com/api/discord-callback`
3. Onglet **Bot** :
   - Crée un bot, copie son **Token** → `DISCORD_BOT_TOKEN`
   - Active **Server Members Intent** (nécessaire pour lire les rôles)
4. Invite le bot sur ton serveur (`1537533696595464282`) avec au minimum la
   permission "Voir les membres".

Une fois ces variables en place, le bouton "SE CONNECTER AVEC DISCORD"
dans l'onglet VIP fonctionne : le site vérifie, côté serveur, si le membre
a bien le rôle demandé avant d'afficher l'onglet et son contenu.

---

## 3. Tester en local

```bash
cp .env.example .env      # puis remplis OWNER_PASSWORD / OWNER_SECRET au minimum
npm install
npm start                 # http://localhost:3000
```

Sans disque configuré, `DATA_DIR` retombe sur `./data` à la racine du
projet — pratique en local, à éviter tel quel sur Render (voir plus haut).

---

## 4. Personnaliser sans toucher au code

Ouvre `js/config.js` et modifie :

```js
window.SITE_CONFIG = {
  discordInviteUrl: "https://discord.gg/...",   // bouton "DISCORD" du header
  contactEmail: "...",
  youtubeUrl: "...",
  discordUrl: "...",
  discordClientId: "...",                        // identique à Render
  discordRedirectUri: "...",                      // auto-généré, à laisser tel quel
};
```

Le **logo** est `assets/logo.png` — remplace juste le fichier par le tien
si besoin (même nom).

---

## 5. Utiliser l'espace propriétaire

1. Clique sur l'icône ⚙ en haut à droite du site.
2. Entre le mot de passe défini dans `OWNER_PASSWORD`.
3. Tu arrives sur un tableau de bord avec 6 onglets : Image d'accueil,
   Store, Projets, Annonces, VIP, Avis — identique à la version Netlify.

Chaque enregistrement est immédiat et visible par tous les visiteurs (en
supposant le disque persistant configuré, voir section 1).

---

## Différences techniques avec la version Netlify

| | Netlify | Render |
|---|---|---|
| API | 6 fonctions serverless (`netlify/functions/`) | 1 serveur Express (`server.js` + `routes/api.js`), mêmes routes sous `/api/*` |
| Stockage données | Netlify Blobs | fichier `data/site.json` (JSON) |
| Stockage images | Netlify Blobs (binaire) | fichiers sur disque dans `data/images/` |
| Callback Discord | `/.netlify/functions/discord-callback` | `/api/discord-callback` |
| Persistance | automatique | nécessite un **Render Disk** monté sur `DATA_DIR` |

Le frontend (`index.html`, `css/`, `js/app.js`) n'a **pas changé** — il
appelait déjà `/api/...` dans les deux cas, seul ce qui répond derrière a
changé.
