import type {
  RlActivityGateway,
  RlGatewayImage,
  RlGatewayPlaylist,
  RlGatewayPlaylistRank,
  RlGatewayPodium,
  RlGatewayPodiumCategory,
  RlGatewayRankedMember,
  RlGatewayShopSnapshot,
  RlGatewayTournament,
} from '../../../shared/rocket-league/rl-activity.gateway';
import type {
  RlMyRanks,
  RlPlaylistRankInfo,
  RlPlaylistStanding,
  RlPodiumEntryInfo,
  RlRegistrationFailureReason,
  RlRegistrationResponse,
  RlShopInfo,
  RlStandingRow,
  RlTournamentAction,
  RlTournamentCard,
  RlWeeklyPodiumInfo,
  RocketLeagueSummary,
} from '../rocket-league.types';

export interface ActivityGuildAccess {
  isGuildMember(userId: string): Promise<boolean>;
  canViewChannel(userId: string, channelId: string): Promise<boolean>;
}

export interface ActivityRocketLeagueDeps {
  gateway: RlActivityGateway;
  access: ActivityGuildAccess;
  now: () => Date;
}

export type RocketLeagueSummaryResult =
  | { ok: true; data: RocketLeagueSummary }
  | { ok: false; reason: 'forbidden' };

const PLAYLISTS: { id: RlGatewayPlaylist; label: string; format: string }[] = [
  { id: 'duel', label: 'Duel', format: '1v1' },
  { id: 'doubles', label: 'Doubles', format: '2v2' },
  { id: 'standard', label: 'Standard', format: '3v3' },
];

const STANDINGS_LIMIT = 10;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const MAX_SECTION_INDEX = 24;
const MAX_ITEM_INDEX = 200;

export const REGISTRATION_ERRORS: Record<RlRegistrationFailureReason, string> = {
  unknown: "Ce tournoi n'est plus suivi.",
  closed: 'Ce tournoi a déjà commencé.',
  'second-chance-closed': 'La seconde chance a déjà commencé.',
  'no-second-chance': "Ce tournoi n'a pas de seconde chance.",
  forbidden: "Tu n'as pas accès à ce tournoi.",
};

const isRanked = (rank: Pick<RlGatewayPlaylistRank, 'groupId'>) => rank.groupId !== null;

function compareRanks(a: RlGatewayPlaylistRank, b: RlGatewayPlaylistRank): number {
  const ranked = Number(isRanked(b)) - Number(isRanked(a));
  if (ranked !== 0) return ranked;
  return b.tier - a.tier || b.division - a.division || b.mmr - a.mmr;
}

function toRankInfo(rank: RlGatewayPlaylistRank): RlPlaylistRankInfo {
  return {
    playlist: rank.playlist,
    label: rank.label,
    format: rank.format,
    tier: rank.tier,
    tierLabel: rank.tierLabel,
    divisionLabel: rank.divisionLabel,
    groupId: rank.groupId,
    color: rank.color,
    mmr: rank.mmr,
    winStreak: rank.winStreak,
    matches: rank.matches,
  };
}

function buildStandings(
  members: RlGatewayRankedMember[],
  names: Map<string, string>,
  viewerId: string,
): RlPlaylistStanding[] {
  return PLAYLISTS.map(({ id, label, format }) => {
    const sorted = members
      .flatMap((member) => member.ranks
        .filter((rank) => rank.playlist === id && isRanked(rank))
        .map((rank) => ({ member, rank })))
      .sort((a, b) => compareRanks(a.rank, b.rank) || a.member.epicName.localeCompare(b.member.epicName));

    const allRows: RlStandingRow[] = sorted.map((entry, index) => ({
      rank: 1 + sorted.slice(0, index).filter((other) => compareRanks(other.rank, entry.rank) < 0).length,
      discordId: entry.member.discordId,
      displayName: names.get(entry.member.discordId) ?? entry.member.epicName,
      epicName: entry.member.epicName,
      tier: entry.rank.tier,
      tierLabel: entry.rank.tierLabel,
      divisionLabel: entry.rank.divisionLabel,
      groupId: entry.rank.groupId,
      color: entry.rank.color,
      mmr: entry.rank.mmr,
    }));

    return {
      playlist: id,
      label,
      format,
      rows: allRows.slice(0, STANDINGS_LIMIT),
      me: allRows.find((row) => row.discordId === viewerId) ?? null,
      totalRanked: allRows.length,
    };
  });
}

function formatPodiumValue(category: RlGatewayPodiumCategory, value: number): string {
  if (category === 'wins') return `${value} victoire${value > 1 ? 's' : ''}`;
  if (category === 'mmr') return `+${value} MMR`;
  return `${value} % de MVP`;
}

function buildPodium(podium: RlGatewayPodium | null, names: Map<string, string>): RlWeeklyPodiumInfo | null {
  if (!podium) return null;
  return {
    week: podium.week,
    fromAt: podium.fromS * 1000,
    toAt: podium.toS * 1000,
    participants: podium.participants,
    categories: podium.categories.map((category) => ({
      category: category.category,
      title: category.title,
      entries: category.entries.map((entry, index): RlPodiumEntryInfo => ({
        place: index + 1,
        discordId: entry.discordId,
        displayName: names.get(entry.discordId) ?? entry.epicName,
        epicName: entry.epicName,
        value: entry.value,
        valueLabel: formatPodiumValue(category.category, entry.value),
        detail: entry.detail,
        reward: entry.reward,
        alreadyRewarded: entry.alreadyRewarded,
      })),
    })),
  };
}

function toTournamentCard(
  tournament: RlGatewayTournament,
  viewerId: string,
  names: Map<string, string>,
  nowS: number,
): RlTournamentCard {
  const toParticipants = (ids: string[]) => ids.map((id) => ({ id, name: names.get(id) ?? 'Joueur' }));
  const mainOpen = tournament.startTime > nowS;
  const mainJoined = tournament.participants.includes(viewerId);
  const secondChance = tournament.secondChanceTime !== null
    ? {
      startsAt: tournament.secondChanceTime * 1000,
      open: tournament.secondChanceTime > nowS,
      joined: tournament.secondChanceParticipants.includes(viewerId),
      participants: toParticipants(tournament.secondChanceParticipants),
    }
    : null;
  const lastStartS = Math.max(tournament.startTime, tournament.secondChanceTime ?? 0);

  return {
    id: tournament.id,
    title: tournament.title,
    mode: tournament.mode,
    teamSize: tournament.teamSize,
    estimated: tournament.estimated,
    announced: tournament.announcedAt !== null && !tournament.announcementDeleted,
    main: {
      startsAt: tournament.startTime * 1000,
      open: mainOpen,
      joined: mainJoined,
      participants: toParticipants(tournament.participants),
    },
    secondChance,
    canLeave: lastStartS > nowS && (mainJoined || Boolean(secondChance?.joined)),
  };
}

export function shopImagePath(snapshotId: string, sectionIndex: number, itemIndex: number): string {
  return `/api/activity/rocket-league/shop/${snapshotId}/${sectionIndex}/${itemIndex}/image`;
}

function isShopExpired(snapshot: RlGatewayShopSnapshot, nowS: number): boolean {
  const itemEnds = snapshot.sections
    .flatMap((section) => section.items)
    .map((item) => item.endDateS)
    .filter((end): end is number => end !== null && end > 0);
  if (itemEnds.length > 0) return itemEnds.every((end) => end <= nowS);
  return snapshot.endsAtS !== null && snapshot.endsAtS <= nowS;
}

function buildShop(snapshot: RlGatewayShopSnapshot | null, nowS: number, restricted: boolean): RlShopInfo {
  if (restricted) {
    return { status: 'restricted', snapshotId: null, day: null, takenAt: null, endsAt: null, expired: false, sections: [] };
  }
  const hasItems = snapshot !== null && snapshot.sections.some((section) => section.items.length > 0);
  if (!snapshot || !hasItems) {
    return { status: 'empty', snapshotId: null, day: null, takenAt: null, endsAt: null, expired: false, sections: [] };
  }
  const expired = isShopExpired(snapshot, nowS);
  return {
    status: expired ? 'expired' : 'ok',
    snapshotId: snapshot.id,
    day: snapshot.day,
    takenAt: snapshot.takenAtS * 1000,
    endsAt: snapshot.endsAtS !== null ? snapshot.endsAtS * 1000 : null,
    expired,
    sections: snapshot.sections.map((section) => ({
      index: section.index,
      title: section.title,
      priceRange: section.priceRange,
      expirations: section.expirations.map((group) => ({ label: group.label, endsAt: group.endsAtS * 1000 })),
      items: section.items.map((item) => ({
        index: item.index,
        name: item.name,
        unknownNameNote: item.unknownNameNote,
        kind: item.kind,
        rarity: item.rarity,
        rarityLabel: item.rarityLabel,
        rarityColor: item.rarityColor,
        paint: item.paint,
        paintHex: item.paintHex,
        extraItems: item.extraItems,
        priceText: item.priceText,
        inCredits: item.inCredits,
        featured: item.featured,
        endsAt: item.endDateS !== null ? item.endDateS * 1000 : null,
        durationLabel: item.durationLabel,
        image: item.hasImage ? shopImagePath(snapshot.id, section.index, item.index) : null,
      })),
    })),
  };
}

export class ActivityRocketLeagueService {
  private readonly registrationQueues = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: ActivityRocketLeagueDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  private async canSeeChannel(userId: string, channelId: string | null): Promise<boolean> {
    if (!channelId) return true;
    return this.deps.access.canViewChannel(userId, channelId).catch(() => false);
  }

  private serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
    const run = (this.registrationQueues.get(key) ?? Promise.resolve()).then(task);
    const settled = run.catch(() => undefined);
    this.registrationQueues.set(key, settled);
    void settled.then(() => {
      if (this.registrationQueues.get(key) === settled) this.registrationQueues.delete(key);
    });
    return run;
  }

  async summary(viewerId: string): Promise<RocketLeagueSummaryResult> {
    if (!(await this.deps.access.isGuildMember(viewerId).catch(() => false))) {
      return { ok: false, reason: 'forbidden' };
    }

    const nowMs = this.deps.now().getTime();
    const nowS = Math.floor(nowMs / 1000);
    const settings = await this.deps.gateway.getAccessSettings();
    const [canSeeTournaments, canSeeShop, canSeePodium] = await Promise.all([
      this.canSeeChannel(viewerId, settings.tournamentsChannelId),
      this.canSeeChannel(viewerId, settings.shopChannelId),
      this.canSeeChannel(viewerId, settings.podiumChannelId),
    ]);

    const [ranksSnapshot, rawPodium, rawTournaments, rawShop] = await Promise.all([
      this.deps.gateway.loadRanks(viewerId),
      canSeePodium ? this.deps.gateway.loadLatestPodium() : Promise.resolve(null),
      canSeeTournaments ? this.deps.gateway.loadActiveTournaments(nowS, settings.filters) : Promise.resolve([]),
      canSeeShop ? this.deps.gateway.loadLatestShop(nowS) : Promise.resolve(null),
    ]);

    const tournaments = await this.filterAccessibleTournaments(viewerId, rawTournaments);

    const allIds = [
      ...ranksSnapshot.members.map((m) => m.discordId),
      ...(rawPodium ? rawPodium.categories.flatMap((c) => c.entries.map((e) => e.discordId)) : []),
      ...tournaments.flatMap((t) => [...t.participants, ...t.secondChanceParticipants]),
    ];
    const names = await this.deps.gateway.displayNames(allIds);

    const best = [...ranksSnapshot.myRanks].filter(isRanked).sort(compareRanks)[0] ?? null;
    const me: RlMyRanks = {
      linked: ranksSnapshot.myLink !== null,
      epicName: ranksSnapshot.myLink?.epicName ?? null,
      ranks: ranksSnapshot.myRanks.map(toRankInfo),
      bestRank: best ? toRankInfo(best) : null,
      totals: ranksSnapshot.myTotals,
    };

    return {
      ok: true,
      data: {
        serverNow: nowMs,
        primeEnabled: this.deps.gateway.primeEnabled(),
        ranksStatus: ranksSnapshot.status,
        linkedCount: ranksSnapshot.linkedCount,
        me,
        standings: buildStandings(ranksSnapshot.members, names, viewerId),
        podium: buildPodium(rawPodium, names),
        podiumRestricted: !canSeePodium,
        tournamentsRestricted: !canSeeTournaments,
        tournaments: tournaments.map((t) => toTournamentCard(t, viewerId, names, nowS)),
        shop: buildShop(rawShop, nowS, !canSeeShop),
      },
    };
  }

  private async filterAccessibleTournaments(viewerId: string, tournaments: RlGatewayTournament[]): Promise<RlGatewayTournament[]> {
    const channelCache = new Map<string, boolean>();
    const visible: RlGatewayTournament[] = [];
    for (const tournament of tournaments) {
      const channelId = tournament.announcementChannelId;
      if (!channelId) {
        visible.push(tournament);
        continue;
      }
      if (!channelCache.has(channelId)) {
        channelCache.set(channelId, await this.canSeeChannel(viewerId, channelId));
      }
      if (channelCache.get(channelId)) visible.push(tournament);
    }
    return visible;
  }

  register(viewerId: string, tournamentId: string, action: RlTournamentAction): Promise<RlRegistrationResponse> {
    if (!OBJECT_ID.test(tournamentId)) {
      return Promise.resolve({ ok: false, reason: 'unknown', message: REGISTRATION_ERRORS.unknown });
    }
    return this.serialize(`${tournamentId}:${viewerId}`, async (): Promise<RlRegistrationResponse> => {
      if (!(await this.deps.access.isGuildMember(viewerId).catch(() => false))) {
        return { ok: false, reason: 'forbidden', message: REGISTRATION_ERRORS.forbidden };
      }

      const [settings, existing] = await Promise.all([
        this.deps.gateway.getAccessSettings(),
        this.deps.gateway.findTournament(tournamentId),
      ]);
      if (!existing) {
        return { ok: false, reason: 'unknown', message: REGISTRATION_ERRORS.unknown };
      }

      const gateChannelId = existing.announcementChannelId ?? settings.tournamentsChannelId;
      if (!(await this.canSeeChannel(viewerId, gateChannelId))) {
        return { ok: false, reason: 'forbidden', message: REGISTRATION_ERRORS.forbidden };
      }

      const result = await this.deps.gateway.registerTournament(tournamentId, viewerId, action);
      if ('reason' in result) {
        return { ok: false, reason: result.reason, message: REGISTRATION_ERRORS[result.reason] };
      }

      await this.deps.gateway.syncTournamentAnnouncement(tournamentId).catch(() => {});

      const participantIds = [...result.tournament.participants, ...result.tournament.secondChanceParticipants];
      const names = await this.deps.gateway.displayNames(participantIds);
      return {
        ok: true,
        tournament: toTournamentCard(result.tournament, viewerId, names, this.nowS()),
      };
    });
  }

  async shopItemImage(snapshotId: string, sectionIndex: number, itemIndex: number): Promise<RlGatewayImage | null> {
    if (!OBJECT_ID.test(snapshotId)) return null;
    if (!Number.isInteger(sectionIndex) || sectionIndex < 0 || sectionIndex > MAX_SECTION_INDEX) return null;
    if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex > MAX_ITEM_INDEX) return null;
    return this.deps.gateway.loadShopItemImage(snapshotId, sectionIndex, itemIndex);
  }
}
