# tcg.md — Le TCG, successeur de Peak Hunters

Suivi : issue #173. L'Étape 1 pose le socle : données, atelier dans ⚙️ Admin → TCG, composant
`<TcgCard />` et bascule depuis Peak Hunters. Ouverture des boosters, boutique et vocal (Étape 2),
échanges (Étape 3) viennent ensuite.

**Tant que `tcg_config.enabled` est `false`, Peak Hunters tourne comme avant.** Rien dans l'Étape 1
ne coupe les packs, expéditions ou spawns : ils sont retirés par l'Étape 2.

## Données

| Collection | Contenu |
|---|---|
| `tcg_config` | un document par `guildId` : `enabled`, `transitionDoneAt`, `boosterPrice` (15), `cardsPerBooster` (3), `weeklyTradeLimit` (2), `fragmentsPerBooster` (20), overlays globaux |
| `tcg_sets` | séries (`code` unique par serveur, 2 à 5 caractères), statut `draft` → `active` → `archived`, overlays de la série |
| `tcg_cards` | cartes, numéro unique par série, `fullArt`, `imageFocusY`, overlay propre à la carte |
| `tcg_assets` | illustrations et overlays en binaire dans MongoDB (survivent aux redéploiements, pas de volume) |
| `tcg_user_inventory` | cartes possédées, boosters par série, boosters de transition, fragments, reçus |

Le prix d'un booster (15) est celui d'un Pack Sentier : trois cartes à 5 (`shop.md` §4).

## Images

- Type lu dans les octets (PNG, JPEG, WebP), jamais dans l'en-tête ou le nom : SVG et HTML sont
  refusés. 2 Mo au plus. Un overlay n'accepte que PNG ou WebP (transparence).
- `GET /api/tcg/assets/:id` est **public** (chargé par `<img>` sans jeton, comme les images relayées
  de l'Activity) : type revérifié à la lecture, `nosniff`, CSP `sandbox`, cache `immutable` (un id ne
  change jamais de contenu).
- Une illustration ou un overlay remplacé, ou la carte supprimée, est effacé s'il n'est plus référencé
  par aucune carte, série ni config.

## Overlays

Un cadre se remplace par un PNG transparent 5:7 ou par du CSS (`tcg_styles`, un document par serveur ×
portée × propriétaire × rareté × mode). Ordre : PNG de la carte, CSS de la carte, puis série, puis global,
pour la rareté et le mode (`classic` / `fullArt`) de la carte ; à portée égale, le PNG passe avant le CSS
(`resolveTcgFrame`, `src/features/tcg/tcg-style.ts`, partagé avec le front). `hideText` masque titre, lore
et numéro quand le PNG les contient déjà.

Le CSS s'édite dans ⚙️ Admin → TCG → *Overlays CSS* (`?view=admin&section=tcg&page=styles`,
`PUT /api/activity/admin/tcg/styles`, `css: null` retire le style), avec le vrai `<TcgCard />` en aperçu
à chaque frappe. `scopeTcgStyle` le valide au serveur comme au front et préfixe chaque sélecteur par
`.tcg-card .tcg-card__body[data-tcg-style="<clé>"]` ; toute carte porte `contain: layout paint style`, le brouillon et le jeu passent par le même rendu.
Refusés : règles `@`, `url()`, `image()` et toute fonction qui charge une ressource, antislash, `<`, `&`,
sélecteur ouvert par `+` ou `~`, 20 000 caractères au-delà. Les parties visées sont les attributs
`data-tcg` du composant (`cadre`, `fenetre`, `bandeau`, `titre`, `cartouche`…) ; le CSS de départ
(`tcg-style-presets.ts`) reproduit le cadre actuel au pixel près.

## Bascule Peak Hunters → TCG

`POST /api/activity/admin/tcg/transition` (confirmation obligatoire), refusée sans série active avec au
moins une carte. Pour chaque membre qui a un stock, une montagne ou déjà un reçu :

1. Packs, expéditions et fragments sont **figés et remis à zéro en une écriture** sur `user_mountains`
   (`stockConversions`, reçu `tcg-transition:<guildId>`) ; les montagnes restent pour l'album.
2. Leur valeur est versée en `mint` par `mintOnce` avec le même reçu.
3. Un booster de transition est crédité s'il a au moins une montagne, reçu dans `tcg_user_inventory`.

Relancer reprend sans rien verser deux fois : une étape déjà faite rend son résultat figé. Le TCG n'est
activé (`enabled`, `transitionDoneAt`) qu'une fois tous les membres passés.

### Barème (calé sur la boutique, `shop.md` §4)

| Stock | Valeur |
|---|---:|
| Pack Sentier / Falaise / Sommet | 15 / 25 / 45 (prix boutique) |
| Expédition Sentier / Falaise / Sommet | 5 / 5 / 25 |
| Fragments | 5 pour 20, arrondi à l'unité inférieure par membre |

Une carte vaut le prix d'un Sentier divisé par ses cartes (5). Une expédition vaut la dernière carte du
pack de son palier : prix du pack moins ses cartes Sentier (Falaise 25 − 4 × 5, Sommet 45 − 4 × 5).
Les prix sont lus dans le catalogue de la boutique et `FRAGMENTS_PER_EXPEDITION` : les changer change
le barème.
