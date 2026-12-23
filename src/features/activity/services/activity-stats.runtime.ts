import type { Client, GuildMember } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import type { StatsMember } from '../activity.types';
import { mongoStatsSource } from './activity-stats.source';
import { ActivityStatsService, statsMember, type StatsMemberDirectory } from './activity-stats.service';

const MEMBER_LIST_TTL_MS = 10 * 60_000;

const toStatsMember = (member: GuildMember): StatsMember => statsMember(member.id, member.displayName);

function guildDirectory(client: Client): StatsMemberDirectory {
  const guild = () => client.guilds.cache.get(getGuildId());
  let listed: { at: number; members: Promise<StatsMember[]> } | null = null;

  return {
    async find(userId) {
      const member = await guild()?.members.fetch(userId).catch(() => null);
      return member && !member.user.bot ? toStatsMember(member) : null;
    },
    list() {
      if (listed && Date.now() - listed.at < MEMBER_LIST_TTL_MS) return listed.members;
      const members = (async () => {
        const target = guild();
        if (!target) return [];
        const all = await target.members.fetch().catch(() => target.members.cache);
        return [...all.values()].filter(member => !member.user.bot).map(toStatsMember);
      })();
      listed = { at: Date.now(), members };
      members.catch(() => (listed = null));
      return members;
    },
  };
}

let service: ActivityStatsService | null = null;

export function activityStats(client: Client): ActivityStatsService {
  service ??= new ActivityStatsService({ source: mongoStatsSource, members: guildDirectory(client) });
  return service;
}
