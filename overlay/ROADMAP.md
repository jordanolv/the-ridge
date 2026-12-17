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
| Peak Hunters | expéditions, ouverture de packs, raids | ouvrir un pack, rejoindre un raid | l'Activity fait déjà l'ouverture de packs : réutiliser son API |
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

---

## Ensuite (hors cartes)

- Repli par sondage (`GET /api/overlay/voice` toutes les 10–15 s) si un proxy bufferise le SSE.
- Raccourci clavier global (`RegisterHotKey`) pour ouvrir / fermer sans souris.
- Signature de l'exe (SmartScreen) et mise à jour automatique.
