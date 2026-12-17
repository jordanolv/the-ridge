# Overlay — feuille de route

Deux étapes bien séparées :

1. **Lecture (fait)** : l'overlay montre ce que le bot sait déjà. Il suffit de se connecter
   avec Discord ; l'ancien jeton partagé `overlay:read` reste accepté pour les installations
   existantes. Aucune écriture possible.
2. **Interaction (en cours)** : jouer aux jeux, valider un challenge, s'inscrire à une soirée
   ou à un tournoi depuis l'overlay, donc dépendre un peu moins de Discord. Cela demande de
   savoir *qui* clique : identité par membre, jeton par membre, une action d'écriture par jeu.
   **Fait** : connexion Discord, jeton par membre qui suffit pour tout, carte « Mon profil »,
   en lecture seule (§2.1, §2.2). **Reste** : les actions d'écriture, jeu par jeu (§2.3 et
   suivants).

---

## 1. Lecture (maintenant)

### Ce qui est branché

| Carte | Endpoint | Source dans le bot |
|---|---|---|
| En vocal | `GET /api/overlay/voice/stream` (SSE) | cache Discord des salons vocaux |
| Classement The Ridge | `GET /api/overlay/cards` → `leaderboard` | `users.stats.activityPoints` (semaine en cours) |
| Rocket League (ranks) | `cards` → `rocketLeague.playlists` | cache mémoire des ranks ou dernier relevé en base |
| Rocket League (tournois) | `cards` → `rocketLeague.tournaments` | `rocket_league_tournaments` (synchro Prime 3 fois par jour) |
| Prochaine soirée | `cards` → `nextParty` | soirées `pending` / `started` |
| Challenges en cours | `cards` → `challenges` | défis `published` |
| Jeux du jour | `cards` → `games` | planning d'arcade du jour, état du Bingo / Juste Prix / Avalanche / Énigme, quiz |
| Avatars | `GET /api/overlay/avatar/<clé>` | avatars 64 px relayés depuis le CDN Discord |

Les données sont assemblées dans `src/web/routes/overlay-cards.source.ts` (la couche web peut
lire plusieurs features, comme le dashboard) puis mises en forme par les fonctions pures de
`src/features/overlay/services/overlay-cards.ts`, qui ne savent rien de Mongo ni de Discord.

Règles de contenu :

- Aucun identifiant (ni Discord, ni salon, ni message), aucune donnée privée, aucune réponse de
  jeu (cible du Bingo et du Juste Prix, énigme et sa solution, bonnes réponses du quiz).
- Aucune valeur inventée : une donnée absente donne un état vide explicite (« Aucune soirée
  prévue »), une fonction coupée sur le bot donne « Bientôt disponible », une lecture ratée
  donne « Données indisponibles ». Les tournois n'ont pas de nombre de places : Prime ne le
  fournit pas, la carte montre les inscrits, pas une capacité.
- Les libellés (heures de Paris, « il y a 3 h », pluriels) sont calculés côté bot : l'app ne
  fait qu'afficher.

### Politique de cache et de rafraîchissement

**Ranks Rocket League : jamais d'appel Prime depuis l'overlay.** Le compte Epic derrière Prime
est jetable et le quota est compté ([`docs/rocket-league.md`](../docs/rocket-league.md)). Pour
chaque membre lié, l'overlay prend le plus récent de :

- l'entrée du cache mémoire du bot (`RlPlayerData`), alimentée uniquement par ce qui appelle
  déjà Prime : `/rl rank`, `/rl classement` (TTL 10 min), la synchro quotidienne des rôles ;
- le dernier relevé en base (`baseline`), pris à la liaison et au podium du lundi.

Le cache est lu même expiré (c'est le plus frais disponible) et jamais rafraîchi par une
lecture overlay. La carte affiche l'âge du relevé le plus ancien parmi les lignes montrées
(« Relevé il y a 3 h ») : un vieux rank ne passe jamais pour du direct. Prime ne donne ni nombre
de matchs (`MatchesPlayed` vaut toujours 0) ni historique : rien de tel n'est affiché. Un test
(`rl-ranks.service.test.ts`) vérifie que la lecture overlay ne fait aucun appel Prime.

Un rafraîchissement « après un match » n'est **pas** ajouté. S'il l'était un jour, il devrait
passer par le même cache, côté bot, avec un plafond global (par exemple un lot
`GetPlayersSkills` toutes les 10 min au plus, quel que soit le nombre d'overlays ouverts) et
jamais être déclenché par un client.

**Tournois** : lus en base, jamais demandés à Prime par l'overlay. La base n'est remplie que par
la synchro existante (9 h 30, 15 h 30, 21 h 30, une tentative chacune). Mêmes filtres
mode / taille d'équipe que les annonces ; seulement si les annonces sont activées.

**Côté bot** : la réponse `/api/overlay/cards` est gardée 30 s et partagée entre tous les
overlays : qu'il y en ait 1 ou 50, la base est lue au plus une fois toutes les 30 s. Les
avatars sont gardés en mémoire (128 images au plus) et téléchargés une fois chacun.

**Côté app** :

| État | Vocal | Cartes | Avatars |
|---|---|---|---|
| Replié | SSE `view=count` (un événement par changement du total) | aucune requête | aucune requête |
| Panneau ouvert | SSE `view=full` | une requête à l'ouverture, puis toutes les 60 s | à l'affichage, cache LRU de 48 |
| Fermeture | flux détaillé lâché | thread arrêté | téléchargements en attente abandonnés |

En cas d'échec, nouvel essai avec backoff exponentiel (2 s → 60 s, jitter) tant que le panneau
reste ouvert ; les dernières données reçues restent affichées. Un bot sans la route (404) laisse
« Bientôt disponible » jusqu'à la prochaine ouverture.

### Reste à faire en lecture

- Lundi matin, le classement de la semaine est vide jusqu'aux premiers points : montrer la
  semaine écoulée à la place ? **À décider par Jordan.**
- Badges de rang RL (`rl-rank.badges.ts`) en PNG relayés par le bot, comme les avatars.
- Affiche de la soirée (`/api/activity/parties/:id/image`) : même relais, si la place le permet.

---

## 2. Interaction : architecture

But : participer aux jeux et challenges depuis l'overlay sans ouvrir Discord, sans ouvrir de
faille de triche ni dupliquer les règles des jeux. §2.1 et §2.2 sont codés (lecture seule) ;
la suite ne l'est pas.

### 2.1 Identité par membre : Discord OAuth, échange côté serveur (fait)

Le secret client Discord reste sur le bot, comme pour l'Activity. Détail du flux et choix :
[README § Connexion d'un membre](README.md#connexion-dun-membre).

1. L'overlay tire un vérificateur aléatoire, écoute sur `127.0.0.1:<port éphémère>` et ouvre le
   navigateur sur `/api/overlay/auth/start?port=<port>&challenge=<SHA-256 du vérificateur>`.
2. Le bot pose un cookie anti-CSRF et redirige vers `discord.com/oauth2/authorize` (scope
   `identify`, `state` signé qui porte nonce, port et challenge), reçoit le code sur
   `/api/overlay/auth/callback`, l'échange (secret côté serveur), lit l'utilisateur, vérifie
   qu'il est membre du serveur et révoque aussitôt le jeton Discord.
3. Le bot renvoie le navigateur vers `http://127.0.0.1:<port>/callback?ticket=…` ; l'overlay
   échange ce ticket (usage unique, 2 min) et son vérificateur contre son jeton membre
   (`POST /api/overlay/auth/redeem`).

Écarté : le sondage d'un identifiant de session (proposé ici au départ). Il laisse quelqu'un
envoyer son lien de connexion à un autre membre et récupérer le jeton de celui-ci, et réveille
l'overlay pendant l'attente. Le retour sur le loopback ne livre le ticket qu'au PC qui a ouvert
le navigateur. La variante `/overlay lier code:XXXX` reste possible si le navigateur pose
problème sur certains PC.

### 2.2 Jeton par membre (fait : il suffit, le jeton partagé devient facultatif)

- JWT `{ scope: 'overlay:member', sub: <discordId>, jti }`, 90 jours, non renouvelé (se
  reconnecter ensuite). Stocké dans le Gestionnaire d'identification Windows (DPAPI).
- Il ouvre tout ce que l'overlay lit : vocal (JSON et SSE), cartes, avatars, avec exactement
  les données du jeton partagé, plus `GET /api/overlay/me` et `POST /api/overlay/auth/logout`.
  Installation : lancer l'exe, *Se connecter avec Discord*. `overlay.toml` est facultatif
  (`api_url` vaut `https://theridge.fr` par défaut) ; un jeton partagé qui s'y trouve encore
  reste prioritaire pour les données publiques (compatibilité), et le dashboard sait
  toujours en générer.
- Révoquer une session coupe aussi son flux SSE ouvert (abonnement aux fins de session dans
  `OverlayAuthService`) ; un flux membre se ferme au plus tard à l'expiration de la session.
  Plafond de 4 flux par membre, 100 en tout.
- Côté overlay : sans jeton du tout, aucun thread réseau ne tourne (le compteur dort sur une
  variable de condition) ; un 401 sur n'importe quelle route avec le jeton membre déconnecte
  proprement (« Session terminée », coffre vidé).
- Plus tard, si plus aucun overlay n'utilise le jeton partagé (à vérifier dans les logs
  d'accès), retirer `overlay:read` et le bouton du dashboard. **À décider par Jordan.**
- Collection `overlay_sessions` (`sessionId` = `jti`, membre, pseudo, créé, vu pour la
  dernière fois, expire, révoqué ; TTL sur l'expiration) vérifiée à chaque requête (cache
  1 min, vidé à la révocation).
- Révocation : *Se déconnecter* dans l'overlay, dashboard (Accueil → Overlay Windows →
  *Membres connectés*), départ ou exclusion du serveur. Pas encore de `/overlay deconnecter`
  sur Discord : à ajouter si les membres le demandent.
- Révoquer un jeton membre ne touche pas à `WEB_JWT_SECRET` (le changer révoque toujours tout).
- Le profil (`/api/overlay/me`) ne prend aucun paramètre : le membre vient du jeton.

### 2.3 Actions d'écriture, jeu par jeu

Principe : une action overlay appelle **le même service** que le bouton ou la commande
Discord. Aucune règle n'est réécrite côté overlay ; seul l'adaptateur d'entrée change.

| Jeu / fonction | Ce qu'on y fait sur Discord | Action overlay | Ce qu'il faut en plus |
|---|---|---|---|
| Quiz | choisir un thème (verrouillé au premier clic), répondre | `POST quiz/answer { questionId, choice }` | exposer les questions et choix (jamais la bonne réponse) au seul jeton membre |
| Bingo | proposer un nombre dans le fil (slowmode 5 min) | `POST bingo/guess { number }` | même cooldown par membre que le slowmode, le nombre reste aussi visible dans le fil |
| Juste Prix | proposer un prix (un nombre déjà pris par un autre membre est refusé) | `POST juste-prix/guess { value }` | mêmes contrôles que dans le fil, prix jamais exposé avant 21 h |
| L'Avalanche | s'inscrire avant 13 h (un numéro par joueur) | `POST avalanche/register` | fenêtre d'inscription vérifiée côté serveur |
| Énigme | répondre (3 essais), indice, révéler | `POST enigme/answer { text }`, `POST enigme/hint` | saisie de texte : voir 2.6 ; compteur d'essais partagé avec Discord |
| Duels (shifumi, puissance 4, morpion, battle) | défier un membre, jouer par boutons | défi + coups en temps réel | flux par partie (WebSocket), adversaire notifié sur Discord ; lourd, pas prioritaire |
| Imposteur, draft, groupes (LFG) | parties et équipes organisées sur Discord | lecture seule d'abord | l'organisation reste sur Discord |
| Test de personnalité | questionnaire par boutons, résultats publiés dans un fil | aucune au début | peu d'intérêt en jeu |
| Peak Hunters | expéditions (tickets Sentier/Falaise/Sommet), boutique packs (`/shop`), ouverture de packs, collection, raids (passifs) | `POST peak-hunters/expeditions/open`, `shop/buy`, `packs/open` + lecture collection / boutique / raid actif | réutiliser `openPack`, `drawCard(s)` et `ShopService` ; rendre `spendExpedition(s)` atomique ; détail en §2.7 |
| Paris (`/bet`) | miser sur un événement | aucune au début | mouvement d'argent : `transfer` via `LogService.economy`, mêmes plafonds |
| Challenges | poster une preuve (image / vidéo / lien) dans le fil, revue humaine | `POST challenges/:id/proof` (capture d'écran) | la preuve est republiée dans le fil pour la revue, qui reste sur Discord |
| Soirées | rejoindre / quitter | `POST parties/:id/join|leave` | mêmes règles de places et de rôle que le bouton |
| Tournois RL | « Je participe », « Seconde chance », « Me désinscrire » | `POST rl/tournaments/:key/register { entry }`, `…/unregister` | `registrationOpen` existant ; l'annonce Discord met ses compteurs à jour comme pour un clic |

### 2.4 Anti-triche et abus

- **Serveur seul juge** : l'overlay envoie une intention, le bot décide (heures, essais,
  verrous, places). Aucune solution, cible ou réponse dans une réponse avant la révélation.
- **Mêmes limites que Discord**, appliquées par membre côté bot : cooldown du Bingo, 3 essais
  à l'Énigme, nombres déjà pris au Juste Prix. Un overlay ne doit jamais permettre de jouer plus
  vite que sur Discord.
- Plafond de requêtes par jeton (seau à jetons, par exemple 10 actions par minute) et global ;
  au-delà, `429` et l'app attend.
- Idempotence : chaque action porte une clé (`Idempotency-Key`) ; un double clic ou une
  reconnexion ne joue pas deux fois.
- Journal : chaque action dans `bot_logs` (`kind: overlay.action`, membre, jeu, résultat) ;
  l'argent passe toujours par `LogService.economy` avec le bon `flow`.
- Un macro qui clique pour le joueur reste possible, comme sur Discord : les limites
  ci-dessus en bornent l'intérêt, rien de plus.

### 2.5 Impact sur le contrat d'API

- Les routes de lecture actuelles ne changent pas. Les données personnelles passent par
  `GET /api/overlay/me` (jeton membre) ; les futurs champs « inscrit », « déjà répondu »
  y viendront plutôt que dans `/cards`, qui reste partagé et mis en cache pour tous.
- Écritures sous `POST /api/overlay/actions/<jeu>/<action>`, réponse
  `{ ok: true, state }` ou `{ ok: false, error: { code, message } }` (`code` stable :
  `closed`, `cooldown`, `already_played`, `full`, `not_member`).
- Flux d'événements par membre (SSE) pour ce qui doit être instantané : début d'un jeu, résultat,
  tour d'un duel. Ouvert panneau ouvert seulement, comme le vocal détaillé.
- Champ `apiVersion` dans `/api/overlay/cards` : une app trop ancienne garde la lecture et
  masque les actions qu'elle ne connaît pas.
- Les types restent écrits deux fois (TypeScript `overlay.types.ts`, Rust `core/src/cards.rs`) :
  un test de contrat (exemple JSON commun lu par les deux suites) évitera qu'ils divergent.

### 2.6 Impact côté app

- La fenêtre ne prend jamais le focus (c'est ce qui laisse le jeu au premier plan). Les actions
  par clic (quiz, inscription, soirée, tournoi) n'y changent rien. La saisie de texte (Énigme)
  demande une petite fenêtre de saisie qui, elle, prend le focus le temps de taper, puis le
  rend au jeu.
- Un bouton d'action se désactive pendant la requête et affiche l'erreur renvoyée telle quelle.
- Toujours rien en arrière-plan replié : les actions n'existent que panneau ouvert.

### 2.7 Peak Hunters : expéditions, boutique, packs et collection

But : jouer toute la boucle Peak Hunters (289 montagnes, 3 tiers `sentier` / `falaise` / `sommet`)
depuis l'overlay, après la refonte visuelle v2, en réutilisant la logique métier existante du bot.

#### Parcours joueur dans l'overlay

- **Expéditions** : voir ses tickets disponibles par tier (`sentierTickets`, `falaiseTickets`,
  `sommetTickets`) et sa jauge de fragments (`x/20`, 4 fragments/h de vocal et 1 / 3 / 8 / 20 par
  doublon selon la rareté) ; lancer **1** expédition (tous tiers) ou **jusqu'à 5** d'un coup
  (Sentier et Falaise uniquement, comme sur Discord), puis lire le tirage obtenu (nouvelle
  montagne ou doublon converti en fragments et éventuelle expédition bonus).
  *Précision sur le modèle actuel* : les expéditions de Peak Hunters sont des **tickets
  instantanés**, pas des missions minutées avec temps restant. S'il doit y avoir des expéditions
  à durée (« en cours / prêtes à récupérer »), c'est une évolution jeu à part (voir points
  ouverts).
- **Boutique & packs** : consulter le solde (`profil.money`), la jauge de budget hebdomadaire
  packs (`x/200 RC`, lundi–dimanche heure de Paris) et les trois packs du catalogue (`pack-sentier`
  3 cartes / 15 RC, `pack-falaise` 5 cartes / 25 RC, `pack-sommet` 5 cartes / 45 RC, dernière
  Épique ou Légendaire garantie) ; acheter 1 à 6 packs (`MAX_QUANTITY`), avec état explicite si
  la boutique est fermée (marqueur `redenominate-v1` absent), le solde insuffisant ou le plafond
  de 200 RC atteint ; ouvrir un pack depuis son inventaire (`sentierPacks`, `falaisePacks`,
  `sommetPacks`) ou directement juste après l'achat, **un pack à la fois, carte par carte au
  clic** ([`docs/shop.md`](../docs/shop.md) §5).
- **Collection & progression** : consulter son avancée globale (`x/289`) et par rareté
  (`common`, `rare`, `epic`, `legendary`), parcourir les montagnes (filtrées par rareté et
  possédées / manquantes, avec altitude, pays et date de déblocage). Les doublons ne sont pas
  stockés en quantité par montagne : ils se convertissent immédiatement en fragments.
- **Montagne du jour & raids (lecture seule)** : afficher la montagne du jour
  (`DailyMountainService`, débloquée après 1 h de vocal sur la journée Paris, possédée ou non) et
  le raid collectif actif (`mountain_raids` : barre de HP, temps restant, participants, propre
  contribution et seuil d'éligibilité de 30 % de la moyenne). Les raids sont **passifs** (vocal +
  messages via `RaidService.addContribution`) : il n'y a pas d'action « rejoindre ».

#### Architecture et réutilisation backend

Tout passe derrière `requireOverlayMember` (jeton `overlay:member`, jamais `overlay:read`).

Ce qui existe déjà et se réutilise directement :

| Domaine | Services / dépôts existants | Réutilisation pour l'overlay |
|---|---|---|
| Ouverture de packs | `openPack` (`src/features/peak-hunters/services/pack.service.ts`) | déjà partagé Discord + Activity : `spendPack` atomique, `drawCards`, `withRarestLast`, émission `peak-hunters:pack:opened` sur `BotEventBus` (le fil Activity voit aussi les ouvertures overlay) |
| Tirage & catalogue | `MountainService`, `drawCard`, `drawCards` (`mountain.service.ts`), `UserMountainsRepository` | même table `EXPEDITION_TIER_RARITY_WEIGHTS` et même conversion fragments → expéditions (`addFragmentsAndAward`) |
| Boutique packs | `SHOP_ITEMS` (`catalog.ts`), `ShopService` (`shop.service.ts`), `PackBudgetRepository`, `UserService.tryDebit` | mêmes prix, plafond `PACK_WEEKLY_BUDGET = 200`, contrôle `redenominate-v1`, `burn` via `LogService.economy` après livraison (`grantPacks`), remboursement sans log en cas d'échec |
| Agrégats & visuels | `ActivityHomeService`, `ActivityPacksService`, `ActivityCollectionService`, `GET /api/activity/mountains/:id/image` | même forme de résumé / collection et même transformation Cloudinary `?size=thumb` (`mountain-image.ts`) |
| Contexte passif | `DailyMountainService`, `RaidRepository.getActive()` | lecture seule de la montagne du jour et du raid en cours |

Deux prérequis backend avant d'ouvrir les routes d'écriture (aucune duplication de logique métier) :

1. **Rendre les expéditions atomiques et réutilisables** : `UserMountainsRepository.spendExpedition`
   et `spendExpeditions` font aujourd'hui un read-then-save ; les passer en `updateOne`
   conditionnel (`{ [tierField]: { $gte: amount } }`, comme `spendPack`), et sortir le flux
   de tirage de `src/features/peak-hunters/slash/subcommands/expedition.ts` vers
   `expedition.service.ts` pour que Discord et l'overlay appellent le même service.
2. **Découpler l'achat de pack de `GuildMember`** : `ShopService.purchase` demande un
   `GuildMember` Discord (utile uniquement pour `ColorRoleService`). Ajouter un point d'entrée
   par `userId` pour les consommables (packs) dans `ShopService`, qui garde exactement la même
   séquence : `isRedenominated` → `PackBudgetRepository.reserve` → `UserService.tryDebit` →
   `grantPacks` (ou remboursement + `release` sans log) → `LogService.economy(..., 'burn')`.

Contrat d'API envisagé (dans la continuité de §2.5) :

- **Lectures (`overlay:member`)** :
  - `GET /api/overlay/peak-hunters` : état léger du membre (solde, budget packs restant, stocks
    d'expéditions et de packs par tier, fragments, compteurs par rareté, catalogue packs, montagne
    du jour, raid actif). Les compteurs de pastille peuvent aussi être résumés dans
    `/api/overlay/me` si la carte est visible dès l'accueil.
  - `GET /api/overlay/peak-hunters/collection` : liste des 289 montagnes et état de déblocage,
    chargée **à la demande** quand le joueur ouvre la vue Collection (ne pas alourdir `/me` à
    chaque ouverture du panneau).
- **Écritures (`overlay:member`, en-tête `Idempotency-Key` obligatoire)** :
  - `POST /api/overlay/actions/peak-hunters/expeditions/open` `{ tier, count }` (`1` ou `2..5` sur
    Sentier/Falaise, `1` sur Sommet) → cartes tirées + état mis à jour.
  - `POST /api/overlay/actions/peak-hunters/shop/buy` `{ itemId, quantity }` (`1..6`, packs
    uniquement en v1) → portefeuille + stocks mis à jour.
  - `POST /api/overlay/actions/peak-hunters/packs/open` `{ tier }` → les 3 ou 5 cartes déjà
    ordonnées (`withRarestLast`) + stocks mis à jour ; l'overlay les révèle ensuite une par une
    localement au clic sans nouvel appel réseau (les cartes sont déjà débloquées côté serveur,
    comme sur Discord).
- **Anti-triche et cohérence (§2.4)** : serveur seul juge, codes d'erreur stables (`closed`,
  `limit`, `funds`, `no_pack`, `no_expedition`, `grant`), cache `Idempotency-Key` par
  `(userId, route, key)` pour absorber doubles clics et retries réseau sans double débit ni
  double ouverture, plafond de requêtes par jeton (`rateLimited`), invalidation du cache lecture
  du membre après chaque mutation, et journal `overlay.action` en plus des logs métier existants.

#### Contraintes côté app Windows (Rust + Win32, sans WebView)

- **Zéro travail replié** : aucune requête Peak Hunters, aucun téléchargement de miniature et
  aucun timer tant que le panneau est fermé.
- **Zéro prise de focus (`WS_EX_NOACTIVATE`)** : tout se pilote au clic souris (boutons de tier,
  quantité `−`/`+`, acheter, révéler carte par carte, puces de filtre rareté / possédées). Aucune
  saisie texte nécessaire.
- **Visuels légers et cache borné** : vignettes fixes redimensionnées (jamais les WebP animés de
  `reveal-animation.service.ts` ni Mapbox), chargées à la demande sur un thread dédié avec cache
  LRU borné (ex. 24 à 32 vignettes) et numéro de génération qui annule les téléchargements en
  attente à la fermeture du panneau, sur le modèle de `AvatarLoader` (`overlay/app/src/avatars.rs`).
- **Ouverture de pack sans boucle d'animation temps réel** : le rendu Win32 reste strictement
  événementiel (`UpdateLayeredWindow`). Chaque clic révèle la carte suivante (barre d'accent à la
  couleur de rareté, vignette fixe, nom, altitude, pays, statut Nouveau ou Double `+X` fragments),
  puis affiche l'écran de bilan et le bouton « Ouvrir le suivant ».
- **Résilience** : bouton désactivé pendant la requête, même `Idempotency-Key` conservée si une
  tentative réseau doit être rejouée, types TS/Rust vérifiés par test de contrat JSON (§2.5).

#### Découpage proposé (après la refonte visuelle v2)

1. **PR 1 — Backend (refactors & lecture)** : rendre `spendExpedition(s)` atomique, extraire le
   service de tirage d'expédition, exposer l'achat de pack par `userId` dans `ShopService`, puis
   ajouter `GET /api/overlay/peak-hunters` et `GET /api/overlay/peak-hunters/collection` (plus
   relais de miniatures si format adapté) avec tests.
2. **PR 2 — Backend (actions & idempotence)** : ajouter les trois routes
   `POST /api/overlay/actions/peak-hunters/*`, le verrou d'idempotence `Idempotency-Key`, le rate
   limit et les tests de concurrence (double clic, solde insuffisant, plafond 200 RC, boutique
   fermée).
3. **PR 3 — App Windows (expéditions & ouverture de packs)** : vue Peak Hunters dans le panneau
   v2 (stocks, fragments, montagne du jour, raid actif), lancement d'expéditions (`×1` / `×5`) et
   ouverture de packs carte par carte au clic avec cache LRU de miniatures.
4. **PR 4 — App Windows (boutique packs & collection)** : section Boutique (solde, budget
   200 RC/semaine, achat 1–6 avec bouton « Ouvrir » immédiat) et vue Collection filtrable /
   paginée.

#### Points ouverts à trancher par Jordan

- **Expéditions : tickets actuels ou missions minutées ?** Aujourd'hui, une expédition est un
  ticket instantané gagné via le vocal / les fragments / les récompenses (pas de minuterie « en
  cours / temps restant / prête à récupérer »). Garde-t-on ce modèle tel quel dans l'overlay, ou
  faut-il concevoir un système d'expéditions minutées côté bot avant ?
- **Périmètre boutique dans l'overlay** : packs Peak Hunters uniquement en v1, ou aussi les
  cosmétiques (`profile-theme`, `role-color` — en sachant que la couleur hexadécimale libre de
  `role-color` demanderait soit des presets au clic, soit une fenêtre de saisie) ?
- **Spawns aléatoires (`SpawnService`)** : les garder exclusivement sur Discord (premier arrivé
  dans le salon), ou prévoir plus tard une alerte + revendication depuis l'overlay (demande un
  flux SSE dédié et la mise à jour du message Discord) ?
- **Visibilité Discord des ouvertures overlay** : `openPack` alimente déjà le fil de l'Activity
  (`peak-hunters:pack:opened`) et `bot_logs`. Suffisant, ou faut-il aussi publier un récap dans
  le salon de notifications Discord ?
- **Format des miniatures montagne côté app** : `overlay/core` ne décode aujourd'hui que le PNG
  (`png` crate, avatars 64 px). Pour les photos de montagnes, servir du PNG depuis Cloudinary
  (zéro dépendance Rust de plus, mais plus lourd en octets) ou ajouter un petit décodeur JPEG
  dans `core` pour réutiliser directement `?size=thumb` (`f_jpg`) ?

---

## Ensuite (hors cartes)

- Repli par sondage (`GET /api/overlay/voice` toutes les 10–15 s) si un proxy bufferise le SSE.
- Raccourci clavier global (`RegisterHotKey`) pour ouvrir / fermer sans souris.
- Signature de l'exe (SmartScreen) et mise à jour automatique.
