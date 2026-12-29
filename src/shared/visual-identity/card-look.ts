/**
 * La DA d'une image générée. `2027` est l'identité actuelle, gratuite pour tous ; `2026` reprend le rendu
 * d'avant la refonte (#283, #285), vendu comme design de carte et appliqué aux images de celui qui les demande.
 */
export const CARD_LOOKS = ['2027', '2026'] as const;

export type CardLook = (typeof CARD_LOOKS)[number];

export const DEFAULT_CARD_LOOK: CardLook = '2027';

export const isCardLook = (value: unknown): value is CardLook => CARD_LOOKS.includes(value as CardLook);
