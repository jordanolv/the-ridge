# kickoff.md — Rocket League, module de l'Arène

Tournoi Rocket League 1v1 simulé, sur une semaine, dans l'Activity : chaque membre crée un
pilote, l'inscrit, et le regarde jouer. Aucun compte Rocket League n'est nécessaire. C'est la
première discipline de l'Arène (`docs/arena.md`) : id `rocket-league`, alias `kickoff` en base.

- Activity : sous-onglet `🏆 Arène` de l'onglet Rocket League
  (`?view=rocket-league&section=kickoff`, lien inchangé), mise en avant sur l'Accueil pendant une édition.
- Admin : section `Arène` de `⚙️ Admin`, discipline Rocket League.
- Code : `src/features/arena/modules/rocket-league/` (moteur, pilotes, bots, réglages), socle dans
  `src/features/arena/`, front dans `activity/src/components/arena/modules/rocket-league/`.
- Suit le module Rocket League : `FEATURE_ROCKET_LEAGUE=false` coupe aussi la discipline (onglet, API, cron).

Le texte ci-dessous décrit le format historique (préréglage *Suisse → double élimination*) ; depuis
l'Arène, le format se compose dans l'admin et n'importe quel préréglage s'applique à Rocket League.

## Format

Format RLCS, sur 8 ou 16 pilotes (complétés par des bots) :

1. **Phase suisse** (`bracket/swiss.ts`) : 3 victoires qualifient, 3 défaites éliminent, 5 tours au
   plus, la moitié des pilotes passe. Tour 1 : tête de série *i* contre *i + N/2* (les inscrits,
   placés en tête, affrontent d'abord des bots). Ensuite, appariements à bilan égal, le mieux
   classé du groupe contre le moins bien classé (classement : bilan, différence de manches,
   tête de série), **en évitant les rematchs**. Les tours 4 et 5 peuvent croiser deux groupes voisins pour
   éviter un rematch : à ce stade tout appariement garde autant de qualifiés que d'éliminés. À 16,
   aucun rematch. À 8, environ **une édition sur deux** en contient un (218 sur 400 tirages) : avec si
   peu de pilotes par groupe de bilan, aucun appariement des derniers tours ne l'évite, c'est le
   format et pas un bug.
2. **Double élimination** (`bracket/playoffs.ts`) des qualifiés, têtes de série d'après le Swiss
   (3-0, puis 3-1, puis 3-2) : upper bracket, lower bracket où tombe chaque perdant de l'upper,
   puis grande finale (vainqueur upper contre vainqueur lower). Avec l'option *reset*, si le
   vainqueur du lower gagne la grande finale, une seconde série décide.

Séries réglables phase par phase dans le constructeur de formats de l'admin (BO1 à BO7).

Durée des manches (`config.gameSeconds`) : 2 min 30 (défaut) ou 5 min de temps réglementaire, prolongation
en plus. Le tirage se joue sur cette durée, avec les mêmes coefficients : à 2 min 30, environ 4 buts par
manche au lieu de 7,7, un favori un peu moins sûr (64 % au lieu de 68 % pour 7 partout contre 6 partout) et
une prolongation sur cinq au lieu d'une sur huit. On ne comprime pas un tirage de 5 min dans 2 min 30 : la
physique ne place pas 7 buts dans ce temps, la manche déborderait d'une minute sur un chrono à 0:00. Une
édition enregistrée sans ce champ garde 5 min (`editionFormatConfig`), même en cours.

Les matchs sont regroupés en **passages** (`edition.rounds`, un par horaire) : chaque tour de Swiss,
puis chaque groupe de matchs de playoffs jouables en même temps (ex. « Demies upper + Lower · tour 1 »).
À 16 pilotes : 5 passages de Swiss et 7 de playoffs (reset compris), soit 6 jours à 2 passages par
jour (18 h et 21 h par défaut, jusqu'à 4 heures réglables dans l'admin). À 8 : 10 passages.

Le passage du reset est toujours planifié et se résout à son heure, joué ou non : ni le
calendrier, ni l'annonce Discord, ni le statut de l'édition ne trahissent l'issue de la grande finale.

Ids de matchs : `s<tour>m<n>` (Swiss), `u…` (upper), `l…` (lower), `gf` et `gf-reset`. Chaque place
d'un match indique d'où vient son pilote (`from` : vainqueur, perdant ou suite d'un match joué) ;
c'est ce lien que l'anti-spoiler suit. Les éditions d'avant le Swiss (élimination directe,
`r<tour>m<n>`) restent lisibles : `withLegacyDefaults` leur rend ce lien. Une telle édition encore en
inscription au déploiement garde son format (`format` absent en base = `'single'`) et sa taille, 32
comprise (`legacyFormatConfig`) : à la clôture, `drawEdition` la tire en élimination directe comme en V1
(BO3, finale en BO5), jamais en Swiss.

## Déroulé d'une édition

| Étape | Quand | Ce qui se passe |
|---|---|---|
| `registration` | lancement depuis l'admin | inscriptions ouvertes, salon du tournoi créé, annonce Discord |
| `running` | à la clôture choisie | tirage du Swiss, complété par des bots, et squelette des playoffs |
| passage *n* | à partir du lendemain de la clôture, aux heures des passages (Paris) | tous les matchs du passage sont simulés ; le tour de Swiss suivant est apparié, ou les playoffs remplies |
| `awards` | après le dernier passage | 24 h pour regarder la finale avant la remise des prix |
| `finished` | 24 h après le dernier passage | récompenses versées, champion annoncé |

Le cron (`*/5 * * * *`) rattrape les passages en retard : un bot arrêté deux jours joue les passages
manqués au redémarrage. Une finale jouée en retard repousse la remise des prix à 24 h après
son passage réel : le champion n'est jamais annoncé dans la foulée. Les écritures d'édition sont optimistes (`revision`) : un clic admin
« Forcer l'étape suivante » pendant un passage du cron ne joue pas un passage deux fois.

Sans inscrit à la clôture, l'édition est annulée. Un seul inscrit suffit : il affronte des bots.

**Une édition récompensée par semaine au plus** (`economy.md` §6) : un lancement avec des
récompenses est refusé moins de 7 jours après le précédent lancement récompensé
(`createdAt`). Une édition annulée ne compte pas ; une édition à 0 récompense passe toujours
(utile pour tester sur staging).

La récurrence (désactivée par défaut) relance une édition 7 jours après le lancement de la
précédente, quelle que soit son issue (terminée, annulée faute d'inscrits ou depuis l'admin),
dès qu'aucune n'est en cours, avec les réglages du dernier lancement et le nombre de jours
d'inscription choisi. C'est le cron qui la déclenche, jamais *Forcer l'étape suivante* ; l'admin
affiche la prochaine relance. Annuler n'arrête pas la récurrence : il faut la couper.

Tant que la nouvelle édition n'a pas de tableau, l'API renvoie à part la dernière édition
terminée (`board`) : son tableau, ses replays et ses classements restent consultables pendant
les inscriptions suivantes. Les routes de replay et de révélation prennent l'id d'édition.

## Pilote

5 stats (Tir, Aérienne, Bump / Démo, Défense, Vitesse / Kickoff), **30 points**, de 1 à 10
chacune — vérifié côté serveur (`parseProfileInput`). Archétypes 1 clic : Buteur, Voltigeur,
Démolisseur, Muraille, Polyvalent.

Voiture : 7 carrosseries rangées par grandes familles de gabarit — Octane et Fennec (gabarit
Octane), Dominus, Plank, Breakout, Hybrid, Merc —, 12 couleurs et 6 décors (`DECALS`). Les noms
servent d'étiquettes : **les modèles sont originaux**, des profils low-poly décrits dans
`activity/src/components/kickoff/car-models.ts` et extrudés par three.js. N'importer aucun
modèle, texture ou mesh extrait du jeu ou d'une source non libre.

Le gabarit pèse un peu sur la simulation (`HITBOX_TRAITS`) : un bonus d'un demi-point compensé
par un malus d'un demi-point, l'Octane sert de référence. Le test `aucun gabarit ne domine`
garde chaque duel de gabarits, à pilote égal, entre 42 et 58 %. Les anciennes carrosseries
(`fleche`, `bloc`, `raie`, `chamois`) sont converties à la lecture (`withCarDefaults`), pour les
inscriptions comme pour le tableau ; une carrosserie inconnue qui passerait quand même compte comme
une Octane, côté moteur comme côté rendu (`carModel`). Les noms Octane, Fennec, etc. sont gardés à
dessein : ce sont les **libellés de famille** que les joueurs reconnaissent.

Le pilote est gardé d'une édition à l'autre. Le modifier pendant les inscriptions met à jour
sa fiche dans le tableau ; après le tirage, la fiche inscrite est figée.
Inscription, désinscription et mise à jour de la fiche sont des écritures atomiques gardées
(statut `registration`, place libre, membre absent) : une rafale de clics à l'annonce ne
dépasse pas le tableau et ne finit pas en erreur.

## Moteur

`engine/match-engine.ts`, pur et déterministe : graine = `hash(édition, match)`, une manche par
graine dérivée. Même édition, mêmes pilotes → mêmes actions, mêmes scores, mêmes
prolongations pour tout le monde. Les replays sont **stockés** (`kickoff_games`) au moment du
tour : un changement du moteur ne réécrit pas les matchs déjà joués.

Le moteur produit des images clés (balle, voitures) et des événements (kickoff, tir, arrêt,
démo, but, prolongation) avec le commentaire du caster. Depuis `ENGINE_VERSION = 2`, chaque image
clé porte aussi qui a touché la balle (`touch`) et le geste de chaque voiture sur le segment
(`act` : boost, saut, flip, aérienne, démo). Ces gestes sont tirés d'un second générateur
(`flair`) : ils ne consomment rien du générateur des résultats. Les buts d'un duel ne bougent
donc pas entre v1 et v2 tant que les traits de gabarit ne s'en mêlent pas : une édition lancée
en v1 (`edition.engineVersion`) se joue jusqu'au bout sans eux (`simulateSeries(…, engineVersion)`),
même avec les carrosseries converties.

### Moteur physique (v3)

Depuis `ENGINE_VERSION = 3` (`PHYSICS_ENGINE_VERSION`), les nouvelles éditions sont jouées par
`engine/physics/`. Les éditions v1 et v2 restent sur le moteur scripté (`ScriptedMatch`) et se
relisent à l'identique. Le v2 posait balle et voitures image par image, indépendamment, et le
client lissait la balle (accélération, freinage, arc) : elle partait seule, loin de toute voiture.

- **Le v3 rejoue le tirage du v2.** `simulateGame` joue d'abord la manche scriptée (même graine,
  mêmes pilotes), puis `physics/director.ts` la met en scène par de vrais contacts : ses buts
  (camp, style, temps réglementaire ou prolongation) forment un `GoalSchedule` (`physics/schedule.ts`).
  Hors de ces buts, une action se termine en arrêt, tir manqué, dégagement ou démo, jamais en but.
  L'équilibrage du v3 est donc celui du v2 (buts par manche, prolongations, favoris) ;
  `simulateOutcome` rend le score sans la physique.
- Un but imprévu (déviation, ricochet) est compensé : un but est ajouté au programme pour l'autre
  camp. Vainqueur, écart et prolongation restent ceux du tirage ; le score exact diffère dans
  ~7 % des manches. En prolongation, le premier but reste décisif, même imprévu.
- Balle (`physics/ball.ts`) : trajectoire analytique, gravité 9, rebond 0,6 et adhérence 0,88 sur
  sol, murs, pans coupés, plafond (20) et filets, frottement de roulement 2,6.
- Voitures (`physics/route.ts`, `physics/car.ts`) : chemins de Dubins à rayon de braquage croissant
  avec la vitesse, accélération et freinage bornés, sauts, flips et aériennes balistiques. Une
  voiture qui longe un mur y glisse (sa vitesse perd la composante vers le mur).
- `physics/reach.ts` cherche l'instant de contact, `physics/timeline.ts` détecte chaque contact,
  prévu ou non (déviation, pincement entre deux voitures ou contre un mur), par dichotomie. **La
  balle ne change de vitesse qu'au contact d'une voiture (centres à 3,7, hitbox comprise) ou d'une
  surface.** Après une touche, la même voiture ne peut pas retoucher la balle pendant 0,12 s, sauf
  si elle a rebondi entre-temps : une balle qui revient d'un mur ne traverse pas la voiture.
- Une action introuvable (40 essais) devient une perte de balle, jamais une erreur ; une balle
  immobile hors d'atteinte est poussée par la voiture. Le but forcé de fin de prolongation
  réessaie puis valide le but.
- Images clés : une par seconde plus une à chaque contact, rebond, décollage et atterrissage, avec
  `bv` (vitesse de la balle) et `kin` (`[vx, vy]` au sol, `[vx, vy, z, vz]` en l'air) par voiture.
  Positions au centième, vitesses au dixième : ~105 Ko par manche, ~28 Ko envoyés car
  `GET /matches/:id` répond en gzip. Le replay porte `engine: 3`.
- Coût : ~0,15 s par manche contre ~3 ms en v2. Le tour est simulé par un générateur
  (`resolvingStep`) : le cycle de vie (`runYielding`) rend la main à la boucle d'événements après
  chaque manche, le bot ne gèle pas pendant les 2 à 3 s d'un tour à 16.
- `engine/physics/physics-engine.test.ts` rejoue 240 manches : la balle suit la gravité ou le
  roulement entre deux images, ne change de vitesse qu'au contact d'une voiture à portée de hitbox
  ou d'une surface, ne traverse jamais une voiture à l'affichage, le replay affiché colle à sa
  trajectoire, et chaque manche donne le vainqueur et la prolongation du tirage v2. Il doit rester vert.

`engine/motion.ts`, pur lui aussi, transforme les images clés en poses 3D, en effets (but, démo,
arrêt, touche) et en ralenti autour des buts. Replay v3 (`motion-physics.ts`) : balle exacte entre
deux images (accélération constante), voitures en Hermite sur leurs vitesses, cap tiré de la
vitesse, flips et aériennes d'après le décollage. Replay v1/v2 (`motion-legacy.ts`) : splines,
gestes déduits si absents, hauteurs ×0,8 comme avant. Front 2D et 3D lisent les mêmes poses :
tout le monde voit le même match.

### Replay 3D

`activity/src/components/arena/modules/rocket-league/stage-alpine/` (three.js, chargé à la demande par
`ReplayPlayer`) : stade alpin enneigé, véhicules et ballon originaux, public et sapins instanciés, panneau
de score, traînées de boost, effets de but, d'arrêt, de touche et de démolition (éclair, poudreuse, onde,
puis onde aux couleurs de l'équipe à la réapparition, repérée par `demolitions.ts`), ralenti sur les buts,
sous-titres du caster.

- **Caméras** (`camera-rig.ts`) : Retransmission (`broadcast-camera.ts`, tribune côté touche, anticipation
  du ballon, plan de but), Ballcam et Carcam sur le joueur choisi. Changer de caméra ou de joueur suivi
  fait un fondu de 0,6 s ; voiture suivie démolie : la caméra attend sur place et coupe à la réapparition.
  Les caméras embarquées restent entre les murs latéraux et au-dessus du sol.
- **720p** (`viewport.ts`) : le canvas ne dépasse jamais 1280×720 (grand côté ≤ 1280, petit côté ≤ 720),
  quel que soit l'écran ou sa densité. Qualité `haute` (MSAA, ombre portée 1024 px, plus de public et de
  neige) sur un PC, `eco` (sans ombre ni MSAA, un pixel par pixel CSS) sur mobile, sur 4 cœurs ou 4 Go et
  moins, ou sur un rendu logiciel (SwiftShader, llvmpipe). En `haute`, si le p95 dépasse 55 ms ou la
  moyenne 40 ms sur 120 images, le stade est reconstruit en `eco` pour la session.
- Repli 2D automatique sans WebGL, à la perte du contexte ou si un rendu lève, et bouton 2D / 3D
  (mémorisé sur l'appareil). Le démontage (fin de manche, changement de match, passage en 2D ou en `eco`)
  libère géométries, textures, ombre et contexte ; en dev, un reste sur le GPU est signalé en
  `console.error`, ce qui fait échouer `e2e/kickoff.mjs`.
- `stage/` ne garde que le repli 2D (`canvas-2d.ts`), le contrat `renderer.ts`, la détection WebGL et la
  platine du garage (`turntable.ts` + `car-mesh.ts`).

Les tests navigateur tournent sur le runner GitHub (`e2e/kickoff.mjs`, SwiftShader : qualité `eco`,
canvas ≤ 720p, caméras, perte de contexte, repli sans WebGL), jamais sur le VPS.

Équilibrage : le rendement des stats est concave (racine), donc se spécialiser coûte. Le test
`aucun archétype ne domine` garde chaque duel d'archétypes entre 35 et 65 % de victoires ;
toute retouche des coefficients doit le laisser vert. Lui et le test des gabarits (42 à 58 %)
tournent sur le v2 et sur le v3 via `simulateOutcome` : le v3 rejouant le tirage du v2, c'est
`physics-engine.test.ts` qui vérifie qu'il en garde le vainqueur.

## Anti-spoiler

Activé par défaut, réglable par membre (`kickoff_viewers`). Le masquage est fait **par l'API**,
pas par le front : un match joué non vu n'expose ni score, ni vainqueur, ni manches, et la place
qu'il alimente reste « cachée » au match suivant. `GET /matches/:id` et `POST /reveal` refusent
(`hidden`, 409) un match dont un pilote vient d'un match pas encore vu : les ids sont prévisibles.

Swiss : un tour n'est lisible qu'une fois vus les matchs précédents de ses pilotes. L'API omet
les matchs dont les deux pilotes sont cachés (`concealed` sur le tour) et n'expose le bilan d'un
match (`pool`) que si les deux pilotes sont visibles. Le classement du Swiss compte, pour chaque
pilote, ses matchs vus d'affilée depuis le tour 1 (`behind` : il en reste à regarder). Le reset
de grande finale reste « à venir » tant que la grande finale n'est pas vue : qu'il soit joué ou
non, il se présente pareil. Réactiver l'anti-spoiler remasque tout depuis le début de l'édition, matchs
déjà vus et finales des éditions passées compris (`conceal('all')` sur `kickoff_viewers`) ; « Remasquer tout »
(`POST /conceal`) fait de même pour l'édition affichée sans couper le filtre. Les classements ne comptent que
les matchs révélés, le Hall of Fame cache le champion d'une finale non vue. Regarder un replay jusqu'au bout (ou
« Révéler le résultat ») révèle le match ; « Tout révéler » demande une confirmation. Ce réglage ne concerne que
l'Activity : les cartes Discord et leur bouton « Révéler les résultats » suivent leur propre calendrier.

Dans Discord, aucun score, même sous spoiler : un message de passage ne donne que le code et le tour de
chaque match (`S2.3 · Swiss · tour 2`) et son bouton *Replay*, le résultat se découvre dans l'Activity.
Pas d'affiche non plus : qui joue un tour de Swiss ou de playoffs trahit les tours d'avant. Seuls le
premier tour du tirage (affiches) et la remise des prix, qui nomme le champion 24 h après la finale, nomment
des pilotes. Le reset garde son bouton même s'il n'est pas joué. Une édition sans salon (voir plus bas)
garde les annonces d'avant, sans aucun score non plus.

## Salon du tournoi

`services/kickoff-channel.service.ts` (annonceur du cycle de vie), rendu dans `kickoff-channel.views.ts`,
Discord derrière `KickoffChannelGateway` (`kickoff-channel.discord.ts`), état dans `kickoff_channels` (un
document par édition, à part de l'édition : il n'entre pas dans sa `revision`). Réglages dans l'admin
(`settings.channel`) : activé par défaut, catégorie (vide = celle du salon des jeux), catégorie d'archive,
suppression 30 jours après la fin par défaut (0 = jamais, 1 à 30).

- Au lancement, `🏆・kickoff-<n>` : `@everyone` voit le salon et son historique (accordés explicitement),
  sans messages, fils, réactions, commandes slash ni apps externes (une commande répondrait en public au
  milieu des résultats) ; le bot écrit. L'enregistrement (`mode: 'creating'`) est écrit avant le salon : un
  bot redémarré pendant la création reprend le salon du même nom au lieu de le laisser orphelin. Il faut *Gérer les salons* au bot (dans la catégorie si elle est choisie). Le salon des annonces
  reçoit l'annonce d'ouverture avec un lien vers le salon, et rien d'autre.
- Messages : un **suivi** posté en premier et édité en place (statut, inscrits, programme, récompenses ;
  le cron le relit toutes les 5 min, édition seulement si le rendu change), l'annonce, le tirage (premier
  tour en clair), **un message par passage** (une section par match : code, tour et bouton *Replay*, sans
  score ni affiche, 10 matchs par message au plus pour rester sous les 40 composants), le palmarès (« Revoir la
  finale »). Chaque message est réservé en base (`posted`, une clé par message : `step:3`, `step:3:2`…)
  avant l'envoi et rendu si l'envoi échoue : le cron republie ce qui manque, jamais deux fois. Un suivi
  impossible à éditer ne bloque pas les annonces. Le reset garde son bouton *Replay* même s'il n'est pas
  joué (son absence trahirait la grande finale) ; l'Activity dit alors « Pas de reset ».
- Boutons : `activity:open:rocket-league?section=kickoff&tab=tableau|classements|pilote`, et
  `…&edition=<id>&match=<id>` pour un replay. L'Activity les redirige vers la page Arène
  (`arena?discipline=rocket-league&…`, `withoutLegacyArenaTab`) : ces liens restent valables. L'Activity ouvre le match si le tableau le dit regardable ;
  sinon, message « se débloque » : l'anti-spoiler reste celui de l'API.
- Fin (`finished` ou `cancelled`) : verrou réappliqué (si le bot a *Gérer les permissions*, sinon il reste
  celui de la création), déplacé dans la catégorie d'archive si elle est réglée, suivi marqué archivé.
  Déplacement refusé (catégorie privée, pleine…) : nouvel essai au cron, puis archivé sur place au bout de
  `MAX_ARCHIVE_ATTEMPTS` (3) avec un avertissement. Supprimé par le cron après le délai lu au moment du
  passage (changer le réglage vaut pour les salons déjà archivés).
- Une catégorie Discord tient 50 salons. Avant de créer ou de déplacer un salon dans une catégorie pleine,
  les plus vieux salons archivés de la Kickoff qui s'y trouvent sont supprimés (journalisé) ; s'il n'y en a
  pas, repli sur le salon des annonces, et l'admin affiche la raison (`fallbackReason`).
- Création refusée (permissions, erreur Discord) : mode `fallback`, tous ces messages vont dans le salon
  des annonces, avertissement journalisé. Le salon des annonces n'est jamais archivé ni supprimé.
- Salon supprimé à la main en cours d'édition : `lostAt`, un avertissement, la suite (suivi reposté
  compris) part dans le salon des annonces ; jamais recréé. Après l'archivage : oublié.
- Édition sans document `kickoff_channels` (lancée avant ce salon, ou option coupée au lancement) : les
  annonces d'avant, dans le salon des annonces ; rien n'est créé en cours de route.

## Récompenses

En monnaie du bot, par `mintOnce` (reçu `kickoff:<édition>:<place>:<membre>`) : un versement
rejoué ne paie pas deux fois. Champion (vainqueur de la grande finale, ou du reset), finaliste,
puis 3e et 4e (perdants de la finale lower et du tour lower d'avant) ; la place `semifinalist`
garde son nom pour les reçus déjà émis. Bornes dans [`economy.md`](economy.md) §6.

Point d'extension pour d'autres lots (boosters TCG) : `KickoffPrizeGranter`. Chaque granter
reçoit un `KickoffAward` (édition, membre, place, reçu) ; la liste est montée dans
`kickoff.runtime.ts` (`prizes: [moneyPrize]`). Un granter de boosters lit ses propres réglages
et s'ajoute à cette liste, sans toucher au cycle de vie.
