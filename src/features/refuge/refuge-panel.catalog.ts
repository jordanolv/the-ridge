import { getBranding, runtimeEnv, type EnvSource } from '../../shared/config/branding';
import { isRocketLeagueEnabled } from '../../shared/config/features';
import { REFUGE_ACTION_KEYS, type RefugeActionKey, type RefugeActivityButtonKey, type RefugeSectionId } from './refuge.types';

export type RefugePanelButton =
  | { kind: 'action'; key: RefugeActionKey; label: string; emoji: string }
  | { kind: 'activity'; key: RefugeActivityButtonKey; view: string; label: string; emoji: string };

export interface RefugePanelSection {
  id: RefugeSectionId;
  label: string;
  buttons: readonly RefugePanelButton[];
}

const RL_ACTION_KEYS = new Set<RefugeActionKey>(['rl-rank', 'rl-leaderboard', 'rl-tournaments']);

const action = (key: RefugeActionKey, emoji: string, label: string): RefugePanelButton => ({ kind: 'action', key, emoji, label });
const activity = (key: RefugeActivityButtonKey, view: string, emoji: string, label: string): RefugePanelButton => ({ kind: 'activity', key, view, emoji, label });

const OPEN_BRAND_BUTTON: RefugePanelButton = {
  kind: 'activity',
  key: 'home',
  view: 'home',
  emoji: '🚀',
  get label() {
    return `Ouvrir ${getBranding().brandName}`;
  },
};

export const REFUGE_SECTIONS: readonly RefugePanelSection[] = [
  {
    id: 'my-space',
    label: 'Mon espace',
    buttons: [action('profile', '👤', 'Profil'), action('balance', '💰', 'Solde'), action('daily', '🎁', 'Daily'), action('roles', '🎭', 'Mes rôles')],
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
    buttons: [activity('cards', 'collection', '🃏', 'Mes cartes'), activity('boosters', 'packs', '📦', 'Boosters'), OPEN_BRAND_BUTTON],
  },
];

export const REFUGE_BUTTONS: readonly RefugePanelButton[] = REFUGE_SECTIONS.flatMap(section => section.buttons);

export function activeRefugeSections(env: EnvSource = runtimeEnv()): readonly RefugePanelSection[] {
  if (isRocketLeagueEnabled(env)) return REFUGE_SECTIONS;
  return REFUGE_SECTIONS.filter(section => section.id !== 'rocket-league');
}

export function activeRefugeActionKeys(env: EnvSource = runtimeEnv()): readonly RefugeActionKey[] {
  if (isRocketLeagueEnabled(env)) return REFUGE_ACTION_KEYS;
  return REFUGE_ACTION_KEYS.filter(key => !RL_ACTION_KEYS.has(key));
}
