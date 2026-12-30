import type { TcgCardMode } from '../../../../src/features/tcg/tcg.types';

const LEGEND = `/* Variables : --tcg-rarity (couleur de la rareté), --tcg-accent (couleur de la carte),
   --tcg-metal (dégradé métal de la rareté), --tcg-ink (fond sombre).
   Unité cqw : 1 % de la largeur de la carte, qui mesure 100cqw × 140cqw. */`;

const CLASSIC = `/* Cadre classique, repris du rendu actuel : change une valeur, l’aperçu suit. */
${LEGEND}

/* Fond métal, derrière tout le reste */
[data-tcg="cadre"] {
  background: var(--tcg-metal);
}

/* Fenêtre de l’illustration : bordure et coins coupés */
[data-tcg="fenetre"] {
  top: 17.6cqw;
  height: 78.4cqw;
  background: linear-gradient(160deg, color-mix(in srgb, var(--tcg-rarity) 90%, #fff), color-mix(in srgb, var(--tcg-rarity) 45%, #000));
  clip-path: polygon(4cqw 0, calc(100% - 4cqw) 0, 100% 4cqw, 100% calc(100% - 4cqw), calc(100% - 4cqw) 100%, 4cqw 100%, 0 calc(100% - 4cqw), 0 4cqw);
}

/* Bandeau du titre */
[data-tcg="bandeau"] {
  top: 3.2cqw;
  height: 13cqw;
  background: linear-gradient(90deg, color-mix(in srgb, var(--tcg-accent) 55%, var(--tcg-ink)) 0%, var(--tcg-ink) 70%);
  box-shadow: inset 0 0 0 0.35cqw color-mix(in srgb, var(--tcg-rarity) 60%, transparent);
}

[data-tcg="titre"] {
  color: #fff;
  font-size: calc(6.4cqw * var(--tcg-title-scale, 1));
  font-weight: 800;
}

/* Étiquette du code de série, à droite du titre */
[data-tcg="serie"] {
  color: var(--tcg-rarity);
  border: 0.3cqw solid color-mix(in srgb, var(--tcg-rarity) 70%, transparent);
  background: rgba(0, 0, 0, 0.35);
}

/* Cartouche : rareté, texte, code et crédit */
[data-tcg="cartouche"] {
  top: 98.2cqw;
  bottom: 3.2cqw;
  background:
    radial-gradient(80% 70% at 0% 0%, color-mix(in srgb, var(--tcg-accent) 22%, transparent), transparent 70%),
    repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.025) 0 0.4cqw, transparent 0.4cqw 1.6cqw),
    var(--tcg-ink);
  border-top: 0.5cqw solid var(--tcg-rarity);
}

[data-tcg="rarete"] {
  color: var(--tcg-rarity);
}

/* Code de la carte : série · numéro */
[data-tcg="code"] {
  color: rgba(255, 255, 255, 0.78);
  font-weight: 700;
}
`;

const FULL_ART = `/* Cadre full art, repris du rendu actuel : change une valeur, l’aperçu suit. */
${LEGEND}

/* Filets du cadre, dessinés par-dessus l’illustration */
[data-tcg="cadre"] svg {
  stroke: var(--tcg-rarity);
  filter: drop-shadow(0 0 0.5cqw color-mix(in srgb, var(--tcg-rarity) 60%, transparent));
}

/* Voile sombre qui garde le texte lisible */
[data-tcg="ombre"] {
  background: linear-gradient(180deg, rgba(6, 4, 14, 0.25) 0%, transparent 18%, transparent 58%, rgba(6, 4, 14, 0.55) 100%);
}

/* Cartouche vitrée : rareté, titre et texte */
[data-tcg="cartouche"] {
  left: 6.4cqw;
  right: 6.4cqw;
  bottom: 13.4cqw;
  background: linear-gradient(115deg, color-mix(in srgb, var(--tcg-accent) 26%, rgba(10, 8, 20, 0.5)), rgba(10, 8, 20, 0.42));
  box-shadow: inset 0 0 0 0.3cqw color-mix(in srgb, var(--tcg-rarity) 45%, transparent);
  clip-path: polygon(2.4cqw 0, 100% 0, 100% calc(100% - 2.4cqw), calc(100% - 2.4cqw) 100%, 0 100%, 0 2.4cqw);
}

[data-tcg="titre"] {
  color: #fff;
  font-size: calc(6.8cqw * var(--tcg-title-scale, 1));
}

[data-tcg="rarete"] {
  color: var(--tcg-rarity);
}

/* Pied : code de la carte à gauche, crédit à droite */
[data-tcg="pied"] {
  top: 128.1cqw;
}

[data-tcg="code"] {
  font-weight: 700;
}
`;

export const TCG_DEFAULT_CSS: Record<TcgCardMode, string> = { classic: CLASSIC, fullArt: FULL_ART };

export interface TcgStylePart {
  part: string;
  label: string;
  only?: TcgCardMode;
}

export const TCG_STYLE_PARTS: readonly TcgStylePart[] = [
  { part: 'cadre', label: 'Cadre : fond métal en classique, filets SVG en full art' },
  { part: 'fenetre', label: 'Fenêtre de l’illustration', only: 'classic' },
  { part: 'illustration', label: 'Illustration' },
  { part: 'ombre', label: 'Voile sur l’illustration', only: 'fullArt' },
  { part: 'bandeau', label: 'Bandeau du titre', only: 'classic' },
  { part: 'sceau', label: 'Sceau (icône de la série)' },
  { part: 'titre', label: 'Titre' },
  { part: 'sous-titre', label: 'Sous-titre' },
  { part: 'serie', label: 'Étiquette du code de série', only: 'classic' },
  { part: 'cartouche', label: 'Cartouche du texte' },
  { part: 'rarete', label: 'Ligne de rareté' },
  { part: 'gemme', label: 'Gemmes de rareté' },
  { part: 'texte', label: 'Bloc de texte' },
  { part: 'accroche', label: 'Texte d’ambiance' },
  { part: 'citation', label: 'Citation' },
  { part: 'pied', label: 'Pied de carte' },
  { part: 'code', label: 'Code : série · numéro' },
  { part: 'credit', label: 'Crédit' },
  { part: 'holo', label: 'Reflet holo (épique, légendaire)' },
];
