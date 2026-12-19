import type { PermissionsString } from 'discord.js';
import { EMPTY_PANEL_STATE, type RefugeConfig, type RefugePanelState, type RefugeSettings } from '../refuge.types';
import { defaultRefugeSettings } from '../services/refuge-config.rules';
import type { RefugeSetupGateway } from '../services/refuge-setup.executor';
import { REQUIRED_BOT_PERMISSIONS, type GuildSnapshot, type PlannedOverwrite, type SetupChannel, type SetupChannelKind } from '../services/refuge-setup.planner';

export const GUILD_ID = '100000000000000001';
export const BOT_ID = '100000000000000002';

let nextId = 200000000000000000n;
export const snowflake = () => String(++nextId);

export function channel(name: string, kind: SetupChannelKind = 'text', extra: Partial<SetupChannel> = {}): SetupChannel {
  return { id: snowflake(), name, kind, parentId: null, overwrites: [], ...extra };
}

export function guildSnapshot(channels: SetupChannel[] = [], botPermissions: PermissionsString[] = [...REQUIRED_BOT_PERMISSIONS]): GuildSnapshot {
  return { id: GUILD_ID, name: 'The Ridge (test)', botUserId: BOT_ID, botPermissions, channels };
}

export function refugeConfig(settings: Partial<RefugeSettings> = {}, panel: RefugePanelState = { ...EMPTY_PANEL_STATE }): RefugeConfig {
  return { guildId: GUILD_ID, settings: { ...defaultRefugeSettings(), ...settings }, panel };
}

export function readOnlyOverwrites(): SetupChannel['overwrites'] {
  return [
    {
      id: GUILD_ID,
      type: 'role',
      allow: ['ViewChannel', 'ReadMessageHistory', 'UseEmbeddedActivities'],
      deny: ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads', 'AddReactions'],
    },
    { id: BOT_ID, type: 'member', allow: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory'], deny: [] },
  ];
}

export class FakeSetupGateway implements RefugeSetupGateway {
  readonly log: string[] = [];
  readonly overwrites = new Map<string, PlannedOverwrite[]>();
  failOn: string | null = null;

  private record(entry: string) {
    if (this.failOn && entry.startsWith(this.failOn)) throw new Error(`Missing Permissions (${entry})`);
    this.log.push(entry);
  }

  async createCategory(name: string) {
    this.record(`create-category:${name}`);
    return snowflake();
  }

  async createTextChannel(name: string, parentId: string | null) {
    this.record(`create-text:${name}:${parentId}`);
    return snowflake();
  }

  async renameChannel(channelId: string, name: string) {
    this.record(`rename:${channelId}:${name}`);
  }

  async editOverwrites(channelId: string, overwrites: PlannedOverwrite[]) {
    this.record(`overwrites:${channelId}`);
    this.overwrites.set(channelId, overwrites);
  }
}
