import { createChallengeServices } from '../../../../../features/challenges/services/challenge.services';
import { FakeDiscord, FakeWallet, MemoryChallenges, MemoryProofs } from '../../../../../features/challenges/testing/challenge-fakes';
import { GamesHubCleanupService } from '../../../../../features/games-hub/services/games-hub-cleanup.service';
import { GamesHubConfigService } from '../../../../../features/games-hub/services/games-hub-config.service';
import { GamesHubPanelService } from '../../../../../features/games-hub/services/games-hub-panel.service';
import {
  FakeHubChannel,
  FakePanelMessages as FakeHubPanelMessages,
  HUB_CHANNEL,
  MemoryGamesHubStore,
  OTHER_CHANNEL,
  samplePanelData,
} from '../../../../../features/games-hub/testing/games-hub-fakes';
import { RefugeConfigService } from '../../../../../features/refuge/services/refuge-config.service';
import { RefugePanelService } from '../../../../../features/refuge/services/refuge-panel.service';
import { refugePanel } from '../../../../../features/refuge/services/refuge-panel.view';
import { CHANNEL_A, CHANNEL_B, CHANNEL_RL, FakePanelMessages, MemoryRefugeStore } from '../../../../../features/refuge/testing/refuge-fakes';
import type { RocketLeagueOverview, RocketLeagueSettingsView } from '../../../../admin/admin-sections.types';
import type { ActivityAdminServices } from '../activity-admin-services';

export const FAKE_GUILD_ID = '111111111111111111';
export const FAKE_ROLE = '888888888888888888';

export function fakeRocketLeagueSettings(): RocketLeagueSettingsView {
  return {
    enabled: true,
    channelId: CHANNEL_A,
    roleId: FAKE_ROLE,
    modes: ['Soccar'],
    teamSizes: [2, 3],
    shopEnabled: true,
    shopChannelId: CHANNEL_B,
    shopPostTime: '21:05',
    podiumEnabled: true,
    podiumChannelId: CHANNEL_B,
    podiumMinWins: 5,
    podiumRewards: { wins: [30, 20, 10], mmr: [30, 20, 10], mvp: [30, 20, 10] },
    rankRolesEnabled: false,
    rankRoles: [],
  };
}

function fakeRocketLeagueOverview(tokenConfigured: () => boolean): RocketLeagueOverview {
  return {
    tokenConfigured: tokenConfigured(),
    channels: { reminders: null, shop: null, podium: null },
    ranks: { linked: 2, groups: [{ id: 'gold', label: 'Or', color: '#f5c542' }], roles: { syncedAt: null, changed: 0, problem: null }, lastPodium: null },
    lastSync: null,
    syncTimes: ['06:00', '18:00'],
    nextSync: new Date('2026-12-21T05:00:00Z').toISOString(),
    upcoming: [],
    knownModes: ['Soccar', 'Hoops'],
    teamSizes: [1, 2, 3, 4],
  };
}

export interface FakeAdminServicesOptions {
  tokenConfigured?: () => boolean;
}

export function fakeActivityAdminServices({ tokenConfigured = () => !!process.env.PRIME_API_TOKEN }: FakeAdminServicesOptions = {}): ActivityAdminServices {
  const refugeStore = new MemoryRefugeStore();
  const refugeConfig = new RefugeConfigService(refugeStore, { rocketLeagueChannelId: async () => CHANNEL_RL });
  const refugePanels = new RefugePanelService({ config: refugeConfig, messages: new FakePanelMessages(), render: refugePanel });

  const hubConfig = new GamesHubConfigService(new MemoryGamesHubStore());
  const hubPanels = new GamesHubPanelService({
    config: hubConfig,
    messages: new FakeHubPanelMessages(),
    cleanup: new GamesHubCleanupService(new FakeHubChannel()),
    data: async () => samplePanelData(),
  });

  const challenges = createChallengeServices({
    challenges: new MemoryChallenges(),
    proofs: new MemoryProofs(),
    discord: new FakeDiscord(),
    wallet: new FakeWallet(),
    log: async () => {},
    now: () => new Date('2026-12-14T11:00:00Z'),
  });

  let rlSettings = fakeRocketLeagueSettings();

  return {
    guild: {
      meta: () => ({
        channels: [{ id: CHANNEL_A, name: 'le-refuge' }, { id: CHANNEL_B, name: 'commandes' }],
        forums: [{ id: '444444444444444444', name: 'jeux' }],
        voiceChannels: [],
        roles: [{ id: FAKE_ROLE, name: 'Rocket' }],
      }),
      createChannel: async body => ({ ok: true, channel: { id: '999999999999999999', name: String(body.name ?? 'nouveau') } }),
    },
    refuge: {
      guildId: () => FAKE_GUILD_ID,
      config: refugeConfig,
      panels: refugePanels,
      channels: async () => [
        { id: CHANNEL_A, name: 'le-refuge', kind: 'text', parentName: null },
        { id: CHANNEL_B, name: 'commandes', kind: 'text', parentName: null },
        { id: CHANNEL_RL, name: 'rocket-league', kind: 'thread', parentName: 'jeux' },
      ],
    },
    gamesHub: {
      guildId: () => FAKE_GUILD_ID,
      config: hubConfig,
      panels: hubPanels,
      channels: async () => [{ id: HUB_CHANNEL, name: 'jeux' }, { id: OTHER_CHANNEL, name: 'general' }],
    },
    challenges: () => challenges,
    rocketLeague: {
      channels: {
        listForumPosts: async () => [{ id: '555555555555555555', name: '🚀 Rocket League', archived: false }],
        createForumPost: async (_forumId, title) => ({ id: '666666666666666666', name: title, archived: false }),
      },
      overview: async () => fakeRocketLeagueOverview(tokenConfigured),
      settings: {
        load: async () => rlSettings,
        update: async body => {
          if (body.shopPostTime === 'pas-une-heure') return 'Heure invalide';
          rlSettings = { ...rlSettings, ...(body as Partial<RocketLeagueSettingsView>) };
          return null;
        },
      },
      tournaments: () => ({
        shop: { publishNow: async () => 'published' },
        tests: { announce: async () => ({ outcome: 'posted', title: '[TEST] 2v2 Soccar', basedOn: '2v2 Soccar', fictiveSecondChance: false }) },
      }),
      ranks: () => ({
        enabled: tokenConfigured(),
        podium: { postTest: async () => ({ outcome: 'posted', participants: 3 }) },
        ranks: { syncRoles: async () => ({ changed: 1, problem: null }) },
      }),
    },
  };
}
