import { GuildMember, type Client, type Guild } from 'discord.js';
import { MemberProfile } from '../rl-ranks.types';
import { memberProfile } from './rl-rank.discord';
import { leaderboardMessage, rankMessage, type ImageMessage } from './rl-rank.views';
import { RlRankServices } from './rl-ranks.services';

export const DISABLED = '🚫 Les ranks Rocket League sont désactivés : le bot n\'a pas d\'accès Prime pour le moment.';
export const PRIME_DOWN = '⚠️ Prime (le relais vers l\'API du jeu) ne répond pas. Réessaie dans quelques minutes.';

export interface MemberLookup {
  guild: Guild | null;
  client: Client;
}

async function profileOf({ guild, client }: MemberLookup, userId: string): Promise<MemberProfile> {
  const member = await guild?.members.fetch(userId).catch(() => null);
  if (member instanceof GuildMember) return memberProfile(member);
  const user = await client.users.fetch(userId);
  return { discordId: userId, name: user.displayName, avatar: null };
}

export type RlCardResult =
  | { status: 'ok'; render: (includeActivityButton: boolean) => ImageMessage }
  | { status: 'not-linked' }
  | { status: 'unavailable'; message: string };

const unavailable = (outcome: 'disabled' | 'failed'): RlCardResult => ({ status: 'unavailable', message: outcome === 'disabled' ? DISABLED : PRIME_DOWN });

/** Les cartes de `/rl rank` et `/rl classement`, prêtes pour n'importe quelle réponse. */
export class RlRankCards {
  constructor(private readonly services: RlRankServices) {}

  async rank(lookup: MemberLookup, targetId: string): Promise<RlCardResult> {
    if (!this.services.enabled) return unavailable('disabled');
    const result = await this.services.ranks.rankOf(targetId);
    if (result.outcome === 'not-linked') return { status: 'not-linked' };
    if (result.outcome !== 'ok') return unavailable(result.outcome);
    const view = { member: await profileOf(lookup, targetId), epicName: result.link.epicName, ranks: result.ranks, totals: result.totals };
    const image = await this.services.images.rankCard(view).catch((error) => {
      console.error('[Rocket League] Carte de rank non rendue :', error);
      return null;
    });
    return { status: 'ok', render: (includeActivityButton) => rankMessage(view, image, includeActivityButton) };
  }

  async leaderboard(): Promise<RlCardResult> {
    if (!this.services.enabled) return unavailable('disabled');
    const result = await this.services.ranks.standings();
    if (result.outcome !== 'ok') return unavailable(result.outcome);
    const ids = result.standings.flatMap((s) => s.rows.map((r) => r.discordId));
    const profiles = await this.services.discord.memberProfiles(ids).catch(() => new Map<string, MemberProfile>());
    const view = {
      linkedCount: result.linkedCount,
      playlists: result.standings.map((s) => ({
        playlist: s.playlist,
        rows: s.rows.map((r) => ({
          member: profiles.get(r.discordId) ?? { discordId: r.discordId, name: r.epicName, avatar: null },
          epicName: r.epicName,
          rank: r.rank,
        })),
      })),
    };
    const image = await this.services.images.leaderboard(view).catch((error) => {
      console.error('[Rocket League] Classement non rendu :', error);
      return null;
    });
    return { status: 'ok', render: (includeActivityButton) => leaderboardMessage(result.linkedCount, result.standings, image, includeActivityButton) };
  }
}
