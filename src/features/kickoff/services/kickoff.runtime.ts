import type { Client } from 'discord.js';
import { ensurePlayerAccount, mintOnce } from '../../../shared/economy/wallet';
import { gamesHubChannelId } from '../../../shared/games/game-channel';
import { getGuildId } from '../../../shared/guild';
import { LogService } from '../../../shared/logs/logs.service';
import type { KickoffPrizeGranter } from '../kickoff.ports';
import { KickoffChannelRepository } from '../repositories/kickoff-channel.repository';
import {
  KickoffEditionRepository,
  KickoffPlayerRepository,
  KickoffViewerRepository,
  kickoffSettingsRepository,
} from '../repositories/kickoff.repository';
import { KickoffAdminService } from './kickoff-admin.service';
import { discordKickoffChannels } from './kickoff-channel.discord';
import { KickoffChannelService } from './kickoff-channel.service';
import { KickoffLifecycleService } from './kickoff-lifecycle.service';
import { KickoffPlayerService } from './kickoff-player.service';

export const KICKOFF_LOG = { feature: 'kickoff', title: '🏆 Kickoff 1v1' };

const PLACEMENT_LABELS = { champion: 'champion', finalist: 'finaliste', semifinalist: '3e-4e place' } as const;

const now = () => new Date();
const settings = kickoffSettingsRepository(now);

export const moneyPrize: KickoffPrizeGranter = {
  async grant(award) {
    if (award.money <= 0) return;
    await ensurePlayerAccount({ id: award.userId, username: award.name });
    await mintOnce(award.userId, award.money, `Kickoff #${award.editionNumber} — ${PLACEMENT_LABELS[award.placement]}`, award.receipt, KICKOFF_LOG.feature);
  },
};

let channels: KickoffChannelService | null = null;

export function kickoffChannels(client: Client): KickoffChannelService {
  channels ??= new KickoffChannelService({
    store: KickoffChannelRepository,
    editions: KickoffEditionRepository,
    settings,
    gateway: discordKickoffChannels(client, { guildId: getGuildId(), gamesChannelId: () => gamesHubChannelId() }),
    now,
    warn: message => LogService.warning(message, KICKOFF_LOG),
  });
  return channels;
}

let lifecycle: KickoffLifecycleService | null = null;

export function kickoffLifecycle(client: Client): KickoffLifecycleService {
  lifecycle ??= new KickoffLifecycleService({
    editions: KickoffEditionRepository,
    settings,
    prizes: [moneyPrize],
    announcer: kickoffChannels(client),
    now,
    onError: (message, error) => LogService.warning(`${message} : ${(error as Error).message}`, KICKOFF_LOG),
  });
  return lifecycle;
}

let player: KickoffPlayerService | null = null;

export function kickoffPlayers(): KickoffPlayerService {
  player ??= new KickoffPlayerService({ editions: KickoffEditionRepository, players: KickoffPlayerRepository, viewers: KickoffViewerRepository, now });
  return player;
}

let admin: KickoffAdminService | null = null;

export function kickoffAdmin(client: Client): KickoffAdminService {
  admin ??= new KickoffAdminService({ editions: KickoffEditionRepository, channels: KickoffChannelRepository, settings, lifecycle: kickoffLifecycle(client), now });
  return admin;
}
