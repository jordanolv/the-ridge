export const REFUGE_ACTION_KEYS = ['profile', 'balance', 'daily', 'roles', 'expedition', 'leaderboard', 'rl-rank', 'rl-leaderboard', 'rl-tournaments'] as const;
export type RefugeActionKey = (typeof REFUGE_ACTION_KEYS)[number];

/** Actions qui ne publient jamais rien : leur réglage d'écho n'a pas de sens. */
export const ECHOLESS_REFUGE_ACTION_KEYS: readonly RefugeActionKey[] = ['roles', 'expedition'];

export const PUBLIC_ECHO_MODES = ['off', 'always', 'milestone_only'] as const;
export type PublicEchoMode = (typeof PUBLIC_ECHO_MODES)[number];

export const REFUGE_ACTIVITY_BUTTON_KEYS = ['inventory', 'shop', 'cards', 'boosters', 'home', 'tcg', 'arena', 'ascension'] as const;
export type RefugeActivityButtonKey = (typeof REFUGE_ACTIVITY_BUTTON_KEYS)[number];

export const REFUGE_SECTION_IDS = ['essentials', 'my-space', 'progression', 'rocket-league', 'collection', 'arena', 'ascension'] as const;
export type RefugeSectionId = (typeof REFUGE_SECTION_IDS)[number];

export const REFUGE_TARGET_CHANNELS = ['activityChannelId', 'rocketLeagueChannelId', 'collectionChannelId', 'challengesChannelId'] as const;
export type RefugeTargetChannel = (typeof REFUGE_TARGET_CHANNELS)[number];

export interface RefugeActionRule {
  enabled: boolean;
  publicEcho: PublicEchoMode;
  cooldownSeconds: number;
}

export interface RefugeSectionSetting {
  id: RefugeSectionId;
  enabled: boolean;
}

export interface RefugeHighlights {
  enabled: boolean;
  rlRankUpEnabled: boolean;
  leaderboardLeaderEnabled: boolean;
  dailyStreakEnabled: boolean;
  dailyStreakMilestones: number[];
  highlightCooldownSeconds: number;
}

export interface RefugeSettings extends Record<RefugeTargetChannel, string | null> {
  panelChannelId: string | null;
  sections: RefugeSectionSetting[];
  activityButtons: Record<RefugeActivityButtonKey, boolean>;
  actions: Record<RefugeActionKey, RefugeActionRule>;
  contextualButtonsEnabled: boolean;
  ascensionRecordsEnabled: boolean;
  highlights: RefugeHighlights;
}

export interface RefugePanelState {
  channelId: string | null;
  messageId: string | null;
  signature: string | null;
}

export interface RefugeConfig {
  guildId: string;
  settings: RefugeSettings;
  panel: RefugePanelState;
}

export const EMPTY_PANEL_STATE: RefugePanelState = { channelId: null, messageId: null, signature: null };
