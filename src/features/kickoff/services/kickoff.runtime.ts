import { MessageFlags, type Client } from 'discord.js';
import { ensurePlayerAccount, mintOnce } from '../../../shared/economy/wallet';
import { LogService } from '../../../shared/logs/logs.service';
import type { KickoffAnnouncer, KickoffPrizeGranter } from '../kickoff.ports';
import {
  KickoffEditionRepository,
  KickoffPlayerRepository,
  KickoffViewerRepository,
  kickoffSettingsRepository,
} from '../repositories/kickoff.repository';
import { KickoffAdminService } from './kickoff-admin.service';
import { KickoffLifecycleService } from './kickoff-lifecycle.service';
import { KickoffPlayerService } from './kickoff-player.service';
import { kickoffAnnouncement } from './kickoff.views';

export const KICKOFF_LOG = { feature: 'kickoff', title: '🏆 Kickoff 1v1' };

const PLACEMENT_LABELS = { champion: 'champion', finalist: 'finaliste', semifinalist: 'demi-finaliste' } as const;

const now = () => new Date();
const settings = kickoffSettingsRepository(now);

export const moneyPrize: KickoffPrizeGranter = {
  async grant(award) {
    if (award.money <= 0) return;
    await ensurePlayerAccount({ id: award.userId, username: award.name });
    await mintOnce(award.userId, award.money, `Kickoff #${award.editionNumber} — ${PLACEMENT_LABELS[award.placement]}`, award.receipt, KICKOFF_LOG.feature);
  },
};

function discordAnnouncer(client: Client): KickoffAnnouncer {
  return {
    async announce(kind, edition, current) {
      if (!current.announceChannelId) return;
      const channel = await client.channels.fetch(current.announceChannelId);
      if (!channel || channel.isDMBased() || !channel.isSendable()) throw new Error(`le salon ${current.announceChannelId} n’accepte pas de messages`);
      await channel.send({ components: [kickoffAnnouncement(kind, edition)], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    },
  };
}

let lifecycle: KickoffLifecycleService | null = null;

export function kickoffLifecycle(client: Client): KickoffLifecycleService {
  lifecycle ??= new KickoffLifecycleService({
    editions: KickoffEditionRepository,
    settings,
    prizes: [moneyPrize],
    announcer: discordAnnouncer(client),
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
  admin ??= new KickoffAdminService({ editions: KickoffEditionRepository, settings, lifecycle: kickoffLifecycle(client), now });
  return admin;
}
