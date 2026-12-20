import { Guild, GuildMember, PermissionFlagsBits } from 'discord.js';
import { MemberProfile, PodiumView, RankRolesGateway, RlRankDiscord, RoleSyncScope } from '../rl-ranks.types';
import { roleChanges } from './ranking.rules';
import { RlChannelDirectory } from './rl-channels';
import { podiumMessage } from './rl-rank.views';
import { chunk } from './shop.rules';
import { contextualTargetOf, withRefugeContextualButtons } from '../../../shared/refuge/refuge-contextual-buttons';

const AVATAR_SIZE = 128;
const AVATAR_TIMEOUT_MS = 5_000;
const AVATAR_CACHE_MAX = 200;
const MEMBERS_PER_FETCH = 100;
const ROLE_REASON = 'Rôle de rank Rocket League';

const avatars = new Map<string, Buffer>();

async function downloadAvatar(url: string): Promise<Buffer | null> {
  const cached = avatars.get(url);
  if (cached) return cached;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(AVATAR_TIMEOUT_MS) });
    if (!response.ok) return null;
    const data = Buffer.from(await response.arrayBuffer());
    if (avatars.size >= AVATAR_CACHE_MAX) avatars.delete(avatars.keys().next().value as string);
    avatars.set(url, data);
    return data;
  } catch {
    return null;
  }
}

export async function memberProfile(member: GuildMember): Promise<MemberProfile> {
  const url = member.displayAvatarURL({ extension: 'png', size: AVATAR_SIZE, forceStatic: true });
  return { discordId: member.id, name: member.displayName, avatar: await downloadAvatar(url) };
}

async function fetchMembers(guild: Guild, ids: string[]): Promise<Map<string, GuildMember>> {
  const members = new Map<string, GuildMember>();
  for (const batch of chunk([...new Set(ids)], MEMBERS_PER_FETCH)) {
    const fetched = await guild.members.fetch({ user: batch }).catch(() => null);
    fetched?.forEach((member, id) => members.set(id, member));
  }
  return members;
}

export class RlRankDiscordAdapter implements RlRankDiscord, RankRolesGateway {
  constructor(private readonly guild: () => Guild | undefined, private readonly channels: RlChannelDirectory) {}

  private requireGuild(): Guild {
    const guild = this.guild();
    if (!guild) throw new Error('Serveur Discord indisponible');
    return guild;
  }

  async memberProfiles(discordIds: string[]): Promise<Map<string, MemberProfile>> {
    const members = await fetchMembers(this.requireGuild(), discordIds);
    const profiles = await Promise.all([...members.values()].map(memberProfile));
    return new Map(profiles.map((p) => [p.discordId, p]));
  }

  async postPodium(channelId: string, view: PodiumView, image: Buffer | null): Promise<void> {
    const channel = await this.channels.openForPosting(channelId, 'podium');
    const message = podiumMessage(view, image, !channel.isThread());
    const components = view.test ? message.components : await withRefugeContextualButtons(message.components, 'rl-podium', contextualTargetOf(channel));
    await channel.send({ ...message, components, allowedMentions: { parse: [] } });
  }

  async problem(roleIds: string[]): Promise<string | null> {
    const guild = this.requireGuild();
    const me = guild.members.me ?? await guild.members.fetchMe();
    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return 'Il manque au bot la permission « Gérer les rôles » : aucun rôle de rank n\'est attribué.';
    }
    const problems: string[] = [];
    for (const id of roleIds) {
      const role = guild.roles.cache.get(id) ?? await guild.roles.fetch(id).catch(() => null);
      if (!role) problems.push(`Le rôle ${id} n'existe plus.`);
      else if (role.managed) problems.push(`Le rôle @${role.name} est géré par une intégration et ne peut pas être attribué.`);
      else if (!role.editable) problems.push(`Le rôle @${role.name} est au-dessus du rôle du bot : monte le rôle du bot dans la liste des rôles.`);
    }
    return problems.length > 0 ? problems.join(' ') : null;
  }

  async sync(plan: Map<string, string[]>, managedRoleIds: string[], scope: RoleSyncScope): Promise<number> {
    const guild = this.requireGuild();
    const me = guild.members.me ?? await guild.members.fetchMe();
    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return 0;
    const editable = managedRoleIds.filter((id) => guild.roles.cache.get(id)?.editable);
    if (editable.length === 0) return 0;

    const members = await fetchMembers(guild, [...plan.keys()]);
    if (scope.stripUnlisted) {
      await guild.members.fetch();
      for (const id of editable) guild.roles.cache.get(id)?.members.forEach((member, memberId) => members.set(memberId, member));
    }

    let changed = 0;
    for (const [id, member] of members) {
      const desired = plan.get(id) ?? (scope.stripUnlisted && !scope.untouched.has(id) ? [] : null);
      if (!desired) continue;
      const { add, remove } = roleChanges([...member.roles.cache.keys()], desired, editable);
      if (add.length === 0 && remove.length === 0) continue;
      try {
        if (remove.length > 0) await member.roles.remove(remove, ROLE_REASON);
        if (add.length > 0) await member.roles.add(add, ROLE_REASON);
        changed++;
      } catch (error) {
        console.warn(`[Rocket League] Rôle de rank non modifié pour ${id} :`, error instanceof Error ? error.message : error);
      }
    }
    return changed;
  }
}
