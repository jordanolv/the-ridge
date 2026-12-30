# Mes photos — exploitation

Section *📸 Mes photos* de **Mon profil** dans l'Activity (clic sur son pseudo) : chaque membre dépose 2 à 3 photos de lui (3 emplacements remplaçables), les voit et peut
tout supprimer. Les photos serviront plus tard aux cartes TCG à son image ; **rien n'est publié ni généré dans cette
version**, rien ne part sur Discord. Seul Jordan (`OWNER_DISCORD_ID`) voit le sous-onglet *Validation* de Mon profil (Valider / Refuser).

Ce document s'adresse à DevOps : toute intervention sur le VPS, les secrets, les volumes ou Dokploy passe par lui.

## Configuration

| Variable | Rôle |
|---|---|
| `PHOTOS_DIR` | Dossier **absolu** des photos, monté hors de l'image et hors du dépôt. Le bot ne le crée jamais. |
| `OWNER_DISCORD_ID` | Le seul compte qui consulte et valide les photos des autres (identité vérifiée par le jeton Discord). Vide : personne. Les admins Discord n'y ont pas accès. |
| `GUILD_ID` | Déjà présent ; seuls les membres du serveur ont accès à la page. |

Chemins retenus avec DevOps :

| Env | Hôte | Conteneur (`PHOTOS_DIR`) |
|---|---|---|
| Production | `/srv/the-ridge-photos` | `/data/member-photos` (bind mount Dokploy, application `production`) |
| Dev (machine de dev) | — | `/home/orca/.local/state/the-ridge-dev/photos` |

`PHOTOS_DIR` vide, relatif, absent ou sans droits lecture + écriture + traversée : **le dépôt est fermé**, le bot démarre
et tourne normalement. La page affiche « Le dépôt de photos n'est pas encore ouvert », l'envoi répond 503, aucun dossier
de repli n'est créé (rien ne finit dans la couche du conteneur). Au démarrage le journal du conteneur l'indique :

```
[Mes photos] PHOTOS_DIR absent ou inaccessible : dépôt des photos fermé (docs/member-photos.md).
```

Aucune route statique ne sert ce dossier : les photos ne sortent que par l'API authentifiée, vers leur auteur ou vers
`OWNER_DISCORD_ID`, avec `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` et une CSP `sandbox`.

### Compte du processus et droits

Le `Dockerfile` de `main` part de `node:22-slim` sans directive `USER` : le processus `node dist/index.js` tourne en
**root (UID 0, GID 0)**. Le dernier log de build prod lu (`/etc/dokploy/logs/the-ridge-bot-gqrmc0/`, 2026-12-22) montre
les mêmes 9 étapes, sans `USER`. Incertitude : une surcharge d'utilisateur côté Dokploy ou Swarm ne se voit ni dans le
dépôt ni dans le log. À confirmer : `docker inspect --format '{{.Config.User}}' <conteneur>` (vide = root).

Droits attendus sur l'hôte : `/srv/the-ridge-photos` en `root:root`, mode `0700`. Le bot y crée un dossier par membre en
`0700` et chaque photo en `0600`. Si le processus change un jour d'utilisateur (`USER node`, UID 1000), il faudra
`chown -R 1000:1000` le dossier avant le redéploiement, sinon le dépôt se ferme (sans panne du bot).

## Données

- Fichiers : `PHOTOS_DIR/<pseudo>__<ID Discord>/<uuid>.jpg`, par exemple `eloise-l__444444444444444444/…jpg`. Le
  pseudo est le nom affiché sur le serveur, lu côté bot auprès de Discord (jamais envoyé par le navigateur), réduit à
  `[a-z0-9-]` (accents retirés, 32 caractères au plus, `membre` s'il ne reste rien). Il ne sert qu'à s'y retrouver :
  l'identité et les droits passent toujours par l'ID Discord, qui distingue aussi les homonymes. Après un changement de
  pseudo, les photos restent lisibles, remplaçables et supprimables ; le dossier est renommé au dépôt suivant, sans
  doublon. Les photos sont écrites une seule fois (fichier temporaire `.tmp-<uuid>` puis renommage), jamais modifiées :
  un remplacement crée un nouveau fichier et efface l'ancien.
- MongoDB : collection `member_photos`, un document par membre (références des fichiers, dimensions, révision,
  validation). Aucune image en base, aucune date de naissance lue.
- Dans l'Activity, le navigateur décode d'abord la photo (`createImageBitmap`, orientation appliquée) et l'envoie en JPEG
  sans EXIF ni GPS, réduite à 2048 px sans passer sous 600 px de côté (`activity/src/lib/member-photos-normalize.ts`,
  `photo-upload-size.ts`). Ce qu'il ne sait pas lire part tel quel : le serveur juge toujours, et c'est aussi lui qui
  protège un appel direct à l'API.
- Côté serveur, chaque photo est décodée puis redessinée en JPEG par **sharp** (libvips) dans un processus à part (20 s
  au plus, deux à la fois) : EXIF, GPS et profils retirés, orientation appliquée, 2048 px au plus, réduction dès le
  décodage pour un JPEG. Pas `@napi-rs/canvas` : son `loadImage` cherche « <svg » dans tout le fichier avant de lire la
  signature, et un PNG, JPEG ou WebP dont le premier « <s » est « <svg » (XMP, commentaire, octets en fin de fichier)
  était pris pour un SVG et refusé (« Invalid SVG image », vu en prod sur un PNG 1254 × 1254). Refus clairs : autre
  format que JPEG / PNG / WebP (lu dans les octets ; HEIC, AVIF, GIF, BMP et TIFF sont nommés dans le message), plus de
  10 Mo, moins de 600 px de côté, plus de 50 mégapixels ou 12 000 px annoncés dans l'en-tête (refusé avant décodage),
  fichier que sharp rejette, tronqué compris (415 « Photo illisible »). Sur iPhone, le sélecteur de la page convertit
  en général le HEIC en JPEG ; sinon le navigateur le convertit s'il sait le lire, et le refus de format s'affiche s'il
  ne sait pas.
- Un décodeur trop lent, tué par le système (mémoire) ou impossible à lancer est une erreur interne : 503 « La photo n'a
  pas pu être traitée de notre côté », jamais « illisible ». Chaque refus, échec ou décodage de plus de 5 s est journalisé
  (`[Mes photos]` dans la sortie du conteneur, `bot_logs` feature `member-photos`) avec la cause, le format, le poids,
  les dimensions annoncées, l'attente, la durée et la mémoire du décodeur. Un fichier rejeté ajoute sa forme
  (`describeImageStructure`) : 12 premiers octets en hexadécimal, profondeur et type de couleur d'un PNG, noms des blocs
  PNG / segments JPEG / blocs WebP et ce qui suit la fin de l'image. Ni membre, ni nom de fichier, ni contenu de métadonnée.
- Tests sur des photos synthétiques (`src/features/member-photos/testing/fixtures/`, générées par
  `scripts/generate-photo-fixtures.py`) ; `scripts/check-member-photo-decoder.ts` rejoue les dépôts sur `dist/` après
  `npm run build`, en CI et dans `node:22-slim` (`member-photos-decoder.yml`).
- Remplacer une photo annule la validation (révision suivante, statut « en attente »). Une décision n'est enregistrée que
  pour la génération et la révision affichées à Jordan : une fiche recréée après suppression reçoit une nouvelle génération,
  une décision prise sur l'ancienne est refusée (409). « Supprimer mes photos » efface la fiche puis les fichiers et le
  dossier du membre ; elle est refusée (429) tant qu'un envoi du membre est en cours, sinon cet envoi recréerait la fiche. Un fichier sans fiche (crash, effacement raté) est supprimé par
  `MemberPhotosCron` (au démarrage puis toutes les heures, après 15 min de grâce) ; il ne touche qu'aux noms qu'il a
  lui-même créés.

## Sauvegarde (à mettre en place par DevOps)

Les photos et la collection `member_photos` vont ensemble : restaurer l'une sans l'autre donne soit des fichiers
orphelins (supprimés par le ménage horaire), soit des emplacements vides (le membre redépose). Les fichiers étant
immuables, une copie à chaud est cohérente.

1. **Copie locale** quotidienne vers un dossier root `0700` hors de `/srv/the-ridge-photos`, par exemple
   `rsync -a --delete /srv/the-ridge-photos/ /srv/backups/the-ridge-photos/`. `--delete` propage les suppressions des
   membres dès la copie suivante.
2. **Restic** hors du VPS, à prévoir : dépôt et mot de passe en secrets DevOps,
   `restic backup /srv/the-ridge-photos --tag the-ridge-photos`, puis
   `restic forget --tag the-ridge-photos --keep-daily 7 --keep-weekly 4 --prune`.
3. **Rétention et suppression des copies** : une photo supprimée par son auteur disparaît tout de suite du dossier vivant,
   de la copie locale au passage suivant, et des instantanés restic à l'expiration de la rétention (au plus 4 semaines
   avec les réglages ci-dessus). Sur demande explicite d'effacement immédiat, DevOps supprime les instantanés concernés
   (`restic forget <id> --prune`) avec l'accord de Jordan.
4. La collection `member_photos` suit les sauvegardes MongoDB existantes.

Vérifier une restauration : restaurer dans un dossier temporaire, comparer le nombre de fichiers
(`find … -name '*.jpg' | wc -l`) aux références de `member_photos`.

## Tests

Tests isolés uniquement, sur dossiers temporaires et données fictives, sans bot ni base réelle :

```bash
npm test                                   # unitaires + HTTP (isolation membres/admins, validation, remplacement, suppression)
npm --prefix activity run build            # typage + build de l'Activity

# aperçu bureau + mobile sur données fictives (workflow e2e-member-photos.yml en CI)
cd activity
npm install --no-save playwright@1.66.1 && npx playwright install chromium
npx vite --host 127.0.0.1 --port 5173 --strictPort &
node e2e/member-photos.mjs                 # captures dans activity/e2e-shots/
```

Aperçu manuel hors Discord : `?view=photos` (membre, ouvre Mon profil sur Mes photos), `?view=me&section=review&as=reviewer` (validation).

Jordan teste directement en production, après accord séparé. Aucune étape sur le bot de dev.

## Mise en production (DevOps, après fusion et accord de Jordan)

1. Sauvegarder la configuration actuelle : export de l'onglet *Environment* et des montages de l'application
   `production`, noter le commit déployé.
2. Créer `/srv/the-ridge-photos` (`root:root`, `0700`).
3. Ajouter le bind mount `/srv/the-ridge-photos` → `/data/member-photos` et `PHOTOS_DIR=/data/member-photos` ; vérifier
   que `OWNER_DISCORD_ID` contient l'identifiant Discord de Jordan.
4. Redéployer.
5. Vérifier après redéploiement :
   - pas de ligne « `[Mes photos] PHOTOS_DIR absent ou inaccessible` » dans les logs du conteneur ;
   - dans le conteneur, `ls -ld /data/member-photos` et `stat -c '%U:%G %a' /data/member-photos` → `root:root 700` ;
   - Jordan ouvre *Mon profil → Mes photos* : pas de bandeau « pas encore ouvert », dépôt d'une photo, fichier présent sous
     `/srv/the-ridge-photos/<son pseudo>__<son ID Discord>/` ;
   - sous-onglet *Validation* visible pour Jordan seulement ;
   - nouveau redéploiement : la photo est toujours là (montage persistant) ;
   - « Supprimer mes photos » : le dossier du membre disparaît.
6. Activer la sauvegarde locale et restic.

### Retour à la version initiale

Le code est additif : revenir au commit précédent (redéploiement du commit noté à l'étape 1) suffit. Restaurer la
configuration sauvegardée, retirer `PHOTOS_DIR` et le montage. Le dossier `/srv/the-ridge-photos` et la collection
`member_photos` restent inertes ; les effacer ne se fait qu'avec l'accord de Jordan. Retirer seulement `PHOTOS_DIR`
(puis redémarrer) ferme le dépôt sans toucher aux photos existantes.

## Annonce `/annonce-photos`

`/annonce-photos` publie, dans le salon où elle est lancée, un embed qui invite les membres à envoyer 2 à 3 portraits nets
et individuels, rappelle la confidentialité et porte un seul bouton **Upload photo** (`activity:open:photos`). Chaque
membre qui clique ouvre *Mon profil → Mes photos* dans sa propre session Activity (intention de lancement enregistrée pour lui seul).
L'embed ne mentionne personne (`allowedMentions` vide) et ne contient aucune photo.

- Réservée à `OWNER_DISCORD_ID` : tout autre compte, ou tout le monde si la variable est vide, reçoit un refus privé et
  rien n'est publié. La commande est en plus masquée aux non-administrateurs (`default_member_permissions`).
- Salon textuel ou vocal seulement (pas de fil : le bouton n'y lance pas l'Activity). Le bot a besoin de *Voir le salon*,
  *Envoyer des messages* et *Intégrer des liens* ; sinon, refus privé et rien n'est envoyé. Les membres ont besoin de
  *Utiliser les activités* dans ce salon.
- Enregistrement : les commandes slash sont envoyées à la guilde `GUILD_ID` au démarrage seulement si
  `AUTO_DEPLOY_COMMANDS=true` dans l'env de l'application. Si la variable est déjà active, le redéploiement suffit ;
  sinon, l'activer le temps d'un redémarrage. Un client Discord ouvert peut demander un rechargement (Ctrl+R) avant
  d'afficher la commande.

## Reprise dans `dev`

Cette branche part de `main`. Après fusion, ramener `main` dans `dev` par une PR (`git merge origin/main` sur une branche
issue de `dev`). Conflits attendus, simples : `CLAUDE.md`, `.env.example`, `.gitignore`, `src/shared/cron/cron-manager.ts`.
Une première version écrite sur `dev` est conservée sur `jordanolv/activity-my-photos-page` ; la version de `main` la
remplace. Sur `dev`, l'import de photos du générateur d'illustrations TCG décode avec Skia (`loadImage`), dans le processus
du bot : il hérite du risque de plantage sur fichier tronqué et du faux SVG (« Invalid SVG image »), et gagnerait à
passer par `photo-decoder.process.ts`.
