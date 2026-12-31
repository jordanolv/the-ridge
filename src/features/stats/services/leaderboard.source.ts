import type { User } from 'discord.js';
import type { PipelineStage } from 'mongoose';
import type { BotClient } from '../../../bot/client';
import { peakHuntersGateway, type MountainRarity } from '../../../shared/peak-hunters';
import UserModel from '../../user/models/user.model';
import type {
  LeaderboardData,
  LeaderboardEntry,
  LeaderboardRequesterStanding,
  LeaderboardType,
} from './leaderboard.view';

const RARITY_ORDER: readonly MountainRarity[] = ['legendary', 'epic', 'rare', 'common'];
const ARCADE_GAMES = ['shifumi', 'puissance4', 'morpion', 'battle'] as const;

type SimpleLeaderboardType = Exclude<LeaderboardType, 'arcade' | 'mountains'>;

const FIELD_BY_TYPE: Record<SimpleLeaderboardType, string> = {
  messages: 'stats.totalMsg',
  vocal: 'stats.voiceTime',
  streak: 'stats.dailyStreak',
  parties: 'stats.partyParticipated',
};

const ARCADE_MATCH = {
  $or: ARCADE_GAMES.map(game => ({ [`stats.arcade.${game}.wins`]: { $gt: 0 } })),
};

const ARCADE_REQUESTER_PROJECTION = Object.fromEntries([
  ['_id', 0],
  ['discordId', 1],
  ...ARCADE_GAMES.map(game => [`stats.arcade.${game}.wins`, 1]),
]);

const ARCADE_VALUE_EXPR = {
  $add: ARCADE_GAMES.map(game => ({ $ifNull: [`$stats.arcade.${game}.wins`, 0] })),
};

export interface RawRankedEntry {
  userId: string;
  fallbackName?: string;
  value: number;
  detail?: string;
}

export interface RawLeaderboardPage {
  entries: RawRankedEntry[];
  totalEntries: number;
  page: number;
  requesterStanding: LeaderboardRequesterStanding | null;
  totalMountains?: number;
}

function clampPageLocal(page: number, totalEntries: number, pageSize: number): number {
  const totalPages = Math.max(1, Math.ceil(totalEntries / pageSize));
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.floor(page)), totalPages);
}

function readSimpleStat(
  user: { stats?: { totalMsg?: number; voiceTime?: number; dailyStreak?: number; partyParticipated?: number } },
  type: SimpleLeaderboardType,
): number {
  switch (type) {
    case 'messages':
      return user.stats?.totalMsg ?? 0;
    case 'vocal':
      return user.stats?.voiceTime ?? 0;
    case 'streak':
      return user.stats?.dailyStreak ?? 0;
    case 'parties':
      return user.stats?.partyParticipated ?? 0;
  }
}

function readArcadeWins(user: { stats?: { arcade?: Record<string, { wins?: number } | undefined> } }): number {
  const arcade = user.stats?.arcade;
  return ARCADE_GAMES.reduce((sum, game) => sum + (arcade?.[game]?.wins ?? 0), 0);
}

async function fetchMountainsPage(requesterId: string, requestedPage: number, pageSize: number): Promise<RawLeaderboardPage> {
  const ranking = await peakHuntersGateway.collectionRankingPage(requestedPage, pageSize, requesterId);
  const rarities = new Map(peakHuntersGateway.rarities().map(meta => [meta.id, meta.emoji]));
  const pageUserIds = ranking.entries.map(entry => entry.userId);
  const userDocs = pageUserIds.length > 0
    ? await UserModel.find({ discordId: { $in: pageUserIds } }, { _id: 0, discordId: 1, name: 1 }).lean()
    : [];
  const namesById = new Map(userDocs.map(doc => [doc.discordId, doc.name]));

  return {
    totalMountains: ranking.totalMountains,
    totalEntries: ranking.totalEntries,
    page: ranking.page,
    requesterStanding: ranking.requesterStanding
      ? {
          rank: ranking.requesterStanding.rank,
          value: ranking.requesterStanding.total,
          neighborValue: ranking.requesterStanding.neighborTotal,
        }
      : null,
    entries: ranking.entries.map(entry => ({
      userId: entry.userId,
      fallbackName: namesById.get(entry.userId),
      value: entry.total,
      detail: RARITY_ORDER
        .filter(rarity => entry.byRarity[rarity] > 0)
        .map(rarity => `${rarities.get(rarity) ?? ''}×${entry.byRarity[rarity]}`)
        .join(' '),
    })),
  };
}

async function fetchArcadePage(requesterId: string, requestedPage: number, pageSize: number): Promise<RawLeaderboardPage> {
  const [totalCount, requesterDoc] = await Promise.all([
    UserModel.countDocuments(ARCADE_MATCH),
    UserModel.findOne({ discordId: requesterId }, ARCADE_REQUESTER_PROJECTION).lean(),
  ]);

  if (totalCount === 0) {
    return { entries: [], totalEntries: 0, page: 1, requesterStanding: null };
  }

  const currentPage = clampPageLocal(requestedPage, totalCount, pageSize);
  const start = (currentPage - 1) * pageSize;
  const myValue = requesterDoc ? readArcadeWins(requesterDoc) : 0;

  interface ArcadeFacetResult {
    total: { count: number }[];
    page: { discordId: string; name?: string; value: number }[];
    ahead?: { count: number }[];
    prev?: { value: number }[];
    second?: { value: number }[];
  }

  const facet: Record<string, PipelineStage.FacetPipelineStage[]> = {
    total: [{ $count: 'count' }],
    page: [{ $skip: start }, { $limit: pageSize }],
  };

  if (myValue > 0) {
    const aheadMatch = { $or: [{ value: { $gt: myValue } }, { value: myValue, discordId: { $lt: requesterId } }] };
    facet.ahead = [{ $match: aheadMatch }, { $count: 'count' }];
    facet.prev = [{ $match: aheadMatch }, { $sort: { value: 1, discordId: -1 } }, { $limit: 1 }, { $project: { _id: 0, value: 1 } }];
    if (currentPage > 1) {
      facet.second = [{ $skip: 1 }, { $limit: 1 }, { $project: { _id: 0, value: 1 } }];
    }
  }

  const basePipeline: PipelineStage[] = [
    { $match: ARCADE_MATCH },
    { $project: { _id: 0, discordId: 1, name: 1, value: ARCADE_VALUE_EXPR } },
    { $match: { value: { $gt: 0 } } },
    { $sort: { value: -1, discordId: 1 } },
  ];

  const [result] = await UserModel.aggregate<ArcadeFacetResult>([...basePipeline, { $facet: facet }]);
  const actualTotal = result?.total[0]?.count ?? 0;
  if (actualTotal === 0) {
    return { entries: [], totalEntries: 0, page: 1, requesterStanding: null };
  }

  let effectivePage = currentPage;
  let pageRows = result?.page ?? [];
  if (pageRows.length === 0 && start >= actualTotal) {
    effectivePage = clampPageLocal(requestedPage, actualTotal, pageSize);
    const clampedStart = (effectivePage - 1) * pageSize;
    pageRows = await UserModel.aggregate<{ discordId: string; name?: string; value: number }>([
      ...basePipeline,
      { $skip: clampedStart },
      { $limit: pageSize },
    ]);
  }

  const entries: RawRankedEntry[] = pageRows.map(row => ({
    userId: row.discordId,
    fallbackName: row.name,
    value: row.value,
  }));

  let requesterStanding: LeaderboardRequesterStanding | null = null;
  if (myValue > 0) {
    const rank = (result?.ahead?.[0]?.count ?? 0) + 1;
    const neighborValue = rank === 1
      ? (effectivePage === 1 ? (entries[1]?.value ?? null) : (result?.second?.[0]?.value ?? null))
      : (result?.prev?.[0]?.value ?? null);
    requesterStanding = { rank, value: myValue, neighborValue };
  }

  return { entries, totalEntries: actualTotal, page: effectivePage, requesterStanding };
}

async function fetchSimplePage(
  type: SimpleLeaderboardType,
  requesterId: string,
  requestedPage: number,
  pageSize: number,
): Promise<RawLeaderboardPage> {
  const field = FIELD_BY_TYPE[type];
  const positiveFilter = { [field]: { $gt: 0 } };
  const [totalEntries, requesterDoc] = await Promise.all([
    UserModel.countDocuments(positiveFilter),
    UserModel.findOne({ discordId: requesterId }, { _id: 0, discordId: 1, [field]: 1 }).lean(),
  ]);

  if (totalEntries === 0) {
    return { entries: [], totalEntries: 0, page: 1, requesterStanding: null };
  }

  const currentPage = clampPageLocal(requestedPage, totalEntries, pageSize);
  const start = (currentPage - 1) * pageSize;
  const myValue = requesterDoc ? readSimpleStat(requesterDoc, type) : 0;

  const aheadFilter = myValue > 0
    ? { $or: [{ [field]: { $gt: myValue } }, { [field]: myValue, discordId: { $lt: requesterId } }] }
    : null;

  const [pageDocs, aheadCount, aheadDocs] = await Promise.all([
    UserModel.find(positiveFilter, { _id: 0, discordId: 1, name: 1, [field]: 1 })
      .sort({ [field]: -1, discordId: 1 })
      .skip(start)
      .limit(pageSize)
      .lean(),
    aheadFilter ? UserModel.countDocuments(aheadFilter) : Promise.resolve(0),
    aheadFilter
      ? UserModel.find(aheadFilter, { _id: 0, [field]: 1 })
          .sort({ [field]: 1, discordId: -1 })
          .limit(1)
          .lean()
      : Promise.resolve([]),
  ]);

  const entries: RawRankedEntry[] = pageDocs
    .map(user => ({ userId: user.discordId, fallbackName: user.name, value: readSimpleStat(user, type) }))
    .filter(entry => entry.value > 0);

  let requesterStanding: LeaderboardRequesterStanding | null = null;
  if (myValue > 0) {
    const rank = aheadCount + 1;
    let neighborValue: number | null = null;
    if (rank === 1) {
      if (currentPage === 1) {
        neighborValue = entries[1]?.value ?? null;
      } else if (totalEntries > 1) {
        const [secondDoc] = await UserModel.find(positiveFilter, { _id: 0, [field]: 1 })
          .sort({ [field]: -1, discordId: 1 })
          .skip(1)
          .limit(1)
          .lean();
        neighborValue = secondDoc ? readSimpleStat(secondDoc, type) : null;
      }
    } else {
      neighborValue = aheadDocs[0] ? readSimpleStat(aheadDocs[0], type) : null;
    }
    requesterStanding = { rank, value: myValue, neighborValue };
  }

  return { entries, totalEntries, page: currentPage, requesterStanding };
}

export async function fetchLeaderboardPage(
  type: LeaderboardType,
  requesterId: string,
  page: number,
  pageSize: number,
): Promise<RawLeaderboardPage> {
  if (type === 'mountains') return fetchMountainsPage(requesterId, page, pageSize);
  if (type === 'arcade') return fetchArcadePage(requesterId, page, pageSize);
  return fetchSimplePage(type, requesterId, page, pageSize);
}

export async function resolvePageDisplayNames(
  client: Pick<BotClient, 'users'>,
  entries: readonly RawRankedEntry[],
): Promise<LeaderboardEntry[]> {
  return Promise.all(
    entries.map(async entry => {
      try {
        const user = await client.users.fetch(entry.userId);
        const name = user.displayName || user.username;
        if (name) {
          return { userId: entry.userId, value: entry.value, detail: entry.detail, displayName: name };
        }
      } catch {
      }
      if (entry.fallbackName) {
        return { userId: entry.userId, value: entry.value, detail: entry.detail, displayName: entry.fallbackName };
      }
      return {
        userId: entry.userId,
        value: entry.value,
        detail: entry.detail,
        displayName: `<@${entry.userId}>`,
        isMentionFallback: true,
      };
    }),
  );
}

export async function loadLeaderboardPageData(
  requester: Pick<User, 'id'>,
  client: Pick<BotClient, 'users'>,
  type: LeaderboardType,
  page: number,
  pageSize: number,
): Promise<LeaderboardData> {
  const raw = await fetchLeaderboardPage(type, requester.id, page, pageSize);
  const entries = await resolvePageDisplayNames(client, raw.entries);
  return {
    type,
    entries,
    requesterId: requester.id,
    totalMountains: raw.totalMountains,
    totalEntries: raw.totalEntries,
    page: raw.page,
    requesterStanding: raw.requesterStanding,
  };
}
