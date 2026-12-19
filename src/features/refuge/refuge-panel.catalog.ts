import type { RefugeActionKey, RefugeActivityButtonKey, RefugeSectionId } from './refuge.types';

export type RefugePanelButton =
  | { kind: 'action'; key: RefugeActionKey; label: string; emoji: string }
  | { kind: 'activity'; key: RefugeActivityButtonKey; view: string; label: string; emoji: string };

export interface RefugePanelSection {
  id: RefugeSectionId;
  label: string;
  buttons: readonly RefugePanelButton[];
}

const action = (key: RefugeActionKey, emoji: string, label: string): RefugePanelButton => ({ kind: 'action', key, emoji, label });
const activity = (key: RefugeActivityButtonKey, view: string, emoji: string, label: string): RefugePanelButton => ({ kind: 'activity', key, view, emoji, label });

export const REFUGE_SECTIONS: readonly RefugePanelSection[] = [
  {
    id: 'my-space',
    label: 'Mon espace',
    buttons: [action('profile', '👤', 'Profil'), action('balance', '💰', 'Solde'), action('daily', '🎁', 'Daily')],
  },
  {
    id: 'progression',
    label: 'Progression',
    buttons: [action('leaderboard', '🏆', 'Classement'), activity('inventory', 'inventory', '🎒', 'Inventaire'), activity('shop', 'shop', '🛒', 'Boutique')],
  },
  {
    id: 'rocket-league',
    label: 'Rocket League',
    buttons: [action('rl-rank', '🚗', 'Mon rank'), action('rl-leaderboard', '📊', 'Classement RL'), action('rl-tournaments', '🏅', 'Tournois')],
  },
  {
    id: 'collection',
    label: 'Collection & Activity',
    buttons: [activity('cards', 'collection', '🃏', 'Mes cartes'), activity('boosters', 'packs', '📦', 'Boosters'), activity('home', 'home', '🚀', 'Ouvrir The Ridge')],
  },
];

export const REFUGE_BUTTONS: readonly RefugePanelButton[] = REFUGE_SECTIONS.flatMap(section => section.buttons);
