# Rocket League : tournois en jeu et boutique

Feature `src/features/rocket-league/`. Elle annonce les tournois automatiques du jeu
(région Europe, PC), rappelle les inscrits 30 minutes avant le début et peut publier la
boutique d'objets du jour. Les données viennent de **Prime** (`https://prime.rocketplanet.gg`),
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
| Synchro | au plus 1 requête / 6 h | `QUERY /Tournaments/Search/GetSchedule` avec `{"Region":"EU"}` |
| Annonce | dès 3 h avant le début | message Components V2, boutons « Je participe » / « Me désinscrire » |
| Rappel | 30 min avant | réponse à l'annonce, mentionne le rôle configuré et les inscrits |

- Le cron passe toutes les 10 minutes, mais la requête n'est faite que si la précédente date
  de 6 h ou plus. La date est réservée dans `rocket_league_config.lastScheduleFetchAt` par une
  écriture atomique **avant** l'appel : un redémarrage, deux instances ou un échec ne
  provoquent pas de requête en plus.
- Une réponse couvre environ 23 h. Chaque créneau Prime contient le tournoi principal, son
  « 2nd Chance » 15 minutes plus tard et parfois plusieurs tranches de rang : on n'en garde
  qu'un tournoi par heure × mode × taille d'équipe (clé `epoch:mode:taille`, index unique),
  avec l'heure du 2nd Chance en complément.
- Les heures sont des epochs UTC, affichées avec `<t:epoch:t>` : chacun les voit dans son fuseau.
- Mode et taille d'équipe se lisent dans le titre (`2v2 Pentathlon`) ; à défaut, le mode vient
  du `GameMode` numérique.
- Les tournois sont gardés 21 jours (index TTL sur `startsAt`), assez pour le repli.
- On ne s'inscrit plus une fois le tournoi commencé.

### Repli si Prime est en panne

Une erreur réseau, un HTTP d'erreur, un `Error` dans le corps (même en HTTP 200), une réponse
illisible ou une grille vide déclenchent le repli : les créneaux **observés** (jamais ceux
déjà estimés) sept jours plus tôt sont recopiés une semaine plus tard, sur les 24 h qui
suivent, mais seulement après le dernier créneau réellement connu. Ils sont marqués
**estimés** dans l'annonce, le rappel et le dashboard. Quand Prime répond à nouveau, la vraie
grille confirme les estimations justes et efface celles qui n'ont pas encore été annoncées.

Le bot ne plante jamais sur une panne Prime : l'erreur part dans le journal, sans le jeton.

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

1. `Shops/GetStandardShops` → boutiques de type `Featured` actives (« Featured Shop » et les
   vitrines du moment, comme « SUPERSONIC CUSTOMS ») ;
2. `Shops/GetShopCatalogue` avec leurs `ShopIDs` → objets dont la période de vente est en cours ;
3. `Products/GetProducts` (10 IDs par requête) pour nom, type et rareté, `Databases/GetPaints`
   pour les couleurs, `Products/GetProductThumbnail` pour la vignette (JPEG 256 × 256) de
   l'objet le plus rare de chaque section. Prix en crédits (devise `13`).

Format, à la demande de Jordan : des **embeds** plutôt que Components V2, pour les champs et
les couleurs. Un embed d'en-tête (titre, date, prochaine rotation), puis un embed par section :
**Featured** (objets vendus plus d'un jour), **Daily** (ceux de la rotation du jour), puis une
section par vitrine. Chaque objet a son champ : pastille et nom, type, rareté, peinture, prix.
La couleur de l'embed est celle de l'objet le plus rare, et le pied de page donne l'heure de la
prochaine rotation. Au-delà de 25 objets par embed ou de 10 embeds par message, la boutique
se répartit sur plusieurs embeds et messages.

Prime ne connaît pas encore le nom de certains objets récents : ils s'affichent
« Objet #id » avec leur rareté.

Le bouton « Publier maintenant » du dashboard publie tout de suite, sans compter comme la
publication du jour.

Pistes pour plus tard : `Products/SearchProducts` pour la recherche ; les boutiques `Bundle`
et `EsportsTeam` ne sont pas publiées.

## Dashboard

Carte « Rocket League » de l'accueil (activation) et onglet dédié :

- rappels activés, salon, rôle à mentionner ;
- filtres par mode et par taille d'équipe (rien de coché = tout) ;
- boutique : activation, salon, heure de publication, publication immédiate ;
- état de la dernière synchro et prochains tournois en base (estimés signalés).

Réglages dans `GET/POST /api/admin/config` (`rocket-league`), état dans
`GET /api/admin/rocket-league`, publication dans `POST /api/admin/rocket-league/shop/publish`.

## Risques connus

- Prime a un seul opérateur et l'accès se renouvelle chaque mois : si Prime ferme, la feature
  vit sur ses estimations une semaine, puis s'arrête.
- Les CGU d'Epic interdisent l'automatisation de leurs services : utiliser un compte Epic
  dédié au bot, jamais un compte personnel.
