import { BotClient } from '../../bot/client';
import { CREDITS_CURRENCY_ID } from '../../features/rocket-league/rocket-league.constants';
import type { ShopLine, ShopSnapshot, StoredTournament } from '../../features/rocket-league/rocket-league.types';
import type { PlaylistRank, StoredPodium } from '../../features/rocket-league/rl-ranks.types';
import { RlConfigRepository } from '../../features/rocket-league/repositories/rl-config.repository';
import { RlPodiumRepository } from '../../features/rocket-league/repositories/rl-podium.repository';
import { RlShopSnapshotRepository } from '../../features/rocket-league/repositories/rl-shop-snapshot.repository';
import { RlTournamentRepository } from '../../features/rocket-league/repositories/rl-tournament.repository';
import { PODIUM_CATEGORIES } from '../../features/rocket-league/services/podium.rules';
import { RANKED_PLAYLISTS, UNRANKED_COLOR, divisionLabel, tierInfo } from '../../features/rocket-league/services/rank.rules';
import { syncTournamentAnnouncement } from '../../features/rocket-league/services/rl-discord.gateway';
import { rlRankServices, rlServices } from '../../features/rocket-league/services/rl.runtime';
import { matchesFilters } from '../../features/rocket-league/services/schedule.rules';
import { displayName, durationLabel, kindLabel, priceText, rarityColor, rarityLabel, unknownNameNote } from '../../features/rocket-league/services/shop.labels';
import { expirationGroups, priceRange } from '../../features/rocket-league/services/rl-shop.views';
import { UserRepository } from '../../features/user/services/user.repository';
import type {
  RlActivityGateway,
  RlGatewayPlaylistRank,
  RlGatewayPodium,
  RlGatewayShopItem,
  RlGatewayShopSnapshot,
  RlGatewayTournament,
} from './rl-activity.gateway';

const ACTIVE_TOURNAMENTS_LIMIT = 20;
const users = new UserRepository();

function toGatewayRank(rank: PlaylistRank): RlGatewayPlaylistRank {
  const meta = RANKED_PLAYLISTS.find((p) => p.id === rank.playlist);
  const info = tierInfo(rank.tier);
  return {
    playlist: rank.playlist,
    label: meta?.label ?? rank.playlist,
    format: meta?.format ?? '',
    tier: rank.tier,
    division: rank.division,
    tierLabel: info.label,
    divisionLabel: divisionLabel(rank),
    groupId: info.group?.id ?? null,
    color: info.group?.color ?? UNRANKED_COLOR,
    mmr: rank.mmr,
    winStreak: rank.winStreak,
    matches: rank.matches > 0 ? rank.matches : null,
  };
}

function toGatewayPodium(podium: StoredPodium): RlGatewayPodium {
  return {
    week: podium.week,
    fromS: podium.fromS,
    toS: podium.toS,
    participants: podium.participants,
    categories: PODIUM_CATEGORIES.map(({ id, title }) => {
      const found = podium.categories.find((c) => c.category === id);
      return {
        category: id,
        title,
        entries: (found?.entries ?? []).map((entry) => ({
          discordId: entry.discordId,
          epicName: entry.epicName,
          value: entry.value,
          detail: entry.detail,
          reward: entry.reward,
          alreadyRewarded: entry.alreadyRewarded,
        })),
      };
    }),
  };
}

function toGatewayTournament(tournament: StoredTournament): RlGatewayTournament {
  return {
    id: tournament.id,
    title: tournament.title,
    mode: tournament.mode,
    teamSize: tournament.teamSize,
    startTime: tournament.startTime,
    secondChanceTime: tournament.secondChanceTime,
    estimated: tournament.estimated,
    announcedAt: tournament.announcedAt,
    announcementChannelId: tournament.announcementChannelId,
    announcementMessageId: tournament.announcementMessageId,
    announcementDeleted: Boolean(tournament.announcementDeleted),
    participants: [...tournament.participants],
    secondChanceParticipants: [...tournament.secondChanceParticipants],
  };
}

function toGatewayShopItem(line: ShopLine, index: number, nowS: number, primeEnabled: boolean): RlGatewayShopItem {
  return {
    index,
    name: displayName(line),
    unknownNameNote: unknownNameNote(line),
    kind: kindLabel(line),
    rarity: line.rarity,
    rarityLabel: rarityLabel(line.rarity),
    rarityColor: rarityColor(line.rarity),
    paint: line.paint,
    paintHex: line.paintHex,
    extraItems: line.extraItems,
    priceText: priceText(line),
    inCredits: line.price !== null && line.price > 0 && line.currencyId === CREDITS_CURRENCY_ID,
    featured: line.featured,
    endDateS: line.endDate,
    durationLabel: durationLabel(line.endDate, nowS),
    hasImage: Boolean(line.imageUrl?.startsWith('https://') || (line.productId && primeEnabled)),
  };
}

function toGatewayShop(snapshot: ShopSnapshot, nowS: number, primeEnabled: boolean): RlGatewayShopSnapshot {
  return {
    id: snapshot.id,
    day: snapshot.day,
    takenAtS: snapshot.takenAt,
    endsAtS: snapshot.endsAt,
    sections: snapshot.sections.map((section, sectionIndex) => ({
      index: sectionIndex,
      title: section.title,
      priceRange: priceRange(section.lines),
      expirations: expirationGroups(section).map((group) => ({ label: group.label, endsAtS: group.endsAt })),
      items: section.lines.map((line, itemIndex) => toGatewayShopItem(line, itemIndex, nowS, primeEnabled)),
    })),
  };
}

function detectImageContentType(buffer: Buffer): string {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return 'image/jpeg';
}

export function createRlActivityBridge(): RlActivityGateway {
  return {
    primeEnabled() {
      return rlServices().enabled;
    },

    async getAccessSettings() {
      const [settings, rankSettings] = await Promise.all([
        RlConfigRepository.get(),
        RlConfigRepository.getRankSettings(),
      ]);
      return {
        tournamentsChannelId: settings.channelId,
        shopChannelId: settings.shopChannelId,
        podiumChannelId: rankSettings.podiumChannelId,
        filters: { modes: settings.modes, teamSizes: settings.teamSizes },
      };
    },

    async loadRanks(viewerId) {
      const snapshot = await rlRankServices().ranks.activitySnapshot(viewerId);
      return {
        status: snapshot.status,
        linkedCount: snapshot.linkedCount,
        myLink: snapshot.myLink ? { epicName: snapshot.myLink.epicName } : null,
        myRanks: snapshot.myRanks.map(toGatewayRank),
        myTotals: snapshot.myTotals,
        members: snapshot.members.map((member) => ({
          discordId: member.discordId,
          epicName: member.epicName,
          ranks: member.ranks.map(toGatewayRank),
        })),
      };
    },

    async loadLatestPodium() {
      const latest = await RlPodiumRepository.latest();
      return latest ? toGatewayPodium(latest) : null;
    },

    async loadActiveTournaments(nowS, filters) {
      const active = await RlTournamentRepository.findActive(nowS, ACTIVE_TOURNAMENTS_LIMIT);
      return active
        .filter((tournament) => matchesFilters(tournament, filters) || tournament.participants.length > 0 || tournament.secondChanceParticipants.length > 0)
        .map(toGatewayTournament);
    },

    async findTournament(tournamentId) {
      const found = await RlTournamentRepository.findById(tournamentId);
      return found ? toGatewayTournament(found) : null;
    },

    async registerTournament(tournamentId, userId, action) {
      const result = await rlServices().tournaments.register(tournamentId, userId, action);
      if ('reason' in result) return { ok: false, reason: result.reason };
      return { ok: true, tournament: toGatewayTournament(result.tournament) };
    },

    async syncTournamentAnnouncement(tournamentId) {
      await syncTournamentAnnouncement(tournamentId);
    },

    async loadLatestShop(nowS) {
      const latest = await RlShopSnapshotRepository.latest();
      return latest ? toGatewayShop(latest, nowS, rlServices().enabled) : null;
    },

    async loadShopItemImage(snapshotId, sectionIndex, itemIndex) {
      const data = await rlServices().shop.itemImage(snapshotId, sectionIndex, itemIndex);
      if (!data) return null;
      return { data, contentType: detectImageContentType(data) };
    },

    async displayNames(discordIds) {
      const unique = [...new Set(discordIds)];
      if (unique.length === 0) return new Map();
      const names = await users.namesOf(unique);
      const missing = unique.filter((id) => !names.has(id));
      if (missing.length > 0) {
        const guild = BotClient.getGuild();
        if (guild) {
          for (const id of missing) {
            const member = guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
            if (member) names.set(id, member.displayName);
          }
        }
      }
      return names;
    },
  };
}
