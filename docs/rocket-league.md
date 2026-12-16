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
| Annonce | dès 3 h avant le début | message Components V2, boutons « Je participe », « Seconde chance » (s'il y en a une), « Me désinscrire » |
| Rappel | 30 min avant | réponse à l'annonce, mentionne le rôle configuré et les inscrits au tournoi principal |
| Rappel seconde chance | 30 min avant la seconde chance | mentionne les inscrits à la seule seconde chance, sans le rôle |

- Le cron passe toutes les 10 minutes, mais la requête n'est faite que si la précédente date
  de 6 h ou plus. La date est réservée dans `rocket_league_config.lastScheduleFetchAt` par une
  écriture atomique **avant** l'appel : un redémarrage, deux instances ou un échec ne
  provoquent pas de requête en plus.
- Une réponse couvre environ 23 h. Chaque créneau Prime contient le tournoi principal, son
  « 2nd Chance » et parfois plusieurs tranches de rang : on n'en garde qu'un tournoi par
  heure × mode × taille d'équipe (clé `epoch:mode:taille`, index unique). La seconde chance
  partage le `ScheduleID` du principal, porte « (2nd Chance) » dans son titre et commence
  900 s plus tard : son heure est gardée dans `secondChanceAt`.
- Les heures sont des epochs UTC, affichées avec `<t:epoch:t>` : chacun les voit dans son fuseau.
- Mode et taille d'équipe se lisent dans le titre (`2v2 Pentathlon`) ; à défaut, le mode vient
  du `GameMode` numérique.
- Les tournois sont gardés 21 jours (index TTL sur `startsAt`), assez pour le repli.
- On ne s'inscrit plus une fois le tournoi commencé ; la seconde chance reste ouverte jusqu'à
  sa propre heure, la désinscription jusqu'à la dernière des deux.

### Seconde chance

Deux listes par tournoi : `participants` (principal) et `secondChanceParticipants`. « Je
participe » et « Seconde chance » ajoutent à l'une ou l'autre, on peut être dans les deux ;
« Me désinscrire » retire des deux. L'annonce montre l'heure de la seconde chance et les deux
compteurs. Sans seconde chance dans les données Prime, ni bouton ni liste.

Rappels : celui du principal part à T-30 avec le rôle et ses inscrits, et donne l'heure de la
seconde chance. Celui de la seconde chance part 30 minutes avant **son** heure (soit T-15) et
ne mentionne que les inscrits absents du principal : ceux inscrits aux deux ont été prévenus un
quart d'heure plus tôt et sont en train de jouer le principal. S'il n'y a personne à prévenir,
aucun message ne part. Chaque rappel a sa propre réservation (`remindedAt`,
`secondChanceRemindedAt`).

### Tester depuis le dashboard

Carte « Tester les tournois » de l'onglet Rocket League :

- **Tester l'annonce** poste dans le salon des rappels une copie « [TEST] » du prochain
  tournoi en base (celui qui passe les filtres, sinon le premier), à ses vraies heures. Sans
  tournoi en base, un « [TEST] 2v2 Soccar » factice une heure plus tard. Sans seconde chance
  réelle, la copie en reçoit une fictive (+15 min), signalée dans le message, pour tester le
  bouton. Mêmes boutons que la vraie annonce.
- **Tester le rappel** envoie aussitôt, en réponse à l'annonce de test, le rappel du principal
  (rôle et inscrits) puis celui de la seconde chance (inscrits à la seule seconde chance ; s'il
  n'y en a pas, il part quand même et précise qu'en vrai il ne partirait pas). Le rôle est
  affiché mais **pas notifié** ; les testeurs inscrits, eux, sont mentionnés.

La copie vit dans sa propre collection, `rocket_league_test_tournaments`, que le cron ne lit
jamais : le vrai tournoi n'est ni marqué annoncé ni rappelé, ses inscrits ne bougent pas, et
son annonce automatique part normalement. Les boutons de test portent `test-<id>`
(`rl:tournament:join:test-<id>`) et inscrivent dans cette collection. Chaque nouvelle annonce
de test efface la précédente et ses inscriptions ; ses anciens boutons répondent alors
« Ce tournoi n'est plus suivi ».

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
- un champ d'expiration par groupe présent, en heure Discord `<t:…:f>` : « Objets à la une »
  (objets vendus plus d'un jour), « Objets du jour » pour le reste de la boutique du jour,
  « Objets de la vitrine » pour les autres vitrines. L'objet qui part le plus tôt fait foi ;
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

Identité visuelle des cartes `/me`, pas celle du jeu : fond `assets/cards/classique.svg`
(ciel `#a9d8f5` → `#d4e7f5` → `#9fc9ec` et facettes blanches), panneaux ardoise `#343b47`
à 60 % floutés (14 px) avec une bordure blanche à 18 %, Roboto, logo `assets/profile-card/logo.png`,
et `#55CCFC` (`DEFAULT_COLOR`) en accent et pour le cadre lumineux des objets à la une. Seules
les couleurs de rareté viennent du jeu.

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

## Salon : texte ou post de forum

Les rappels et la boutique partent chacun dans un salon texte (ou d'annonces) **ou dans un post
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

- rappels activés, salon ou post de forum, rôle à mentionner ;
- filtres par mode et par taille d'équipe (rien de coché = tout) ;
- tests : annonce et rappels « [TEST] » à la demande (voir plus haut) ;
- boutique : activation, salon ou post de forum, heure de publication, publication immédiate ;
- alerte sous chaque salon si le bot ne peut pas y écrire ;
- état de la dernière synchro et prochains tournois en base (estimés signalés).

Réglages dans `GET/POST /api/admin/config` (`rocket-league`), état dans
`GET /api/admin/rocket-league` (dont `channels.reminders|shop` : nom, type, forum parent,
problème), posts d'un forum dans `GET|POST /api/admin/rocket-league/forums/:forumId/posts`, publication dans `POST /api/admin/rocket-league/shop/publish`,
tests dans `POST /api/admin/rocket-league/test/announce` et `/test/remind`.

## Risques connus

- Prime a un seul opérateur et l'accès se renouvelle chaque mois : si Prime ferme, la feature
  vit sur ses estimations une semaine, puis s'arrête.
- Les CGU d'Epic interdisent l'automatisation de leurs services : utiliser un compte Epic
  dédié au bot, jamais un compte personnel.
