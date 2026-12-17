# The Ridge Overlay

Petite app Windows qui reste au-dessus du jeu : une bulle à moitié visible sur le bord droit
de l'écran affiche le nombre de membres en vocal ; un clic ouvre le panneau (onglets, cartes
repliables), le chevron `›` en haut à droite le replie.

Lecture seule : présence vocale en direct, classement de la semaine, ranks Rocket League,
prochaine soirée, challenges en cours et jeux du jour, tous lus depuis les données du bot.
Il suffit de **se connecter avec Discord** (un clic dans le panneau, il faut être membre du
serveur) : tout s'affiche, plus la carte « Mon profil » (niveau et XP, ranks Rocket League,
preuves de challenges, inscriptions aux tournois). Aucun fichier à écrire, aucun jeton à
coller. Toujours aucune écriture : participer aux jeux depuis l'overlay viendra plus tard,
voir [`ROADMAP.md`](ROADMAP.md).

## Stack

Rust + Win32 natif (`windows-sys`), sans WebView ni moteur de jeu : la consommation au repos
prime sur tout le reste.

- Une seule fenêtre *layered* (`WS_EX_LAYERED | TOPMOST | TOOLWINDOW | NOACTIVATE`) :
  elle ne prend jamais le focus, n'apparaît ni dans la barre des tâches ni dans Alt-Tab, et
  ses pixels transparents laissent passer les clics vers le jeu. Seules la bulle et le
  panneau sont cliquables.
- Rendu uniquement sur événement (donnée reçue, clic, survol, molette, changement d'écran) :
  formes dessinées en logiciel dans un DIB 32 bits, texte par GDI (Segoe UI, icônes Segoe
  MDL2 Assets), puis `UpdateLayeredWindow`. Aucun timer, aucune boucle de rendu.
- Réseau : flux SSE du bot. Replié, seul le nombre est suivi (`?view=count`, un événement
  seulement quand le total change, un ping serveur toutes les 25 s) ; le thread reste bloqué
  sur la socket. Le détail (salons, pseudos, avatars) n'est demandé qu'à l'ouverture du
  panneau (`?view=full`) et lâché à la fermeture.
- Cartes : `GET /api/overlay/cards` est appelé à l'ouverture du panneau, puis toutes les 60 s
  tant qu'il reste ouvert ; à la fermeture le thread s'arrête. Replié, aucune requête de
  cartes. Un rafraîchissement raté garde les dernières données reçues (le pied du panneau dit
  si le bot est joignable) ; un bot trop ancien (404) laisse les cartes en « Bientôt
  disponible » sans réessayer avant la prochaine ouverture.
- Avatars : relayés par le bot (`/api/overlay/avatar/<clé>`, même jeton), jamais demandés
  directement à Discord : la clé est opaque, elle ne contient pas l'identifiant Discord du
  membre. Téléchargés à l'ouverture, PNG ≤ 512 Ko. Cache LRU plafonné à 48 images (≈ 0,8 Mo
  décodés au plus) pour qu'ouvrir et fermer le panneau toute une soirée n'accumule pas
  d'images en mémoire ; à la fermeture, les téléchargements en attente sont abandonnés et
  les échecs oubliés (retentés à la prochaine ouverture).
- Mon profil : `GET /api/overlay/me` une fois à l'ouverture du panneau si le membre est
  connecté, jamais replié, aucun rafraîchissement périodique. Connexion et déconnexion :
  voir [Connexion d'un membre](#connexion-dun-membre).
- Non connecté : le thread du compteur dort sur une variable de condition jusqu'à la
  connexion, sans requête, sans timer ni réveil ; le panneau n'ouvre ni flux ni cartes et
  propose *Se connecter avec Discord* à la place des cartes.
- Coupure : reconnexion avec backoff exponentiel plafonné à 60 s ; « Hors ligne » dans la
  bulle (`–`, anneau ambre) et dans le pied du panneau. Un compteur périmé n'est jamais
  affiché comme valeur en direct. Le jitter (moitié fixe, moitié aléatoire) évite que tous
  les overlays coupés par un même redémarrage du bot se reconnectent au même instant.
- Un flux qui se ferme normalement après avoir livré des données (le bot renouvelle chaque
  flux toutes les 30 min) est rouvert sans rien signaler : pas de « Hors ligne » fugace à
  chaque renouvellement. Une erreur (coupure, réponse illisible) est toujours signalée ; si
  le flux avait livré des données, la reconnexion repart du délai le plus court.

```
overlay/
├── core/   # logique pure, testée sous Linux : config, SSE, backoff, placement, rendu logiciel, vue
└── app/    # le binaire Windows : fenêtre Win32, GDI, threads réseau
```

`core/src/view.rs` produit une liste d'opérations de dessin et de zones cliquables à partir de
l'état ; `app/` ne fait que l'exécuter. Toute la mise en page se teste donc sans Windows.

## Côté bot

- `GET /api/overlay/voice/stream?view=count|full` (SSE), `GET /api/overlay/voice` (JSON),
  `/api/overlay/cards` et `/api/overlay/avatar/<clé>` acceptent deux jetons, pour **les
  mêmes données publiques** :
  - le jeton d'un **membre connecté avec Discord** (cas normal, voir
    [Connexion d'un membre](#connexion-dun-membre)) ;
  - le jeton partagé `overlay:read` (JWT signé par `WEB_JWT_SECRET`, 180 jours), généré au
    dashboard (Accueil → **Overlay Windows** → *Générer un jeton*). Gardé pour les overlays
    déjà installés avec un `overlay.toml` ; plus nécessaire pour un nouveau membre.
  Aucun des deux n'ouvre autre chose (refusés par toutes les routes admin et Activity).
- Flux SSE : 100 ouverts au plus en tout, 4 par membre connecté (un overlay en garde un
  replié et deux panneau ouvert). Un flux ouvert avec un jeton membre est coupé dès que
  cette session est révoquée ou que le membre quitte le serveur, et au plus tard à
  l'expiration de la session.
- Seuls les salons vocaux visibles par `@everyone` sont exposés ; les bots sont exclus.
- `GET /api/overlay/cards` (JSON, même jeton) : une section par carte, chacune
  `ok` (avec ses données), `disabled` (fonction coupée sur le bot) ou `error` (lecture
  ratée) ; une carte en panne n'empêche pas les autres de s'afficher. Résultat gardé 30 s
  côté bot : dix overlays ouverts font une lecture en base toutes les 30 s, pas dix.
- `GET /api/overlay/avatar/<clé>` : avatar 64 px en PNG, seulement pour une clé que le bot
  a lui-même émise dans une réponse récente. Clé = HMAC de l'URL de l'avatar avec un secret
  tiré au démarrage : elle change à chaque redémarrage du bot.
- Les réponses ne contiennent ni identifiant Discord, ni salon, ni message, ni réponse de jeu
  (cible du Bingo ou du Juste Prix, énigme, réponses du quiz) : seulement des pseudos, des
  clés d'avatar et des libellés déjà calculés (heures de Paris).

- `GET /api/overlay/me` (jeton **membre**, voir plus bas) : le profil du seul membre du
  jeton, gardé 30 s côté bot. Aucun paramètre : impossible de demander celui d'un autre.

| Carte | Source | Ce qui est montré |
|---|---|---|
| Classement | `stats.activityPoints` (remis à zéro le lundi) | top 5 de la semaine, points |
| Rocket League | liens `/rl lier`, derniers ranks connus | top 5 par playlist (rang, MMR), date du relevé |
| Tournois RL | tournois en base (synchro Prime existante), filtres des annonces | les 3 prochains : nom, format, heure, statut, inscrits, seconde chance |
| Prochaine soirée | soirées `pending` / `started` | celle en cours, sinon la plus proche : nom, jeu, heure, places |
| Challenges | défis publiés | palier du jour, série, validé aujourd'hui ou non, palier collectif suivant |
| Jeux du jour | jeu d'arcade planifié du jour + quiz | en cours / à venir / rien, nombre de joueurs |
| Mon profil (connecté) | `profil.lvl` / `profil.exp` (même calcul que `/me` et l'Activity), lien `/rl lier` + derniers ranks connus, preuves `challenge_proofs` du membre sur les défis publiés, tournois en base où il est inscrit | niveau, barre d'XP, ranks par playlist, preuves validées et dernière preuve, inscriptions à venir (principal ou seconde chance) |

Repliée, une carte garde une pastille d'état à droite de son titre, tirée des mêmes données
(`core/src/badges.rs`) : prochain tournoi et inscrits, heure de la soirée ou « En cours »,
défis en cours, jeu en cours. Un point vert = en cours, bleu = aujourd'hui, ambre = défi à
valider. Pas de donnée, pas de pastille ; aucun décompte relatif (le bot n'envoie que des
libellés), donc rien à recalculer avec l'heure : la pastille change quand les cartes arrivent.

Rocket League : l'overlay n'appelle jamais l'API Prime (quota). Il lit le cache des ranks
(rafraîchi par la synchro quotidienne des rôles) ou, à défaut, le dernier relevé enregistré
(liaison du compte, podium du lundi) : le plus récent des deux. Sans `PRIME_API_TOKEN`, la
carte est `disabled`. Les tournois sont lus en base, jamais demandés à Prime ; ils ne sont
listés que si les annonces de tournois sont activées au dashboard (sinon `tournaments: null`).
Prime ne fournit pas de nombre de places : la carte montre les inscrits, pas une capacité.
Politique de cache complète : [`ROADMAP.md`](ROADMAP.md#politique-de-cache-et-de-rafraîchissement).

## Connexion d'un membre

Sans connexion, le panneau affiche *Se connecter avec Discord* à la place des cartes (le
bouton est aussi dans l'onglet **Plus**). Une fois connecté, le jeton membre sert à **tout**
: vocal, cartes, avatars et « Mon profil ». Un `overlay.toml` qui contient encore un jeton
partagé reste valable : l'overlay l'utilise pour les données publiques, et la connexion
Discord n'ajoute alors que « Mon profil ».

```
overlay                         navigateur                    bot                         Discord
  │ vérificateur v (32 octets aléatoires, BCryptGenRandom), écoute 127.0.0.1:<port éphémère>
  │── ouvre ──► /api/overlay/auth/start?port&challenge=SHA256(v)
  │                                  │◄─ cookie nonce + 302 ─────┤ state = JWT signé {nonce, port, challenge}, 10 min
  │                                  │── authorize (scope identify) ───────────────────────► │
  │                                  │◄──────────────────────── 302 code + state ───────────┤
  │                                  │── /api/overlay/auth/callback ─► │ state + cookie vérifiés, code échangé
  │                                  │                                 │ (secret client côté bot), membre du serveur ?
  │                                  │                                 │ jeton Discord révoqué aussitôt
  │◄── GET 127.0.0.1:<port>/callback?ticket=… (302 du bot) ───────────┤ ticket aléatoire, usage unique, 2 min
  │── POST /api/overlay/auth/redeem {ticket, v} ──────────────────────► │ SHA256(v) == challenge ?
  │◄────────────────────────────────── jeton membre (90 jours) ───────┤ session `overlay_sessions`
```

- **Pourquoi ce flux** : Discord n'accepte que des redirections enregistrées à l'identique,
  donc pas de port éphémère côté Discord ; le code arrive au bot (secret client jamais sur le
  PC). Le ticket, lui, ne part que vers le `127.0.0.1` de la machine qui a ouvert le
  navigateur, et ne s'échange qu'avec le vérificateur resté dans l'overlay (même principe
  que PKCE). Un sondage par code d'appairage serait plus simple mais permettrait d'envoyer
  à quelqu'un un lien de connexion et de récupérer son jeton ; il réveillerait aussi l'overlay
  toutes les quelques secondes pendant l'attente.
- **Anti-CSRF** : `state` signé (portée `overlay:login`, 10 min) lié à un cookie `HttpOnly`,
  `SameSite=Lax`, `Secure`, posé par `/start` sur `/api/overlay/auth` ; un `state` falsifié,
  expiré ou sans le bon cookie donne une page d'erreur, sans appel à Discord.
- **Jeton membre** : JWT `{ scope: 'overlay:member', sub, jti }`, 90 jours, adossé à une
  session `overlay_sessions` vérifiée à chaque requête, avatars compris (cache 1 min, vidé à
  la révocation : une lecture en base par session et par minute au plus). Accepté par les
  routes publiques de l'overlay, qui renvoient exactement ce que voit le jeton partagé ;
  refusé par les routes admin et Activity ; seul `/api/overlay/me` lit le membre, et
  uniquement celui du jeton. Le jeton partagé est refusé par `/api/overlay/me`. Base
  injoignable pendant la vérification : 503, jamais 401, pour ne pas déconnecter un membre
  sur une panne.
- **Session refusée** (401 sur n'importe quelle route) : l'overlay oublie le jeton, l'efface
  du coffre Windows, affiche « Session terminée » et revient à *Se connecter*. Les threads
  réseau s'arrêtent jusqu'à la prochaine connexion.
- **Révocation** (coupe aussi le flux vocal ouvert de la session) : *Se déconnecter* dans
  l'overlay (session révoquée côté bot, jeton effacé du coffre Windows), dashboard → Accueil → Overlay Windows → *Membres connectés* →
  *Révoquer*, ou départ / exclusion du serveur (toutes ses sessions, à l'événement Discord ;
  s'il est manqué, bot arrêté, à la vérification suivante de la session, une par minute au plus). Changer
  `WEB_JWT_SECRET` révoque toujours tout.
- **Stockage** : le jeton vit dans le Gestionnaire d'identification Windows (cible
  `TheRidgeOverlay/membre/<serveur>`, type générique, chiffré par DPAPI pour la session
  Windows de l'utilisateur), jamais dans `overlay.toml`. Si Windows refuse de l'écrire, la
  connexion vaut jusqu'à la fermeture et le panneau le dit.
- **Limites** : `/start`, `/callback` et `/redeem` plafonnés à 30 requêtes par minute
  chacun (global : derrière le proxy, le bot ne distingue pas les clients). Ni code, ni
  ticket, ni jeton dans les logs ; le journal note seulement « <membre> s'est connecté /
  déconnecté ».
- Fenêtre de connexion : 5 minutes. Pendant ce temps, un thread attend sur la socket
  loopback (bloqué, sans sondage) et un autre dort jusqu'à l'échéance ; *Annuler la connexion*
  ou l'échéance les libèrent. Hors connexion : aucun port ouvert, aucun thread de plus.

## Installer et lancer (Windows 10/11, x64)

1. Récupérer `the-ridge-overlay.exe` : artefact `the-ridge-overlay-windows` du workflow
   *Overlay Windows* (onglet Actions de la PR), ou compiler (ci-dessous).
2. Lancer l'exe et cliquer la bulle sur le bord droit de l'écran.
3. *Se connecter avec Discord* : autoriser dans le navigateur, revenir en jeu. C'est tout ;
   la connexion est gardée 90 jours (coffre Windows).

Pour quitter : panneau → onglet **Plus** → *Quitter l'overlay*.

`overlay.toml` est **facultatif** (modèle : [`overlay.example.toml`](overlay.example.toml), à
côté de l'exe ou dans `%APPDATA%\TheRidgeOverlay\`) : sans lui, l'overlay vise
`https://theridge.fr`. Il sert à viser un autre bot (`api_url`, par exemple le staging), à
choisir l'écran et la hauteur de la bulle, ou à garder un ancien jeton partagé (`token`).
Les variables `RIDGE_OVERLAY_API_URL` / `RIDGE_OVERLAY_TOKEN` priment sur le fichier ;
`RIDGE_OVERLAY_CONFIG` peut pointer vers un autre fichier. Chaque `api_url` a sa propre
connexion dans le coffre Windows.

Compiler soi-même : installer Rust (`rustup`, toolchain MSVC), puis dans `overlay/` :

```powershell
cargo build --release -p the-ridge-overlay
.\target\release\the-ridge-overlay.exe
```

Dev sous Linux (pas d'affichage, mais tests et aperçu de la mise en page) :

```bash
cargo test --workspace
cargo run -p ridge-overlay-core --example preview -- /tmp 1.25   # bulle + panneau en PNG, texte en cadres
cargo check -p the-ridge-overlay --target x86_64-pc-windows-msvc  # rustup target add x86_64-pc-windows-msvc
```

## Limites connues

- Plein écran **exclusif** : aucune fenêtre ne peut s'afficher par-dessus. Passer le jeu en
  *plein écran fenêtré / sans bordure*.
- Pas de focus clavier (c'est le prix du « non activant ») : pas d'Échap, on replie à la souris.
- La molette fait défiler le panneau si Windows envoie la molette à la fenêtre survolée
  (réglage par défaut de Windows 10/11).
- Un jeu qui se remet lui-même en *topmost* peut passer devant ; l'overlay se remet au
  premier plan à chaque rendu (donnée reçue, survol, clic).
- Un flux qui meurt sans fermer la connexion est détecté en 60 s au plus (délai de lecture).
- Replié, le flux détaillé encore ouvert se ferme au plus tard au ping suivant (≤ 25 s) : une
  lecture réseau bloquée ne s'interrompt pas. Rouvrir le panneau avant reprend cette connexion
  (et affiche aussitôt son dernier état) au lieu d'en ouvrir une autre : jamais plus d'un flux
  détaillé par overlay, quel que soit le nombre d'ouvertures.

## Tester sur le PC (checklist)

Fonctionnel :

- [ ] Sans `overlay.toml` et jamais connecté : bulle `?` à anneau ambre ; chaque onglet
      propose *Se connecter avec Discord* au lieu des cartes ; pied « Non connecté · theridge.fr ».
- [ ] `overlay.toml` avec `api_url` invalide : bulle `!`, le panneau dit quoi corriger et où.
- [ ] Ancien `overlay.toml` avec jeton partagé valide : tout marche comme avant, sans connexion.
- [ ] Jeton partagé faux : anneau ambre, « Jeton d'overlay.toml refusé » dans le panneau.
- [ ] Connecté : la bulle affiche le nombre en vocal ; rejoindre/quitter un salon le met à
      jour en ~1 s.
- [ ] Clic sur la bulle → panneau à droite ; salons, pseudos, avatars, pastilles vertes.
- [ ] Onglets, repli des cartes, molette sur une longue liste, *Quitter*.
- [ ] Cartes repliées : pastilles lisibles sur une ligne à 100 %, 150 % et 200 %, titres entiers.
- [ ] Classement : mêmes noms et points que le récap du dashboard (Accueil → top de la semaine).
- [ ] Rocket League : mêmes rangs que `/rl classement` ; « Relevé il y a … » cohérent.
- [ ] Tournois RL : mêmes tournois et compteurs d'inscrits que l'annonce Discord ; cliquer
      « Je participe » sur Discord puis rouvrir le panneau (ou attendre 60 s) : le pseudo apparaît.
- [ ] Ouvrir le panneau 20 fois de suite : aucun appel Prime de plus dans les logs du bot
      (seuls `/rl`, la synchro des tournois et les crons en font).
- [ ] Prochaine soirée : nom, jeu, heure de Paris, places restantes conformes au post Discord.
- [ ] Challenges : palier du jour et série conformes au fil `#challenges` ; « Validé
      aujourd'hui » après une preuve validée.
- [ ] Jeux du jour : le jeu d'arcade du planning, « En cours » pendant la partie ; le quiz
      « En cours » pendant qu'il est ouvert. Jamais de réponse ni de cible affichée.
- [ ] Avatars des cartes et du vocal affichés ; aucune requête vers `cdn.discordapp.com`
      depuis le PC (tout passe par le domaine du bot).
- [ ] Panneau replié 10 min : aucune requête `/api/overlay/cards` dans les logs du bot.
- [ ] Bot pas encore à jour (route absente) : cartes « Bientôt disponible », aucun chiffre.
- [ ] Wi-Fi coupé 2 min puis rétabli : « Hors ligne », puis retour seul, sans crash.

Connexion membre (**à tester sur le PC de Jordan** : navigateur et coffre Windows ne se
testent pas sur le VPS) :

- [ ] Sans `overlay.toml` : *Se connecter avec Discord* depuis l'Accueil, le navigateur par
      défaut s'ouvre sur Discord (scope « identify » seulement) ; après *Autoriser*, page
      « Overlay connecté » sur `127.0.0.1`, et, panneau resté ouvert, le vocal et les cartes
      apparaissent sans redémarrer ; la bulle passe au nombre en vocal.
- [ ] Pas de fenêtre du pare-feu Windows (l'écoute est sur `127.0.0.1` seulement).
- [ ] *Annuler* sur Discord : « Connexion annulée », l'overlay revient à *Se connecter*.
- [ ] *Annuler la connexion* dans l'overlay pendant l'attente, puis relancer : ça marche.
- [ ] Ne rien faire 5 min : « Connexion abandonnée » dans le panneau.
- [ ] Compte Discord pas membre du serveur : message clair, pas de session créée.
- [ ] Gestionnaire d'identification → *Informations d'identification Windows* → entrée
      `TheRidgeOverlay/membre/theridge.fr` présente ; `overlay.toml` inchangé.
- [ ] Quitter et relancer l'overlay : toujours connecté, profil chargé à l'ouverture du panneau.
- [ ] Mon profil : niveau et XP identiques à `/me`, ranks identiques à `/rl rank`
      (relevé possiblement plus ancien, l'âge est affiché), preuves et tournois cohérents.
- [ ] *Se déconnecter* : retour à *Se connecter*, entrée supprimée du coffre Windows ; le
      dashboard ne liste plus la session.
- [ ] Révoquer la session depuis le dashboard, panneau replié : en quelques secondes la bulle
      passe à `?` (le bot coupe le flux), le panneau dit « Session terminée » et propose de
      se reconnecter ; l'entrée du coffre Windows a disparu.
- [ ] Sans `overlay.toml`, *Se déconnecter* : retour au panneau « Connecte-toi », bulle `?`,
      plus aucune requête vers le bot (logs) tant qu'on ne se reconnecte pas.
- [ ] Mon profil s'affiche pour un membre qui a de l'XP vocale (XP fractionnaire, cf. #174).
- [ ] Panneau replié 10 min, connecté : aucune requête `/api/overlay/me` dans les logs.

Jeu et fenêtre :

- [ ] Jeu en plein écran sans bordure : bulle visible, le jeu garde le focus quand on clique
      la bulle ou le panneau, clics à côté de la bulle reçus par le jeu.
- [ ] Alt-Tab : l'overlay n'apparaît pas dans la liste et reste au-dessus.
- [ ] Échelles 100 / 125 / 150 / 200 % : bulle et panneau nets, à la bonne taille, collés au bord.
- [ ] Deux écrans (`screen = 1`), échelles différentes ; débrancher l'écran → repli sur le principal.
- [ ] Barre des tâches à droite ou masquée automatiquement : la bulle reste dans la zone utile.
- [ ] Changement de résolution en jeu : la bulle se recale.

## Mesures

Rien n'est mesuré sur un vrai PC de jeu à ce stade : les chiffres ci-dessous sont à relever.

**CPU / RAM** (PowerShell, overlay lancé, connecté) :

```powershell
.\tools\measure-overlay.ps1 -Seconds 120 -Label non-connecte -Csv mesures.csv   # jamais connecté, bulle seule
.\tools\measure-overlay.ps1 -Seconds 120 -Label replie       -Csv mesures.csv   # bulle seule
.\tools\measure-overlay.ps1 -Seconds 120 -Label ouvert       -Csv mesures.csv   # panneau ouvert, sans toucher
```

Attendu, **à vérifier sur le PC** : `non-connecte` à 0 % de CPU, aucun trafic réseau ; `replie`
connecté avec Discord identique à `replie` avec un jeton partagé (même flux, seule la
vérification de session change, côté bot).

Relever `cpuAvgPercent`, `cpuMaxPercent`, `workingSetAvgMB`, `privateAvgMB`, `threads`.
Le passage `ouvert` inclut désormais les cartes (une requête à l'ouverture puis une par
minute) : le comparer au passage `replie`, qui ne doit pas avoir bougé par rapport à la V1.

**Temps par image** (même jeu, même scène, avec et sans overlay) :

1. Outil : [PresentMon](https://github.com/GameTechDev/PresentMon) (CLI) ou CapFrameX.
2. Scène reproductible : Rocket League, *Free Play* sur la même carte, même trajet
   (ou un replay), même réglage graphique, plein écran sans bordure, overlay replié.
3. Durée : 60 s par passe, après 30 s de chauffe ; 3 passes sans overlay, 3 avec, en alternant.
4. Capture :
   ```powershell
   PresentMon.exe --process_name RocketLeague.exe --timed 60 --terminate_after_timed --output_file sans-1.csv
   ```
5. Résumé : `.\tools\frametime-summary.ps1 -Csv sans-1.csv, sans-2.csv, sans-3.csv, avec-1.csv, avec-2.csv, avec-3.csv`
   donne FPS moyen, frametime moyen, 1 % low, p99, max par passe.
6. Comparer les moyennes des 3 passes ; un écart plus petit que l'écart entre deux passes
   d'une même série n'est pas significatif.
