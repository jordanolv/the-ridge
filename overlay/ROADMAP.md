# Overlay — étapes suivantes

Chaque carte « Bientôt disponible » devient réelle de la même façon : un endpoint lecture
seule sous `/api/overlay/*`, protégé par `requireOverlayReader`, servi par un service de
`src/features/overlay/` ; côté app, un type dans `core/src/presence.rs` (ou voisin), un état
dans `Snapshot`, un corps de carte dans `core/src/view.rs`. Chargé seulement à l'ouverture du
panneau, comme le détail vocal. Rien n'est affiché tant que l'endpoint ne répond pas.

Les features ne s'importent pas entre elles (`CLAUDE.md`) : le service overlay lit les dépôts
via `shared/` ou un service exposé par la feature, pas ses modèles en direct. À trancher pour
chaque carte au moment de l'écrire.

## 1. Classement The Ridge

- Donnée existante : `stats.activityPoints` (semaine en cours, remis à 0 le lundi minuit par
  `ActivityRolesService.run()`). Le dashboard calcule déjà ce top dans
  `GET /api/admin/overview` (`UserModel.find().sort({ 'stats.activityPoints': -1 }).limit(5)`).
- Endpoint : `GET /api/overlay/leaderboard` → `{ period: "week", entries: [{ rank, id, name, avatarUrl, points }] }`,
  top 5. Pseudo et avatar depuis le cache Discord du serveur (comme la présence vocale).
- Rafraîchissement : à l'ouverture du panneau, puis toutes les 5 min tant qu'il est ouvert
  (la donnée bouge lentement ; pas besoin de flux).
- **À décider par Jordan** : le classement affiché (points d'activité de la semaine, argent,
  niveau ?) et si le lundi matin on montre la semaine écoulée plutôt qu'un tableau vide.

## 2. Rocket League (ranks)

- Données existantes : `RlLinkRepository` (lien Discord ↔ compte Epic via `/rl lier`,
  `epicName`, instantané `baseline.ranks[]` : `playlist`, `tier`, `division`, `mmr`) ;
  `rank.rules.ts` (`RANK_GROUPS`, noms des rangs) et `ranking.rules.ts` (classement de `/rl`).
  Les ranks à jour viennent de l'API Prime, dont le quota est compté
  ([`docs/rocket-league.md`](../docs/rocket-league.md)) : l'overlay ne doit **jamais**
  déclencher d'appel Prime, seulement lire ce que le bot a déjà en base.
- Endpoint : `GET /api/overlay/rocket-league` → pour les membres liés présents en vocal
  (ou, à défaut, le top du classement `/rl`) : `{ id, name, avatarUrl, playlist, rankName, division, mmr, takenAt }`.
  `takenAt` affiché (« il y a 3 h ») pour ne pas faire passer un vieux rank pour du direct.
- Icônes de rang : réutiliser les badges de `rl-rank.badges.ts`, servis en PNG par une route
  d'image comme `/api/activity/brand/:asset`, mis en cache par l'app comme les avatars.
- **À décider** : quelle playlist par défaut (2v2 ?) et membres en vocal ou top serveur.

## 3. Prochaine soirée

- Données existantes : `PartyService.getActiveEvents()` et le format `PartyCard` déjà construit
  pour l'Activity (`activity-parties.service.ts`) : nom, jeu, `startsAt`, `maxSlots`,
  participants, image (`/api/activity/parties/:id/image`).
- Endpoint : `GET /api/overlay/next-party` → la prochaine soirée non commencée la plus proche :
  `{ name, game, startsAt, slotsLeft, participants: [{ id, name, avatarUrl }] , imageUrl }`,
  ou `null` (la carte dit alors « Aucune soirée prévue »).
- `PartyCard` contient `joined` (propre à l'utilisateur de l'Activity) : le jeton overlay
  n'identifie personne, donc ne pas l'exposer.
- Affiche : l'app n'accepte aujourd'hui que des images du CDN Discord ; ajouter l'hôte du bot
  à la liste blanche pour les affiches relayées.

## Ensuite (hors V1)

- Jeton par personne : aujourd'hui un jeton `overlay:read` est partagé et anonyme. Si l'overlay
  est distribué aux membres, passer à un jeton par membre (révocable, lié à son id Discord)
  pour afficher « mes » données (soirées rejointes, mon rank).
- Révocation fine : changer `WEB_JWT_SECRET` révoque tout (sessions admin et liens de carte
  compris). Une liste de jetons révoqués en base si un jeton fuit.
- Repli par sondage (`GET /api/overlay/voice` toutes les 10–15 s) si un proxy bufferise le SSE.
- Raccourci clavier global (`RegisterHotKey`) pour ouvrir/fermer sans souris.
- Signature de l'exe (SmartScreen) et mise à jour automatique.
