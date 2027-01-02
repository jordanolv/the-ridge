# tcg.md — Le TCG, successeur de Peak Hunters

Suivi : issue #173, dont les chiffres d'origine (boosters de 3 cartes, 4 raretés, 1 carte contre 1 et
2 échanges par semaine) sont dépassés : ce fichier fait foi. L'Étape 1 pose le socle : données, atelier dans ⚙️ Admin → TCG, composant
`<TcgCard />` et bascule depuis Peak Hunters. L'Étape 2 est livrée en trois PR, sur les règles fixées
le 2026-12-23 :

1. raretés, types de boosters, boutique, ouverture dans l'Activity, annonce dans #📡・activité ;
2. booster hebdomadaire, fragments vocaux, monnaie et boosters des jeux, recyclage des doubles,
   coupure des sources Peak Hunters et ouverture de l'onglet à tous ;
3. échanges asynchrones et album par série.

**Tant que la bascule n'a pas commencé, Peak Hunters tourne comme avant.** L'onglet 🃏 Ridge TCG est
ouvert à tous ; avant l'activation il annonce seulement l'arrivée des cartes, et ses routes refusent
achats et ouvertures (`disabled`).

## Données

| Collection | Contenu |
|---|---|
| `tcg_config` | un document par `guildId` : `enabled`, `transitionStartedAt`, `transitionDoneAt`, `boosterPrice` (25, prix proposé à la création d'un booster), `cardsPerBooster` (5), `shopWeeklyLimit` (`null` = sans limite), `weeklyTradeLimit` (0 = sans plafond), gains (§ Gains), overlays globaux |
| `tcg_sets` | séries (`code` unique par serveur, 2 à 5 caractères), statut `draft` → `active` → `archived`, overlays de la série |
| `tcg_cards` | cartes, numéro unique par série, `fullArt`, `imageFocusY`, overlay propre à la carte |
| `tcg_assets` | illustrations et overlays en binaire dans MongoDB (survivent aux redéploiements, pas de volume) |
| `tcg_user_inventory` | cartes possédées, boosters par type, boosters de transition, fragments, reçus, `revision`, reçus d'ouverture des 8 derniers jours |
| `tcg_boosters` | types de boosters : séries tirées, statut `draft` → `active` → `retired`, prix (`null` = hors boutique), emplacements |
| `tcg_booster_purchases` | un achat par membre et `requestId`, bail de 30 s, étapes rejouables |
| `tcg_shop_weeks` | achats de la semaine par membre (`weekKey` du lundi, Paris) quand la limite est active |
| `tcg_booster_openings` | une ouverture par membre et `requestId`, cartes tirées avant l'écriture, état de publication |
| `tcg_trades` | une offre d'échange par membre et `requestId` : cartes offertes et demandées, statut, bail de règlement, `weekKey` dès l'acceptation sous plafond, sinon une fois conclue ; les tentatives bloquées par les garde-fous y restent (`blocked`) |
| `tcg_trade_quotas` | places hebdomadaires d'échanges par membre et `weekKey` quand `weeklyTradeLimit` est actif : ids des échanges conclus ou en règlement et heure de chaque réservation (`reservedAt`), TTL 60 jours |

Le prix par défaut d'un booster (25) est celui d'un Pack Falaise : cinq cartes à 5 (`shop.md` §4).

## Raretés

Les ids ne changent pas (pas de migration), seuls les libellés suivent l'échelle validée :

| Id | Libellé | Symbole | Rendu | Chance dans le slot chance (proposée) |
|---|---|:---:|---|---:|
| `common` | Commune | ● | classique | — |
| `uncommon` | Peu commune | ◆ | classique | 30 % |
| `rare` | Rare | ★ | classique | ~24 % |
| `holo` | Rare Holo | ★ | classique, illustration brillante | ~1/3 |
| `epic` | Ultra Rare | ★★ | full art | ~1/15 |
| `illustration` | Illustration Rare | ★★ | full art, scène sans cadre | ~1/25 |
| `legendary` | Illustration Spéciale | ★★★ | full art premium (membre mis en scène) | ~1/80 |
| `secret` | Secrète Or | 👑 | dorée, numéro hors série (`064/060`) | ~1/150 |

`printedTotal` d'une série ne compte pas les Secrètes Or : leur numéro dépasse le total imprimé.
Le mode par défaut d'une carte est full art à partir d'Ultra Rare ; l'atelier peut toujours le changer.

## Boosters

Un type de booster (⚙️ Admin → TCG → *Boosters et boutique*) tire dans les cartes des séries publiées
qu'il liste. Chaque emplacement porte des poids relatifs par rareté (`TcgBoosterSlot`), affichés en
chances dans l'atelier comme dans la boutique. Un booster contient toujours 5 cartes (`TCG_BOOSTER_CARDS`).
**Aucune rareté garantie hors booster exceptionnel** (choix de Jordan, 29/12/2026, qui remplace la Rare garantie
validée le 23/12) : un emplacement dont toutes les raretés pondérées sont Rare ou mieux (`TCG_GUARANTEE_CAP`) est une
garantie, refusée par le serveur pour un booster standard ou Archives (`tcgGuaranteeError`). Un booster sans garantie
peut donc s'ouvrir sans aucune Rare. Aucun pity.

Composition par défaut (`defaultTcgBoosterSlots`), **proposée, à arbitrer en jeu** : trois Commune / Peu commune
(70 / 30), un emplacement Peu commune / Rare (30 / 70), un slot chance (tableau ci-dessus). Hypothèse retenue pour
toucher le moins possible aux probabilités : seules des Rares deviennent des Peu communes, 30 % dans chacun des deux
emplacements qui en garantissaient une. Les chances des Holo et au-dessus par booster ne bougent pas. Conséquences :
1,4 Rare ou mieux par booster en moyenne au lieu de 2, et 9 % de boosters sans aucune Rare (0,3 × 0,3). Ce sont les
deux réglages à arbitrer (la part de Peu commune de l'emplacement 4 et celle du slot chance). Une rareté absente des
séries tirées retombe sur la plus proche, d'abord vers le bas : une série sans Commune ni Peu commune redonnerait une
Rare à coup sûr ; la boutique affiche les chances effectives (`effectiveTcgSlot`), pas les poids bruts.

Configurations existantes : un booster publié avant ce changement garde ses taux (figés). Il reste ouvrable, se
renomme et se retire, mais ne change pas de type sans respecter la règle ; l'atelier le marque « Rare garantie » et
demande de le remplacer. Un brouillon aux anciens taux par défaut doit les remettre à jour (« Taux par défaut ») avant
la mise en vente. Aucun booster n'est en production à ce jour.

- `standard` : booster d'une extension, reste en vente après la suivante ; `exceptional` : seul type qui garantit,
  par emplacement ; `archive` : anciennes saisonnières, taux plus faibles.
- Un booster en vente ou retiré ne repasse jamais en brouillon ; seul un brouillon se supprime. Un booster
  retiré n'est plus vendu mais ceux déjà possédés restent ouvrables.
- Les taux d'un booster publié sont figés : ceux déjà achetés s'ouvrent avec les chances affichées. Pour
  d'autres taux, créer un nouveau booster. Les séries tirées restent modifiables (le booster Archives
  accueille les anciennes saisonnières au fil du temps).
- Mise en vente refusée si aucune carte n'est tirable. Un booster possédé dont les cartes ont disparu reste
  affiché chez le joueur, non ouvrable tant qu'aucune carte n'est tirable.

### Achat (`POST /api/activity/tcg/boosters/buy`)

Clé `requestId` par clic, unique par membre en base. Étapes, chacune avec son reçu
`tcg-shop:<purchaseId>` : réservation hebdomadaire (si `shopWeeklyLimit`), débit `debitOnce`
(`users.debitReceipts`), crédit des boosters, journal `burn`. Fonds insuffisants : la réservation est
rendue. Un rejeu ou un double clic retrouve le même achat ; une erreur au milieu est reprise par
`TcgBoostersCron` (toutes les 5 s) après 10 s, sans double débit ni double crédit. Le bail est renouvelé
avant chaque étape : une exécution qui l'a perdu s'arrête avant d'écrire le journal. Après un `busy`,
l'Activity renvoie la même clé et la même quantité pour ce booster tant que l'achat n'est pas réglé. La limite boutique
est la seule limite : aucune autre source de boosters n'est plafonnée.

Dès la coupure de Peak Hunters, la boutique ne vend plus de packs ; dès l'ouverture du TCG
(`tcgGateway.tcgOpen()`), elle renvoie vers cet onglet : carte « Boosters du Ridge TCG » dans la Boutique de
l'Activity (`packsReplacedByTcg`), section et bouton `activity:open:tcg?section=boosters` dans `/shop` (texte seul
dans un fil, où l'Activity ne se lance pas). Entre les deux, cosmétiques seuls, aucun renvoi.

### Ouverture (`POST /api/activity/tcg/boosters/open`)

Clé `requestId` par clic. Les cartes sont tirées puis figées dans `tcg_booster_openings` avant toute
écriture d'inventaire ; l'inventaire est écrit en une mise à jour gardée par `revision` (stock −1,
cartes, reçu d'ouverture). Un rejeu rend la même ouverture, un crash est repris par le cron sans
nouveau tirage. Les reçus d'ouverture vivent 8 jours dans l'inventaire ; une ouverture encore en reprise
au-delà de 7 jours est refusée (`expired`) plutôt que réécrite à l'aveugle. Un clic renvoyé après une
réponse `busy` ou une coupure réseau garde la même clé : c'est un rejeu, jamais un second achat ou une
seconde ouverture. Un double reste un exemplaire de plus (`count`) jusqu'au recyclage (§ Gains). Un booster
au choix (`transitionBoosters` : bascule, lundi, vocal, jeux) s'ouvre dans un booster `standard` en vente
choisi par le membre, jamais dans un exceptionnel, un booster hors boutique ou retiré.

## Gains

Tout se règle dans ⚙️ Admin → TCG → *Boosters et boutique* → *Gains et boutique* (`PUT /tcg/config`,
patch strict, un champ inconnu est refusé). Aucune source n'est plafonnée sauf la boutique, aucun pity.
Les valeurs par défaut sont à valider en jeu.

| Source | Réglage (défaut) | Ce qui est crédité |
|---|---|---|
| Booster du lundi | `weeklyFreeBoosters` (1, 0 = coupé) | boosters au choix, à récupérer dans l'onglet, une fois par semaine (lundi, Paris) |
| Vocal | `voiceFragmentsPerHour` (4) | fragments à la fin de chaque session, au prorata des secondes actives |
| Fragments | `fragmentsPerBooster` (20) | un booster au choix par palier atteint, le reste est gardé |
| Jeux du midi | `gameBoosterChance` (10 %) | sur une victoire (la 1re place à l'Énigme), en plus de la monnaie : un booster au choix |
| Doubles | `duplicateFragments` (1 / 1 / 2 / 3 / 8 / 12 / 30 / 50 de Commune à Secrète Or) | fragments par exemplaire recyclé |

- **Booster du lundi** (`POST /api/activity/tcg/weekly/claim`) : reçu `tcg-weekly:<weekKey>` écrit dans
  la même mise à jour que le crédit. Un second clic de la semaine répond `already`.
- **Fragments → booster** : conversion dans la même écriture que l'ajout (pipeline `$mod` / `$floor`), donc
  jamais de fragments perdus ni de booster en double sur deux sessions simultanées.
- **Recyclage** (`POST /api/activity/tcg/duplicates/recycle`) : garde toujours un exemplaire de chaque
  carte, plus ceux réservés par un échange en cours (§ Échanges). Une seule écriture gardée par `revision`
  (cartes, fragments, boosters) ; relancer ne recycle rien de plus. L'aperçu de l'onglet et le recyclage
  partagent le même calcul (`planRecycle`). Les fragments par rareté s'enregistrent rareté par rareté :
  modifier l'une ne remet pas les autres à zéro. Avec `{ cardIds }` dans le corps (album : menu d'une carte
  ou sélection multiple), seules ces cartes sont recyclées, aux mêmes règles ; la confirmation affiche les
  fragments gagnés d'après `previewRecycle` (`tcg-selection.ts`).
- **Jeux** : la part Peak Hunters des récompenses (expéditions, fragments) est versée en monnaie au barème
  de la bascule (`mint`), en plus du gain d'argent habituel ; une victoire tire en plus la chance de booster.
  La participation ne tire rien.
- **Routes joueur** (`/api/activity/tcg/*`) : jeton Activity valide **et** membre de `GUILD_ID`
  (`requireActivityMember`), sinon 403. Un membre parti ne récupère plus le booster du lundi.

## Échanges

Onglet 🃏 Ridge TCG → *Échanges* (`section=trades`, badge du nombre d'offres reçues en attente) et *Album*
pour proposer : depuis son album (menu d'une carte ou sélection multiple, puis choix du membre et de ses
cartes) ou depuis l'album d'un membre (`section=album&user=<id>`). Le compositeur affiche l'équivalence au fil
de la sélection (`tradeBalance`, même règle que `checkTradeCards`). Routes `GET /api/activity/tcg/trades`, `POST /api/activity/tcg/trades`,
`POST /api/activity/tcg/trades/:id/accept|refuse|cancel|counter`. Cartes seulement, jamais de fragments ni
de monnaie.

- **Équivalence** (`checkTradeCards`) : 1 à 3 cartes de chaque côté, autant des deux côtés ; triées par
  rareté, chaque paire diffère au plus de `tradeRarityTolerance` (0 par défaut : même rareté). Une carte
  d'une série non publiée est refusée, une **Secrète Or** n'est jamais échangeable.
- **Réservation** : les cartes offertes d'une offre ouverte (`pending`, `accepting`, `failing`) sont
  réservées pour son auteur ; recyclage, aperçu des doubles et nouvelles offres les comptent. Deux offres
  simultanées sur la même copie : l'offre insérée en second se voit refuser (`overbooked`, ordre de
  création). Les cartes demandées ne sont pas réservées ; à l'acceptation, celles que le destinataire a
  déjà offertes ailleurs ne comptent pas.
- **Garde-fous anti double compte** (`tradeGuard`), vérifiés à l'offre et à l'acceptation, pour les deux
  membres : présents sur le serveur, arrivés depuis `tradeMinServerDays` (14 j), compte Discord de plus de
  `tradeMinAccountDays` (30 j). Une offre bloquée est enregistrée (`blocked`) et journalisée en `warning`,
  une fois par heure au plus pour un même auteur et un même destinataire ; le journal de l'atelier (⚙️ Admin → TCG → *Journal des échanges*) les liste avec les 100 derniers échanges.
- **Limites** : 5 offres en attente par membre. Pas de plafond hebdomadaire : `weeklyTradeLimit` vaut 0
  (illimité) ; s'il est réglé dans l'atelier, il compte les échanges conclus des deux côtés sur `weekKey`
  (lundi, Paris). Une acceptation prend d'abord une place chez les deux membres (`tcg_trade_quotas`, mise à
  jour conditionnelle sur la taille du tableau, membres dans l'ordre des ids) : deux acceptations simultanées ne
  dépassent jamais le plafond. Place refusée chez l'un, celle de l'autre est rendue ; échange `failed` ou acceptation
  perdue ou en erreur, les deux places sont rendues ; une place tenue par un échange clos, ou par une offre restée
  `pending` plus de 5 min après sa réservation (crash avant la prise de bail), est reprise à l'acceptation suivante. Une reprise par le cron garde la place et le `weekKey` de l'acceptation.
- **Expiration** : 72 h (`TCG_TRADE_TTL_MS`). Refusée à l'acceptation passé ce délai, puis passée en
  `expired` par `TcgBoostersCron`, ce qui libère les cartes.
- **Contre-offre** : le destinataire propose ses cartes contre d'autres ; l'offre d'origine passe en
  `countered` dans la même requête (si elle n'est plus ouverte, la contre-offre est annulée). Les cartes de
  l'offre d'origine restent réservées pour tout le monde sauf pour ce destinataire : sa contre-offre peut les
  redemander (`reservedExcept`), et l'album de l'auteur ouvert avec `?counter=<id>` les compte échangeables.
- **Règlement** : `pending → accepting` (bail de 30 s renouvelé après chaque étape ; chaque changement de
  statut exige le bail en cours, un règlement qui l'a perdu s'arrête), puis trois écritures
  idempotentes par reçu dans `tcg_user_inventory.receipts` : retrait des cartes demandées chez le
  destinataire (`tcg-trade:<id>:out`), échange chez l'auteur (`:swap`), dépôt des cartes offertes chez le
  destinataire (`:in`). Une carte demandée absente : `failed`, rien n'a bougé. Une carte offerte absente
  (recyclée entre-temps, par exemple) : `failing` est écrit **avant** de rendre les cartes au destinataire
  (`:back`), puis `failed`. Une reprise de `failing` vérifie d'abord le reçu `:swap` chez l'auteur : s'il est
  passé, elle termine l'échange (`:in`, `completed`) au lieu de rendre les cartes. Une panne au milieu est reprise
  par le cron à l'expiration du bail, les reçus empêchent tout double mouvement.
- **Notifications** : offre et contre-offre au destinataire, acceptation et refus à l'auteur, échec aux
  deux. En MP d'abord ; MP fermés : message dans le salon d'activité du Refuge (jamais le panneau) avec la
  seule mention du membre et un bouton « Voir mes échanges » (`tcg?section=trades`, pas dans un fil). Les
  deux impossibles : `warning` au journal, l'échange n'est pas touché.

## Album

`GET /api/activity/tcg/album[?userId=]` : séries publiées par `sortOrder`, chaque carte avec le nombre
possédé, le nombre échangeable (possédé moins réservé, 0 pour une Secrète Or), le nombre recyclable (`spare` :
échangeable moins un, Secrètes Or comprises) et son rendu seulement si
elle est possédée (les manquantes restent des emplacements numérotés). L'album d'un autre membre suit les
règles de la collection Peak Hunters : les deux membres doivent être sur le serveur, sinon c'est l'album
du joueur avec `notice: 'member-unavailable'`. `recycle` donne les fragments par rareté et le seuil d'un booster.

Un clic (ou un appui) sur une carte possédée l'ouvre en *Inspecter* (plein écran, inclinaison à la souris ou
au doigt, fiche de la carte). Clic droit, appui long ou Maj+F10 : menu posé à côté de la carte, sans la
couvrir (à droite, sinon à gauche, dessous ou dessus selon la place) avec *Inspecter*, *Recycler* (son
album), *Échanger* / *Demander en échange* et *Sélectionner*. *Sélectionner* (menu ou bouton) passe en mode
sélection : un clic coche ou décoche, une barre d'action recycle les doubles ou propose / demande un échange ;
le menu n'y garde qu'*Inspecter* et *Retirer de la sélection* / *Sélectionner*, pour ne jamais agir sur une
seule carte en perdant la sélection. Le menu reste sous la barre Discord du haut (zone sûre + `--discord-overlay`).

### Annonce dans #📡・activité

À la fin de la révélation, le front appelle `POST /api/activity/tcg/openings/:id/revealed` ; sinon
le cron publie après l'échéance (2,5 s par carte + 15 s). Salon : salon activité du Refuge, sinon son
repli, jamais le salon du panneau (`activityPublicationChannel`). Chaque tentative prend un bail et
envoie avec `nonce` + `enforceNonce` ; passé la fenêtre de déduplication de Discord (2 min) sans
confirmation, rien n'est renvoyé et l'échec est journalisé. Sans salon ou sans permission (*Voir*,
*Envoyer*, *Joindre des fichiers*), l'ouverture réussit et l'annonce est abandonnée.

## Images

- Type lu dans les octets (PNG, JPEG, WebP), jamais dans l'en-tête ou le nom : SVG et HTML sont
  refusés. 2 Mo au plus. Un overlay n'accepte que PNG ou WebP (transparence).
- `GET /api/tcg/assets/:id` est **public** (chargé par `<img>` sans jeton, comme les images relayées
  de l'Activity) : type revérifié à la lecture, `nosniff`, CSP `sandbox`, cache `immutable` (un id ne
  change jamais de contenu).
- Une illustration ou un overlay remplacé, ou la carte supprimée, est effacé s'il n'est plus référencé
  par aucune carte, série ni config.

## Générateur d'illustrations

⚙️ Admin → TCG → *Générateur d'illustrations* (`?view=admin&section=tcg&page=illustrations`). Gemini peint les
illustrations des cartes à partir des photos des membres, par la **Batch API** (tarif −50 %, résultat en 24 h au plus,
expiré à 48 h). Rien ne part sans confirmation du montant estimé, et une illustration n'est posée sur une carte que sur
demande.

### Configuration

| Variable | Effet |
|---|---|
| `GEMINI_API_KEY` | Clé de l'API Gemini (offre payante, facturation activée sur le projet Google). Lue **uniquement côté serveur**, envoyée en en-tête `x-goog-api-key`, jamais au front ni dans une URL. Absente : estimation possible, lancement refusé (503). |
| `TCG_ILLUSTRATION_PROVIDER` | `simulated` : fournisseur local gratuit (dégradés « SIMULATION », prêts au 2e passage du cron, perdus au redémarrage) pour le développement et le staging. `none` : coupe le générateur même avec une clé. Vide : Gemini si la clé est posée. |

Le modèle (`gemini-nano-banana-3` par défaut, version stable, fiche mise à jour en décembre 2026) et les tarifs se règlent dans l'atelier
(*Modèle et tarifs*), sans redéploiement. Tarifs Batch par défaut, relevés sur ai.google.dev/pricing le 2026-12-26 :
0,75 $ / M jetons en entrée (texte et images), 3,75 $ / M en sortie texte et réflexion, 15 $ / M en sortie image, soit
0,0168 $ une image 1K (1 120 jetons), 0,0252 $ en 2K (1 680), 0,0567 $ en 4K (3 780). Une image de référence est
comptée 1 120 jetons, le texte 800, la réflexion 1 500 : ce sont des estimations prudentes, à ajuster d'après le coût
réel affiché sur chaque image.

### Données (privées)

| Collection | Contenu |
|---|---|
| `tcg_illustration_studios` | un document par serveur : thème de l'extension, style, scènes, tenues, décors, ambiance par rareté, modèle et tarifs, références de style |
| `tcg_illustration_subjects` | un membre par serveur : nom affiché, consentement (version, admin qui l'a confirmé, date), photos |
| `tcg_illustration_files` | photos, références de style et images générées, en binaire ; **jamais** dans `tcg_assets` ni sur la route publique |
| `tcg_illustration_lots` | un lot par serveur et `requestId` : plan, estimation figée (tarifs compris), auteur |
| `tcg_illustration_items` | une image par combinaison : texte envoyé figé, références figées, tentative, statut, coût réel, association |
| `tcg_illustration_submissions` | un lot Gemini (`batches/…`) : nom `the-ridge-tcg-<id>`, images envoyées, bail, prochain relevé |

### Règles

- **Consentement** : un membre n'a de photos qu'après la case d'accord cochée par un admin (texte versionné,
  `TCG_ILLUSTRATION_CONSENT_VERSION`) ; l'admin et la date sont enregistrés. 4 photos au plus (limite de Nano Banana 3
  pour garder un personnage), 3 références de style. À l'import, chaque image est décodée puis réencodée en JPEG
  (orientation appliquée, EXIF et GPS retirés, 1 536 px au plus) ; SVG et HTML refusés, 10 Mo au plus.
- **Retrait d'un membre** : photos effacées, demandes en file annulées, images non associées effacées ; une image arrivée
  pendant le retrait est rattrapée (écritures rejouées sur l'état relu). Les cartes qui montrent encore une de ses
  illustrations (toutes celles reçues par « Autre carte », `assignedCards`) gardent leur image et sont listées par nom dans
  l'atelier pour être remplacées à la main. Ses images ne peuvent plus être validées ni associées. Un lot déjà parti chez
  Google ne peut pas être rappelé : ses images sont écartées à l'arrivée.
- **Fichiers** : `GET /api/activity/admin/tcg/illustrations/files/:id`, admin seulement, `no-store`, `nosniff`, CSP
  `sandbox`. Le front les charge en `fetch` avec le jeton puis les affiche en `blob:`.
- **Texte envoyé** (`buildIllustrationPrompt`) : thème, style, scène, tenue, décor, ambiance de la rareté, plus des
  règles fixes : peinture de montagne, ressemblance gardée (visage, peau, cheveux, lunettes, sans embellir), cadrage
  standard 5:4 (fenêtre du cadre) ou full art 2:3 (bas de carte calme pour les textes), **ni cadre, ni texte, ni logo, ni
  effet holo ou doré** : le jeu les ajoute. Le nom du membre n'est jamais envoyé. Sans membre, aucune personne
  reconnaissable. Le texte exact est visible sous chaque image.
- **Lots** : combinaisons membres × scènes × tenues × décors × raretés × cadrages × variantes, plafonnées par « Images par
  lot » (120), comptées sans être construites : seules les images demandées sont générées. Le pilote prend `pilotSize`
  images (4) à tour de rôle entre les membres. L'estimation est recalculée au serveur à la création : un montant confirmé
  différent est refusé (409), sans confirmation 400.
- **Annulation** : la soumission passe en `cancelling` jusqu'à ce que Google confirme (`batches/…:cancel`, nom retrouvé
  par `GET /v1beta/batches` s'il manque). Annulé pendant la création, le lot distant est annulé dès que Google rend son
  nom. Un échec est réessayé par le cron (délai croissant, 20 essais) avec un `warning` au premier ; au-delà, l'atelier
  affiche « annulation non confirmée » et le journal demande de vérifier dans Google AI Studio. Pas de régénération dans
  un lot annulé.
- **Envoi** (`TcgIllustrationsCron`, toutes les 30 s) : les images en file sont groupées en lots Gemini inline de 50
  demandes et 18 Mo au plus (limite de 20 Mo). Chaque lot est enregistré **avant** l'appel ; si la réponse se perd, le
  passage suivant le retrouve par son nom dans `GET /v1beta/batches` au lieu de le recréer. Le bail (10 min) dépasse
  l'envoi le plus lent ; si un passage repris après le bail crée quand même un second lot, celui dont l'écriture est
  perdue est annulé chez Google aussitôt (`warning` si l'annulation échoue). 400 / 401 / 403 / 404 ou 5
  échecs : images en échec, `warning` au journal. Relevé toutes les 60 s ; une image se règle une seule fois (statut,
  tentative et lot vérifiés dans l'écriture), une erreur sur une image n'empêche pas les autres.
- **Revue** : valider, refuser, régénérer une seule image (nouvelle tentative avec le catalogue actuel, coût confirmé,
  double clic sans effet ; l'ancienne image reste jusqu'à l'arrivée de la nouvelle).
- **Association** : une image validée est convertie en WebP (≤ 2 Mo), enregistrée comme illustration de carte
  (`tcg_assets`) et posée sur la carte choisie. Le statut de la série ne change jamais ; une carte d'une série publiée
  demande une confirmation de plus (409 sinon). Rejouer l'association ne crée pas de seconde illustration.
- Aucun mouvement d'argent du jeu : les coûts sont ceux du compte Google, en dollars, affichés dans l'atelier.
- Tests : fournisseur factice et photos fictives uniquement (`testing/tcg-illustration-fakes.ts`), aucun appel réseau ;
  E2E `activity/e2e/tcg-illustrations.mjs` sur l'aperçu.

## Overlays

Un cadre se remplace par un PNG transparent 5:7 ou par du CSS (`tcg_styles`, un document par serveur ×
portée × propriétaire × rareté × mode). Ordre : PNG de la carte, CSS de la carte, puis série, puis global,
pour la rareté et le mode (`classic` / `fullArt`) de la carte ; à portée égale, le PNG passe avant le CSS
(`resolveTcgFrame`, `src/features/tcg/tcg-style.ts`, partagé avec le front). `hideText` masque titre, lore
et numéro quand le PNG les contient déjà.

Le CSS s'édite dans ⚙️ Admin → TCG → *Overlays CSS* (`?view=admin&section=tcg&page=styles`,
`PUT /api/activity/admin/tcg/styles`, `css: null` retire le style), avec le vrai `<TcgCard />` en aperçu
à chaque frappe. `scopeTcgStyle` le valide au serveur comme au front et préfixe chaque sélecteur par
`.tcg-card .tcg-card__body[data-tcg-style="<clé>"]` ; toute carte porte `contain: layout paint style`, le brouillon et le jeu passent par le même rendu.
Refusés : règles `@`, `url()`, `image()` et toute fonction qui charge une ressource, antislash, `<`, `&`,
sélecteur ouvert par `+` ou `~`, 20 000 caractères au-delà. Les parties visées sont les attributs
`data-tcg` du composant (`cadre`, `fenetre`, `bandeau`, `titre`, `cartouche`…) ; le CSS de départ
(`tcg-style-presets.ts`) reproduit le cadre actuel au pixel près.

## Bascule Peak Hunters → TCG

`POST /api/activity/admin/tcg/transition` (confirmation obligatoire), refusée sans série active avec au
moins une carte ou sans booster standard en vente avec des cartes à tirer (`isTcgPlayable`) : sans lui, les
boosters au choix (bascule, lundi, vocal, jeux) ne s'ouvriraient nulle part. L'onglet affiche alors au joueur
ses boosters au choix en réserve. Pour chaque membre qui a un stock, une montagne ou déjà un reçu :

1. Packs, expéditions et fragments sont **figés et remis à zéro en une écriture** sur `user_mountains`
   (`stockConversions`, reçu `tcg-transition:<guildId>`) ; les montagnes restent pour l'album.
2. Leur valeur est versée en `mint` par `mintOnce` avec le même reçu.
3. Un booster de transition est crédité s'il a au moins une montagne, reçu dans `tcg_user_inventory`.

Relancer reprend sans rien verser deux fois : une étape déjà faite rend son résultat figé. Le TCG n'est
activé (`enabled`, `transitionDoneAt`) qu'une fois tous les membres passés. Le parcours complet est joué sur
une vraie Mongo avec des données fictives (`repositories/tcg-transition.mongo.test.ts`, en CI) : refus sans
booster en vente, conversion, reprise après un versement en échec, relance sans double versement.

**Coupure de Peak Hunters.** Avant la première conversion, la bascule écrit `transitionStartedAt` puis
attend 11 s, le temps que le cache de l'interrupteur (`TCG_SWITCH_CACHE_MS`, 10 s) expire : aucun crédit
ne peut plus tomber dans un stock déjà converti. Dès ce moment (`tcgGateway.peakHuntersRetired()`,
`src/shared/tcg/`) :

- spawns, raids, montagne du jour en vocal et fragments Peak Hunters s'arrêtent : un spawn publié avant ne
  se revendique plus, un raid déjà lancé verse sa montagne en monnaie au lieu de la débloquer ; le vocal
  donne des fragments TCG une fois le TCG activé, et entre les deux sa part est versée en monnaie ;
- toute récompense en expéditions, packs ou fragments (jeux, daily, anniversaire, soirées, quiz) est versée
  en monnaie au barème ci-dessous ; Noël et rattrapage du quiz convertissent leur part avec le reçu
  `<reçu>:tcg`, sauf si le reçu Peak Hunters était déjà consommé (ce stock relève de la migration) ;
- la boutique ne vend plus de packs, `/give-expedition` et les actions du dashboard (don d'expéditions,
  spawn forcé) répondent que Peak Hunters est désactivé ;
- l'onglet Peak Hunters de l'Activity n'affiche plus que la collection, avec un bandeau.

### Barème (calé sur la boutique, `shop.md` §4)

| Stock | Valeur |
|---|---:|
| Pack Sentier / Falaise / Sommet | 15 / 25 / 45 (prix boutique) |
| Expédition Sentier / Falaise / Sommet | 5 / 5 / 25 |
| Fragments | 5 pour 20, arrondi à l'unité inférieure par membre |

Une carte vaut le prix d'un Sentier divisé par ses cartes (5). Une expédition vaut la dernière carte du
pack de son palier : prix du pack moins ses cartes Sentier (Falaise 25 − 4 × 5, Sommet 45 − 4 × 5).
Les prix sont lus dans le catalogue de la boutique et `FRAGMENTS_PER_EXPEDITION` : les changer change
le barème.
