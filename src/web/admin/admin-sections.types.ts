import type { ChallengeConfig, ChallengeRecord, ChallengeStatus, MessageView, ProofRecord, RelayReward, RelayState } from '../../features/challenges/challenge.types';
import type { GamesHubSettings } from '../../features/games-hub/games-hub.types';
import type { RefugePanelSection, RefugePlacementView } from '../../features/refuge/refuge-panel.catalog';
import type { RefugeActionKey, RefugeSettings, RefugeTargetChannel } from '../../features/refuge/refuge.types';

export interface NamedOption {
  id: string;
  name: string;
}

export interface GuildMeta {
  channels: NamedOption[];
  forums: NamedOption[];
  voiceChannels: NamedOption[];
  categories: NamedOption[];
  roles: NamedOption[];
}

export type CreatableChannelType = 'text' | 'forum';

export type PanelOutcome = 'created' | 'updated' | 'moved';

export type PanelSync = { outcome: 'none' | PanelOutcome | 'removed' } | { outcome: 'failed'; error: string };

export interface RefugeChannelOption extends NamedOption {
  kind: 'text' | 'announcement' | 'thread';
  parentName: string | null;
}

export interface RefugePanelStatusView {
  configuredChannelId: string | null;
  published: boolean;
  channelId: string | null;
  messageId: string | null;
  upToDate: boolean;
}

export interface RefugeTargetView {
  channelId: string | null;
  source: 'refuge' | 'fallback' | 'none';
}

export interface RefugeCatalogView {
  placements: readonly RefugePlacementView[];
  sections: readonly RefugePanelSection[];
  actions: readonly RefugeActionKey[];
  limits: {
    maxRows: number;
    maxButtonsPerRow: number;
    maxCooldownSeconds: number;
    maxMilestones: number;
  };
}

export interface RefugeAdminSnapshot {
  config: RefugeSettings;
  panel: RefugePanelStatusView;
  targets: Record<RefugeTargetChannel, RefugeTargetView>;
  channels: RefugeChannelOption[];
  catalog: RefugeCatalogView;
}

export interface RefugeSaveResult extends RefugeAdminSnapshot {
  panelSync: PanelSync;
}

export interface RefugePublishResult extends RefugeAdminSnapshot {
  outcome: PanelOutcome;
}

export interface RefugeRemoveResult extends RefugeAdminSnapshot {
  removed: boolean;
}

export type GamesHubChannelOption = NamedOption;

export interface GamesHubPanelStatusView {
  configuredChannelId: string | null;
  published: boolean;
  channelId: string | null;
  messageId: string | null;
}

export interface GamesHubAdminSnapshot {
  config: GamesHubSettings;
  panel: GamesHubPanelStatusView;
  channels: GamesHubChannelOption[];
  channelWarning: string | null;
}

export interface GamesHubSaveResult extends GamesHubAdminSnapshot {
  panelSync: PanelSync;
}

export interface GamesHubPublishResult extends GamesHubAdminSnapshot {
  outcome: PanelOutcome;
}

export interface GamesHubCleanResult extends GamesHubAdminSnapshot {
  cleanup: { scanned: number; deleted: number; kept: number; failed: number; stoppedBy: 'missing-permission' | 'channel-unavailable' | 'failed' | null };
  panelOutcome: PanelOutcome;
  summary: string;
}

export interface ChallengeListItem {
  id: string;
  title: string;
  status: ChallengeStatus;
  unit: string;
  finalTarget: number | null;
  state: RelayState;
  contributions: number;
  channel: string | null;
  lastError: string | null;
  createdAt: Date;
}

export interface ChallengeListView {
  defaults: ChallengeConfig;
  challenges: ChallengeListItem[];
}

export interface ChallengeProofView extends ProofRecord {
  userName: string;
  reviewerName: string | null;
  link: string;
}

export interface ChallengePayoutView {
  id: string;
  source: 'tier' | 'milestone';
  userId: string;
  name: string;
  target: number;
  day: string;
  reward: RelayReward;
}

export interface ChallengeDetailsView {
  challenge: ChallengeRecord & { channel: string | null };
  threadLink: string | null;
  queue: ChallengeProofView[];
  recentProofs: ChallengeProofView[];
  members: { userId: string; name: string; tiers: number; earned: number }[];
  rewardsToCheck: ChallengePayoutView[];
  rewardsFailed: ChallengePayoutView[];
  unsyncedCards: number;
  moderation: { active: boolean; missingPermission: boolean | null };
}

export interface ChallengePreviewView {
  header: MessageView;
  proofCard: MessageView;
  recap: MessageView;
  finalRecap: MessageView | null;
  milestoneRecap: MessageView | null;
  plan: string;
}

export type ChallengeProofDecision = 'validate' | 'refuse';

export interface ChallengeReviewResult {
  ok: boolean;
  message: string;
}

export type RlChannelUse = 'reminders' | 'shop' | 'podium';

export interface RlChannelReportView {
  id: string;
  name: string | null;
  kind: 'text' | 'thread' | 'forum' | 'other' | 'missing';
  parentId: string | null;
  archived: boolean;
  problem: string | null;
}

export interface RlForumPostView {
  id: string;
  name: string;
  archived: boolean;
}

export type RlPodiumCategory = 'wins' | 'mmr' | 'mvp';

export interface RocketLeagueSettingsView {
  enabled: boolean;
  channelId: string | null;
  roleId: string | null;
  modes: string[];
  teamSizes: number[];
  shopEnabled: boolean;
  shopChannelId: string | null;
  shopPostTime: string;
  podiumEnabled: boolean;
  podiumChannelId: string | null;
  podiumMinWins: number;
  podiumRewards: Record<RlPodiumCategory, number[]>;
  rankRolesEnabled: boolean;
  rankRoles: { group: string; roleId: string }[];
}

export interface RocketLeagueOverview {
  tokenConfigured: boolean;
  channels: Record<RlChannelUse, RlChannelReportView | null>;
  ranks: {
    linked: number;
    groups: { id: string; label: string; color: string }[];
    roles: { syncedAt: string | null; changed: number; problem: string | null };
    lastPodium: { week: string; participants: number; postedAt: string | null; postAttempts: number } | null;
  };
  lastSync: { at: string; outcome: 'synced' | 'fallback' | null; error: string | null; estimatedAdded: number } | null;
  syncTimes: readonly string[];
  nextSync: string;
  upcoming: {
    id: string;
    title: string;
    mode: string;
    teamSize: number;
    startsAt: string;
    estimated: boolean;
    participants: number;
    secondChanceParticipants: number | null;
    announced: boolean;
  }[];
  knownModes: string[];
  teamSizes: readonly number[];
}

export interface RlAnnounceTestResult {
  ok: true;
  title: string;
  basedOn: string | null;
  fictiveSecondChance: boolean;
}

export interface RlPodiumTestResult {
  ok: true;
  participants: number;
}

export interface RlRankRolesSyncResult {
  ok: true;
  changed: number;
  problem: string | null;
}

export interface ChristmasGiftAdminView {
  year: number;
  phase: 'before' | 'open' | 'ended';
  opensAt: string;
  closesAt: string;
  openings: number;
  refugeChannel: NamedOption | null;
  message: {
    published: boolean;
    upToDate: boolean;
    channel: NamedOption | null;
    messageId: string | null;
  };
}

export interface ChristmasGiftPublishResult extends ChristmasGiftAdminView {
  outcome: 'created' | 'updated' | 'moved';
}

export interface ChristmasGiftRemoveResult extends ChristmasGiftAdminView {
  removed: boolean;
}
