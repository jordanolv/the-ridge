# Expédition

Remplace Peak Hunters côté membres : on part depuis le Refuge, on rentre avec une montagne pour sa collection,
des fragments TCG et parfois un booster. « Expédition » est le seul nom affiché ; le code et les collections
gardent leurs noms historiques (`user_mountains`, préfixe `mountain:`, vue `peak-hunters`).

## Parcours

1. Refuge → bouton 🏔️ **Expédition** (rangée Progression, action `expedition`, jamais d'écho public).
   Sans expédition en cours : carte privée avec les trois catégories, un bouton chacune
   (`expedition:launch:<catégorie>`). Deuxième clic = départ.
2. Départ : la carte devient le suivi (destination floutée, rareté, barre de progression, temps restant) et
   s'efface après 10 s. Une annonce de départ (catégorie, durée, heure de retour, sans révéler la destination ni
   notifier le joueur) est publiée en arrière-plan dans le salon d'activité (`activityPublicationChannel`, jamais
   le salon du panneau). Un reclic sur Expédition pendant l'expédition rend le même suivi, effacé après 10 s.
   Un bouton de catégorie resté affiché ne relance rien : il montre l'expédition en cours.
3. Retour automatique (`ExpeditionCron`, toutes les 15 s) : montagne ajoutée à la collection, gains versés,
   puis annonce dans le salon d'activité du Refuge (`activityPublicationChannel`, jamais le salon du
   panneau) avec la montagne en clair et les gains. **Seul le joueur est mentionné, et la mention notifie**
   (`allowedMentions.users`). Rien à réclamer.

## Règles et invariants

- **Une seule expédition active par membre** : `activeKey` (`<guildId>:<userId>`) sous index unique partiel
  dans `expedition_runs`. Deux clics simultanés : un départ, l'autre voit l'expédition en cours.
- **Tirage au départ, figé dans le document** (`draw`) : rareté pondérée parmi celles de la catégorie où il reste
  une montagne à découvrir (poids renormalisés), montagne au hasard dans cette rareté, fragments uniformes dans
  la fourchette, booster selon la chance. Tout découvert dans la catégorie : un doublon (pas de compensation).
  Changer les réglages ne touche pas une expédition partie.
- **Retour rejouable sans double attribution** : la nouveauté est figée (`arrivedNew`) avant d'écrire la
  collection, la montagne n'est poussée que si elle manque (`unlockOnce`), les gains passent par le reçu
  `expedition:<runId>` dans `tcg_user_inventory` (`creditRewardOnce`, même écriture que les fragments et
  boosters), et l'emplacement n'est libéré qu'à la fin. Un crash à n'importe quelle étape est repris au passage
  suivant du cron.
- **Publication** : bail, `nonce` + `enforceNonce`, renvoi seulement dans la fenêtre du nonce (2 min), refus
  définitif ou issue inconnue journalisés en `warning`. Sans salon : `skipped`, le retour reste acquis.
- **Fragments et boosters TCG** : crédités même avant l'ouverture du TCG ; ils attendent dans l'inventaire
  (palier de fragments converti en booster au choix, `fragmentsPerBooster` de l'atelier). L'annonce le dit.
- **Tarifs débités sur le bot de test seulement** (`EXPEDITION_TEST_DEBIT=true`, voir plus bas) ; partout ailleurs
  ils restent affichés dans l'admin, jamais prélevés.

## Débit au départ (bot de test)

Coupé par défaut : sans `EXPEDITION_TEST_DEBIT=true` dans l'env, aucun départ ne touche au solde, aucun tarif
n'est montré aux membres. **Ne jamais la définir en production.** Activée, le tarif de chaque catégorie
(`proposedPrice`, 10 / 20 / 50 RC par défaut, réglable dans l'admin) est débité du solde au départ.

- **Avant le choix** : chaque bouton porte son tarif, la carte montre le solde du membre. Solde insuffisant :
  carte privée « Solde insuffisant », rien n'est débité, effacée après 10 s.
- **Ordre** : l'emplacement est pris d'abord (`status: 'paying'`, sous le même index unique), puis le débit
  (`UserService.debitUnlessVoided`, reçu `expedition:<runId>:depart` dans `users.debitReceipts`), puis le départ
  passe `active`. Deux clics simultanés : un seul emplacement, donc un seul débit. Un départ `paying` ne rentre
  jamais et bloque un second départ.
- **Reprise** (`reconcilePayments`, à chaque passage de `ExpeditionCron`) : un départ resté `paying` plus de 60 s
  (crash, erreur, acquittement perdu) est tranché par `UserService.voidDebit`, qui pose `expedition:<runId>:annule`
  si le reçu de débit n'y est pas. Les deux reçus s'excluent dans la même écriture du document du membre : débit
  passé → départ confirmé ; sinon départ annulé (`cancelled`, `abandoned`) et un débit encore en vol est refusé.
  Jamais de remboursement à faire, jamais de second débit.
- **Journal** : chaque débit est un `burn` (`logBurnOnce`, ref = reçu de débit, `feature: 'expedition'`). S'il
  échoue, le départ reste acquis et la reprise réécrit le journal une fois (`paymentLogged`).
- Tests : `services/expedition-payment.test.ts` (mémoire) et `repositories/expedition.mongo.test.ts` (vraie Mongo,
  données fictives : rafale, solde insuffisant, membre sans compte, crash avant et après le débit).

**Activation pour DevOps** : dans Dokploy, projet The Ridge → environnement `staging` → *Environment*, ajouter
`EXPEDITION_TEST_DEBIT=true` puis redéployer. Au démarrage, la ligne `🏔️ Expéditions` du journal du bot
mentionne « tarifs débités au départ (bot de test) », et ⚙️ Admin → Expédition affiche « Tarifs débités (bot de
test) ». Pour couper : retirer la variable et redéployer. Les départs déjà débités le restent, rien n'est remboursé.

## Valeurs proposées (provisoires, ⚙️ Admin → Expédition)

| Catégorie | Durée | Raretés (poids) | Fragments TCG | Booster | Tarif (débité sur le bot de test) |
|---|---|---|---|---|---|
| 🥾 Sentier | 4 h | Commune 80 · Rare 20 | 2 à 4 | 3 % | 10 RC |
| 🧗 Falaise | 8 h | Commune 30 · Rare 50 · Épique 20 | 4 à 8 | 8 % | 20 RC |
| 🏔️ Sommet | 24 h | Rare 25 · Épique 55 · Légendaire 20 | 10 à 16 | 20 % | 50 RC |

`GET|PUT /api/activity/admin/expedition` (patch strict validé par `expedition.rules.ts`, collection
`expedition_configs`) ; un réglage stocké devenu invalide reprend la valeur proposée.

## Retrait de Peak Hunters

`tcgGateway.peakHuntersRetired()` rend toujours `true` : tous les chemins de retrait existants s'appliquent
(spawns, raids, montagne du jour et fragments Peak Hunters arrêtés, récompenses en packs/expéditions versées
en monnaie, packs retirés de la boutique, onglet réduit à la collection). Les slash commands `/peak-hunters`,
`/expedition`, `/raid-admin` et `/give-expedition` sont retirées ; les boutons des anciens messages
(`mountain:*`, `give_expe*`) répondent en privé que la fonctionnalité est remplacée.

**Rien n'est converti ni effacé** : montagnes, packs, tickets, fragments et reçus restent dans `user_mountains`
jusqu'à la bascule TCG (`docs/tcg.md`), qui les convertit comme prévu. `tcgGateway.tcgOpen()` dit si le TCG est
ouvert (`enabled`), indépendamment du retrait de Peak Hunters.

**Entre le retrait et l'ouverture du TCG** : ni pack en vente ni renvoi vers les boosters (`/shop`, Boutique,
bandeau de la collection), l'Accueil ne montre plus que la collection. L'inventaire garde les anciens packs,
tickets et fragments en lecture seule, sans bouton d'ouverture : la bascule les convertit en monnaie. Les fragments
et boosters d'Expédition sont déjà dans `tcg_user_inventory` (reçu `expedition:<runId>`) ; la bascule n'y touche
pas et y ajoute son propre booster (`tcg-transition.mongo.test.ts`).
