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
tours au redémarrage. Une finale jouée en retard repousse la remise des prix à 24 h après
son passage réel : le champion n'est jamais annoncé dans la foulée. Les écritures d'édition sont optimistes (`revision`) : un clic admin
« Forcer l'étape suivante » pendant un passage du cron ne joue pas un tour deux fois.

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

`engine/motion.ts`, pur lui aussi, transforme les images clés en poses 3D (splines, hauteur
des sauts et des aériennes, flips, boost), en effets (but, démo, arrêt, touche) et
en ralenti autour des buts. Front 2D et 3D lisent les mêmes poses : tout le monde voit le même
match. Un replay de la première version, sans gestes, en reçoit des déduits.

### Replay 3D

`activity/src/components/kickoff/stage/` (three.js, chargé à la demande) : arène, buts, murs,
pads de boost, caméras Vue large / Ballcam / Carcam, flammes de boost, explosions de but et de
démo, ralenti sur les buts, sous-titres du caster. Repli 2D automatique sans WebGL ou à la perte
du contexte, et bouton 2D / 3D (mémorisé sur l'appareil). Les tests navigateur tournent sur le
runner GitHub (`e2e/kickoff.mjs`, SwiftShader), jamais sur le VPS.

Équilibrage : le rendement des stats est concave (racine), donc se spécialiser coûte. Le test
`aucun archétype ne domine` garde chaque duel d'archétypes entre 35 et 65 % de victoires ;
toute retouche des coefficients doit le laisser vert.

## Anti-spoiler

Activé par défaut, réglable par membre (`kickoff_viewers`). Le masquage est fait **par l'API**,
pas par le front : un match joué non vu n'expose ni score, ni vainqueur, ni manches, et son
qualifié reste « caché » au tour suivant. `GET /matches/:id` et `POST /reveal` refusent
(`hidden`, 409) un match dont un qualifié vient d'un match pas encore vu : les ids
`r<tour>m<slot>` sont prévisibles. Réactiver l'anti-spoiler marque comme vus les matchs joués
jusque-là (ils étaient affichés), pour ne pas remettre les classements à zéro. Les classements ne comptent que les matchs vus, le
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
