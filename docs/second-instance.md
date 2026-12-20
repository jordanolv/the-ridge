# Déployer une 2e instance (Dokploy)

Ce guide explique comment déployer une seconde instance isolée du bot sur un autre serveur Discord **avec la même image Docker** (sans fork ni rebuild), en ne changeant que les variables d'environnement dans Dokploy.

Chaque instance = **1 conteneur + 1 application Discord + 1 base MongoDB dédiée**.

## 1. Prérequis

1. **Application Discord** sur le [Discord Developer Portal](https://discord.com/developers/applications) :
   - Onglet **Bot** : activer les *Privileged Gateway Intents* (**Presence**, **Server Members**, **Message Content**) et copier le `DISCORD_TOKEN`.
   - Onglet **OAuth2** : copier `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET`, et ajouter le redirect `https://127.0.0.1` (requis pour l'Activity).
   - Onglet **Activities → Settings** : activer les Activities et configurer l'**URL Mapping** `/` vers le domaine dédié de cette instance (ex. `activity.monserveur.fr` ou `camp.monserveur.fr`).
   - Inviter le bot sur le serveur cible avec les permissions nécessaires (*Gérer les salons*, *Gérer les rôles*, *Gérer les messages*, *Envoyer des messages*, *Joindre des fichiers*, etc.).
2. **Base MongoDB dédiée** : une base (ou un cluster) séparée pour ne jamais mélanger les joueurs, configs ou logs entre instances.
3. **Application Dokploy** : pointer sur le même dépôt/image Docker, avec deux domaines si vous exposez le dashboard de secours et l'Activity (ou un seul domaine dédié à l'Activity).

## 2. Variables d'environnement (Dokploy)

### Essentielles (démarrage minimal)

| Variable | Description | Exemple |
|---|---|---|
| `DISCORD_TOKEN` | Jeton du bot Discord | `MTIz...` |
| `DISCORD_CLIENT_ID` | ID de l'application Discord | `123456789012345678` |
| `DISCORD_CLIENT_SECRET` | Secret OAuth2 (requis pour l'Activity) | `abc...` |
| `GUILD_ID` | ID du serveur Discord cible | `987654321098765432` |
| `MONGODB_URI` | URI MongoDB dédiée à cette instance | `mongodb://.../mon-serveur` |
| `AUTO_DEPLOY_COMMANDS` | Déploie automatiquement les commandes slash sur la guilde | `true` |
| `OWNER_ID` (ou `OWNER_DISCORD_ID`) | ID Discord du propriétaire (accès `⚙️ Admin` + DM de démarrage) | `111222333444555666` |
| `ADMIN_USER_IDS` | IDs Discord admins supplémentaires (séparés par des virgules, optionnel) | `111...,222...` |
| `WEB_PORT` | Port HTTP du serveur Express/Activity | `3001` |
| `ACTIVITY_HOST` | Hôte(s) qui servent l'Activity à la racine `/` (tout domaine commençant par `activity` fonctionne aussi automatiquement) | `camp.monserveur.fr` |
| `ADMIN_PASSWORD` | Mot de passe du dashboard web `/admin` de secours | `mot-de-passe-fort` |
| `WEB_JWT_SECRET` | Clé secrète JWT (32+ caractères aléatoires) | `cle-aleatoire-longue` |

### Branding d'instance (appliqué au runtime, sans rebuild)

Toutes ces variables sont optionnelles ; sans elles, l'instance garde les libellés par défaut de **The Ridge**.

| Variable | Défaut | Usage |
|---|---|---|
| `BOT_BRAND_NAME` | `The Ridge` | Nom affiché dans Discord, embeds, titre de l'Activity (`document.title`), `/admin`, panneau d'accueil |
| `BOT_DISPLAY_NAME` | `Ridgy` | Nom du bot dans les journaux de démarrage |
| `REFUGE_DEFAULT_NAME` | `Le Refuge` | Nom par défaut du panneau permanent, du salon créé par `setup:refuge` et de l'onglet admin |
| `CURRENCY_NAME` | `RidgeCoins` | Libellé complet de la monnaie (Activity, boutique, `/me`, `/help`) |
| `CURRENCY_SYMBOL` | `RC` | Symbole court de la monnaie (`150 RC`, budgets, paie, récompenses) |
| `CURRENCY_EMOJI_NAME` | `ridgecoin` | Nom de l'émote d'application Discord pour la monnaie (repli automatique sur `💰`) |

### Modules & options

| Variable | Défaut | Usage |
|---|---|---|
| `FEATURE_ROCKET_LEAGUE` | `true` | Mettre à `false` (ou `0`) si le serveur n'utilise pas Rocket League : aucun cron RL, pas de commande `/rl`, pas d'onglet RL dans l'Activity ni dans `⚙️ Admin`, boutons RL et highlights RL désactivés par défaut dans Le Refuge, zéro erreur même sans `PRIME_API_TOKEN`. |
| `PRIME_API_TOKEN` | *(vide)* | Jeton Bearer Prime API — inutile si `FEATURE_ROCKET_LEAGUE=false`. |
| `MAPBOX_TOKEN` | *(vide)* | Jeton public `pk.` Mapbox pour la cinématique 3D d'ouverture de packs (fond étoilé si absent). |
| `GROUP_ROLE_LOL`, `GROUP_ROLE_RL`, `GROUP_ROLE_VALORANT`, `GROUP_ROLE_CS2`, `GROUP_ROLE_TFT` | *(vides)* | IDs de rôles Discord pour les pings `/group` et `/group-notifs` (facultatif). |
| `ANTHROPIC_API_KEY` | *(vide)* | Uniquement si vous utilisez les histoires `/daily` ou le générateur de test de personnalité. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | *(vides)* | Uniquement si vous hébergez des images personnalisées via Cloudinary. |

> Les émotes custom (`lvlUp`, `iconcommon`, `iconrare`, `iconepic`, `iconleg`, `sentierTier`, `falaiseTier`, `sommetTier`) sont résolues automatiquement au démarrage depuis les émotes d'application ou du serveur ; si elles sont absentes, le bot utilise des emojis Unicode standards.

## 3. Initialiser le serveur Discord

Une fois le conteneur démarré et connecté à Discord :

1. **Préparer Le Refuge** (en dry-run d'abord, puis avec `--apply`) :
   ```bash
   npm run setup:refuge -- --guild <GUILD_ID>
   npm run setup:refuge -- --guild <GUILD_ID> --apply
   ```
   Le script crée la catégorie d'accueil, le salon permanent du Refuge (lecture seule avec Activités autorisées), le salon d'activité, pré-remplit la configuration MongoDB et publie le panneau sans rien supprimer.

2. **Finir la configuration dans l'onglet `⚙️ Admin` de l'Activity** :
   - Lancez l'Activity depuis un salon vocal ou depuis le panneau du Refuge.
   - Les membres ayant *Administrator*, *Gérer le serveur*, ou listés dans `OWNER_ID` / `ADMIN_USER_IDS` voient automatiquement l'onglet **⚙️ Admin** (qui reprend toute la configuration : salons, jeux, Peak Hunters, paie, soirées, challenges, logs).
   - Le dashboard web `/admin` reste disponible en secours sur `WEB_PORT`.
