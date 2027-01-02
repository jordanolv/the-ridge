# CLAUDE.md — The Ridge Bot

Bot Discord communautaire du serveur The Ridge. TypeScript, Discord.js v14, MongoDB/TypeGoose, Docker/Dokploy.

## Stack

- **Runtime** : Node.js 22, TypeScript, `@swc-node/register` (pas de build en dev), nodemon pour le watch
- **Discord** : discord.js v14, Components V2 (ContainerBuilder, SectionBuilder, etc.)
- **Base de données** : MongoDB via Mongoose + TypeGoose
- **Cron** : package `cron` v4 (`CronJob`)
- **Déploiement** : Docker (`Dockerfile`) via Dokploy
- **Timezone** : Europe/Paris pour tous les crons

## Lancer le bot

```bash
npm run dev      # bot + Activity (Vite) + tunnel, swc, pas de build
npm run dev:bot  # le bot seul
npm run watch    # le bot seul + rechargement à chaud
npm run build    # tsc + tsc-alias + copie des assets — ce que vérifie la CI
```

Les variables d'env sont dans `.env` (ne jamais committer).

## Git et environnements

| Env | Branche | Environnement Dokploy |
|---|---|---|
| Production | `main` | projet The Ridge → `production` |
| Staging | `dev` | projet The Ridge → `staging` |

```
feat/xxx ──PR──► dev ──PR──► main
                  │            │
               staging        prod
```

`main` et `dev` sont protégées : PR obligatoire, CI (`npm run build`) verte, pas de
force-push (`enforce_admins` actif : la protection s'applique aussi aux admins).
Jamais de commit direct sur ces deux branches — brancher depuis `dev`. Un hook
`PreToolUse` (`.claude/hooks/block-direct-main-dev.sh`) refuse tout `git commit` /
`git push` fait depuis `main` ou `dev`, ou poussé explicitement vers elles.

Le merge sur `dev` déploie staging, le merge sur `main` déploie la prod. Promotion
`dev` → `main` en **merge commit**, pas en squash : un squash ferait diverger les
deux branches définitivement.

Dokploy redéploie sur webhook GitHub. Aucun workflow de déploiement dans le repo —
ne pas en réintroduire. Les variables d'env vivent dans l'onglet *Environment* de
chaque application Dokploy, et chaque environnement a son propre bot et son propre
serveur Discord.

## Architecture

```
src/
├── bot/           # Client Discord, handlers events/features
├── config/        # commands.json
├── features/      # Une feature = un dossier autonome — `ls src/features/`
│   └── discord/   # Events globaux (ready, messageCreate, interactionCreate)
├── shared/        # cron, logs, guild, db, hooks, time, components, weekly-recap
└── web/           # Dashboard admin (Express + public/admin.html)
```

Noms de dossiers qui ne se devinent pas :

- `peak-hunters` — le système de montagnes (s'appelait `mountain`)
- `party` — les sessions vocales (s'appelait `vocal-party`)

Chaque feature suit la même structure :

```
feature/
├── models/        # TypeGoose models (Mongoose)
├── repositories/  # Accès BDD (findById, create, update...)
├── services/      # Logique métier
├── slash/         # Commandes slash Discord
├── cron/          # Jobs planifiés
└── events/        # Event listeners Discord
```

## Patterns clés

### Modèles TypeGoose

```ts
import { prop, getModelForClass } from '@typegoose/typegoose';
import { DocumentType } from '@typegoose/typegoose';

class MyModel {
  @prop({ required: true })
  field!: string;

  @prop({ default: 0 })
  count!: number;
}

const MyModelDB = getModelForClass(MyModel, {
  schemaOptions: { collection: 'my_collection' },
});

export type IMyModel = DocumentType<MyModel>;
export default MyModelDB;
```

### Dashboard admin

Toute l'administration passe par le dashboard web (`/admin`, port `WEB_PORT`), protégé
par `ADMIN_PASSWORD` + JWT (`WEB_JWT_SECRET`). Il n'y a plus de panels de config dans
Discord : le forum `⚙️┃config-bot` et le système `ConfigPanel` ont été supprimés.

```
src/web/
├── server.ts              # Express, sert /admin et /map
├── auth.ts                # requireAdmin (JWT) partagé par les routes
├── routes/admin.route.ts  # config des features, actions, joueurs
├── routes/logs.route.ts   # journal + agrégats économie
└── public/admin.html      # UI complète (vanilla, un seul fichier)
```

Ajouter un réglage = une entrée dans `GET /api/admin/config`, une branche dans
`POST /api/admin/config/:feature`, et une carte dans `admin.html`.

### Logs

`LogService` écrit dans la collection `bot_logs` (TTL 90 jours), plus rien dans Discord.

```ts
await LogService.info('message', { feature: 'party', title: 'Soirée créée' });
await LogService.economy(userId, amount, 'Bingo — gain', 'arcade', 'mint');
```

- `kind` classe l'entrée (`app`, `economy`, `message.delete`, `member.join`…) et sert de filtre côté dashboard.
- Tout mouvement d'argent doit passer par `LogService.economy` — soit via
  `UserService.updateUserMoney(discordId, amount, reason, flow)`, soit par un appel explicite
  quand le `$inc` est fait à la main. Sans ça la page Économie ment.
- Le `flow` dit ce que le mouvement fait à la masse monétaire : `mint` (création, défaut),
  `burn` (destruction), `transfer` (circulation entre joueurs, masse inchangée). Une mise de
  `/bet` est un `transfer` des deux côtés — la compter en `mint`/`burn` gonflerait
  l'inflation affichée. Les duels d'arcade ne se jouent plus avec de l'argent : perdre
  exprès contre un complice suffisait à faire passer de l'argent d'un compte à l'autre.
- Les messages sont écrits en markup Discord (`<@id>`, `<#id>`) ; `renderMentions`
  (`src/web/logs-render.ts`) les résout côté serveur pour le dashboard.

### Cron managers

```ts
// cron/my-feature.cron.ts
export class MyFeatureCron {
  private job: CronJob;

  constructor(client: BotClient) {
    this.job = new CronJob('0 0 0 * * 1', this.run.bind(this), null, false, 'Europe/Paris');
  }

  public start() { this.job.start(); }
  public stop() { this.job.stop(); }
  private async run() { ... }
}

// cron/index.ts
export class MyFeatureCronManager {
  static start(client: BotClient) { new MyFeatureCron(client).start(); }
}
```

Enregistrement dans `src/shared/cron/cron-manager.ts`.

### VoicePlugin

Pour hooker dans les sessions vocales, implémenter `VoicePlugin` et enregistrer dans le VoicePluginManager. Les hooks disponibles : `onSessionStart`, `onSessionEnd`, `onTick`.

## Modèle User — champs importants

```ts
stats: {
  totalMsg: number           // total messages bruts
  messageHistory: [{ date, count }]  // 1 entrée par jour, tous les messages
  voiceTime: number          // total secondes de voc (cumulatif)
  voiceHistory: [{ date, time }]     // 1 entrée par jour, secondes de voc
  activityPoints: number     // points semaine en cours (voc + msgs), reset lundi
  dailyStreak: number
  arcade: { shifumi, puissance4, morpion, battle }
}
profil: { money, exp, lvl }
```

## Système activityPoints

Chaque lundi minuit (Paris), `ActivityRolesService.run()` :

1. Lit `activityPoints` sur chaque user
2. Trie et attribue les rôles selon les seuils %
3. Reset `activityPoints` à 0 via `updateMany`

**Accumulation des points :**

- **Voc** : 1 seconde = 1 point (ajouté dans `StatsService.applyVoiceSegmentsToUser`)
- **Messages** : cooldown 30min en RAM (`Map<userId, timestamp>`), 1 slot valide = 450 points (= 25% du voc à activité égale)

**Rôles (configurables via le dashboard) :**

- Top 3 → Podium
- Top `activeThresholdPercent`% (défaut 10%) → Campeur
- Top `regularThresholdPercent`% (défaut 60%) → Explorateur
- Reste → Void

Les seuils % sont calculés sur `users.length` (tous les users en BDD).

## Économie

**Toute modification touchant à l'argent (`profil.money`), aux récompenses ou aux prix
se lit d'abord dans [`docs/economy.md`](docs/economy.md).** Les règles d'ancrage, la formule du
salaire hebdomadaire et les invariants qui cassent en silence y sont fixés — ils ne
sont pas déductibles du code.

Tout mouvement d'argent passe par `LogService.economy` avec le bon `flow`
(`mint` | `transfer` | `burn`), sinon la page Économie ment.

Le catalogue de la boutique, ses prix et ce qui a déjà été écarté sont dans
[`docs/shop.md`](docs/shop.md) — à lire avant d'ajouter un article.

## Profil `/me`

`/me [onglet] [membre]` affiche une image par onglet, avec des boutons pour passer de l'un à
l'autre (seul l'auteur de la commande peut cliquer). L'option `onglet` ouvre directement
un onglet ; ses choix viennent de `tabs/index.ts`. Un onglet peut ajouter ses propres
boutons (`actions`), proposés seulement sur son propre profil — l'Inventaire s'en sert
pour ouvrir les packs dans un nouveau message. Rendu par
[Takumi](https://github.com/kane50613/takumi) : arbre flexbox + CSS rastérisé en natif,
~70 ms la carte. Tout vit dans `src/features/user/services/profile-card/` :

```
engine/      # renderer, thèmes, fond flouté, polices, emojis, images distantes, séries
components/  # panneau, chiffre clé, barres, graphiques, classement, vignette…
tabs/        # un fichier par onglet + index.ts (ordre des boutons) + samples.ts
```

**Ajouter un onglet** = un fichier `tabs/<nom>.tab.ts` (`defineTab` : cadres, `load`,
`build`), une ligne dans `tabs/index.ts`, des données d'exemple dans `samples.ts`. Les
boutons, le fond flouté et le test de rendu suivent tout seuls.

- `load` fait les requêtes et télécharge les images ; `build` reste pur (données → arbre).
- Les cadres sont fixes, leur contenu se place seul : jamais de coordonnées pour du texte.
  Pseudo et montants rétrécissent (`textFit`), jamais tronqués.
- Le flou sous les panneaux est cuit une fois par thème × onglet (`engine/backdrop.ts`),
  préparé au démarrage (`ready`) : un `backdrop-filter` direct doublerait le temps de rendu.
- Le design (`theme`) est celui de **qui demande** la carte (`viewerTheme`), pas du profil affiché. Un thème peut
  changer de moteur de rendu (`"look"` dans `<id>.json`) : le design `2026` rend l'ancienne DA par
  `looks/2026/` (une mise en page par onglet, même `load`). Nouvel onglet = sa mise en page 2026 aussi, sinon
  repli sur le thème par défaut (`classique`, affiché « 2027 »). Un achat n'équipe rien : on équipe depuis
  l'inventaire de l'Activity. Le 2026 se vend à vie (`profil.ownedCardThemes`, prix dans
  `PERMANENT_CARD_THEME_PRICES`), les autres designs se louent. Règles dans `docs/shop.md`.
- Aperçu sans bot : `npm run preview:images -- --only me [--theme <id>]` (voir § Images générées).

## Images générées (`src/shared/visual-identity/`)

`/me`, `/rl rank`, `/rl classement`, le podium RL et la boutique RL suivent la DA des bannières : papier
crème, encre bleu nuit `#16212F`, un seul bleu `#4DB2F0`, titres et chiffres en Anton (`assets/fonts/`, licence OFL),
texte courant en Roboto, libellés en mono capitales espacées précédés d'une barre oblique bleue (DejaVu Sans Mono,
licence dans `assets/fonts/`). Le module partagé fournit les briques : `palette.ts` (dont `inkOn` et `over`), `fonts.ts`,
`nodes.ts` (`slashLabel` « / LIBELLÉ », `mono`, `tag` étiquette inclinée, `stuck` bord net et ombre décalée, `display`),
`marks.ts` (soulignement au feutre `feltUnderline`, sommet détouré `summitSticker`, papier `paperTexture`, logo recolorable de
`assets/visual-identity/`).

- Maquettes de référence de la DA « nuit » : `/me` (cartes-profil/me.jpg) et le rang. Pseudo géant penché suivi du point
  bleu et souligné au feutre (`giantName`), pavés de chiffres à filet bleu à gauche (`statTile`), cadres fins teintés
  d'encre (`panel`), jauges inclinées, sommet détouré collé au bord inférieur. Les cartes RL reprennent le papier
  (`paperTexture`) et un en-tête façon bannière : libellé « / », titre géant suivi du point bleu, portrait carré pour
  `/rl rank`, sommet dont la base passe sous le premier panneau.
- Takumi ne borne pas le dégradé de fond d'un bloc sans coin arrondi (il déborde sur la carte) : `borderRadius: 1`
  sur les panneaux RL, couleurs pré-mélangées (`over`) plutôt que dégradé sur ceux de `/me`.
- Codes des bannières encore employés : étiquette bleue inclinée au-dessus des grands titres (`tag`, comme « DE LA
  SEMAINE »), grands titres et chiffres en condensée penchée (`display` + `SLANT`), valeur clé surlignée en bleu
  (`highlight`). Cercles et flèches au feutre viennent du sommet détouré, plus d'un tracé généré.
- Anton n'a ni emoji ni CJK : `display` retombe sur Roboto pour ces glyphes, les étiquettes retirent les emojis.
- Les thèmes de `/me` restent des images de fond : l'encre des panneaux vient de `panelColor` (`engine/tone.ts`),
  donc un design acheté foncé passe en texte crème. Le thème `classique` est le papier crème granuleux à fumées grises
  et bleues de la DA (`assets/cards/classique.jpg`), panneaux transparents (`panelOpacity` 0) : seules les zones
  ouvertes (`openPanel`) d'un design acheté prennent un fond pour rester lisibles. Le grain porte le PNG à ~0,9 Mo.
- Les visuels produits gardent leurs couleurs : badges de rank, raretés RL et Peak Hunters, art des objets.
- Les images RL demandées par un membre (`/rl rank`, `/rl classement`, boutons du Refuge) prennent la DA de son design
  équipé (`memberCardLook`, `src/shared/card-theme/`) ; sans demandeur (podium, boutique du cron), DA par défaut. Une
  vitrine de la boutique, message partagé, garde la DA de l'auteur du message (`interactionMetadata`, aucun pour le
  cron), jamais celle de qui pagine. Le cache de la boutique est rangé par DA.
- Hors périmètre : Peak Hunters (canvas : carte, bandeau de pack, révélation), cartes TCG, panneaux du Refuge.
- Aperçu sans bot ni base, données fictives réutilisables (`tabs/samples.ts`, `rocket-league/testing/`) :

```bash
npm run preview:images                              # tout, scénarios standard, long et vide → tmp/previews
npm run preview:images -- --only me,boutique --scenario long --theme sombre --repeat 5
```

## Activity Discord (`activity/`)

Le « camp de base » : une app web lancée depuis un salon vocal, qui tourne dans Discord.
Front Vite + React + Tailwind dans `activity/` (dépendances à part), API dans
`src/web/routes/activity.route.ts` + `src/features/activity/`. Le serveur web du bot sert
l'interface **à la racine des domaines `activity*`** et l'API sous `/api/activity/*` : un
seul conteneur, les URL mappings du portail pointent sur le domaine sans chemin, et les
autres domaines (`theridge.fr`, `staging.theridge.fr`) redirigent `/` vers le dashboard.

- Auth : `authorize` côté Activity → `POST /api/activity/token` (le secret client reste
  serveur) → `authenticate`. Les appels suivants envoient le jeton Discord en Bearer ;
  `ActivityAuthService.identify` le vérifie (cache 10 min).
- Tout passe par ce domaine, images comprises (`/api/activity/avatar/:id`,
  `/api/activity/brand/logo|avatar`) : la CSP d'une Activity bloque les autres domaines. Le logo est la montagne de
  l'identité (`mountainMark` en crème), l'avatar celui du bot. Partout ailleurs aussi, le logo est cette montagne (en
  blanc dans les images de la DA `2026`) ou l'avatar du bot (vignette de la boutique RL) : l'ancien « R » n'existe plus.
- Le contrat d'API est `src/features/activity/activity.types.ts`, importé tel quel par le front.
- Rien n'est figé au build : l'Activity lit son client id via `/api/activity/config`,
  la même image sert staging et prod.
- Ouverte hors Discord (pas de `frame_id` dans l'URL), elle passe en aperçu avec
  `activity/src/lib/sample.ts`.
- Vues : une page par section (`activity/src/pages/`), chacune charge son endpoint
  (`/api/activity/home|packs|collection|stats|parties`) via `useResource`, avec ses données
  d'aperçu dans `sample.ts`. **Ajouter une vue = des fichiers neufs, aucun fichier partagé à
  modifier** :
  - `src/features/activity/views/<id>.view.ts` : id, libellé, emoji, ordre, paramètres acceptés
    (`params`, ex. `['user']`). Lu par le bot (boutons du panneau, validation) et par le front ;
  - `activity/src/views/<id>.view.tsx` : icône + rendu de la page (`ViewContext` : session,
    accueil, `params`, `navigate`). Un test vérifie que chaque vue a sa page ;
  - `src/web/routes/activity/<section>.endpoints.ts` (`defineActivityEndpoints`, protégé par
    `requireActivityUser`) + son service dans `src/features/activity/services/`.
  Navigation (barre latérale, barre du bas avec « Plus » au-delà de 5 vues) et panneau suivent seuls.
- **Peak Hunters** : un seul onglet `peak-hunters` (`section=packs|expeditions|collection`, `user`
  pour l'album d'un membre). `packs`, `expeditions` et `collection` restent des `aliases` de la vue :
  les boutons déjà publiés, le Refuge et les annonces de packs les emploient toujours. Ne pas les
  remplacer par `peak-hunters?section=` dans ces messages : le Refuge dédoublonne les boutons
  Activity par vue en ignorant la query, « Ouvrir un booster » et « Ma collection » fusionneraient.
- **Menu** : Peak Hunters est le sous-onglet `tcg?section=peak-hunters&tab=<section>` de Ridge TCG, Classements
  le sous-onglet `stats?section=leaderboards&board=<id>` de Stats & classements. Les vues `peak-hunters` et
  `leaderboards` restent déclarées (boutons, alias, panneau) mais sont `menu: false` côté front, et
  `redirectTarget` (`activity/src/lib/view-redirects.ts`) y renvoie chaque lien. Idem pour l'ancien onglet
  `rocket-league?section=kickoff`, renvoyé vers `arena`.
- **Accueil** : en-tête Thieves (date, « Bonsoir, pseudo. » géant, sommet détouré), raccourcis rapides, puis Nouveautés
  et Arène (si une édition est annoncée ou en cours) empilés à côté de Quoi faire maintenant tant qu'il y a au plus deux
  actions, sinon en ligne au-dessus (requêtes `@container`, cartes d'une même ligne à hauteur égale, testé par
  `e2e/kickoff.mjs`). La pastille Daily de la barre du haut s'efface tant qu'un bouton du daily est à l'écran
  (`showInlineClaim` de `lib/daily.tsx`).
  Profil et Nouveautés n'ont plus d'onglet, ce sont des `aliases` de `home` (boutons déjà
  publiés). `profile` ouvre l'Accueil, `profile?user=<id>` la fiche publique du membre (`home?user=<id>`,
  `GET /api/activity/members/:id/profile` : ni solde, ni salaire, ni anniversaire ; mêmes règles de serveur
  que la collection d'un autre membre), `discover` la sous-page `home?section=discover` avec « Retour à l'accueil ».
- **Sous-onglets** : la page n'est remontée que quand la vue change, jamais pour un paramètre (`section`,
  `user`…). Une barre de sous-onglets reste donc fixe ; seul le conteneur du contenu porte une `key` et
  `animate-fade-in`, sauf sur Stats. Un panneau collant reste opaque, jamais de `backdrop-filter` : au survol, son flou
  laisse une bande claire sur les cartes en verre (`e2e/home-glass.mjs`, garde `lib/sticky-glass.test.ts`). Une page qui lit un paramètre doit suivre ses changements
  sans compter sur un remontage.
- **Lancement contextuel** : un bouton `activity:open:<vue>[?param=valeur]` (panneau, ou tout
  message qui en pose un via `launchButtonId`) enregistre la vue pour *ce membre dans ce salon*
  (`LaunchIntentStore`, en mémoire, 2 min) puis répond `LAUNCH_ACTIVITY` — en toute première
  réponse, rien n'est différé avant. Au démarrage, l'Activity lit `GET /api/activity/launch-context`,
  qui rend la vue une seule fois. Le salon vient de Discord (`/applications/:id/activity-instances/:id`,
  le membre doit être dans l'instance), sinon de ce qu'annonce le SDK ; dans les deux cas le membre doit
  voir le salon (`activity-context.ts`). Le direct refuse la même chose. Activity déjà ouverte par ce
  membre dans ce salon : le direct lui envoie `launch` et elle change de page. Sans intention (lanceur
  natif, délai dépassé, cible inconnue) : Accueil, sans erreur. Hors Discord : `?view=packs`.
- Panneau persistant : `/panneau-activite publier|retirer [salon]` (*Gérer le serveur*). Un panneau
  par salon (`activity_panels`), toujours édité en place ; au démarrage, les panneaux dont les vues
  ont changé sont réédités.
- Images relayées : sommets (`/api/activity/mountains/:id/image`, `?size=thumb` pour la
  grille, redimensionnée par Cloudinary) et affiches de soirées (`/api/activity/parties/:id/image`).
- **Direct** (`activity-live.service.ts`, WebSocket sur `/api/activity/live`) : une salle par
  Activity lancée (`instanceId` du SDK). Une ouverture de pack est tirée côté serveur puis envoyée
  **aux seuls écrans de son auteur** avec une heure de départ, d'après `pack-show.timeline.ts`,
  partagé avec le front : les autres membres de la salle ne voient ni bandeau ni aperçu. Les
  ouvertures d'un même joueur passent en file. Il peut passer en ×2 / ×4 (`speed` + `paceAnchor`
  sur le `PackShow`, repris pour ses packs suivants) ; le récap reste toujours à vitesse normale.
  Le fil du camp écoute `peak-hunters:pack:opened` sur le bus (packs ouverts depuis Discord) ; une
  ouverture de l'Activity (`origin: 'activity'`) n'y entre qu'une fois révélée à son auteur.
- **Ouverture de packs** (`pack-opening.service.ts`, collection `activity_pack_openings`) : chaque
  clic envoie une clé `requestId` ; la paire membre + clé est unique en base, donc un double clic ou
  un renvoi réseau retrouve la même ouverture au lieu de dépenser un second pack. Le débit du pack,
  les cartes débloquées, les fragments, les expéditions bonus et un reçu durable (`user_mountains.packOpenings`)
  sont écrits atomiquement en un seul document MongoDB via `src/shared/peak-hunters/` : un crash ou
  un échec transitoire de `settle` est réconcilié au rejeu, à la révélation ou par le cron sans
  nouveau tirage ni double débit.
- **Publication dans Discord** (`pack-publication.service.ts`) : à la fin de l'animation (récap,
  « Passer »), le front appelle `POST /api/activity/packs/openings/:id/revealed` ; sans signal,
  `PackPublicationCron` (toutes les 5 s) réconcilie d'abord les ouvertures en attente puis publie
  seul après l'échéance `publishDeadlineAt`, y compris au redémarrage. Statuts
  `pending → publishing → published | skipped | failed` : chaque tentative prend un bail en base,
  fige le salon avant d'envoyer avec `nonce` + `enforceNonce`, et une tentative dont l'issue est
  inconnue pagine l'historique Discord (jusqu'à 1 000 messages) avant de renvoyer — si la
  vérification est incertaine ou si l'ouverture a dépassé 24 h sans publication confirmée, aucun
  renvoi aveugle n'est fait et l'échec est journalisé en `warning`. Le bot a besoin de *Voir*,
  *Envoyer*, *Joindre des fichiers* et *Lire l'historique* dans le salon. Sans salon ou sans permission :
  l'ouverture réussit, l'échec est journalisé une fois. Boutons du message : « Ouvrir mes packs »
  (`packs`) et « Voir sa collection » (`collection?user=<id>`).
- **Salon des publications Peak Hunters** (packs et expéditions de l'Activity) :
  `src/shared/refuge/peak-hunters-channel.ts`, dans l'ordre salon collection du Refuge → salon des
  packs du dashboard Peak Hunters → salon activité du Refuge → son repli `#commandes`. Le salon du
  panneau du Refuge est toujours sauté, même configuré ou même si l'Activity y a été lancée.
- **Publication des expéditions** (`expedition-publication.*`) : après le tirage atomique de
  `POST /api/activity/expeditions/launch`, en arrière-plan et jamais pour une requête rejouée.
  Boutons `expeditions` et `collection?user=<id>` seulement si `contextualButtonsEnabled` et hors
  fil. Un échec (salon absent, droits, Discord) est journalisé et ne touche pas la réponse HTTP.
- **Collection d'un autre membre** : `GET /api/activity/collection?userId=<id>`, en lecture seule.
  Le membre visé et celui qui consulte doivent être sur le serveur (`GUILD_ID`), sinon la réponse
  est la collection du joueur avec `notice: 'member-unavailable'`. La source des cartes est un
  `CollectionProvider` (`services/collections/`), branché sur Peak Hunters via `src/shared/peak-hunters/`.
- **Mapbox** : la cinématique vole vers chaque sommet. Styles et tuiles passent par
  `/api/activity/mapbox/*` (CSP) ; `MAPBOX_TOKEN` (jeton public `pk.`) dans l'env, sans lui
  l'ouverture se joue sur un fond étoilé.
- **Onglet ⚙️ Admin** (migration du dashboard dans l'Activity) : vue `admin` marquée
  `audience: 'admins'`. `activityViews()` ne rend que les vues publiques (panneau, Refuge, lancements,
  raccourcis) ; `allActivityViews()` les rend toutes. Côté front, `viewsFor(home.isAdmin)` ; `isAdmin`
  vient de `GET /api/activity/home`, calculé par `isActivityAdmin` (membre de `GUILD_ID` **et**
  Administrator, Gérer le serveur, `OWNER_DISCORD_ID` ou `ADMIN_USER_IDS`). Un non-admin sur `?view=admin`
  retombe sur l'Accueil sans appel admin.
  - API sous `/api/activity/admin/*` seulement : `admin.endpoints.ts` monte un routeur derrière
    `requireActivityUser` + `requireActivityAdmin` (401 / 403, `Cache-Control: no-store`). **Ajouter une
    route admin** = un fichier `src/web/routes/activity/admin/<section>.admin.ts`
    (`defineActivityAdminEndpoints`, chemins relatifs) ; le test HTTP vérifie 401/403 sur chacune.
  - La logique est partagée avec `/admin` web (`src/web/admin/` : vue d'ensemble, santé, logs) : ne pas la
    dupliquer dans une route.
  - **Ajouter une sous-section** = un fichier `activity/src/components/admin/sections/<id>.section.tsx`
    (`defineAdminSection`), la coque `pages/Admin.tsx` suit seule. Aperçu : `?view=admin&as=admin`.
  - Habillage Thieves partagé (voir § DA Thieves de l'Activity), plus la feuille et les onglets propres à l'admin
    (`components/admin/admin-thieves.css`).

- **DA Thieves de l'Activity** (bleu nuit, maquettes `nuit/dashboard-admin` du directeur artistique) : fond `#101A27`
  uni et grain léger sur tout l'écran (`Backdrop`, `ScreenGrain`), barre latérale et barre du bas opaques (rail
  `#0A121C`, entrée active en marqueur bleu), Accueil et Admin. Tout passe par la portée `.thieves`
  (`src/styles/thieves.css`) : elle redéfinit les variables Tailwind (blanc → crème, violet/cyan/rose → bleu ciel,
  rayons à 0), rend `.glass` opaque et vise les attributs `data-ui` (`ui.tsx`, `Avatar`, `Logo`), `data-button`
  (`primary` | `ghost`) et `data-pill`. Jetons Tailwind `thieves-*` dans `index.css`, en-tête commun `ThievesHero`.
  Les autres pages gardent leurs cartes en verre, sans flou : sur le fond uni il n'apporte rien, et au survol d'un
  bouton Chromium ne redessine qu'une bande de la carte floutée (bande rose sous « Acheter », `e2e/home-glass.mjs`).
  `glass-blur` est réservé aux panneaux posés sur une scène (Ascension, théâtre des packs) ou une surcouche
  (`lib/glass-cards.test.ts`). Les visuels produits (thèmes achetés, paliers, raretés) gardent leurs couleurs.
- **Curseurs** : règle de base dans `index.css` (main sur boutons, onglets, options, cases et sélecteurs actifs,
  interdiction sur les désactivés, saisie intacte) ; une classe `cursor-*` posée à la main garde la main
  (`cursor-wait` d'un bouton occupé). Vérifié par `e2e/cursors.mjs`.
- **Inventaire** : le sac se range au glisser-déposer (souris ; appui long au doigt, un glissé rapide fait défiler ;
  Alt + flèches au clavier), un clic ouvre toujours la fiche. Disposition par membre dans `activity_inventory_layouts`
  (`POST /api/activity/inventory/layout`, clés `pack:` / `ticket:` / `theme:` validées par `inventory-bag.ts`) :
  elle ne range que des clés, les objets viennent toujours des stocks, donc rien ne se perd ni ne se duplique. Le design
  équipé quitte le sac ; déposé sur sa case un design s'équipe (l'ancien reprend la place), retiré vers une case libre
  il remet le thème standard. Règles pures dans `components/inventory/bag-moves.ts`, E2E `e2e/inventory-drag.mjs`.

```bash
npm run dev   # bot + serveur web (3001) + Vite (5173, proxy /api → 3001) + tunnel
```

Une application Discord n'a qu'un seul mapping `/` : chaque environnement a donc la sienne,
réglée une fois pour toutes.

| Env | URL Mapping `/` | Servi par |
|---|---|---|
| Dev | `activity-dev.theridge.fr` | tunnel Cloudflare nommé `the-ridge-dev` → Vite local |
| Staging | `activity-staging.theridge.fr` | appli Dokploy `staging` (domaine en plus de `staging.theridge.fr`) |
| Prod | `activity.theridge.fr` | appli Dokploy `production` (domaine en plus de `theridge.fr`) |

Le tunnel de dev ne tourne que pendant `npm run dev` (sinon Cloudflare répond 1033) ; il
faut `cloudflared` et ses identifiants (`cloudflared tunnel login`) sur la machine de dev.

Dans chaque application : *Activities → Settings* activé, *URL Mappings* comme ci-dessus,
*OAuth2 → Redirects* : `https://127.0.0.1`. `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET` de
cette application dans l'env correspondant.

## Le Refuge (`src/features/refuge/`)

Panneau permanent de boutons édité en place, réglé depuis l'onglet *Le Refuge* du dashboard
(`/api/refuge/*`, `src/web/routes/refuge.route.ts`) ou par `/refuge publier|retirer`.

- Config : un document `refuge_configs` par `guildId`. `settings` (validés par
  `refuge-config.rules.ts`, patch strict, champ inconnu refusé) et l'état du message publié
  (`panelMessageId`, salon, signature du rendu) s'écrivent séparément : un PUT ne peut pas
  écraser un panneau en cours de publication.
- Les salons cibles vides retombent sur les réglages existants (`src/shared/refuge/refuge-channel-fallbacks.ts`) :
  `config.channels.commandes`, salon des annonces RL, salon des packs Activity, `config.channels.challenges`.
- Boutons : Activity via `activityLaunchButtonId` (même customId que `launchButtonId`),
  actions Discord en `refuge:action:<clé>`. Sans handler, le clic répond « Action bientôt disponible ».
- **Disposition** (`refuge-panel.catalog.ts`, maquette `refuge-hybride-3e`) : ni titre ni description, accent bleu
  `SKY`. Chaque section a un emplacement : `lead` (🚀 Ouvrir en bleu, 🎁 Daily en vert), `row` (Profil · Solde ·
  Mes rôles, puis Inventaire · Boutique · Classement, sans titre) ou `universe` : une entrée du menu
  `refuge:universe` « Accéder à un univers… » (Rocket League, Ridge TCG, Arène, Ascension), qui répond en éphémère
  par une carte avec les boutons de l'univers (`refuge-universe.*`). L'ordre des `sections` ne joue qu'à
  l'intérieur d'un emplacement ; une section absente d'une liste enregistrée y est insérée à sa place par défaut,
  interrupteurs conservés. 5 lignes au plus, menu compris.
- **« Le Refuge déclenche en éphémère, les salons racontent en public. »** Une action (`actions/`,
  catalogue dans `actions/index.ts`) rend `{ reply, echo? }` ; le runner répond en éphémère puis confie
  l'écho à `RefugeEchoService`. Les données viennent de `RefugeActionSources`, branché sur les services
  existants (`/me`, `/daily`, `/leaderboard`, `/rl`) par `src/shared/refuge/refuge-action-sources.ts`.
- Écho public (`services/refuge-echo.service.ts`) : `publicEcho` (`off` | `always` | `milestone_only`),
  cooldown par serveur × membre × action pris *avant* l'envoi (un double clic = un seul message) et rendu
  si l'envoi échoue, jamais dans le salon du Refuge, salon absent ou sans droits = avertissement journalisé
  une fois par heure. Posté : la réponse éphémère gagne « Partagé dans #salon ». Les boutons sous un écho
  passent par l'option `components` du service.
- **Boutons contextualisés** (« faire pareil en 1 clic », `services/refuge-contextual-buttons.ts`) : un jeu de
  boutons par publication (`CONTEXTUAL_BUTTONS`), posé sous les échos du Refuge et, via
  `src/shared/refuge/refuge-contextual-buttons.ts`, sous `/rl rank`, `/rl classement`, le podium et la boutique RL.
  Rien si `contextualButtonsEnabled` est coupé ; jamais de doublon (une vue d'Activity déjà ouverte par un bouton
  métier compte), pas d'Activity dans un fil, rien au-delà de 5 lignes. Les boutons métier restent intacts.
  Le jeu `daily` choisit aussi les boutons de la carte du daily (`src/shared/refuge/refuge-daily-card.ts`, `/daily`
  compris) ; la Boutique n'y figure que si le panneau la propose (`activityButtons.shop`).
- Clic sur une action dans le salon où partirait son écho : l'écho public suffit, la réponse éphémère est retirée ;
  sans écho (cooldown, `off`), carte éphémère seule. Depuis un autre salon : flux habituel.
- **Solde** (`balance.action.ts`) : carte éphémère, bannière 3:1 de la maquette validée (`assets/refuge/solde.jpg`, montant
  effacé) où le vrai solde est dessiné à chaque clic, puis bouton 🛒 Boutique (absent dans un fil ou si le dashboard l'a retiré
  du panneau). Dessin en Canvas Skia (`services/balance-banner.*`), pas en Takumi : son encodeur JPEG coûtait trois fois plus
  au clic. Fond décodé au démarrage, image gardée par montant (jamais périmée), corps réduit pour tenir avant la montagne.
  Encre `#09152A` et bleu `#0981F3` relevés sur la maquette, plus sombres que la palette ; groupes de milliers dessinés
  séparément, l'espace d'Anton étant bien plus large que l'écart de la maquette.
  Rendu en échec : solde en texte, avertissement journalisé une fois. Aperçu : `npm run preview:images -- --only solde`.
- **Mes rôles** (`roles/`, action `roles`, jamais d'écho) : carte éphémère, un menu multisélection par catégorie
  (Notifications = `gamesPingRoles`, Gaming = rôles `chat_gaming_items` si la feature est active, Groupes de jeu =
  `GROUP_ROLE_*`), choix actuels précochés, 25 rôles par page. Liste déclarée par `src/shared/refuge/refuge-self-roles.source.ts`
  et recalculée à chaque interaction : serveur `GUILD_ID` seulement, jamais @everyone, un rôle géré, un rôle qui donne plus
  que @everyone, un rôle hors de portée du bot ni un rôle gagné ou acheté (rôles d'activité, ranks RL, couleurs de la
  boutique, validateurs de challenges). Chaque menu porte l'empreinte des rôles affichés : liste changée = rien n'est appliqué.
  Seuls les rôles du menu soumis bougent, un par un (`roles.add(id)` : PUT/DELETE, jamais un tableau qui réécrirait toute la
  liste), sur un membre relu et une interaction à la fois par membre. Prendre un rôle gaming ajoute au fil du jeu, comme la réaction 🔔.
- `daily` : quand `claimDailyWith` rend un `streakHighlight` `published` ou `duplicate`, la Vie du
  serveur a déjà annoncé le palier : le Refuge ne publie rien, même en `always`.
- **Scène du panneau** (au-dessus des boutons) : bannière `refuge` (voir § Bannières), **Topo du jour** (`src/shared/refuge/refuge-day-program*.ts` : jeu du midi, quiz,
  soirées des salons ouverts à `@everyone`, ni réponse ni gagnant), condensé sur une ligne : en cours d'abord, puis
  les prochains rendez-vous en heures de Paris (« 13 h », « 21 h 30 »), 4 au plus, le passé retiré.
  Pas de bloc vocal : Discord affiche déjà qui est en vocal, l'ancienne Veillée a été retirée. Chaque bloc illisible est
  retiré seul et journalisé. `refugePanelRefresh` réédite en place, une fois par minute au plus :
  `games-hub:activity:changed`, records Ascension, `RefugePanelCron` (5 min) ; rendu identique = aucun appel Discord.
- Publication sérialisée par serveur : jamais deux messages. Au démarrage, un panneau dont le
  rendu a changé est édité en place ; supprimé à la main, il est oublié, pas reposté.

### Mise en place d'un serveur : `npm run setup:refuge`

```bash
npm run setup:refuge                                   # plan seul (--dry-run par défaut)
npm run setup:refuge -- --guild <id> --apply           # applique sur Discord + MongoDB
npm run setup:refuge -- --help                         # --rename-activity, --force-config
```

Crée ou réutilise `#🧭・le-refuge` (lecture seule pour `@everyone`, Activités autorisées, droits
d'envoi du bot), le salon d'activité et la catégorie d'accueil, pré-remplit les salons de
`RefugeConfig` puis publie le panneau en place. Ne supprime jamais rien : seul un panneau déjà publié
dans un autre salon est déplacé, comme depuis le dashboard. Les salons déjà choisis sont conservés sauf
`--force-config` ; `--apply` exige `--guild` dès que le bot voit plusieurs serveurs. La logique est pure
dans `services/refuge-setup.planner.ts` (testée), `scripts/setup-discord-refuge.ts` ne fait que brancher
Discord et MongoDB.

## Salon unique des jeux (`src/features/games-hub/`)

Un seul salon (`#🕹️・jeux`) pour les jeux du midi et le Quiz du jour, sous un panneau permanent édité en
place. Réglé dans le dashboard (*Jeux du jour → Salon unique des jeux*, `/api/games-hub/*`) ou par
`/jeux-panneau publier|nettoyer`. Config : un document `games_hub_configs` par `guildId` (`channelId`,
`midnightCleanupEnabled`, état du panneau).

- **Routage** : `src/shared/games/game-channel.ts`. Salon réglé et joignable (texte ou annonces) → les
  quatre jeux du midi et le quiz y publient ; sinon chaque jeu garde son post du forum, comme avant. Le
  champ `activeThreadId` des états de jeux contient alors l'id du salon (pas de migration). Énigme en
  cours dans le salon : les messages des joueurs y sont retirés (anti-spoiler, comme le post forum).
  Bingo y pose la lenteur de 5 min et la retire en fin de partie.
- **Panneau** : programme de la semaine (planning réel, jour mis en avant), créneau du quiz, quatre boutons
  éphémères `games-hub:winners|quiz|faq|notifications`. Pas de bouton Activity. Une partie terminée ajoute
  son vainqueur « 🏆 <@gagnant> » à la ligne du jour même, puis, une fois le jour barré, tous ses gagnants après le
  texte barré (podium 🥇🥈🥉 de l'Énigme, chaque membre une fois à sa meilleure place), d'après `game_results` pour le
  jeu planifié, cachés tant que la partie tourne comme « Gagnants », jusqu'au lundi suivant ; le panneau est réédité 5 s après `signalHubActivityChanged()`
  et posté sans `allowedMentions` : personne n'est notifié.
- **Notifications** : une carte éphémère avec Oui / Non par jeu (`games-hub:notif:<jeu>:on|off`), éditée en place ;
  les rôles viennent de `gamesPingRoles` (`src/shared/games/games-notification-roles.ts`). Rôle absent : boutons
  désactivés ; refus Discord (*Gérer les rôles*, hiérarchie) : message clair et avertissement journalisé. Données via `src/shared/games/games-hub-sources.ts`.
- **Réponses éphémères** (`src/shared/discord/ephemeral-outcome.ts`) : une issue définitive (énigme trouvée ou
  dernier essai, coup aléatoire du bingo, réponse au quiz) remplace la question éphémère, puis s'efface après 10 s,
  30 s pour le quiz dont la confirmation garde 🚩 Signaler (toujours proposé ensuite par « Réponses du quiz »). Une
  tentative encore jouable reste à l'écran ; un bouton d'un message public reçoit une réponse éphémère neuve, seule
  effacée. Deux clics simultanés : celui qui a écrit en base (`claimAnswer`, `claimAttempt`) garde l'écran.
- **Anti-spoiler** : « Réponses du quiz » ne lit que le dernier quiz archivé à la révélation
  (`quiz_config.lastRevealed*`), jamais `activeQuestions`. « Gagnants » écarte tout résultat d'un jeu en cours.
- **Minuit** : `GamesMidnightCron` (`src/shared/cron/games-midnight.cron.ts`) enchaîne nettoyage du salon
  puis `planDay` de chaque jeu, l'un après l'autre : le nettoyage ne peut pas effacer un message du jour.
  Supprime tout sauf le panneau, les épinglés et les messages permanents des autres features (liste unique :
  `src/shared/games/games-hub-protected-messages.ts`, à compléter pour tout nouveau message permanent) :
  `bulkDelete` par 100 sous 14 jours, unitaire au-delà ; 404 ignoré, permission ou salon manquant = arrêt
  journalisé, jamais d'exception. Liste illisible : rien n'est supprimé, le panneau est seulement rafraîchi.
  Un message permanent s'envoie et s'enregistre sous `withPersistentMessagesLock` (récap du lundi, `/bet`) :
  le nettoyage ne peut pas le lister entre les deux.
  Puis le panneau est réédité (ou reposté en haut du salon vide). Interrupteur coupé : simple rafraîchissement.
- **Nom dynamique** (`dynamicNameEnabled`, `nameTemplate`, `idleName`) : le salon prend le jeu du midi en
  cours ou à venir (`🕹️・bingo-12-sur-100`, `🕹️・énigme-à-12h`), sinon son nom d'origine (ou `idleName`
  s'il est rempli). Pas le quiz : il tourne en même temps que les autres jeux. État lu par
  `src/shared/games/games-hub-activity.ts` chaque minute et sur `signalHubActivityChanged()` (début/fin de
  partie, à appeler depuis tout nouveau jeu du midi).
  - Discord limite à ~2 renommages / 10 min par salon. `ChannelRenameQueue` (`src/shared/discord/`) ne
    garde que le dernier nom et compte les renommages sur 10 min glissantes : la progression ne part que si
    les 2 places sont libres (au plus toutes les 10 min), un changement de jeu ou de phase dès qu'il en
    reste 1. 429 : attente du `retry_after` sans rien bloquer (REST dédié en `rejectOnRateLimit`). Autre
    erreur (403 sans *Gérer le salon*, 404) : un avertissement, puis un essai par heure ou au prochain
    changement de réglages.
  - Le nom d'origine est mémorisé avant le premier renommage (`originalChannelName`) et rendu quand on
    coupe l'option ou change de salon, `/jeux-panneau` compris : `GamesHubConfigService.onSettingsChanged`
    voit tous les appelants.
  - Noms normalisés comme Discord (minuscules, espaces et « / » → `-`, caractères de contrôle et bidi
    retirés) pour ne jamais renommer en boucle.
- Le bot a besoin de *Voir*, *Envoyer*, *Gérer les messages* et *Lire l'historique* dans le salon, plus
  *Gérer le salon* pour le nom dynamique.

## Signalements du Quiz (`src/features/quiz/`)

Chaque quiz publié a une session (`quiz_sessions`, `activeSessionId` puis `lastRevealedSessionId` dans
`quiz_config`) et chaque réponse une participation (`quiz_participations` : choix en texte, `previousStreak`).

- Bouton 🚩 `quiz:report:<session>:<index>` (`src/shared/games/quiz-report-ids.ts`) sous la réponse éphémère et
  dans « Réponses du quiz » ; modal → `quiz_question_reports`, un signalement par joueur, question et session.
- Corrections et désactivations : `quiz_question_overrides`, par id de question et en **texte** de réponse
  (les choix sont mélangés à chaque tirage). Lues au tirage (`drawableQuestion` : désactivée ou réponse absente
  des choix tirés = jamais tirée), à la réponse, au récap et dans « Réponses du quiz ».
- ⚙️ Admin → Jeux & Quiz (`/api/activity/admin/quiz-reports`) : corriger, désactiver, ignorer ; corriger ou
  désactiver aussi une question des derniers quiz sans signalement (`sessionId` dans le corps).
- Rattrapage (`QuizReportsService.catchUp`) : lot figé sur la participation (`planCatchUp`) avant le versement,
  tickets crédités par `creditGift` avec le reçu `quiz-catchup:<session>:<membre>`, série écrite avec le même reçu
  dans `users.quizCatchUpReceipts`. Un rejeu ne verse rien ; les joueurs de l'ancienne réponse ne perdent rien.
  Réponse et rattrapage écrivent la série via `src/shared/games/quiz-player-stats.ts`, gardée par la série et
  `lastCorrectAt` lus : aucun des deux n'écrase l'autre. La révélation archive d'abord les réponses sans participation
  (`reconcileActiveParticipations`) ; si l'archivage échoue, le récap est reporté plutôt que d'effacer les réponses.
- Série restaurée (`restoreQuizStreak`) : `previousStreak + 1`, recollée à la série du lendemain si elle a
  enchaîné, jamais au-dessous de la série actuelle, pas ressuscitée après une réponse plus récente.
- Quiz publié avant les sessions : adopté au démarrage (`adoptLegacyQuizSessions`). Les réponses du quiz en cours
  sont archivées et `previousStreak` recalculé (`lastCorrectAt` + gains journalisés dans `bot_logs`) ; un quiz
  déjà révélé n'a plus ses réponses, il reste signalable mais personne n'est rattrapé.

## Vie du serveur (`src/features/highlights/`)

Annonces automatiques de moments marquants, pilotées par `RefugeConfig.highlights` (onglet *Le Refuge*
du dashboard). `ServerHighlightsService` ne lève jamais : toute erreur (config, Mongo, Discord) est
journalisée et le flux appelant continue.

- **Montée de rank RL** : `RlRanksService` transmet chaque relevé (`observeRanks` → bus
  `rocket-league:ranks:observed`). Annonce seulement un tier strictement supérieur au record du membre
  sur la playlist (`highlight_rl_ranks`), jamais une division. Publie dans `rocketLeagueChannelId`.
- **Nouveau n°1** (classement par `profil.exp`, `src/shared/leaderboard/general-leader.ts`) : vérifié
  chaque minute par `HighlightsCron` (`highlight_leaders`), publié dans `activityChannelId`. Un changement
  pendant le cooldown attend sa fin et n'est annoncé que s'il tient encore.
- **Palier de série** : `claimDailyWith` (slash, Activity, Refuge) appelle `announceDailyStreak`
  (`src/shared/highlights/`) ; le résultat du daily porte `streakHighlight`. Dédupliqué par membre,
  palier et date de départ de la série (`highlight_daily_streaks`). Une série dont le dernier jour actif
  précède hier est rompue (`dailyStreak` n'est remis à zéro qu'au message ou vocal suivant) : pas d'annonce. Quand `streakHighlight` est
  présent, aucune autre entrée ne republie le palier.
- **Premier relevé = référence silencieuse** : sans état connu, le rang ou le leader est enregistré sans
  annonce. Interrupteur coupé ou salon absent : l'état avance quand même, rien ne ressort à la réactivation.
- Jamais de publication dans `panelChannelId`. Boutons `refuge:action:*` seulement si
  `contextualButtonsEnabled` et l'action Refuge active.

## Cadeau de Noël (`src/features/christmas-gift/`)

Message dédié dans le salon du Refuge, **distinct du panneau** : son id vit dans `christmas_gift_messages`,
la maintenance du panneau ne le voit jamais. Publié ou retiré depuis ⚙️ Admin → *Le Refuge*
(`/api/activity/admin/christmas-gift`). Table de récompenses et calibrage dans [`docs/economy.md`](docs/economy.md) §6.

- Fenêtre : 25 décembre 00:00 → 26 décembre 00:00, heure de Paris (`christmasWindow`), vérifiée côté
  serveur à chaque clic sur `christmas-gift:open`. Le message est réédité à 00:00:01 le 25 et le 26
  (`ChristmasGiftCron`) et au démarrage.
- Un cadeau par membre et par an : index unique `guildId + userId + year` sur `christmas_gift_claims`.
  Le lot est tiré avant l'insertion et figé dans le document.
- Chaque crédit écrit son reçu (`christmas-gift:<id du lot>`) dans la même mise à jour : `mintReceipts` sur
  `users` (`mintOnce`), `giftReceipts` sur `user_mountains` (`creditGift`). Un rejeu ne verse rien ; une livraison
  interrompue (crash, acquittement perdu) reprend au clic suivant. Le bail `takeDelivery` (60 s) évite seulement
  le travail en double, `grantedSteps` n'est qu'une progression.
- Annonce publique dans le salon d'activité du Refuge (jamais le salon du panneau), une seule fois
  (`announcedAt`) ; un échec d'envoi est journalisé sans toucher au cadeau.

## Ascension (`src/features/ascension/`)

Jeu d'escalade plein écran dans l'Activity (vue `ascension`, `fullscreen` dans `defineView` :
l'Activity masque sa navigation, « Quitter » ramène à l'accueil). Lancement direct par
`?view=ascension` (aussi lu dans Discord quand le serveur n'a pas de vue à ouvrir). Front dans
`activity/src/game/ascension/`, chargé à la demande (~30 Ko gzip) : menus en React, rendu en
Canvas 2D sans moteur ni asset, sons synthétisés en WebAudio.

- `game/` est le moteur, pur et déterministe, partagé tel quel par le front et le serveur :
  voie générée depuis une graine (`level.ts` : prises, vires et relais, cheminées, surplombs,
  traversées, écarts à franchir en jeté, paliers forêt → roche → glace → arête), grimpeur
  (`climber.ts`) au pas fixe de 1/120 s, rafales (`wind.ts`, fonction de la graine et du pas).
- **Une touche par prise** (`keys.ts`) : chaque prise et chaque vire porte une des quatre touches
  physiques `KeyW` `KeyA` `KeyS` `KeyD` (affichées Z Q S D en AZERTY, W A S D en QWERTY, flèches
  en doublon), tirée à part de la géométrie et différente de celle des voisines tant qu'il en reste
  une ; les prises d'après un écart prennent Espace (jeté, portée 136 px). Une
  frappe attrape la prise allumée pour cette touche (`reach.ts` : portée 80 px, une seule par touche,
  la plus haute ; depuis une vire on la longe d'abord ; opérations exactes seulement, ni racine ni
  trigo, pour que Node et le navigateur choisissent pareil). Mauvaise touche : glissade sur place,
  jamais de chute (0,3 s sans réponse, combo remis à zéro, pénalité au chrono de 1 s au pied à
  1,3 s au sommet, +0,5 s dans une rafale : `slipPenaltySteps` dans `pace.ts`). Une frappe dans les
  12 derniers pas d'un mouvement est jouée à l'arrivée, avant elle est ignorée.
- Combo (`pace.ts`) : une bonne touche dans la fenêtre (1 s au pied, 0,45 s au sommet) depuis
  l'arrivée le fait monter ; tous les 5, un palier retire 50 ms de plus au chrono à chaque prise
  (×4 au plus). Plus haut, fenêtre plus courte et glissade plus chère.
  Disposition clavier : `navigator.keyboard.getLayoutMap()` si l'iframe l'accorde, sinon la langue,
  corrigée à la première frappe (`event.key` de `KeyW`) ; forçable dans les options.
- Pas de jauge d'effort ni de chute : le type de prise, les surplombs et les cheminées sont
  visuels, les rafales ne font que renchérir la glissade, les relais ne servent qu'à ancrer la corde.
  Sans chute, une prise sans sortie bloquerait le joueur pour de bon : le générateur retire celles
  d'où le sommet n'est plus accessible (`route.ts`, `withoutDeadEnds`), et un test parcourt en largeur
  chaque voie avec le vrai moteur (`findStrandedStates`) — trouver une ascension ne prouve pas l'absence d'impasse.
- `game/autopilot.ts` cherche une suite d'entrées jusqu'au sommet en jouant le vrai moteur : les
  tests prouvent ainsi que chaque montagne se grimpe et que son journal est accepté ; l'aperçu
  de dev (Vite) s'en sert pour les captures (`?view=ascension&autoplay=12&course=meleze`). Il sort un
  journal valide : **jamais dans le bundle de prod**. `run/autoplay.ts` ne le charge que sous
  `import.meta.env.DEV`, et `vite.config.ts` fait échouer le build s'il y entre quand même.
  **Changer une constante du moteur ou un `shape` de `courses.ts` peut rendre une voie
  infranchissable** : `npm test` le dit, et les records existants ne sont plus comparables :
  monter `RANKING_VERSION` (`courses.ts`), les records sont rangés sous `rankingKey` (`<id>@v<version>`),
  les anciens restent en base hors classement. Les liens `?course=<id>` ne changent pas.
- Le client n'envoie jamais son temps : il enregistre la touche frappée à chaque pas de simulation
  (`game/input-log.ts`, compressée en plages ; une frappe dure un pas, jamais la même touche deux pas
  de suite) et le serveur **rejoue la course** avec le même moteur (`game/replay.ts`). Temps officiel
  = nombre de pas × 1/120 s, moins le bonus des combos, plus la pénalité des glissades, tous deux
  recalculés par le rejeu, donc pauses exclues.
  Refus (`services/run-verdict.ts`) : journal illisible (dont une touche tenue plusieurs pas) ou
  > 30 min de jeu, journal plus long que le temps écoulé côté serveur (+2 s, vérifié *avant* le
  rejeu pour borner le CPU, ~0,5 s au pire), sommet pas atteint pile au dernier pas.
- Routes (`/api/activity/ascension/*`, membres de `GUILD_ID`, `no-store`) : `menu` (montagnes,
  record et rang du joueur, personnage), `character` (choix gardé dans `ascension_profiles`),
  `start` (ticket à usage unique, en mémoire, 2 h), `finish`, `leaderboard?course=`. `finish` se renvoie
  sans risque (`run-settlements.ts`) : même verdict pendant 15 min, et ticket rendu si le jugement plante ;
  le front réessaie seul puis propose « Renvoyer ». Meilleur temps
  par membre et par montagne dans `ascension_records`, avec le personnage du record. Aucune
  récompense en argent.
- Personnages (`characters.ts`) purement cosmétiques : le classement reste équitable.
- `?view=ascension&course=<id>` lance directement cette montagne. Pendant une course, un bouton Activity
  cliqué dans Discord passe par `guardLeave` (`ViewContext`) : le jeu se met en pause et demande
  confirmation avant de quitter. Le plein écran garde `PackTheater` monté ; un pack ouvert ailleurs met la course en pause.
- Le contrat d'API est `src/features/ascension/ascension.types.ts`.
- Nouvelle montagne = une entrée dans `game/courses.ts` (id, graine, `shape`) : les records sont
  rangés par `rankingKey(course)` dans le champ `courseId`. E2E navigateur : `activity/e2e/ascension.mjs` (workflow
  `e2e-ascension.yml`, captures en artefact).

## Mes photos (`src/features/member-photos/`)

Section *Mes photos* de **Mon profil** (vue Activity `me`, `section=photos`, alias `photos` gardé pour les boutons publiés) :
chaque membre dépose 2 à 3 photos de lui (3 emplacements remplaçables) pour de futures cartes TCG
à son image, les voit, et peut tout supprimer. **Exploitation, stockage et sauvegarde dans
[`docs/member-photos.md`](docs/member-photos.md).**

- Privées : `GET /api/activity/photos/:slot/file` ne sert que ses propres photos (`no-store`, `nosniff`, CSP `sandbox`).
  Seul `OWNER_DISCORD_ID` (Jordan) voit le sous-onglet *Validation* de Mon profil (`section=review`) et les routes `/api/activity/photos/review/*` ; non
  configuré, personne. Aucun admin Discord n'y a accès.
- Fichiers sur disque dans `PHOTOS_DIR/<pseudo>__<ID Discord>/<uuid>.jpg` (0600), jamais dans Mongo ni sous une route
  publique ; la fiche `member_photos` ne garde que les références. Le pseudo (nom Discord normalisé) n'est qu'une
  étiquette : le dossier est retrouvé par l'ID et renommé au dépôt suivant un changement de pseudo. Dossier absent : dépôt fermé, jamais de repli.
- Le navigateur réencode d'abord la photo en JPEG orienté sans EXIF (`activity/src/lib/member-photos-normalize.ts`),
  repli sur le fichier brut s'il ne sait pas la lire. Le serveur juge toujours : réencodage en JPEG (EXIF/GPS retirés,
  2048 px) par **sharp** dans un **processus à part** (`photo-decoder.process.ts`), dimensions lues dans l'en-tête avant
  tout décodage. Jamais `loadImage` de `@napi-rs/canvas` sur un fichier de membre : il prend pour un SVG tout fichier dont
  le premier « <s » est « <svg » (« Invalid SVG image »). Fichier rejeté = 415 « illisible » ; décodeur lent, tué ou
  absent = 503. Chaque refus est journalisé avec la forme du fichier, sans donnée du membre (`photo-diagnostics.ts`).
- Remplacer une photo monte la révision et annule la validation ; une décision exige génération (tirée à la création de
  la fiche) et révision affichées. La route de validation ne sert que la version demandée (`?v=`), et Valider / Refuser
  attendent que toutes les photos de la révision affichée soient à l'écran (`reviewReadiness`). « Supprimer mes photos » efface fiche puis fichiers, jamais pendant un envoi (verrou par
  membre) ; `MemberPhotosCron` reprend toutes les heures les fichiers orphelins.
- Rien n'est publié ni généré : une future génération ne lira que des photos `approved`.
- `/annonce-photos` (`OWNER_DISCORD_ID` seulement, refus privé sinon) publie dans le salon courant l'appel aux portraits,
  sans mention, embed illustré par `assets/banners/annonce-photos.jpg` (joint si le bot a *Joindre des fichiers*, sinon
  sans image ; illustration 16:9, hors des onze bannières DA), avec le bouton **📸 Upload photo** (`activity:open:photos`)
  qui ouvre *Mon profil → Mes photos* pour qui clique. Aperçu dans ⚙️ Admin → *Aperçus Discord*.

## Annonces (`src/features/announcements/`)

`/annonce modele salon [bouton] [banniere] [sans_banniere]` (Administrator, revérifié à l'exécution) : modèles courts
préremplis (`services/announcement-templates.ts` : Expédition, Photos TCG, Ascension, Message libre), texte modifiable dans
une modale, aperçu éphémère (bouton désactivé) puis **Publier / Modifier le texte / Annuler**. Rien ne part sans « Publier ».

- **Les 3 annonces** (`modele: les-3`, `services/announcement-batch.ts`) : sans modale, un aperçu éphémère groupé des trois
  modèles (textes, bannières et boutons des modèles ; `bouton` et `banniere` ignorés, `sans_banniere` respecté) puis
  **Publier les 3 / Annuler**. Envoi dans l'ordre, un nonce par annonce (`annonce-<lot>-<rang>`) ; chaque annonce
  partie est notée dans le lot : après un échec, le lot est rendu et « Publier les N restantes » n'envoie que les manquantes.

- Brouillon en mémoire (`AnnouncementDraftStore`, 30 min, perdu au redémarrage), réservé à son auteur. « Publier » retire
  le brouillon avant l'envoi (double clic = un message) et envoie avec `nonce` + `enforceNonce` ; un échec le rend tel quel.
- Toujours `allowedMentions: { parse: [] }` : une mention écrite s'affiche sans notifier, l'aperçu le signale.
- Boutons : catalogue `src/shared/announcements/announcement-buttons.ts` (vues de l'Activity via `activityLaunchButtonId`,
  actions du Refuge via `refugeActionButtonId`), testé contre les vues et actions existantes. Expédition =
  `refuge:action:expedition`, jamais `activity:open:expeditions` (ancienne page Peak Hunters). Pas de fil comme cible :
  les boutons de l'Activity ne s'y ouvrent pas.
- Bannières par défaut dans `assets/announcements/` (hors des onze bannières DA), remplaçables par une image jointe à la
  commande : téléchargée depuis le CDN Discord seulement, 8 Mo au plus, format jugé sur les octets (PNG, JPEG, WebP, GIF).
  Sans *Joindre des fichiers* dans le salon, l'annonce part sans bannière et la confirmation le dit.
- `/annonce-photos` reste inchangée.

## Mon profil (vue Activity `me`)

Ouvert en cliquant sur son pseudo / avatar (barre latérale, barre du haut sur mobile), hors du menu (`menu: false`) et du
panneau. Sous-onglets `section=bio|photos|accounts|review` : bio `/me` éditée par `POST /api/activity/me/bio` (même règle que
la modale `/profil`, `normalizeBio`) avec l'aperçu de la carte du design équipé, *Mes photos*, *Comptes & perso* (compte Epic
lié via `src/shared/rocket-league/rl-member-link.ts`, design et rôle coloré lus dans l'inventaire, lien vers l'Inventaire),
*Validation* pour le propriétaire seulement. Données : `GET /api/activity/me` (`my-profile.types.ts`) + routes existantes.

## TCG (`src/features/tcg/`)

Successeur de Peak Hunters (issue #173). **Règles, barème de la bascule et invariants dans
[`docs/tcg.md`](docs/tcg.md).** Atelier dans ⚙️ Admin → TCG (`/api/activity/admin/tcg/*`) : séries,
cartes, illustrations et overlays stockés dans `tcg_assets` (MongoDB), servis par
`GET /api/tcg/assets/:id`. La bascule passe par `src/shared/peak-hunters/` (`memberStocks`,
`convertStocksOnce`) et `mintOnce` ; elle marque d'abord `transitionStartedAt`, qui coupe Peak Hunters.
**Toute nouvelle source de packs, expéditions ou fragments Peak Hunters doit vérifier
`tcgGateway.peakHuntersRetired()` (`src/shared/tcg/`)** et convertir sa part en monnaie, sinon elle crédite
un stock que plus personne ne peut dépenser.
Tant que `tcg_config.enabled` est faux (défaut, prod), l'onglet 🃏 Ridge TCG n'affiche que l'encart « Ridge TCG · Bientôt
disponible » (raccourci vers *Mon profil → Mes photos*) et le sous-onglet Expédition, sans appeler aucune route joueur TCG ;
aperçu hors Discord : `?view=tcg&tcg=soon`. Composant `<TcgCard />` dans `activity/src/components/tcg/` (classique encadré ou full art).
Boosters à emplacements configurables (`tcg_boosters`), achat et ouverture idempotents par `requestId`
(`/api/activity/tcg/*`, onglet 🃏 Ridge TCG ouvert à tous, Peak Hunters en sous-onglet), reprises et annonces dans #📡・activité par
`TcgBoostersCron` toutes les 5 s. Gains (booster du lundi, fragments vocaux, jeux, recyclage des doubles)
réglés dans l'atelier, via `src/shared/tcg/` pour les autres features. Échanges asynchrones (`tcg_trades`) :
cartes offertes réservées, règlement par reçus `tcg-trade:<id>:*` dans l'inventaire, jamais de transaction
multi-documents ; tout ce qui retire des cartes d'un inventaire doit respecter `tcgReservedCards`.
Générateur d'illustrations (⚙️ Admin → TCG, `page=illustrations`, `/api/activity/admin/tcg/illustrations/*`) : Gemini
Batch API côté serveur (`GEMINI_API_KEY`, `TCG_ILLUSTRATION_PROVIDER=simulated` en dev), photos de membres avec
consentement dans des collections privées (`tcg_illustration_*`, jamais `tcg_assets`), coût confirmé avant chaque
lot, association à une carte sans changer le statut de la série. Règles dans `docs/tcg.md` § Générateur d'illustrations.

## Expédition (`src/features/expedition/`)

Remplace Peak Hunters côté membres, seul nom affiché. **Règles, valeurs proposées et invariants dans
[`docs/expedition.md`](docs/expedition.md).** Refuge → 🏔️ Expédition → catégorie (deux clics), une seule
expédition active par membre (index unique sur `activeKey` dans `expedition_runs`), tirage figé au départ, retour
automatique par `ExpeditionCron` (collection via `peakHuntersGateway.unlockMountain`, fragments et boosters TCG via
`tcgGateway.creditExpeditionReward`, reçu `expedition:<runId>`), annonce dans le salon d'activité avec la seule
mention du joueur. Réglages dans ⚙️ Admin → Expédition (`/api/activity/admin/expedition`). Tarifs débités au départ
seulement si `EXPEDITION_TEST_DEBIT=true` (bot de test, jamais en prod) : emplacement pris avant le débit, reçus
`expedition:<runId>:depart|annule` exclusifs, reprise par `reconcilePayments`.

## Peak Hunters (montagnes)

Retiré : `tcgGateway.peakHuntersRetired()` rend toujours `true`, slash commands supprimées, boutons des anciens
messages renvoyés vers Expédition (`services/retired-reply.ts`). Les stocks restent intacts jusqu'à la bascule TCG.

Dossier `src/features/peak-hunters/` — la feature s'appelait `mountain`, les customId
ont gardé le préfixe `mountain:` (ex: `mountain:home`). Ne pas les renommer sans migration.

### Format des données (`src/features/peak-hunters/data/mountains.json`)

```ts
{
  mountainLabel: string      // nom affiché (première lettre maj)
  elevation: string          // altitude brute en mètres (ex: "8848.86")
  countries: string[]        // ex: ["Népal", "République populaire de Chine"]
  flags: string[]            // ex: ["🇳🇵", "🇨🇳"] — même index que countries
  image: string              // URL Cloudinary (c_fill,w_800,h_450)
  article: string            // URL Wikipedia — sert aussi à dériver l'id
  rarity: MountainRarity     // "common" | "rare" | "epic" | "legendary"
}
```

L'`id` est dérivé du slug Wikipedia dans `loadMountains()` (ex: `Everest`). Ne pas ajouter de champ `id` dans le JSON.

### Seuils de rareté (par altitude)

- `legendary` : ≥ 7000 m
- `epic` : 4250–6999 m
- `rare` : 3000–4249 m
- `common` : < 3000 m

### Helpers MountainService

- `MountainService.getAltitude(m)` → `"8 849 m"`
- `MountainService.getCountryDisplay(m)` → `"🇳🇵 Népal  ·  🇨🇳 République populaire de Chine"`
- Ne jamais accéder à `m.name`, `m.flag`, `m.country`, `m.altitude` — ils n'existent pas.

### Commande `/peak-hunters`

Point d'entrée unique → `executeHome` affiche les stats + 3 boutons (Collection, Packs, Classement).
Chaque bouton embarque le `lastMsgId` dans son customId (`mountain:home:ACTION:LAST_MSG_ID`) pour supprimer le message précédent à chaque navigation.

### Spawn

- Planifié via `MountainSpawnCron` (seul scheduler, `resumeOrPlanToday()` au démarrage)
- Ne pas appeler `MountainSpawnService.rehydrate()` depuis `ready.ts` → double spawn
- Le schedule du jour est persisté en BDD

### Images

- Hébergées sur Cloudinary dans `the-ridge/mountains/{slug}`
- Script d'upload : `scripts/upload-mountains.mjs`

## Challenges (`src/features/challenges/`)

Défis communautaires publiés dans `#challenges`, un fil par défi ; V1 = relais quotidien.
**Règles, récompense et invariants dans [`docs/challenges.md`](docs/challenges.md)** — à lire
avant d'y toucher.

- Tout se crée et se suit dans l'onglet *Challenges* du dashboard
  (`src/web/routes/challenges.route.ts`) ; la revue des preuves se fait dans le fil
  (boutons `challenge:proof:validate|refuse:<id>`, *Gérer le serveur* ou rôle validateur du défi, vérifiés au clic).
- Les services reçoivent leurs dépendances (`ChallengeDeps` : dépôts, passerelle Discord,
  portefeuille, horloge) ; `challenge.runtime.ts` branche les vraies, `testing/` les doubles
  en mémoire des tests de bout en bout.
- Paliers de récompense collectifs (`milestones`, figés à la publication) : attribués dans
  l'écriture qui valide le palier, versés au récap suivant. Tout versement passe par
  `challenge-payouts.ts` (primes de palier comme paliers de récompense).
- Après publication, seuls unité, première cible et incrément sont figés ; le reste se modifie
  (`services/challenge-edit.ts`, aperçu `POST /api/admin/challenges/:id/changes`). Une remise à zéro
  raccourcie n'est jamais rétroactive (`state.missedDaysFrom`), un palier de récompense atteint ne bouge plus.
- `ChallengeCron` passe chaque minute : reprises, remise à zéro, primes, récap, synchro Discord.
- Fil réservé aux preuves (option par défi, activée par défaut, modifiable après publication) :
  `events/challenge-messages.ts` passe chaque message de fil à `ChallengeThreadGuardService`
  avant le dépôt de preuve. Le bot a besoin de *Gérer les messages* sur `#challenges` ; sans
  elle, rien n'est supprimé et le dashboard le signale.

## Rocket League (`src/features/rocket-league/`)

Annonce des tournois en jeu (Europe, PC), un seul message à T-30 retiré au début du tournoi, et boutique du jour, via l'API tierce Prime.
**Quotas, repli, jeton et routes Prime dans [`docs/rocket-league.md`](docs/rocket-league.md).**

- `PRIME_API_TOKEN` absent → feature désactivée (aucun cron), jamais d'erreur au démarrage.
- `GetSchedule` seulement à 9 h 30, 15 h 30 et 21 h 30 (Paris), une tentative par créneau : la clé du
  créneau est réservée en BDD avant l'appel, jamais de rattrapage hors de sa demi-heure.
- Les services reçoivent leurs dépendances (`rl.services.ts`) ; `testing/rl-fakes.ts` fournit
  les doubles en mémoire.
- La boutique est une image Takumi dans l'identité visuelle des images générées, avec un bouton par vitrine
  (`rl:shop:<instantané>:<section>`, relu en BDD : ils survivent aux redémarrages) et un repli
  en embeds si le rendu échoue.
- Annonces et boutique vont dans un salon texte ou dans un **post de forum** (on stocke l'id du
  fil). `RlChannelDirectory` (`rl-channels.ts`) vérifie les permissions, désarchive le post avant
  chaque envoi et chaque clic de bouton, refuse un id de forum ; le dashboard liste et crée les posts.

## Arène (tournois simulés)

Dossier `src/features/arena/` : socle commun (éditions, formats à phases, salon Discord par édition,
récompenses, palmarès) et une discipline par jeu dans `modules/<id>/`, nommée d'après le jeu
(`rocket-league`, l'ex-Kickoff 1v1 ; alias `kickoff` en base, collections `kickoff_*` inchangées).
**Lire [`docs/arena.md`](docs/arena.md) avant d'y toucher, et [`docs/kickoff.md`](docs/kickoff.md) pour
Rocket League** : moteurs et formats déterministes gardés par des tests, anti-spoiler fait par l'API,
récompenses par `ArenaPrizeGranter`, une édition récompensée par semaine toutes disciplines confondues.
Activity : page `arena` (entrée du menu dès qu'une édition est annoncée ou en cours, pleine largeur, une
discipline par `discipline=`) ; les anciens boutons `rocket-league?section=kickoff&…` y sont redirigés côté
front. Anti-spoiler actif par défaut ; le réactiver remasque toute l'édition, matchs vus compris (`docs/kickoff.md`) ;
admin : section *Arène* (discipline + constructeur de formats). Une catégorie Discord par édition
(`arena-channel.service.ts`, `📢・infos` en lecture seule + `💬・discussion`) : programme avant chaque journée,
un message de replays par journée (une affiche, « Replay » et « Résultat » par match, ce dernier éphémère, jamais d'édition
publique au clic ; ni code de match ni BO), scores édités en place 24 h après, palmarès une fois tout public, repli sur le salon des annonces.
Les éditions déjà sur un salon unique le gardent. Une édition terminée ou annulée se supprime depuis l'admin :
suppression logique en base, salons dédiés et catégorie vide effacés, repris par le cron en cas d'échec. Détails dans
`docs/arena.md` § Discord.

## Bannières (`assets/banners/`, `src/shared/discord/banners.ts`)

Onze JPEG 1200×360 validés par la direction artistique, copiés tels quels : ne pas les retoucher ni en ajouter
sans elle. `daily` (`scripts/render-daily-banner.ts`) et `leaderboard` (`scripts/render-leaderboard-banner.ts`) sont rendus dans le même gabarit (papier, étiquette bleue,
titre Anton, sommet) : relancer le script plutôt que retoucher le JPEG. Chacun n'apparaît qu'à un endroit, en tête du message :

| Bannière | Où |
|---|---|
| `refuge` | panneau du Refuge |
| `patchnotes` | premier message de `/patchnote` |
| `jeux` | panneau du salon des jeux |
| `champions` | premier bloc du récap du lundi |
| `arene` | palmarès d'une édition de l'Arène, rien d'autre |
| `daily` | carte du daily (`/daily` et bouton Daily du Refuge) ; jamais sur la version courte « déjà récupéré » ni sur l'écho public |
| `leaderboard` | classement interactif (`/leaderboard` et bouton Classement du Refuge) ; jamais sur l'écho public |
| `bienvenue`, `reglement`, `roles`, `gaming` | `/send-embeds` : embed image séparé avant la section (`bannerId` dans `infos.json`) |

- Jointes au message (`attachment://<id>-<empreinte>.jpg`, galerie de médias en tête du conteneur) : l'empreinte change
  avec l'image, donc la signature des panneaux, qui sont alors réédités.
- Une édition renvoie le fichier, Discord remplace la pièce jointe au lieu d'en cumuler.
- Sans *Joindre des fichiers* (`src/shared/discord/attach-files.ts`), ou image illisible (journalisé une fois), le
  message part sans bannière, jamais en échec.
- **Aperçus** : ⚙️ Admin → *Aperçus Discord* rend chaque message à bannière (et la journée de l'Arène), bureau et mobile, sans rien publier.
  `src/web/admin/discord-previews/` les construit avec les vrais modèles et des données d'exemple
  (`GET /api/activity/admin/discord-previews`, pièces jointes sous `…/:id/attachments/:nom`, admin seulement).
  Nouvel aperçu, image générée comprise = un fichier `previews/<id>.preview.ts` (`defineDiscordPreview`, fichiers
  rendus dans `files`) et une ligne dans `index.ts`. Hors Discord, l'Activity lit `activity/src/lib/discord-previews-sample.json` :
  `npm run preview:discord-sample` après un changement de modèle, un test le vérifie. E2E : `activity/e2e/discord-previews.mjs`.

## Système de patchnotes

- Données dans `src/features/admin/data/patchnotes.json` — tableau d'objets, le dernier est envoyé par `/patchnote`
- Structure : `{ version, timestamp, sections: [{ type: "new"|"update"|"fix", blocks: [{ title, items[] }] }] }`
- Commande `/patchnote` (admin) envoie les containers ComponentsV2 dans le channel courant
- **Contenu** : n'inclure que les changements visibles par les utilisateurs — pas de refacto, pas de corrections internes, pas de logs admin

## Conventions

- Pas d'`ephemeral: true` → utiliser `flags: 64` (ou `MessageFlags.Ephemeral`)
- Ownership des interactions : `interaction.message.interactionMetadata?.user.id`
- Toutes les vues utilisent ComponentsV2 (`ContainerBuilder`) — ne pas revenir aux `EmbedBuilder` pour les nouvelles features sauf si l'affichage est préférable
- Pattern navigation avec suppression du message précédent : embarquer le `lastMsgId` dans le customId, `deferUpdate` → delete → `followUp({fetchReply:true})` → `editReply` avec le nouveau msgId

## Style de code

- **Pas de commentaires inutiles** — c'est la règle la plus souvent enfreinte, y compris par les agents. Un commentaire n'est justifié que s'il répond à un *pourquoi* impossible à déduire du code : un contournement d'API, une contrainte externe, un piège non évident. À bannir :
  - le commentaire qui paraphrase la ligne suivante (`// Créer l'embed`, `// Vérifier si...`)
  - la section décorative (`// ===== HELPERS =====`)
  - le commentaire qui justifie un choix de conception — ça va dans le message de commit, la PR ou le README, pas dans le fichier
  - le commentaire signé ou préfixé par un outil / un agent
  - le TODO sans ticket ni date
  Dans le doute : renommer la variable ou extraire une fonction plutôt qu'écrire le commentaire.
- **Code découpé par feature** — chaque feature est autonome dans son dossier. Pas de logique métier qui déborde dans un autre module.
- **Une responsabilité par fichier** — services = logique, repositories = BDD, slash = interaction Discord. Ne pas mélanger.
- **Pas de duplication** — extraire une fonction dès qu'un bloc est utilisé 2 fois.
- **Nommage explicite** — un bon nom de fonction/variable vaut mieux qu'un commentaire.
- **Principes SOLID** — notamment SRP (une seule raison de changer) et DIP (dépendre des abstractions, pas des implémentations concrètes quand ça a du sens).
- **Features indépendantes** — une feature ne doit pas importer directement depuis une autre feature. Si deux features ont besoin de communiquer, passer par un service partagé dans `shared/`, un event Discord, ou un plugin (ex: `VoicePlugin`). Les couplages directs entre features rendent le code fragile et difficile à maintenir.

## grepai

Recherche sémantique par défaut (voir `~/.claude/GREPAI.md`). Requêtes en anglais,
`--json --compact` pour économiser les tokens.

`grepai trace` pour le graphe d'appels — indispensable avant de modifier une fonction
partagée, pour voir tous ses appelants :

```bash
grepai trace callers "applyVoiceSegmentsToUser" --json
grepai trace callees "run" --json
grepai trace graph "ActivityRolesService" --depth 3 --json
```
