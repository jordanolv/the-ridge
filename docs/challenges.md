# challenges.md — Les Challenges (V1 : relais quotidien)

Un challenge est un défi communautaire publié dans `#challenges`, un fil par défi. La V1
n'a qu'un modèle : le **relais quotidien**. Le TCG et le défi ponctuel sont hors V1.

**Avant de toucher aux règles du relais, à sa récompense ou à son état, lire ce
fichier.** Les invariants ci-dessous cassent en silence.

---

## 1. Le relais quotidien

Les joueurs font monter une cible palier par palier (ex. 80 km/h, puis 81, 82…). Chaque
palier se valide par une preuve (vidéo ou capture) déposée dans le fil du défi et
validée par un admin.

| Réglage | Défaut | Modifiable une fois publié |
|---|---|---|
| Intitulé, règles | — | oui |
| Unité | `km/h` | non |
| Première cible | 80 | non |
| Cible finale (vide = sans fin) | vide | oui, au-dessus de la cible en cours, tant que le relais n'est pas terminé |
| Incrément | +1 | non |
| Remise à zéro après N jours consécutifs sans preuve valide | 2 | oui, sans effet rétroactif |
| Délai par joueur (J1 validé → éligible à J1 + N) | 3 (J4) | oui, pour toute preuve examinée ensuite |
| Types de preuve | vidéo + capture | oui |
| Heure du récap (Paris) | 21:00 | oui |
| Récompense par palier validé | 25 💰 (0–50) | oui, pour les paliers validés ensuite |
| Autoriser l'autovalidation | non | oui, lu à chaque clic |
| Rôle validateur (en plus de *Gérer le serveur*) | aucun | oui |
| Paliers de récompense collectifs (cible → 💰) | aucun | oui, ceux pas encore atteints (§2) |
| Fil réservé aux preuves | activé | oui, sans effet sur le relais |

### Modifier un défi publié

**Unité, première cible et incrément sont figés** : ils donnent leur sens aux paliers déjà
validés, à la série et au record (« record : 85 km/h » ne voudrait plus rien dire avec une
autre unité ou un autre pas). Le dashboard les grise avec cette raison.

Le reste se modifie depuis le dashboard : *Enregistrer les modifications* affiche d'abord ce
qui change (`POST /api/admin/challenges/:id/changes`, sans écriture), puis enregistre. La
validation serveur est celle de la création (`parseConfig`), plus les règles de
`challenge-edit.ts` :

1. **Remise à zéro : jamais rétroactive.** L'échéance est le dernier jour où un palier validé
   garde la série. En **hausse**, c'est la plus tardive entre l'ancienne et celle que donne la
   nouvelle valeur depuis le dernier palier validé. En **baisse**, c'est celle que donne la
   nouvelle valeur depuis le dernier palier validé, mais jamais avant N jours pleins après le
   jour de la modification (les jours déjà manqués ne la déclenchent pas) ni après l'ancienne
   échéance (baisser ne rallonge pas). Exemple : dernier palier lundi, remise à zéro passée de
   6 à 2 le jeudi → rien jeudi ; la série tient si un palier est validé au plus tard samedi,
   sinon remise à zéro dans la nuit de samedi à dimanche (au lieu de celle de dimanche à lundi). Le cron et la validation comptent alors
   les jours manqués depuis `state.missedDaysFrom` au lieu de `lastValidatedDay` ; le palier
   validé suivant le remet à `null`. Revenir à l'ancienne valeur rend l'ancienne échéance.
2. **Délai par joueur** : s'applique à toute preuve examinée ensuite, celles en attente
   comprises (le cron clôt « pas encore éligible » celles qui ne passent plus). Une preuve
   déjà close ne rouvre pas : le joueur la reposte.
3. **Récompense** : le montant est figé sur la contribution à sa validation ; seules les
   preuves validées après l'enregistrement touchent le nouveau montant, les primes déjà dues
   (même pas encore versées) gardent le leur.
4. **Cible finale** : ajoutée, retirée ou déplacée, toujours **strictement au-dessus de la
   cible en cours** (sinon le prochain palier la dépasserait). La cible en cours, et celle
   gardée dans `state.resetUndo`, sont recalculées avec le nouveau plafond. Une fois le relais
   terminé (`state.completedDay`), elle ne bouge plus : la modification est refusée.
5. **Paliers de récompense** : ceux déjà atteints ne bougent plus, les autres si (§2).
6. **Autovalidation et rôle validateur** : lus à chaque clic, effet immédiat.

Chaque enregistrement relit la dernière version du défi dans l'écriture conditionnelle sur
`revision` et y rejoue ces règles : une validation passée entre la lecture et l'écriture
(nouvelle cible en cours, nouveau record, palier de récompense atteint) fait refuser la
modification si elle n'est plus valable. Ensuite l'entête est rééditée avec les nouveaux
réglages, les cartes en attente refaites, et le journal reçoit la liste des changements.

### Les règles, dans l'ordre où le code les applique

1. **Une preuve compte à sa date de dépôt**, en Europe/Paris (horodatage du message
   Discord, pas l'heure de la revue). Une preuve postée à 23:59 et validée le lendemain
   valide le palier de la veille.
2. **Un seul palier par jour.** Une fois le palier d'un jour validé, les autres preuves
   de ce jour sont closes (« palier du jour déjà validé ») ; le palier suivant ouvre le
   lendemain.
3. **File d'attente dans l'ordre de publication.** Seule la plus ancienne preuve éligible
   en attente peut être validée ou refusée. Pour passer à la suivante, il faut refuser la
   première.
4. **Délai par joueur.** Un joueur validé le jour J ne peut plus contribuer avant
   J + délai (J4 par défaut). Ses preuves trop tôt sont closes (« pas encore éligible »).
5. **Remise à zéro.** Après N jours consécutifs entièrement écoulés sans palier validé, la
   série repart de la première cible. Le **record est conservé**. N modifié en cours de
   route : voir *Modifier un défi publié*. La remise à zéro
   attend que les preuves encore en attente sur ces jours soient examinées : une preuve
   validée en retard peut encore sauver la série. Une preuve d'un de ces jours enregistrée **après** la remise
   à zéro (message livré ou écrit en retard autour de minuit) l'annule : l'état d'avant est
   gardé dans `state.resetUndo` jusqu'au palier suivant, la preuve reste examinable et la
   remise à zéro se rejoue si elle est refusée.
6. **Cible finale.** Facultative, au moins égale à la première cible. Le dernier pas est
   **plafonné** pour tomber pile dessus (80 → 83 → 85 avec +3 et une cible finale de 85) :
   la cible est toujours atteignable, sans palier qui la dépasse. Une fois ce palier validé,
   le relais est **terminé** (`state.completedDay`) : plus aucun palier ne s'ouvre, toute
   autre preuve est close (« relais terminé ») et il n'y a plus de remise à zéro. Le récap
   suivant, à l'heure habituelle, verse la prime du palier final avec les autres et
   s'affiche en récap final ; l'écriture qui le marque publié clôt aussi le défi
   (`recap.final`, statut `closed`). Série, record et contributions restent tels quels.
   Vide, ou défi créé avant ce réglage : pas de plafond, le relais monte sans fin.
7. **Qui examine.** Les admins (permission *Gérer le serveur*, comme les commandes admin)
   et, si le défi en a un, les membres du **rôle validateur** choisi au dashboard. Le
   contrôle est fait côté serveur à chaque clic, rôle compris.
8. **Pas d'auto-validation par défaut.** Personne ne valide sa propre preuve : un autre
   validateur s'en charge (garde-fou économique : sinon on se verse la prime seul). L'option
   « autoriser l'autovalidation » lève ce garde-fou pour un défi donné (un seul admin
   disponible) ; refuser sa propre preuve reste toujours possible.

**Série** = paliers validés depuis la dernière remise à zéro. **Cible** = première cible
+ série × incrément, plafonnée à la cible finale. **Record** = plus haut palier jamais validé, avec sa date.

### Fil réservé aux preuves

Option par défi (`proofOnlyThread`), activée par défaut à la création, modifiable après
publication : elle ne décide d'aucune règle du relais et ne touche ni à la série, ni aux
preuves déjà déposées. Tant que le défi est **publié**, le bot supprime du fil tout message
de membre qui n'a ni pièce jointe acceptée (vidéo / capture selon les types de preuve du
défi), ni lien.

- **Jamais supprimés** : les messages de bots, les messages système, ceux des admins
  (*Gérer le serveur*) et du rôle validateur du défi, et tout message qui porte une preuve.
- **Les liens restent** (Medal, YouTube, n'importe quel `http(s)://`) : un validateur peut
  les juger, mais ils ne deviennent pas des preuves enregistrées — seule une pièce jointe
  crée une carte de preuve, comme avant. Rien n'est validé automatiquement.
- Après une suppression, un avis court (« Ce fil est réservé aux preuves… Discute dans
  #général ») est posté dans le fil et supprimé au bout de 8 s ; au plus un par membre et par
  fil toutes les 60 s. Le salon de discussion est le salon texte nommé `général` / `general`
  (préfixe emoji toléré), sinon `#général` en texte.
- Il faut au bot **Gérer les messages** sur `#challenges` (les fils en héritent). Sans elle,
  rien n'est supprimé, aucun avis n'est posté et aucun appel voué au 403 n'est fait ; une
  alerte part dans les logs dès la publication ou l'enregistrement d'un défi publié, puis au
  plus une fois par heure et par défi, et le suivi du défi au dashboard l'affiche en rouge. Un message
  déjà supprimé (10008) est ignoré.
- Défi créé avant l'option : lu **désactivé**, rien ne change tant qu'un admin ne l'active pas.

---

## 2. Récompense

Chaque contribution validée rapporte la récompense du défi **une seule fois**, versée au
récap quotidien (`flow: mint`, via `UserService.updateUserMoney`). C'est une prime au sens
d'[`economy.md`](economy.md) §6 : 25 par défaut, plafonnée à 50 côté serveur. Un seul
palier par jour et par défi : au plus 7 primes par semaine et par relais, réparties entre
joueurs différents par le délai.

Le montant est figé sur la contribution au moment de la validation : changer la
récompense ne touche pas les paliers déjà validés.

### Paliers de récompense collectifs

Un défi peut annoncer jusqu'à **5** paliers de récompense : une cible → une somme. Ils
récompensent le groupe, pas celui qui valide.

1. **Atteint une fois = acquis.** Un palier de récompense est atteint la première fois
   qu'un palier validé a une cible **supérieure ou égale** à la sienne (avec +5, un palier
   de récompense à 82 tombe quand 85 est validé ; un même palier validé peut en franchir
   plusieurs). Une remise à zéro ne le reprend pas, et repasser la cible ne le redonne pas.
2. **Bénéficiaires figés à l'atteinte.** Chaque membre qui a au moins un palier validé dans
   le défi à cet instant (celui qui l'atteint compris, remises à zéro comprises) reçoit la
   somme **une fois**, quel que soit son nombre de paliers. Un membre qui valide son
   premier palier après n'en profite pas, même avant le récap.
3. **Versé et annoncé au récap suivant**, comme les primes (`flow: mint`, motif « palier de
   récompense »). Chaque récap annonce les paliers atteints qu'aucun récap posté n'a encore
   affichés, avec leurs bénéficiaires, puis liste ceux qui restent. `milestoneAwards[].recapDay`
   n'est fixé que dans l'écriture qui marque le récap `posted`, et seulement pour les paliers
   qu'il a affichés : un récap refusé par Discord, même toute la journée, laisse l'annonce au
   suivant, et un palier atteint pendant le rendu part au récap d'après (le récap final, lui,
   voit toujours le palier atteint par la preuve finale). Les mentions de bénéficiaires sont
   plafonnées à 20 pour tout le bloc : au-delà de 4 000 caractères, Discord refuse le récap,
   qui serait retenté sans fin et ne clôrait jamais le défi. Un défi terminé à la main verse
   ses paliers dus sans récap pour les annoncer.
4. **Modifiables tant qu'ils ne sont pas atteints.** Après publication, un palier de
   récompense atteint (`milestoneAwards`) ne peut être ni retiré ni modifié, et ses versements
   (`milestone:<cible>:<userId>`) ne bougent pas. Les autres se modifient, se retirent ou
   s'ajoutent ; un palier ajouté ou modifié doit viser **au-dessus du record**, sinon le
   prochain palier validé l'attribuerait sans l'avoir franchi.
5. **Plafonds vérifiés côté serveur** (création, modification, aperçu), sur l'ensemble des paliers, atteints compris : cible au-dessus de la première cible et au plus la
   cible finale (sinon inatteignable), 1 à **100** par palier, **250** au total par membre
   et par défi (une paie hebdomadaire médiane, [`economy.md`](economy.md) §6 : un défi
   collectif court sur plusieurs semaines).

La récompense est un objet (`reward.money`) pour accueillir d'autres types (boosters TCG)
sans migration ; seule la monnaie existe aujourd'hui.

---

## 3. Invariants — ce qui casse en silence

1. **Le document du challenge est la source de vérité.** Série, record, contributions et
   paliers de récompense atteints vivent dans un seul document, modifié uniquement par
   écriture conditionnelle sur `revision` : deux validations simultanées ne peuvent pas
   produire deux paliers. Un palier de récompense est attribué dans **la même écriture**
   que la contribution qui l'atteint : jamais attribué deux fois, jamais sans le palier.
2. **Une preuve est verrouillée (`validating`) avant validation.** Un double clic ne
   passe qu'une fois. Une preuve restée `validating` est finalisée si sa contribution
   existe ; sinon, une fois le verrou vieux de 2 minutes et plus actif dans le processus, son
   jeton est annulé dans le document du challenge (`voidedLocks`) avant de la remettre en
   attente : une validation encore en vol ailleurs ne peut plus enregistrer son palier.
3. **Le versement est revendiqué avant d'être fait** (`pending` → `paying` → `paid`), primes
   de palier et paliers de récompense pareil (`challenge-payouts.ts`, un identifiant par
   versement : `proofId`, ou `milestone:<cible>:<userId>`). Un
   échec repasse en `failed` et sera retenté au récap suivant. Un `paying` qui survit à un
   crash n'est **jamais** retenté automatiquement : le dashboard le signale et l'admin
   tranche (déjà versé / à reverser). Il ne peut le faire que si le versement ne tourne plus
   dans le processus et a été revendiqué il y a plus de 10 minutes : un appel lent au
   portefeuille ne peut pas être doublé par une décision admin. Mieux vaut un versement à vérifier qu'un double
   versement.
4. **Discord est un affichage.** Entête, cartes de preuve et récap se recalculent depuis
   la base ; un échec Discord laisse l'état intact et la synchro est retentée à chaque
   passage du cron (toutes les minutes). L'entête n'est marqué à jour que si aucune invalidation
   (`headerInvalidations`, incrémenté par chaque carte refaite) n'est passée pendant son
   édition : une édition de carte obsolète ne peut pas faire sortir un défi clos du suivi.
5. **Le récap est revendiqué pour le jour avant d'être posté** et envoyé avec un `nonce`
   imposé : un redémarrage au mauvais moment ne le double pas. Le récap final n'est marqué
   publié, et le défi clos, que dans une seule écriture : une coupure entre les deux le fait
   reposter avec le même `nonce`, jamais clore un défi sans récap final.
6. **Les documents d'avant la cible finale** n'ont ni `finalTarget`, ni `state.completedDay`,
   ni `allowSelfValidation`, ni `validatorRoleId`, ni `state.resetUndo`, ni `recap.final`, ni `discord.headerInvalidations`,
   ni `milestones`, ni `milestoneAwards`, ni `proofOnlyThread`, ni `state.missedDaysFrom`, et `lean()` n'applique pas les défauts du modèle : le dépôt les
   complète à la lecture (`withLegacyDefaults`). Absent = sans plafond, fil libre (`proofOnlyThread: false`).

---

## 4. Découpage du code

| Fichier | Rôle |
|---|---|
| `services/relay.rules.ts` | Règles pures : jour Paris, file, éligibilité, validation, remise à zéro |
| `services/challenge-config.ts` | Validation des réglages saisis au dashboard, réglages figés |
| `services/challenge-edit.ts` | Modification d'un défi publié : refus, report de la remise à zéro, aperçu des changements |
| `services/milestone.rules.ts` | Paliers de récompense : atteinte, bénéficiaires, annonce |
| `services/challenge-payouts.ts` | Liste unique des versements (primes et paliers de récompense) |
| `services/thread-guard.rules.ts` | Pièces jointes acceptées, liens, qui peut examiner, message hors sujet dans le fil |
| `services/challenge-thread-guard.service.ts` | Fil réservé aux preuves : suppression, avis temporaire, alerte de permission |
| `services/challenge-review.service.ts` | Dépôt de preuve, revue, reprise des preuves verrouillées, cartes |
| `services/challenge-publication.service.ts` | Publication rejouable (bail de 60 s), entête |
| `services/challenge-daily.service.ts` | Passage du cron : remise à zéro, primes, récap |
| `services/challenge-admin.service.ts` | Création, aperçu, suivi, fin du défi, primes à trancher |
| `services/challenge-views.ts` | Contenu des messages (entête, carte de preuve, récap) |
| `services/challenge-discord.gateway.ts` | Seul fichier qui parle à Discord |
| `testing/challenge-fakes.ts` | Doubles en mémoire pour les tests de bout en bout |

Hors V1 : le TCG et le défi ponctuel. Une preuve dont le message est supprimé reste
examinable : l'admin voit le lien mort dans le dashboard et la refuse.
