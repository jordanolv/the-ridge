/**
 * La DA d'une image générée. `nuit` est l'identité actuelle ; `2026` reprend le rendu d'avant
 * la refonte (#283, #285), vendu comme design de carte et appliqué aux images de celui qui les demande.
 */
export const CARD_LOOKS = ['nuit', '2026'] as const;

export type CardLook = (typeof CARD_LOOKS)[number];

export const DEFAULT_CARD_LOOK: CardLook = 'nuit';

export const isCardLook = (value: unknown): value is CardLook => CARD_LOOKS.includes(value as CardLook);
