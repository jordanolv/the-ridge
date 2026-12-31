# arena.md — Arène

Socle commun des tournois simulés : une édition, des inscrits éventuellement complétés par des bots, un format
composé de phases, des passages planifiés où les matchs sont simulés, puis un palmarès.

## Formats (`src/features/arena/formats/`)

Pur et déterministe : aucune dépendance à Discord, à Mongo ni à une discipline. Un format est une
suite de 1 à 3 phases (`FormatConfig.phases`) et une liste de départages (`tiebreaks`).

| Phase | Réglages | Sort |
|---|---|---|
| `groups` | nombre de groupes, qualifiés par groupe, aller ou aller-retour, BO | les qualifiés, 1ers de groupe d'abord |
| `swiss` | victoires pour se qualifier (autant de défaites éliminent, `2 × victoires − 1` tours), qualifiés, BO | les mieux classés |
| `league` | aller ou aller-retour, qualifiés, BO | les mieux classés, ou le podium si dernière phase |
| `single-elimination` | BO, BO de la finale | le podium |
| `double-elimination` | BO, reset de grande finale | le podium |

Règles (`format.rules.ts`, `validateFormat`) : chaque type sert une fois, une phase à élimination
termine le tournoi, une phase de groupes est toujours suivie d'une autre, 4 à 32 places au lancement,
48 passages au plus. `FORMAT_PRESETS` donne les combinaisons usuelles (groupes → simple,
groupes → double, suisse → double, ligue seule, ligue → playoffs).

Dans l’admin, **Compléter avec des bots** est activé par défaut, y compris pour les anciennes
éditions. Sans bots (`fillBots: false`), 0 ou 1 inscrit entraîne l’annulation sans récompense.
À 2, seule la finale se joue. À 3, le tableau est simple avec une exemption ou double si prévu.
Dès 4, le tirage conserve le format valide, sinon ajuste groupes et qualifiés (`fitFormat`).
Si la structure reste impossible, il garde la dernière phase jouable ou passe en élimination simple.
Le tirage enregistre le format retenu et remplace le plafond `size` par l’effectif réel pour le
calendrier et les vues. La récurrence conserve le plafond et le format du lancement.

- **Seeding** : la phase 0 reçoit les participants dans l'ordre du tirage (inscrits mélangés, puis
  bots). Chaque phase suivante reçoit les qualifiés classés de la précédente (`phaseQualifiers`) :
  groupes en serpentin, 1ers de groupe puis 2es…, chaque rang départagé comme un classement.
- **Classement** (`ranking.ts`) : victoires, puis défaites, puis les départages choisis
  (différence de manches, manches gagnées, confrontation directe, Buchholz), puis tête de série.
  La confrontation directe se calcule entre les seuls ex aequo.
- **Byes** : une élimination à N participants se construit sur la puissance de 2 supérieure,
  les têtes de série d'abord exemptées ; les matchs contre un absent sont retirés du tableau
  (`collapseByes`), y compris dans le lower. Une suisse impaire exempte le moins bien classé qui ne
  l'a pas encore été (une victoire, match `bye`) ; un groupe ou une ligue impair laisse un
  participant au repos à chaque journée.
- **Passages** : `planFormat(format, taille)` donne, sans rien jouer, le nombre de passages de
  chaque phase et leurs noms. Le calendrier d'une édition est donc fixé au tirage.
- Ids de matchs : `s<tour>m<n>` (suisse), `g<groupe>r<journée>m<n>` (groupes), `lg<journée>m<n>`
  (ligue), `r<tour>m<n>` (élimination simple), `u…`, `l…`, `gf`, `gf-reset` (double). Un format
  n'a qu'une phase de chaque type : les ids restent uniques dans une édition.

Le Swiss + double élimination de la Kickoff est un format parmi d'autres :
`formats/kickoff-parity.test.ts` rejoue avec le moteur de formats des éditions figées par l'ancien
moteur de tableau (`testing/fixtures/kickoff-format-parity.json`), passage par passage, et exige les
mêmes matchs (appariements, ids, passages, liens) ; `modules/rocket-league/rocket-league.parity.test.ts`
fait de même avec la simulation Rocket League. `fitFormat(format, taille)` ajuste qualifiés et
groupes à une taille donnée (admin, banc d'essai) sans toucher à ce qui est déjà valide.

## Disciplines (`src/features/arena/discipline.ts`)

Une discipline porte le nom du jeu (`rocket-league`, plus tard `mma`, `jeux-olympiques`) et vit dans
`modules/<id>/`. Le socle ne connaît que son contrat `ArenaDiscipline<Profil, Réglages, Replay>` :

- identité et vitrine (`view` : nom, emoji, cible Activity, libellés des participants, de l'onglet
  profil, des manches et des lignes de stats), couleur, `channelSlug` et `receiptPrefix` ;
- `aliases` : anciens ids encore lus en base (`kickoff` pour Rocket League) ;
- textes d'annonce (`texts`) et classements (`leaderboards`) ;
- `defaults` (taille, format, réglages), `settingFields` (sélecteurs génériques de l'admin),
  `parseSettings` / `readSettings` / `describeSettings` / `settingsError` ;
- `parseProfile` / `readProfile` (profil d'un membre), `makeBots` ;
- `simulateMatch(seed, participants, réglages)` : déterministe, rend la série et ses replays.

Ajouter une discipline = un dossier `modules/<id>/`, une entrée dans `ARENA_DISCIPLINES`
(`disciplines.ts`), son dépôt de profils dans `PROFILE_STORES` (`arena.runtime.ts`) et sa vue Activity
dans `activity/src/components/arena/modules/` (`ArenaModuleView` : avatar, éditeur de profil, replay).
`testing/duel.module.ts` est une discipline factice qui prouve le contrat
(`discipline.contract.test.ts` : chaque préréglage à chaque taille, deux disciplines en parallèle).

## Socle (`src/features/arena/services/`)

- **Cycle de vie** (`arena-lifecycle.service.ts`) : lancement, inscriptions, tirage (`drawEntrants`,
  inscrits mélangés puis bots), passages (`playEditionStep`), remise des prix, récurrence. Une édition
  active par discipline ; **une édition récompensée par semaine toutes disciplines confondues**
  (`economy.md` §6) ; une récurrence récompensée attend que la place se libère, sans erreur. Discipline
  désactivée : l'admin la consulte et l'annule, mais ne la lance ni ne la fait avancer.
- **Joueurs** (`arena-player.service.ts`), **admin** (`arena-admin.service.ts`), **Discord par
  édition** (`arena-channel.service.ts`, voir ci-dessous), vues (`arena-view.ts`) et annonces (`arena.views.ts`).
- API : `/api/activity/arena/:discipline/*` ; `/api/activity/kickoff/*` reste servi pour Rocket League
  (anciens liens). Admin : `/api/activity/admin/arena` (catalogue des disciplines et préréglages) puis
  `/api/activity/admin/arena/:discipline/*`, section ⚙️ Admin → *Arène* (alias `section=kickoff`).
- Front : page `arena` de l'Activity (`?view=arena&discipline=<id>`, pleine largeur), entrée du menu affichée
  dès qu'une édition est annoncée ou en cours (`useArenaSpotlights`), toujours ouverte par lien pour les
  archives et replays. Joueur générique dans `activity/src/components/arena/` : par phase, un vrai classement
  (`StandingsTable` : rang, J, V, D, colonnes des départages du format, ligne de qualification, joueur
  courant) à côté d'un calendrier en grille, une carte par journée, sans défilement horizontal ; les tableaux
  à élimination passent en colonnes seulement si chaque tour garde 208 px (`bracketLayout`), sinon tour par
  tour. Replays délégués au module, constructeur de formats dans `activity/src/components/admin/arena/FormatBuilder.tsx`.
- Classement d'une phase (`ArenaSectionView.standings` + `table`) : tant que tout n'est pas vu, rangé par le
  moteur (`rankStandings`) sur les seuls matchs révélés, puis par ordre du tirage ; tout vu, c'est le
  classement du moteur. Rien de masqué n'y entre : ni score, ni ordre, ni statut de qualifié. Exception, la
  phase suisse pas encore toute jouée et vue (ou qualifiante au bilan) reste rangée au bilan comme l'ancien
  Kickoff (`legacy.test.ts` fige cet ordre) : `table.ranks = 'record'`, et le front donne le même rang à un
  même bilan (`standingRanks`) au lieu d'affirmer un départage.
- Banc d'essai local : `npm run dev:arena -- [discipline] [--open|--next|--phase|--all|--status]`
  (refuse `NODE_ENV=production` et toute Mongo non locale).

## Discord : une catégorie par édition

Publier une édition crée la catégorie `🏆 <discipline> #<n>` (placée sous la catégorie réglée, sinon
sous celle du salon des jeux) avec `📢・infos`, en lecture seule (seul le bot écrit), et
`💬・discussion`, où tout le monde écrit et réagit. Le bot a besoin de *Gérer les salons* sur le
serveur. Rendu dans `arena-matchday.views.ts`, publication dans `arena-channel.service.ts`.

- **Journée** = les passages d'un même jour de Paris (`matchDays`). Le programme d'une journée
  (`calendar:<jour>`) part avec le tirage pour la première, sinon quand la journée précédente est
  terminée : rencontres et heures, jamais de message par passage. Le programme d'une journée déjà
  finie (bot arrêté pendant) n'est pas publié.
- **Lisibilité** (`arena-match-labels.ts`) : aucun code de match (`J2.1`, `U1.1`) ni `BO3` dans Discord. Le tour s'écrit
  en clair (« Ligue · Journée 2 »), le format aussi (« En 1 manche », « Au meilleur des 3 manches »), et ce qui est commun
  (tour, heure, format) n'apparaît qu'une fois, en tête du message ou du passage. Chaque ligne commence par l'affiche.
  « Match N » ne sert qu'aux tours à élimination de plusieurs matchs, auxquels renvoient les « Vainqueur (Demi-finales,
  match 1) » ; une affiche suisse encore cachée se lit « Match N ». Le tirage suit les mêmes règles.
- **Fin de journée** : un message pour les replays de la journée (`replays:<jour>`), sans score ni vainqueur, découpé
  au-delà de 8 matchs (`REPLAYS_PER_MESSAGE`, 40 composants au plus). Par match : l'affiche, « Replay » (Activity) et
  « Résultat », privé (`arena:reveal:<édition>:<match>`) ; un seul rappel de l'heure des scores publics en bas. Ce bouton
  répond tout de suite, en éphémère, avec le score de ce seul match (`arena-reveal.service.ts`, rien si le message
  n'est pas publié) ; il ne modifie jamais le message public. Chaque match garde sa clé `replay:<match>` et son
  enregistrement (`replays`) ; ceux d'un même message partagent son `messageId` et s'écrivent ensemble (`addReplays`,
  une seule écriture) : la révélation ne peut pas éditer un message dont une partie des matchs manque en base.
- **24 h après sa publication** (`revealAt`), le message est édité en place, une fois : score, vainqueur, manches,
  « Replay » gardé, bouton de résultat privé retiré. Le cron (5 min) s'en charge, redémarrage compris. Une ancienne carte
  d'un seul match (avant les messages par journée) est éditée de la même façon, son bouton répond toujours.
- **Anti-spoiler public** : un match est public quand sa carte a passé `revealAt` (`publicViewer`). Le
  programme et les replays nomment un participant seulement si son affiche ne dépend d'aucun résultat
  encore caché (`matchView` avec ce spectateur, plus les tours suisses tirés d'après le tour d'avant) ;
  sinon « Vainqueur U1.1 », « Qualifié du Swiss »… La carte d'un reset de grande finale attend que la
  grande finale soit publique. Le suivi tait le champion et le palmarès n'est publié qu'une fois tous les
  messages de replays édités (une édition en échec est retentée et bloque palmarès et archivage). Aucun pronostic.
- **Panneau** : `📢・infos` s'ouvre sur un seul message, le suivi (`trackerMessage`), édité en place à
  chaque passage du cron : introduction, compteur d'inscrits, échéance, format, récompenses et les boutons
  « Créer mon pilote », « Tableau » et « Classements ». La clé `open` ne sert plus qu'au renvoi publié une
  fois dans le salon des annonces ; aucune carte d'ouverture n'est postée dans le salon de l'édition.
- **Doublons et reprise** : chaque clé est réservée en base avant l'envoi. Un suivi réservé (`tracker`)
  sans message enregistré est retrouvé par son bouton « Classements » dans le salon de l'édition, puis édité. Un match
  réservé sans enregistrement (crash, accusé perdu) est retrouvé parmi les 100 derniers messages par son bouton de résultat
  privé avant tout renvoi ; il garde le message retrouvé et son heure de publication, les autres partent dans un nouveau message. Une création interrompue reprend la catégorie et les salons du même nom.
- **Repli** : sans permission ou si Discord refuse, tout part dans le salon des annonces (la catégorie
  vide est retirée) ; discussion impossible à créer : avertissement, le reste continue.
- **Fin** (palmarès ou annulation, et tous les replays publiés édités) : les deux salons sont
  verrouillés (un échec sur la discussion est retenté, 3 essais) et restent dans la catégorie (la catégorie d'archive ne
  sert qu'aux salons uniques), puis salons et catégorie sont supprimés après le délai réglé, même si
  `📢・infos` a été supprimé à la main.
- **Suppression d'une édition** (⚙️ Admin → Arène, « Supprimer » sur une édition terminée ou annulée,
  `DELETE /api/activity/admin/arena/:discipline/editions/:id`) : suppression logique (`deletedAt` sur
  `kickoff_editions`), l'édition sort de l'Activity, de l'admin et de `byId` ; inscriptions, matchs,
  replays et récompenses versées restent en base, le lancement compte toujours pour la semaine récompensée
  et pour la récurrence, le numéro n'est jamais réutilisé. Les salons partent ensuite
  (`ArenaChannelService.purge`) : seulement les ids enregistrés sur l'édition (`📢・infos` ou ancien salon
  unique, `💬・discussion`), puis sa catégorie si elle est vide ; salon des annonces, catégorie réglée et
  catégorie d'archive sont figés dans `purge.keep` et jamais supprimés. La demande (`purge`) est écrite
  avant de masquer l'édition : un arrêt entre les deux ne perd pas le nettoyage. Un échec garde les ids et
  `purge`, le cron réessaie toutes les 5 minutes et l'admin affiche « Réessayer » pour chaque purge en attente. Annuler et la fin
  normale ne suppriment rien de plus qu'avant.
- **Éditions existantes** : un document `kickoff_channels` sans `layout` (`channel`) garde le salon
  unique `🏆・<channelSlug>-<n>` et un message par passage, sans score.

## Données et compatibilité

Les collections gardent leurs noms (`kickoff_editions`, `kickoff_games`, `kickoff_settings`,
`kickoff_viewers`, `kickoff_players`, `kickoff_channels`). Une édition sans `discipline` (ou
`kickoff`) est une édition Rocket League ; `legacy.ts` relit les éditions v1 (élimination directe),
v2 et v3 (Swiss + double élimination) dans le modèle à phases, sans les réécrire.
`legacy.test.ts` vérifie, sur des éditions figées par l'ancien code (`testing/fixtures/`), que vues,
classements, palmarès, calendrier et récompenses sont identiques, et qu'une édition en cours se
termine avec les mêmes matchs.

Migration (`migrations/arena-collections.migration.ts`, lancée une fois au premier passage du cron,
idempotente) : `discipline: 'rocket-league'` posé sur les éditions qui n'en ont pas, index unique
`number_1` remplacé par `{ discipline, number }` pour que chaque discipline numérote ses éditions.
Les réglages gardent la clé `kickoff` (lue comme alias). Testée sur une vraie Mongo par
`arena-collections.migration.mongo.test.ts` (`MONGODB_TEST_URI`).
