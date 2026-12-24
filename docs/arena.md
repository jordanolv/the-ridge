# arena.md — Arène

Socle commun des tournois simulés : une édition, des inscrits complétés par des bots, un format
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
termine le tournoi, une phase de groupes est toujours suivie d'une autre, 4 à 32 participants,
48 passages au plus. `FORMAT_PRESETS` donne les combinaisons usuelles (groupes → simple,
groupes → double, suisse → double, ligue seule, ligue → playoffs).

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
`kickoff-parity.test.ts` rejoue avec le moteur de formats des éditions figées par l'ancien moteur
de tableau (`testing/fixtures/kickoff-format-parity.json`), passage par passage, et exige les mêmes
matchs (appariements, ids, passages, liens).
