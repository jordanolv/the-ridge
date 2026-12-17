import type { BotClient } from '../../bot/client';
import { getGuildId } from '../../shared/guild';
import UserModel from '../../features/user/models/user.model';
import { xpProgress } from '../../features/user/services/xp-progress';
import { ChallengeRepository } from '../../features/challenges/repositories/challenge.repository';
import ChallengeProofModel from '../../features/challenges/models/challenge-proof.model';
import { rlRankServices } from '../../features/rocket-league/services/rl.runtime';
import { RANKED_PLAYLISTS, isRanked, rankLabel } from '../../features/rocket-league/services/rank.rules';
import type { OverlayProfile } from '../../features/overlay/overlay.types';
import type { OverlayAvatars } from '../../features/overlay/services/overlay-avatars';
import { guildMemberLookup } from '../../features/overlay/services/overlay-avatars.discord';
import {
  profileChallenges,
  profileLevel,
  profileRocketLeague,
  profileTournaments,
  type LevelSource,
  type MemberChallengeSource,
  type MemberRanksSource,
  type ProofSource,
} from '../../features/overlay/services/overlay-profile';
import { announcedTournamentSources, attempt, section } from './overlay-cards.source';

const PROFILE_CHALLENGES = 3;

interface StoredUser {
  name?: string;
  profil?: { lvl?: number; exp?: number };
}

async function storedUser(discordId: string): Promise<StoredUser | null> {
  return UserModel.findOne({ discordId }).select('name profil.lvl profil.exp').lean<StoredUser>();
}

function levelOf(user: StoredUser | null): LevelSource | null {
  if (!user?.profil) return null;
  const level = user.profil.lvl ?? 0;
  const xp = xpProgress(level, user.profil.exp ?? 0);
  return { level, xp: xp.current, xpRequired: xp.required, percent: xp.percent };
}

async function memberRanks(discordId: string): Promise<{ source: MemberRanksSource | null } | null> {
  const lookup = await rlRankServices().ranks.knownRanksOf(discordId);
  if (!lookup) return null;
  if (!lookup.link) return { source: null };
  const ranks = (lookup.known?.ranks ?? []).filter(isRanked);
  return {
    source: {
      epicName: lookup.link.epicName,
      takenAtS: lookup.known?.takenAt ?? null,
      ranks: RANKED_PLAYLISTS.flatMap(playlist =>
        ranks.filter(rank => rank.playlist === playlist.id).map(rank => ({ playlist: playlist.label, rank: rankLabel(rank), mmr: rank.mmr })),
      ),
    },
  };
}

async function memberChallenges(discordId: string): Promise<{ challenges: MemberChallengeSource[]; proofs: ProofSource[] }> {
  const published = (await ChallengeRepository.list()).filter(record => record.status === 'published').slice(0, PROFILE_CHALLENGES);
  if (published.length === 0) return { challenges: [], proofs: [] };
  const proofs = await ChallengeProofModel.find({ userId: discordId, challengeId: { $in: published.map(record => record.id) } })
    .select('challengeId status day postedAt')
    .lean<ProofSource[]>();
  return { challenges: published.map(record => ({ id: record.id, title: record.title })), proofs };
}

export function createOverlayProfileSource(client: BotClient, avatars: OverlayAvatars): (discordId: string) => Promise<OverlayProfile> {
  return async discordId => {
    const now = new Date();
    const [user, ranked, relays, tournaments] = await Promise.all([
      attempt('profil · niveau', () => storedUser(discordId)),
      attempt('profil · rocket-league', () => memberRanks(discordId)),
      attempt('profil · challenges', () => memberChallenges(discordId)),
      attempt('profil · tournois', () => announcedTournamentSources(now)),
    ]);
    const member = await guildMemberLookup(client.guilds.cache.get(getGuildId()), avatars, [discordId]);

    return {
      member: member(discordId, user.ok ? user.value?.name : undefined),
      level: user.ok ? { status: 'ok', data: profileLevel(levelOf(user.value)) } : { status: 'error' },
      rocketLeague: section(ranked, value => profileRocketLeague(value.source, now)),
      challenges: section(relays, value => profileChallenges(value.challenges, value.proofs)),
      tournaments: section(tournaments, value => profileTournaments(value, discordId, now)),
      updatedAt: now.toISOString(),
    };
  };
}
