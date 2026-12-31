import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } from 'discord.js';
import { ACTIVITY_LAUNCH_PREFIX, activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { isRocketLeagueEnabled } from '../../../shared/config/features';
import { refugeActionButtonId } from '../refuge-action-id';
import type { RefugeActionKey, RefugeActivityButtonKey, RefugeSettings } from '../refuge.types';
import type { EchoComponents } from './refuge-echo.service';

export const CONTEXTUAL_PUBLICATIONS = ['profile', 'balance', 'leaderboard', 'rl-rank', 'rl-leaderboard', 'rl-podium', 'rl-shop', 'rl-tournament', 'collection', 'daily', 'expedition'] as const;
export type ContextualPublication = (typeof CONTEXTUAL_PUBLICATIONS)[number];

export const DISCORD_LIMITS = { buttonsPerRow: 5, actionRows: 5, customIdLength: 100 } as const;

export type ContextualButton =
  | { kind: 'action'; key: RefugeActionKey; emoji: string; label: string }
  | { kind: 'activity'; view: string; emoji: string; label: string; panelButton?: RefugeActivityButtonKey };

const action = (key: RefugeActionKey, emoji: string, label: string): ContextualButton => ({ kind: 'action', key, emoji, label });
const activity = (view: string, emoji: string, label: string): ContextualButton => ({ kind: 'activity', view, emoji, label });

const MY_PROFILE = action('profile', '👤', 'Mon profil');
const MY_BALANCE = action('balance', '💰', 'Mon solde');
const LEADERBOARD = action('leaderboard', '🏆', 'Classement');
const OPEN_THE_RIDGE: ContextualButton = {
  kind: 'activity',
  view: 'home',
  emoji: '🚀',
  get label() {
    return `Ouvrir ${getBranding().brandName}`;
  },
};
const OPEN_SHOP: ContextualButton = { kind: 'activity', view: 'shop', emoji: '🛒', label: 'Boutique', panelButton: 'shop' };
const OPEN_LEADERBOARDS = activity('leaderboards', '📊', 'Classements (app)');
const MY_RL_RANK = action('rl-rank', '🚗', 'Mon rank');
const RL_LEADERBOARD = action('rl-leaderboard', '📊', 'Classement RL');
const OPEN_RL = activity('rocket-league', '📱', 'Espace RL (app)');
const RL_ACTIONS = new Set<RefugeActionKey>(['rl-rank', 'rl-leaderboard', 'rl-tournaments']);

const DAILY_CARD: ContextualButton[] = [OPEN_THE_RIDGE, activity('inventory', '🎒', 'Inventaire'), OPEN_SHOP];
const BALANCE_CARD: ContextualButton[] = [MY_BALANCE, OPEN_SHOP, OPEN_THE_RIDGE];

const SERVER_CARD = [MY_PROFILE, LEADERBOARD, OPEN_THE_RIDGE];
const RL_CARD = [MY_RL_RANK, RL_LEADERBOARD, OPEN_RL];

export const CONTEXTUAL_BUTTONS: Record<ContextualPublication, readonly ContextualButton[]> = {
  profile: SERVER_CARD,
  balance: BALANCE_CARD,
  leaderboard: [LEADERBOARD, OPEN_LEADERBOARDS],
  'rl-rank': RL_CARD,
  'rl-leaderboard': RL_CARD,
  'rl-podium': RL_CARD,
  'rl-shop': [MY_RL_RANK, OPEN_RL],
  'rl-tournament': [OPEN_RL],
  collection: [activity('packs', '📦', 'Ouvrir un booster'), activity('collection', '🃏', 'Ma collection')],
  daily: DAILY_CARD,
  expedition: [action('expedition', '🏔️', 'Partir en expédition')],
};

export const ECHO_PUBLICATIONS: Partial<Record<RefugeActionKey, ContextualPublication>> = {
  profile: 'profile',
  balance: 'balance',
  leaderboard: 'leaderboard',
  'rl-rank': 'rl-rank',
  'rl-leaderboard': 'rl-leaderboard',
  'rl-tournaments': 'rl-tournament',
  daily: 'daily',
};

export interface ContextualPlacement {
  /** Une Activity ne se lance pas depuis un fil : ses boutons y sont retirés, comme sur les boutons métier existants. */
  inThread: boolean;
}

export type ContextualSettings = Pick<RefugeSettings, 'contextualButtonsEnabled' | 'actions' | 'activityButtons'>;

export function contextualButtons(publication: ContextualPublication, settings: ContextualSettings, { inThread }: ContextualPlacement): ContextualButton[] {
  if (!settings.contextualButtonsEnabled) return [];
  const rlEnabled = isRocketLeagueEnabled();
  return CONTEXTUAL_BUTTONS[publication].filter(button => {
    if (button.kind === 'action') {
      if (!rlEnabled && RL_ACTIONS.has(button.key)) return false;
      return settings.actions[button.key].enabled;
    }
    if (!rlEnabled && button.view === 'rocket-league') return false;
    if (button.panelButton && !settings.activityButtons[button.panelButton]) return false;
    return !inThread;
  });
}

export const contextualButtonId = (button: ContextualButton) =>
  button.kind === 'action' ? refugeActionButtonId(button.key) : activityLaunchButtonId(button.view);

/** Deux boutons d'Activity vers la même vue font doublon, même si l'un ouvre un onglet précis (`?section=`). */
function dedupeKey(customId: string): string {
  if (!customId.startsWith(ACTIVITY_LAUNCH_PREFIX)) return customId;
  return customId.split('?', 1)[0];
}

interface ComponentData {
  type?: number;
  custom_id?: string;
  components?: ComponentData[];
  accessory?: ComponentData;
}

const dataOf = (component: unknown): ComponentData => {
  const candidate = component as { toJSON?: () => unknown };
  return (typeof candidate?.toJSON === 'function' ? candidate.toJSON() : component) as ComponentData;
};

function customIdsIn(data: ComponentData): string[] {
  const own = data.custom_id ? [data.custom_id] : [];
  const nested = [...(data.components ?? []), ...(data.accessory ? [data.accessory] : [])].flatMap(customIdsIn);
  return [...own, ...nested];
}

export function contextualRows(existing: readonly unknown[], buttons: readonly ContextualButton[]): ActionRowBuilder<ButtonBuilder>[] {
  const data = existing.map(dataOf);
  const taken = new Set(data.flatMap(customIdsIn).map(dedupeKey));
  const fresh = buttons
    .map(button => ({ button, customId: contextualButtonId(button) }))
    .filter(({ customId }) => {
      const key = dedupeKey(customId);
      if (taken.has(key)) return false;
      taken.add(key);
      return true;
    });

  const freeRows = DISCORD_LIMITS.actionRows - data.filter(component => component.type === ComponentType.ActionRow).length;
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let start = 0; start < fresh.length && rows.length < freeRows; start += DISCORD_LIMITS.buttonsPerRow) {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        fresh.slice(start, start + DISCORD_LIMITS.buttonsPerRow).map(({ button, customId }) =>
          new ButtonBuilder().setCustomId(customId).setEmoji(button.emoji).setLabel(button.label).setStyle(ButtonStyle.Secondary),
        ),
      ),
    );
  }
  return rows;
}

export function withContextualRows<T>(existing: readonly T[] | undefined, buttons: readonly ContextualButton[]): (T | ActionRowBuilder<ButtonBuilder>)[] {
  const current = existing ?? [];
  return [...current, ...contextualRows(current, buttons)];
}

export const contextualEchoRows: EchoComponents = ({ key, settings, inThread, existing }) => {
  const publication = ECHO_PUBLICATIONS[key];
  return publication ? contextualRows(existing, contextualButtons(publication, settings, { inThread })) : [];
};
