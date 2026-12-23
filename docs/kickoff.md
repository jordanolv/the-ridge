# kickoff.md — Kickoff 1v1

Tournoi Rocket League 1v1 simulé, sur une semaine, dans l'Activity : chaque membre crée un
pilote, l'inscrit, et le regarde jouer. Aucun compte Rocket League n'est nécessaire.

- Activity : sous-onglet `🏆 Kickoff 1v1` de l'onglet Rocket League
  (`?view=rocket-league&section=kickoff`), mise en avant sur l'Accueil pendant une édition.
- Admin : section `Kickoff 1v1` de `⚙️ Admin`.
- Code : `src/features/kickoff/` (moteur, tableau, services), `src/web/routes/activity/kickoff.endpoints.ts`,
  `src/web/routes/activity/admin/kickoff.admin.ts`, front dans `activity/src/components/kickoff/`.
- Suit le module Rocket League : `FEATURE_ROCKET_LEAGUE=false` coupe aussi la Kickoff (onglet, admin, API, cron).

## Déroulé d'une édition

| Étape | Quand | Ce qui se passe |
|---|---|---|
| `registration` | lancement depuis l'admin | inscriptions ouvertes, annonce Discord |
| `running` | à la clôture choisie | tirage du tableau, complété par des bots |
| tour *n* | lendemain de la clôture + *n* jours, à l'heure des tours (Paris) | tous les matchs du tour sont simulés |
| `awards` | après la finale | 24 h pour regarder la finale avant la remise des prix |
| `finished` | le lendemain de la finale, même heure | récompenses versées, champion annoncé |

Le cron (`*/5 * * * *`) rattrape les étapes en retard : un bot arrêté deux jours joue les deux
tours au redémarrage. Les écritures d'édition sont optimistes (`revision`) : un clic admin
« Forcer l'étape suivante » pendant un passage du cron ne joue pas un tour deux fois.

Sans inscrit à la clôture, l'édition est annulée. Un seul inscrit suffit : il affronte des bots.

La récurrence (désactivée par défaut) relance une édition après chaque remise des prix, avec
les réglages du dernier lancement et le nombre de jours d'inscription choisi.

## Pilote

5 stats (Tir, Aérienne, Bump / Démo, Défense, Vitesse / Kickoff), **30 points**, de 1 à 10
chacune — vérifié côté serveur (`parseProfileInput`). Archétypes 1 clic : Buteur, Voltigeur,
Démolisseur, Muraille, Polyvalent. 4 carrosseries originales et 12 couleurs, toutes dessinées
dans le code (aucun asset Rocket League).

Le pilote est gardé d'une édition à l'autre. Le modifier pendant les inscriptions met à jour
sa fiche dans le tableau ; après le tirage, la fiche inscrite est figée.

## Moteur

`engine/match-engine.ts`, pur et déterministe : graine = `hash(édition, match)`, une manche par
graine dérivée. Même édition, mêmes pilotes → mêmes actions, mêmes scores, mêmes
prolongations pour tout le monde. Les replays sont **stockés** (`kickoff_games`) au moment du
tour : un changement du moteur ne réécrit pas les matchs déjà joués.

Le moteur produit des images clés (balle, voitures) et des événements (kickoff, tir, arrêt,
démo, but, prolongation) avec le commentaire du caster ; le front interpole les images clés.

Équilibrage : le rendement des stats est concave (racine), donc se spécialiser coûte. Le test
`aucun archétype ne domine` garde chaque duel d'archétypes entre 35 et 65 % de victoires ;
toute retouche des coefficients doit le laisser vert.

## Anti-spoiler

Activé par défaut, réglable par membre (`kickoff_viewers`). Le masquage est fait **par l'API**,
pas par le front : un match joué non vu n'expose ni score, ni vainqueur, ni manches, et son
qualifié reste « caché » au tour suivant. Les classements ne comptent que les matchs vus, le
Hall of Fame cache le champion d'une finale non vue. Regarder un replay jusqu'au bout (ou
« Révéler le résultat ») révèle le match.

Les annonces Discord des tours ne donnent aucun score ; seule la remise des prix nomme le
champion, 24 h après la finale.

## Récompenses

En monnaie du bot, par `mintOnce` (reçu `kickoff:<édition>:<place>:<membre>`) : un versement
rejoué ne paie pas deux fois. Bornes dans [`economy.md`](economy.md) §6.

Point d'extension pour d'autres lots (boosters TCG) : `KickoffPrizeGranter`. Chaque granter
reçoit un `KickoffAward` (édition, membre, place, reçu) ; la liste est montée dans
`kickoff.runtime.ts` (`prizes: [moneyPrize]`). Un granter de boosters lit ses propres réglages
et s'ajoute à cette liste, sans toucher au cycle de vie.
