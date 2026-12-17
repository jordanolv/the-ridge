# The Ridge Overlay

Petite app Windows qui reste au-dessus du jeu : une bulle à moitié visible sur le bord droit
de l'écran affiche le nombre de membres en vocal ; un clic ouvre le panneau (onglets, cartes
repliables), le chevron `›` en haut à droite le replie.

V1 : bulle, panneau, présence vocale en direct. Les cartes Classement, Rocket League et
Prochaine soirée existent mais affichent « Bientôt disponible » : le bot ne les expose pas
encore à l'overlay (suite dans [`ROADMAP.md`](ROADMAP.md)).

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
- Avatars : téléchargés à l'ouverture, seulement depuis `cdn.discordapp.com`, PNG ≤ 512 Ko.
  Cache LRU plafonné à 48 images (≈ 0,8 Mo décodés au plus) pour qu'ouvrir et fermer le
  panneau toute une soirée n'accumule pas d'images en mémoire ; les téléchargements en
  attente sont abandonnés à la fermeture.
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

- `GET /api/overlay/voice/stream?view=count|full` (SSE) et `GET /api/overlay/voice` (JSON),
  protégés par un jeton `overlay:read` (JWT signé par `WEB_JWT_SECRET`, 180 jours).
- Le jeton se génère dans le dashboard : Accueil → **Overlay Windows** → *Générer un jeton*.
  Il ne donne accès à rien d'autre (refusé par toutes les routes admin et Activity).
- Seuls les salons vocaux visibles par `@everyone` sont exposés ; les bots sont exclus.

## Installer et lancer (Windows 10/11, x64)

1. Récupérer `the-ridge-overlay.exe` : artefact `the-ridge-overlay-windows` du workflow
   *Overlay Windows* (onglet Actions de la PR), ou compiler (ci-dessous).
2. Copier [`overlay.example.toml`](overlay.example.toml) en `overlay.toml` **à côté de l'exe**
   (ou dans `%APPDATA%\TheRidgeOverlay\`), y coller l'URL du bot et le jeton.
   Les variables `RIDGE_OVERLAY_API_URL` / `RIDGE_OVERLAY_TOKEN` priment sur le fichier ;
   `RIDGE_OVERLAY_CONFIG` peut pointer vers un autre fichier.
3. Lancer l'exe. Pour quitter : panneau → onglet **Plus** → *Quitter l'overlay*.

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
- Replié, le flux détaillé encore ouvert se ferme au plus tard au ping suivant (≤ 25 s).

## Tester sur le PC (checklist)

Fonctionnel :

- [ ] Sans `overlay.toml` : bulle `!` ; le panneau dit quoi faire et où mettre le fichier.
- [ ] Jeton faux : anneau ambre, « Jeton refusé » dans le panneau.
- [ ] Jeton valide : la bulle affiche le nombre en vocal ; rejoindre/quitter un salon le met à
      jour en ~1 s.
- [ ] Clic sur la bulle → panneau à droite ; salons, pseudos, avatars, pastilles vertes.
- [ ] Onglets, repli des cartes, molette sur une longue liste, *Quitter*.
- [ ] Cartes Classement / Rocket League / Soirée : « Bientôt disponible », aucun chiffre.
- [ ] Wi-Fi coupé 2 min puis rétabli : « Hors ligne », puis retour seul, sans crash.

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

**CPU / RAM** (PowerShell, overlay lancé, jeton valide) :

```powershell
.\tools\measure-overlay.ps1 -Seconds 120 -Label replie   -Csv mesures.csv   # bulle seule
.\tools\measure-overlay.ps1 -Seconds 120 -Label ouvert   -Csv mesures.csv   # panneau ouvert, sans toucher
```

Relever `cpuAvgPercent`, `cpuMaxPercent`, `workingSetAvgMB`, `privateAvgMB`, `threads`.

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
