# Rocket League : tournois, boutique, ranks et podium

Feature `src/features/rocket-league/`. Elle annonce les tournois automatiques du jeu
(région Europe, PC) par un seul message, 30 minutes avant le début, peut publier la
boutique d'objets du jour, et suit les ranks des membres qui ont lié leur compte Epic
(`/rl`, podium du lundi, rôles de rank). Les données viennent de **Prime** (`https://prime.rocketplanet.gg`),
un relais tiers vers l'API du jeu. Sa référence pour les agents est
[`AI.md`](https://prime.rocketplanet.gg/AI.md) ; le contrat de chaque route se lit sans jeton :
`GET /docs/contract?service=<Service/Route>`.

## Jeton

- `PRIME_API_TOKEN` : jeton Bearer du compte Epic approuvé sur Prime, à mettre dans le `.env`
  local et dans l'onglet *Environment* de chaque application Dokploy. Jamais dans le repo,
  jamais dans un log : `describePrimeError` le masque dans tout message d'erreur.
- **Sans jeton**, la feature se désactive proprement : aucun cron n'est lancé, un avertissement
  part dans la console et le journal (`feature: rocket-league`), et le dashboard l'affiche.
- L'accès Prime dure **un mois** : à renouveler auprès de l'opérateur de Prime avant
  l'échéance. Un jeton expiré répond `403 AccessExpired` : le bot passe alors en mode repli.

## Planning des tournois

| Étape | Fréquence | Détail |
|---|---|---|
| Synchro | 9 h 30, 15 h 30 et 21 h 30 (heure de Paris), une tentative chacune | `QUERY /Tournaments/Search/GetSchedule` avec `{"Region":"EU"}` |
| Annonce | 30 min avant le tournoi principal | **un seul message compact** : le format, une ligne par session et une rangée de boutons (voir ci-dessous) |

- Trois créneaux par jour, à **9 h 30, 15 h 30 et 21 h 30, heure de Paris** (heure d'été
  comprise, `SCHEDULE_SYNC_TIMES`). Le cron de synchro passe toutes les 10 minutes ; un créneau
  n'est ouvert que pendant la demi-heure qui suit son heure (`SCHEDULE_SYNC_WINDOW_S`), ce qui
  laisse un redémarrage à 9 h 45 faire la synchro de 9 h 30. Hors de ces fenêtres, aucune
  requête : un créneau manqué n'est **jamais rattrapé**, ni la nuit ni plus tard dans la journée.
- **Une seule tentative par créneau**, réussie ou non : la clé du créneau (`2026-12-16T09:30`)
  est réservée dans `rocket_league_config.lastScheduleSlot` par une écriture atomique
  **avant** l'appel, à condition d'être plus récente que la dernière réservée. Un échec, un
  redémarrage ou deux instances ne provoquent donc pas de requête en plus, et il n'y en a jamais
  plus de trois par jour local. `lastScheduleFetchAt` garde l'heure réelle de la tentative pour
  le dashboard.
- Au déploiement, `lastScheduleSlot` est vide : la première synchro part au prochain créneau
  ouvert. En attendant, les tournois déjà en base sont annoncés normalement.
- Une réponse couvre environ 23 h. Chaque créneau Prime contient le tournoi principal, son
  « 2nd Chance » et parfois plusieurs tranches de rang : on n'en garde qu'un tournoi par
  heure × mode × taille d'équipe (clé `epoch:mode:taille`, index unique). La seconde chance
  partage le `ScheduleID` du principal, porte « (2nd Chance) » dans son titre et commence
  900 s plus tard : son heure est gardée dans `secondChanceAt`.
- Les heures sont des epochs UTC, affichées avec `<t:epoch:t>` : chacun les voit dans son fuseau.
- Mode et taille d'équipe se lisent dans le titre (`2v2 Pentathlon`) ; à défaut, le mode vient
  du `GameMode` numérique.
- Les tournois sont gardés 21 jours (index TTL sur `startsAt`), assez pour le repli.
- On ne s'inscrit plus une fois le tournoi commencé : l'annonce et ses boutons sont retirés à
  cette heure-là, seconde chance comprise (voir « Retrait de l'annonce »). Les règles
  d'inscription gardent la seconde chance ouverte jusqu'à sa propre heure et la désinscription
  jusqu'à la dernière des deux, pour un clic parti juste avant le retrait.

### Seconde chance

Deux listes par tournoi : `participants` (principal) et `secondChanceParticipants`. « Je
participe » et « Seconde chance » ajoutent à l'une ou l'autre, on peut être dans les deux ;
« Me désinscrire » retire des deux. L'annonce montre chaque session sur sa propre ligne, avec son heure, son compteur et ses
inscrits. Sans seconde chance dans les données Prime, ni bouton ni ligne.

### Une seule annonce, à T-30

- Le cron des annonces passe chaque minute et ne lit que la base : il n'appelle jamais Prime.
  Un tournoi est annoncé dès qu'il commence dans 30 minutes ou moins (à T-30 pile pour un
  tournoi à l'heure ronde), et tant qu'il n'a pas commencé : un tournoi découvert tard, ou un
  bot qui redémarre à T-10, l'annonce encore. Après le début, plus rien.
- Format, sans titre, sans ligne vide et sans encadré (un texte Components V2 suivi d'une
  rangée de boutons) :

  ```
  @Rocket League · 2v2 Soccar
  ✅ Tournoi 20:00 · 3 inscrits : @Alice, @Bob, @Carol
  🔁 Seconde chance 20:15 · 0 inscrit : —
  [✅ Je participe] [🔁 Seconde chance] [Me désinscrire]
  ```

  Une ligne par session, que la fenêtre soit large ou étroite : on lit sans ambiguïté qui joue
  à quelle heure. L'emoji de chaque ligne est celui de son bouton. Les inscrits d'une session
  sont des mentions (sans notification : `allowedMentions` vide) séparées par des virgules,
  dans l'ordre d'inscription, `—` s'il n'y en a aucun. Une ligne ne dépasse jamais
  **1024 caractères** (`SESSION_LINE_MAX`) : au-delà, elle est coupée entre deux mentions et
  finit par `… +N` (environ 40 mentions affichées). Le message reste ainsi sous les 4 000
  caractères de texte d'un message Components V2.
  Les heures sont des `<t:epoch:t>` : heure fixe, dans le fuseau de chacun, **jamais de compte
  à rebours**. Sans seconde chance, sa ligne et son bouton disparaissent. Sans rôle configuré,
  la première ligne commence par 🏆. Un horaire estimé ajoute `· ⚠️ horaire estimé` à la
  première ligne ; une annonce de test, `· 🧪 test, rôle non notifié`, et
  `Seconde chance fictive` à sa ligne si besoin.
- Le rôle configuré est mentionné une fois, à l'envoi : c'est la seule notification. Rien ne
  suit : pas de rappel ni de nouveau message. Les messages déjà publiés à l'ancien format
  prennent le nouveau au prochain clic.
- Un clic sur un bouton **modifie l'annonce sur place** (compteurs et
  inscrits) ; une modification ne renotifie personne. Le rôle mentionné est figé dans `announcementRoleId` à
  l'annonce : changer le rôle au dashboard ne touche pas aux annonces déjà parties.
- Un clic est **acquitté avant toute requête** (`deferUpdate`), puis l'annonce est modifiée par
  `editReply` : Discord n'accorde que 3 s pour répondre, et la base plus la réouverture d'un post
  archivé peuvent dépasser ce délai. Sinon « Échec de l'interaction » s'affiche alors que
  l'inscription est bien enregistrée.
- Un identifiant de tournoi illisible ou un tournoi purgé répond « Ce tournoi n'est plus suivi ».
  Une erreur de la base, elle, remonte (`byTournamentId`) : « Une erreur est survenue » en
  éphémère, et une entrée au journal (`error`, ou `warning` pour une interaction expirée 10062).
  L'entrée donne le customId, le membre et le message d'erreur (`describeError`), jamais l'URL
  d'une erreur Discord, qui contient le jeton de l'interaction.
- Pas de doublon : `announcedAt` est réservé par une écriture atomique **avant** l'envoi. Un
  redémarrage, un deuxième passage ou une deuxième instance ne repostent pas. Si Discord refuse
  l'envoi, la réservation est levée et l'annonce retentée la minute suivante ; si le bot tombe
  entre la réservation et l'envoi, l'annonce est perdue plutôt que doublée.
- Transition depuis l'ancien système (annonce à T-3 h puis rappels) : un tournoi dont
  `announcedAt` est déjà rempli n'est ni réannoncé ni rappelé. Les champs `remindedAt` et
  `secondChanceRemindedAt` des anciens documents ne sont plus lus ; ils disparaissent avec la
  rétention de 21 jours.

### Retrait de l'annonce au début du tournoi

- L'annonce est **supprimée à l'heure du tournoi principal** (`startsAt`), jamais avant : le
  cron « Retrait des annonces » passe chaque minute et ne retient que les tournois dont
  `startsAt` est passé ou atteint. L'heure de la seconde chance n'entre pas en compte.
- **Seconde chance** : elle n'a pas de message à elle, elle vit dans l'annonce du principal. Son
  heure, son compteur et son bouton disparaissent donc avec l'annonce au début du principal,
  environ 15 min avant elle : on ne s'y inscrit plus depuis Discord une fois le principal
  commencé, et les inscrits qui y figuraient ne sont plus affichés nulle part. Les inscriptions
  restent en base ; un clic parti juste avant le retrait est encore accepté.
- Pas de purge de l'historique : à la première activation, `rocket_league_config.announcementExpirySince`
  reçoit l'heure du premier passage (écriture conditionnelle, une seule fois). Seuls les tournois
  qui commencent à cette heure ou après sont retirés ; les annonces des tournois déjà commencés
  restent en place. Une annonce déjà publiée pour un tournoi encore à venir est retirée à son
  début, comme les autres.
- Un contrôle manqué (bot arrêté, redémarrage) est rattrapé au premier passage suivant, quel
  que soit le retard, tant que le tournoi est en base (21 jours) : l'heure d'activation est en
  base, pas en mémoire. Au plus `ANNOUNCEMENT_DELETIONS_PER_TICK` (10) suppressions par minute,
  les plus récentes d'abord.
- Le retrait ne republie rien : `announcedAt` et `announcementMessageId` restent remplis, et le
  cron des annonces ne regarde que les tournois qui n'ont pas commencé.
- Le message est supprimé dans le salon où il a été publié (`announcementChannelId`), même si
  le salon des annonces a changé depuis, et même si les annonces sont coupées au dashboard. Un
  post archivé est rouvert avant la suppression.
- Une seule suppression : `announcementDeletionClaimedAt` est réservé par une écriture atomique
  **avant** l'appel à Discord, puis `announcementDeletedAt` est noté une fois la réponse reçue.
  Un deuxième passage ou une deuxième instance ne retentent rien. La réservation expire au bout
  de `ANNOUNCEMENT_DELETION_CLAIM_S` (5 min) : un bot arrêté entre la réservation et la
  suppression ne bloque pas le retrait, l'instance suivante le reprend (au pire elle trouve le
  message déjà supprimé).
- Message ou salon déjà supprimé (10008, 10003) : compté comme retiré, sans entrée au journal.
- Refus de Discord (droits manquants 50001 / 50013, y compris pour rouvrir un post archivé ou
  verrouillé) : une entrée `warning` au journal, le message reste et n'est plus retenté, à
  retirer à la main.
  Le bot a besoin de voir le salon ; supprimer ses propres messages ne demande pas *Gérer les
  messages*.
- Toute autre erreur (réseau, serveur Discord, base, post réarchivé entre-temps 50083, échec
  passager de la réouverture) lève la réservation : nouvel essai
  la minute suivante, avec un `warning` au journal à chaque échec.
- Seules les annonces automatiques sont concernées : la copie « [TEST] » du dashboard (collection
  à part), la boutique et les tournois jamais publiés ne sont pas touchés.

### Tester depuis le dashboard

Carte « Tester les tournois » de l'onglet Rocket League :

- **Tester l'annonce** poste aussitôt dans le salon des annonces une copie « [TEST] » de
  l'annonce du prochain tournoi en base (celui qui passe les filtres, sinon le premier), à ses
  vraies heures. Sans tournoi en base, un « [TEST] 2v2 Soccar » factice une heure plus tard.
  Sans seconde chance réelle, la copie en reçoit une fictive (+15 min), signalée dans le
  message, pour tester le bouton. Même message et mêmes boutons que la vraie annonce ; le rôle
  configuré est affiché mais **pas notifié**, et le message le précise.

La copie vit dans sa propre collection, `rocket_league_test_tournaments`, que le cron ne lit
jamais : le vrai tournoi n'est pas marqué annoncé, ses inscrits ne bougent pas, et
son annonce automatique part normalement. Les boutons de test portent `test-<id>`
(`rl:tournament:join:test-<id>`) et inscrivent dans cette collection. Chaque nouvelle annonce
de test efface la précédente et ses inscriptions ; ses anciens boutons répondent alors
« Ce tournoi n'est plus suivi ».

### Repli si Prime est en panne

Une erreur réseau, un HTTP d'erreur, un `Error` dans le corps (même en HTTP 200), une réponse
illisible ou une grille vide déclenchent le repli : les créneaux **observés** (jamais ceux
déjà estimés) sept jours plus tôt sont recopiés une semaine plus tard, sur les 24 h qui
suivent, mais seulement après le dernier créneau réellement connu. Ils sont marqués
**estimés** dans l'annonce et le dashboard. Quand Prime répond à nouveau, la vraie
grille confirme les estimations justes et efface celles qui n'ont pas encore été annoncées.

Le bot ne plante jamais sur une panne Prime : l'erreur part dans le journal, sans le jeton.

### Cadence des appels Prime

| Appel | Quand | Volume |
|---|---|---|
| `Tournaments/Search/GetSchedule` | 9 h 30, 15 h 30, 21 h 30 (Paris), une tentative par créneau, échec compris | ≤ 3 / jour |
| Boutique (`GetStandardShops`, `GetShopCatalogue`, `GetProducts` par 10, `GetPaints`, vignettes) | à l'heure réglée, nouvel essai 15 min après un échec, « Publier maintenant » | 1 publication / jour |

- Aucun appel entre 22 h et 9 h 30 : la réponse de 21 h 30 couvre environ 23 h, donc la nuit
  et la matinée jusqu'au créneau suivant (12 h plus tard).
- Si les trois créneaux d'une journée échouent, le repli prend le relais à chacun d'eux (sans
  appel supplémentaire) et Prime n'est réinterrogé qu'au créneau suivant.
- Les annonces, les boutons d'inscription et les tests du dashboard lisent la base, jamais
  Prime.

### Route consolidée

Prime expose aussi `Tournaments/Search/GetSchedules`, qui fusionne les régions sans doublon.
Son contrat public ne décrit pas le résultat (`Schedules: unknown[]`) et ne prend pas de
région : la feature reste sur `GetSchedule` EU.

## Boutique du jour

Désactivée par défaut. Une fois activée avec un salon, elle part **chaque jour à l'heure
réglée au dashboard** (21:00 par défaut, heure de Paris, heure d'été comprise). Le cron passe
chaque minute : dès l'heure atteinte, le jour (`AAAA-MM-JJ` à Paris) est réservé dans
`rocket_league_config.lastShopPostDay` par une écriture atomique avant l'envoi. Un
redémarrage, un deuxième passage ou une deuxième instance ne la reposte donc pas. Si le bot
était éteint à l'heure prévue, elle part à son retour dans la journée. En cas d'échec (Prime
en panne, boutique vide, Discord), la réservation est levée et un nouvel essai a lieu
15 minutes plus tard (`shopRetryAfter`).

La boutique du jeu tourne à **20 h UTC**, soit 21 h à Paris l'hiver et 22 h l'été : à 21 h
en été, le message montre la boutique de la veille, qui expire une heure plus tard. Régler
22:00 l'été si on veut la nouvelle rotation.

1. `Shops/GetStandardShops` → boutiques actives de type `Featured`, `Bundle` et `ESports`
   (« Featured Shop », les vitrines comme « SUPERSONIC CUSTOMS », les packs, la RLCS) ;
   `EsportsTeam`, `MTX` et `Tournament` sont écartées ;
2. `Shops/GetShopCatalogue` avec leurs `ShopIDs` → objets dont la période de vente est en cours ;
3. `Products/GetProducts` (10 IDs par requête) pour nom, type et rareté, `Databases/GetPaints`
   pour le nom et la couleur des peintures. Prix en crédits (devise `13`).

Le résultat est figé dans un **instantané** (`rocket_league_shop_snapshots`, purgé après
14 jours) : une section « Boutique du jour » (les objets vendus plus d'un jour d'abord,
marqués « À la une », puis ceux de la rotation), puis une section par vitrine.

### Message

Un **embed** classique aux couleurs du serveur, puis les boutons de vitrine :

- titre « `<vitrine>` (`AAAA-MM-JJ`) », par exemple « Boutique du jour (2026-12-16) » ;
- champ « Fourchette de prix » : prix mini et maxi en crédits des objets de la vitrine
  (« 300 - 2 000 crédits », un seul prix s'ils coûtent tous pareil ; les prix inconnus et les
  autres devises sont ignorés, et le champ disparaît s'il ne reste rien) ;
- un champ d'expiration par groupe présent, en heure Discord `<t:…:f>` : « Expiration des objets
  à la une » (objets vendus plus d'un jour), « Expiration des objets du jour » pour le reste de la
  boutique du jour, « Expiration de la vitrine » pour les autres vitrines. L'objet qui part le plus
  tôt fait foi. Le libellé commence par « Expiration » : sur téléphone, « Objets du jour : expiration »
  se lisait comme un objet nommé « expiration » ;
- l'image de la vitrine (`attachment://boutique-rl-<section>-<page>.png`), une page par embed
  si la vitrine en compte plusieurs ;
- vignette : le logo The Ridge (`assets/profile-card/logo.png`, joint sous `the-ridge.png`) ;
- couleur `#55CCFC` (`DEFAULT_COLOR`), pied de page « The Ridge · Boutique Rocket League »
  avec l'heure du relevé (`takenAt`) sous le dernier embed.

Aucun nom ni logo d'un site ou d'un autre bot de boutique : branding The Ridge uniquement.

### Image

Rendue par Takumi (`rl-shop.card.ts` pour la mise en page,
`rl-shop.renderer.ts` pour le rendu, ~1 s), la même lib que les cartes `/me` : rien de
nouveau à installer dans l'image Docker. Grille de 4 cartes : vignette, badge de durée
(« 5 H », « 1 JOUR », « 3 JOURS »), nom, type et rareté, pastille de peinture, prix en
crédits, « +N objets » pour les packs. Au-delà de 16 objets, la section se découpe en
plusieurs images (6 au plus, sous la limite de Discord).

Identité visuelle du serveur, pas celle du jeu (`src/shared/visual-identity/`, partagée avec `/me` et
les cartes `/rl rank`, `/rl classement` et podium) : papier crème, en-tête posé à même le papier avec
étiquette bleue `#4DB2F0`, grand titre Anton penché et sommet entouré au feutre, cartes crème à bord noir
et ombre décalée, bandeau noir en pied avec le logo. L'art des objets reste sur une scène sombre avec le
halo de sa rareté ; un objet à la une prend une ombre bleue et l'étiquette « À la une ». Seules les
couleurs de rareté viennent du jeu.

Vignettes (`rl-shop.images.ts`) : l'image fournie par Prime (`ImageURL` du catalogue, l'art
des packs) si elle existe, sinon `Products/GetProductThumbnail` (JPEG 256 × 256, peinture
comprise), sinon un placeholder « Aperçu indisponible ». Les images sont gardées en mémoire
(120 au plus) : changer de boutique ne les retélécharge pas.

Prime ne connaît pas encore le nom de certains objets récents : ils s'affichent
« Nouveauté », avec « Nom pas encore connu · #id » sous le type.

### Boutons

Sous l'embed, un bouton par section (25 au plus), customId `rl:shop:<instantané>:<section>` ;
celui de la vitrine affichée est bleu et désactivé. Un clic relit l'instantané en base et
remplace l'embed (titre, fourchette, expirations, image) du même message (`deferUpdate` puis
`editReply`, pièces jointes remplacées) : rien n'est republié, Prime n'est pas rappelé, et les
boutons marchent après un redémarrage. Le dernier rendu de chaque section est gardé 10 minutes.
Un instantané purgé répond par un message éphémère.

Les messages publiés avant le passage à l'embed (texte + image en pièce jointe) ont les mêmes
customId : leur premier clic efface le texte et les convertit en embed.

### Repli

Si le rendu échoue, le même embed d'en-tête part sans image, suivi d'embeds listant les objets
(un champ par objet : pastille de rareté ou ⭐, nom, type, rareté, peinture, prix), et les mêmes
boutons. Il tient dans un seul message (10 embeds, 6 000 caractères) : au-delà, le pied de page
compte les objets non affichés. Si l'envoi lui-même échoue, la publication repart 15 minutes plus tard.

Le bouton « Publier maintenant » du dashboard publie tout de suite, sans compter comme la
publication du jour.

Piste pour plus tard : `Products/SearchProducts` pour la recherche.

## Ranks, classement, podium et rôles

### Ce que Prime renvoie vraiment (relevé du 2026-12-17)

| Route | Résultat avec notre jeton | Usage |
|---|---|---|
| `Resolver/ResolveUser` | ✅ `AccountID` (pseudo insensible à la casse), `Error.Type = InvalidPlayer` si inconnu | `/rl lier` |
| `Skills/GetPlayersSkills` | ✅ lot de `PlayerIDs`, `Result.Players[].Skills[]` | ranks, classement, rôles, relevés |
| `Skills/GetPlayerSkill` | ✅ mais une requête par joueur | non utilisé (le lot fait la même chose) |
| `Stats/GetStatLeaderboardValueForUser` | ✅ `Value` **en texte** (`"9537"`), une stat par requête | victoires et MVP |
| `Stats/GetStatLeaderboardValuesForUsers` (et `ValueForUsers`) | ❌ HTTP 500 `InvalidRouteResponse` : Prime rejette la réponse du jeu, dont `Value` est une chaîne | — |
| `Matches/GetMatchHistory` | ❌ `AccessDenied` (HTTP 200) | — |

Deux pièges dans `Skills` :

- `MMR` vaut le **Mu** brut (≈ 30), pas le MMR affiché en jeu. Le bot affiche
  `round(Mu × 20 + 100)` (`displayedMmr`) : 30,15 → 703, cohérent avec le tier renvoyé.
- `MatchesPlayed` vaut **toujours 0**, sur tous les comptes testés. Le nombre de matchs n'est
  donc pas disponible : il n'est affiché que s'il dépasse 0.

Tiers : 0 Non classé ; 1–3 Bronze I–III ; 4–6 Argent ; 7–9 Or ; 10–12 Platine ; 13–15 Diamant ;
16–18 Champion ; 19–21 Grand Champion ; 22 Supersonic Legend. Divisions brutes 0–3 → I–IV. Une
valeur inattendue reste visible (« Rang inconnu (23) », « Division (7) ») au lieu d'être
arrondie. Seuls Duel (10), Doubles (11) et Standard (13) sont suivis.

### Lien de compte

- `/rl lier pseudo:<Epic>` résout le pseudo exact (`ResolveUser`) et enregistre l'`AccountID`
  dans `rocket_league_links` (index uniques sur `discordId` **et** `accountId` : un compte Epic
  n'est lié qu'à un seul membre). Les requêtes utilisent toujours `Epic|<AccountID>|0`.
- La liaison prend aussitôt un premier relevé (ranks, victoires, MVP), qui sert de base au
  podium suivant, et pose le rôle de rank si les rôles sont activés. Relier le même compte garde
  son relevé ; en lier un autre l'efface. Ce choix est fait dans la même écriture que la liaison,
  d'après le compte stocké à cet instant : deux `/rl lier` simultanés ne gardent jamais le relevé
  d'un autre compte.
- `/rl delier` supprime le lien et retire le rôle de rank.
- `/rl lier` (à partir de l'enregistrement du lien) et `/rl delier` d'un même membre passent l'un
  après l'autre, dans une file en mémoire : un `/rl delier` lancé pendant le relevé initial attend sa
  fin, et le rôle qu'il retire n'est pas reposé ensuite.

### `/rl rank [membre]` et `/rl classement`

- `/rl rank` : carte image (Takumi, même moteur et même identité que la boutique et `/me`) avec
  avatar Discord, pseudo Epic, et pour chaque mode le badge, le rank, la division, le MMR et la
  série de victoires en cours ; en bas, le meilleur rank et les totaux de victoires et de MVP.
  L'embed (`#55CCFC`) reprend les trois ranks en champs, au cas où l'image ne se charge pas.
- `/rl classement` : les 5 meilleurs membres liés par mode (rank, puis division, puis MMR), en
  une seule requête Prime pour tout le monde. États vides : « Aucun membre classé dans ce mode »,
  « Aucun membre lié ».
- Badges : dessinés en SVG dans `rl-rank.badges.ts` (bouclier, emblème par palier, chevrons I–III),
  aucune image du jeu. Aperçu sans bot : `npm run preview:images -- --only rang,classement,podium`.
- Cache en mémoire : ranks 10 min, victoires et MVP 30 min. Deux `/rl rank` de suite
  n'appellent Prime qu'une fois.

### Podium du lundi

Activé au dashboard avec un salon (texte ou post de forum, *Joindre des fichiers* et *Intégrer
des liens* requis). Le cron passe toutes les 10 minutes ; le lundi à partir de **10 h (Paris)** :

1. relevé de chaque membre lié : un lot `GetPlayersSkills` (100 joueurs par requête), puis
   victoires et MVP joueur par joueur, **une requête toutes les 400 ms au plus** ;
2. différence avec le relevé de la semaine précédente, stocké sur le lien (`baseline`). Un relevé
   de plus de 8 jours n'est pas utilisé (podium manqué, compte lié il y a longtemps sans podium) :
   le membre repart de zéro la semaine suivante. Un compteur qui recule (reset) est ignoré ;
3. trois catégories, 3 places chacune :
   - **Les plus actifs** : victoires de la semaine (le seul volume disponible, voir plus haut) ;
   - **Plus grosse montée de MMR** : meilleur gain sur un des trois modes ;
   - **Meilleur taux de MVP** : MVP ÷ victoires de la semaine, avec un minimum de victoires
     (5 par défaut). Il remplace le « ratio de victoires » demandé : sans nombre de matchs ni
     historique, les défaites sont inconnues. Le MVP n'est attribué qu'au meilleur de l'équipe
     gagnante, donc le taux ne dépend pas du volume ;
4. le résultat est figé dans `rocket_league_podiums` (index unique sur la semaine ISO,
   `2026-W51`) **avant** tout versement, avec les relevés de la semaine ; ils remplacent ensuite
   ceux des liens (`baselinesSaved`), étape reprise au passage suivant si le bot s'arrête entre les deux ;
5. récompenses, puis publication : un embed et une image de podium (avatars, valeurs, gains).

Récompenses (RC, `mint` via `shared/economy/wallet.ts` → `UserService.updateUserMoney` →
`LogService.economy`) : 30 / 20 / 10 pour la montée de MMR et le taux de MVP, 15 / 10 / 5 pour
les plus actifs, réglables de 0 à 50. **Une seule récompense par membre et par semaine** : les
places sont servies de la plus grosse prime à la plus petite, et un membre déjà servi garde sa
place au podium (« Déjà récompensé ») sans toucher une deuxième prime. Le total versé est plafonné
à **150 RC par semaine** (`PODIUM_WEEKLY_BUDGET`) quelle que soit la grille : les plus grosses
primes passent d'abord, la dernière est réduite au reste du budget. Le plus actif ne peut
donc pas cumuler, et deux catégories sur trois ne dépendent pas du volume.

Ne paie jamais deux fois :

- chaque versement réserve d'abord `(semaine, membre)` dans `rocket_league_podium_rewards`
  (index unique, `paid: false`), puis passe `paid: true` une fois versé ; un redémarrage ou une
  deuxième instance ne repaie pas. Une réservation encore en cours ailleurs laisse le podium « à
  payer » ; restée en cours plus de 15 min (bot tombé pendant le versement), elle est tenue pour
  faite : perdue plutôt que doublée, avec un avertissement au journal ;
- un versement refusé libère la réservation, part au journal et est repris au passage suivant
  (10 min), même si le podium est déjà publié : l'état des versements (`rewardsPaid`) est
  indépendant de la publication. Après 6 passages en échec, les versements restants sont abandonnés
  (journal) ;
- un podium figé mais inachevé (relevés, versements ou publication) est repris à chaque passage,
  **quel que soit le jour**, pendant 7 jours : un bot arrêté du lundi au mardi termine le mardi ;
- un relevé n'est écrit sur un lien que si le compte Epic est toujours celui du relevé
  (filtre `discordId` + `accountId`) : deux `/rl lier` qui se chevauchent ne mélangent pas deux comptes ;
- la publication est réservée par une écriture atomique (`postedAt`) **avant** l'envoi : deux
  instances ne publient pas deux fois. Si Discord refuse, la réservation est levée et le podium
  déjà figé est republié au passage suivant (10 min), sans rappeler Prime ni repayer ; au bout de
  6 échecs, il est abandonné (journal). Si le bot tombe entre la réservation et l'envoi, le
  podium est perdu plutôt que doublé ;
- si Prime ne répond pas, qu'un membre lié manque dans la réponse Skills, ou qu'**une seule**
  statistique (victoires, MVP) manque, rien n'est
  figé ni payé et les anciens relevés restent : un podium partiel récompenserait les mauvais
  membres. Nouvel essai 10 min plus tard, puis 20, 40, 80, et toutes les 2 h au plus (en mémoire).
  Les erreurs passent par `describePrimeError` (jamais le jeton) ;
- une semaine où personne n'a joué ne publie rien.

Le bouton « Tester le podium » du dashboard poste un podium `[TEST]` calculé sur les données
actuelles : aucun versement, aucun relevé renouvelé, rien de figé.

### Rôles de rank

- Un rôle par palier (Bronze, Argent, Or, Platine, Diamant, Champion, Grand Champion, Supersonic
  Legend), **choisi au dashboard parmi les rôles existants** : le bot n'en crée aucun. Un palier
  sans rôle n'en donne pas.
- Le rôle suit le **meilleur rank des trois modes**. Un membre non classé ou délié perd son rôle
  de rank ; un membre lié dont Prime n'a rien renvoyé garde le sien.
- Synchro chaque jour à partir de 10 h (Paris), une fois par jour (`lastRankRolesDay`, réservé
  atomiquement), à la liaison, à la déliaison et par le bouton « Synchroniser les rôles ».
- Le bot ne touche qu'aux rôles de rank configurés. Sans la permission *Gérer les rôles*, ou si un
  rôle est au-dessus du sien, rien n'est modifié pour ce rôle : le problème s'affiche en rouge au
  dashboard et part au journal.

### Cadence des appels Prime (ranks)

| Appel | Quand | Volume |
|---|---|---|
| `ResolveUser` + relevé (1 lot + 2 stats) | `/rl lier` | 4 requêtes |
| `GetPlayersSkills` (lot) | `/rl rank` (cache 10 min), `/rl classement` (cache 10 min), rôles chaque jour | 1 par 100 membres |
| `GetStatLeaderboardValueForUser` | `/rl rank` (cache 30 min), podium du lundi | 2 par membre |

## Salon : texte ou post de forum

Les annonces et la boutique partent chacune dans un salon texte (ou d'annonces) **ou dans un post
de forum**. On stocke l'identifiant final : celui du salon, ou celui du fil du post
(`channelId`, `shopChannelId`). Un salon texte déjà configuré continue de marcher tel quel.

- Au dashboard, choisir un forum ouvre une seconde liste : ses posts actifs puis les 20 derniers
  archivés, et « ➕ Créer un post » (titre proposé « 🚀 Rocket League », message d'ouverture
  court ; si le forum impose une étiquette, la première est appliquée).
- À l'enregistrement, un salon **changé** est validé côté serveur : il existe, appartient au
  serveur, n'est pas un forum, et le bot peut y écrire. Un salon inchangé n'est pas revalidé :
  un ancien réglage ne bloque pas l'enregistrement du reste.
- Permissions vérifiées avant chaque envoi (`rl-channel.rules.ts`) : *Voir le salon*, puis
  *Envoyer des messages* dans un salon ou *Envoyer des messages dans les fils* dans un post,
  *Gérer les fils* si le post est verrouillé, *Joindre des fichiers* et *Intégrer des liens*
  pour la boutique (sans la seconde, Discord masquerait l'embed). Il en
  manque une : l'envoi échoue avec son nom dans le journal, et le dashboard l'affiche en rouge
  sous le salon.
- Un post archivé (forum inactif) est désarchivé juste avant l'envoi ; un échec est ignoré
  (avertissement au journal) et l'envoi est tenté quand même. Les boutons d'inscription et de
  boutique font de même avant de mettre le message à jour.
- Un identifiant de **forum** configuré (et non d'un post) fait échouer l'envoi avec une
  erreur explicite : le bot ne crée jamais de post de lui-même.

## Dashboard

Carte « Rocket League » de l'accueil (activation) et onglet dédié :

- annonces activées, salon ou post de forum, rôle à mentionner dans l'annonce ;
- ranks : nombre de membres liés, podium (activation, salon, victoires minimum, récompenses,
  podium de test, état du dernier podium), rôles de rank (activation, un rôle par palier, synchro
  immédiate, problème de permission) ;
- filtres par mode et par taille d'équipe (rien de coché = tout) ;
- test : annonce « [TEST] » à la demande (voir plus haut) ;
- boutique : activation, salon ou post de forum, heure de publication, publication immédiate ;
- alerte sous chaque salon si le bot ne peut pas y écrire ;
- état de la dernière synchro, horaires des synchros et prochaine synchro prévue, prochains
  tournois en base (estimés et annoncés signalés).

Réglages dans `GET/POST /api/admin/config` (`rocket-league`), état dans
`GET /api/admin/rocket-league` (dont `channels.reminders|shop` : nom, type, forum parent,
problème ; `syncTimes` et `nextSync`), posts d'un forum dans `GET|POST /api/admin/rocket-league/forums/:forumId/posts`, publication dans `POST /api/admin/rocket-league/shop/publish`,
test dans `POST /api/admin/rocket-league/test/announce`, podium de test dans
`POST /api/admin/rocket-league/podium/test`, synchro des rôles dans
`POST /api/admin/rocket-league/ranks/sync-roles`. Les réglages de ranks passent par
`rankSettingsPatch` (montants bornés, rôles validés).

## Risques connus

- Prime a un seul opérateur et l'accès se renouvelle chaque mois : si Prime ferme, la feature
  vit sur ses estimations une semaine, puis s'arrête.
- Les CGU d'Epic interdisent l'automatisation de leurs services : utiliser un compte Epic
  dédié au bot, jamais un compte personnel.
