import { getBranding, runtimeEnv, type EnvSource } from '../../shared/config/branding';
import { isRocketLeagueEnabled } from '../../shared/config/features';
import { REFUGE_ACTION_KEYS, type RefugeActionKey, type RefugeActivityButtonKey, type RefugeSectionId } from './refuge.types';

export type RefugePanelButton =
  | { kind: 'action'; key: RefugeActionKey; label: string; emoji: string }
  | { kind: 'activity'; key: RefugeActivityButtonKey; view: string; params?: Record<string, string>; label: string; emoji: string };

export type RefugeSectionPlacement = 'lead' | 'row' | 'universe';

export interface RefugePlacementView {
  id: RefugeSectionPlacement;
  label: string;
  hint: string;
}

export const REFUGE_PLACEMENTS: readonly RefugePlacementView[] = [
  { id: 'lead', label: 'Première ligne', hint: 'Les deux accès mis en avant, en couleur.' },
  { id: 'row', label: 'Lignes de boutons', hint: 'Une ligne par section, sans titre, dans cet ordre.' },
  { id: 'universe', label: 'Menu « Accéder à un univers… »', hint: 'Chaque univers répond en privé par ses propres boutons.' },
];

export interface RefugePanelSection {
  id: RefugeSectionId;
  label: string;
  placement: RefugeSectionPlacement;
  emoji?: string;
  blurb?: string;
  buttons: readonly RefugePanelButton[];
}

const RL_ACTION_KEYS = new Set<RefugeActionKey>(['rl-rank', 'rl-leaderboard', 'rl-tournaments']);

const action = (key: RefugeActionKey, emoji: string, label: string): RefugePanelButton => ({ kind: 'action', key, emoji, label });
const activity = (key: RefugeActivityButtonKey, view: string, emoji: string, label: string, params?: Record<string, string>): RefugePanelButton => ({
  kind: 'activity',
  key,
  view,
  ...(params ? { params } : {}),
  emoji,
  label,
});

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
    id: 'essentials',
    label: 'En tête',
    placement: 'lead',
    buttons: [OPEN_BRAND_BUTTON, action('daily', '🎁', 'Daily')],
  },
  {
    id: 'my-space',
    label: 'Mon espace',
    placement: 'row',
    buttons: [action('profile', '👤', 'Profil'), action('balance', '💰', 'Solde'), action('roles', '🎭', 'Mes rôles')],
  },
  {
    id: 'progression',
    label: 'Progression',
    placement: 'row',
    buttons: [
      action('expedition', '🏔️', 'Expédition'),
      activity('inventory', 'inventory', '🎒', 'Inventaire'),
      activity('shop', 'shop', '🛒', 'Boutique'),
      action('leaderboard', '🏆', 'Classement'),
    ],
  },
  {
    id: 'rocket-league',
    label: 'Rocket League',
    placement: 'universe',
    emoji: '🚗',
    blurb: 'Ton rang et le classement du serveur.',
    buttons: [action('rl-rank', '🚗', 'Mon rang'), action('rl-leaderboard', '📊', 'Classement RL'), action('rl-tournaments', '🏅', 'Tournois')],
  },
  {
    id: 'collection',
    label: 'Ridge TCG',
    placement: 'universe',
    emoji: '🃏',
    blurb: 'Ta collection, tes boosters et l’onglet Ridge TCG.',
    buttons: [
      activity('cards', 'tcg', '🗂️', 'Mes cartes', { section: 'album' }),
      activity('boosters', 'tcg', '📦', 'Boosters', { section: 'boosters' }),
      activity('tcg', 'tcg', '🃏', 'Ridge TCG'),
    ],
  },
  {
    id: 'arena',
    label: 'Arène',
    placement: 'universe',
    emoji: '🏟️',
    blurb: 'Tournois simulés : programme, matchs et palmarès.',
    buttons: [activity('arena', 'arena', '🏟️', 'Ouvrir l’Arène')],
  },
  {
    id: 'ascension',
    label: 'Ascension',
    placement: 'universe',
    emoji: '🧗',
    blurb: 'Grimpe les voies et vise les records du serveur.',
    buttons: [activity('ascension', 'ascension', '🧗', 'Jouer à Ascension')],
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
