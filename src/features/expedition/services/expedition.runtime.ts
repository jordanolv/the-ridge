import { randomBytes, randomInt } from 'node:crypto';
import { DiscordAPIError, PermissionFlagsBits, type Client, type SendableChannels } from 'discord.js';
import { debitUnlessVoided, logBurnOnce, playerBalance, voidUnpaidDebit } from '../../../shared/economy/wallet';
import { LogService } from '../../../shared/logs/logs.service';
import { peakHuntersGateway, type MountainRarity } from '../../../shared/peak-hunters';
import { activityPublicationChannel } from '../../../shared/refuge/peak-hunters-channel';
import { contextualTargetOf, withRefugeContextualButtons } from '../../../shared/refuge/refuge-contextual-buttons';
import { tcgGateway } from '../../../shared/tcg';
import { ExpeditionConfigRepository } from '../repositories/expedition-config.repository';
import { ExpeditionRunRepository } from '../repositories/expedition-run.repository';
import { ExpeditionDepartureService } from './expedition-departure.service';
import {
  ExpeditionPublicationNotSentError,
  ExpeditionPublicationRefusedError,
  ExpeditionPublicationService,
} from './expedition-publication.service';
import type { ExpeditionCardDeps } from './expedition-cards';
import { ExpeditionAdminService } from './expedition-admin.service';
import { ExpeditionService, type ExpeditionWallet } from './expedition.service';
import { EXPEDITION_CATEGORY_META } from '../expedition.types';
import { expeditionDeparturePayload, expeditionReturnPayload, type ExpeditionMountainView, type ExpeditionRarityLabel } from './expedition.view';

const LOG = { feature: 'expedition', title: '🏔️ Expéditions' };

export function expeditionRarityLabel(rarity: MountainRarity): ExpeditionRarityLabel {
  const meta = peakHuntersGateway.rarityMeta(rarity);
  return { label: meta.label, emoji: meta.nameEmoji };
}

export function expeditionMountainView(mountainId: string): ExpeditionMountainView | null {
  const mountain = peakHuntersGateway.mountainById(mountainId);
  if (!mountain) return null;
  return {
    label: mountain.mountainLabel,
    altitude: mountain.altitude,
    countries: mountain.flags.map((flag, index) => `${flag} ${mountain.countries[index] ?? ''}`.trim()).join(' · '),
    image: mountain.image,
    rarity: expeditionRarityLabel(mountain.rarity),
    color: peakHuntersGateway.rarityMeta(mountain.rarity).color,
  };
}

/** Débit réel des tarifs au départ : à n'activer que sur le bot de test (`docs/expedition.md`). */
export const EXPEDITION_TEST_DEBIT_ENV = 'EXPEDITION_TEST_DEBIT';
export const expeditionTestDebitEnabled = () => process.env[EXPEDITION_TEST_DEBIT_ENV] === 'true';

const debitReceipt = (runId: string) => `expedition:${runId}:depart`;
const voidReceipt = (runId: string) => `expedition:${runId}:annule`;

export const expeditionWallet: ExpeditionWallet = {
  debit: (userId, amount, runId) => debitUnlessVoided(userId, amount, debitReceipt(runId), voidReceipt(runId)),
  closeUnpaid: (userId, runId) => voidUnpaidDebit(userId, debitReceipt(runId), voidReceipt(runId)),
  logDebit: run => logBurnOnce(run.userId, run.price, `Expédition — départ ${EXPEDITION_CATEGORY_META[run.category].label}`, debitReceipt(run.runId), 'expedition'),
  balance: playerBalance,
};

let service: ExpeditionService | null = null;

export function expeditions(): ExpeditionService {
  service ??= new ExpeditionService({
    store: ExpeditionRunRepository,
    wallet: expeditionWallet,
    chargePrices: expeditionTestDebitEnabled(),
    rules: guildId => ExpeditionConfigRepository.rules(guildId),
    collection: {
      async mountains(userId) {
        const collection = await peakHuntersGateway.userCollection(userId);
        return collection.map(entry => ({ id: entry.mountain.id, rarity: entry.mountain.rarity, owned: entry.unlockedAt !== null }));
      },
      async owns(userId, mountainId) {
        const collection = await peakHuntersGateway.userCollection(userId);
        return collection.some(entry => entry.mountain.id === mountainId && entry.unlockedAt !== null);
      },
      unlock: (userId, mountainId, at) => peakHuntersGateway.unlockMountain(userId, mountainId, at),
    },
    rewards: { credit: (userId, reward, receipt) => tcgGateway.creditExpeditionReward(userId, reward, receipt) },
    random: () => randomInt(0, 1_000_000) / 1_000_000,
    now: Date.now,
    newRunId: () => randomBytes(12).toString('hex'),
    reportFailure: (run, error) =>
      LogService.warning(`Expédition de <@${run.userId}> (${run.runId}) en échec, nouvel essai au prochain passage : ${(error as Error).message}`, LOG),
  });
  return service;
}

const isDefinitive = (error: unknown) => error instanceof DiscordAPIError && error.status >= 400 && error.status < 500 && error.status !== 429;

async function publicationChannel(client: Client, channelId: string, requireEmbedLinks = true): Promise<SendableChannels> {
  const channel = await client.channels.fetch(channelId).catch(error => {
    throw isDefinitive(error) ? new ExpeditionPublicationRefusedError(`Salon <#${channelId}> introuvable`) : error;
  });
  if (!channel?.isSendable() || channel.isDMBased() || !client.user) throw new ExpeditionPublicationRefusedError(`Le salon <#${channelId}> n'accepte pas les publications`);
  const send = channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages;
  const required = requireEmbedLinks ? [PermissionFlagsBits.ViewChannel, send, PermissionFlagsBits.EmbedLinks] : [PermissionFlagsBits.ViewChannel, send];
  const missing = channel.permissionsFor(client.user)?.missing(required);
  if (!missing || missing.length > 0) throw new ExpeditionPublicationRefusedError(`Permissions manquantes dans <#${channelId}> : ${missing?.join(', ') ?? 'inconnues'}`);
  if (channel.isThread() && channel.archived && !channel.locked) await channel.setArchived(false, 'Expédition').catch(() => undefined);
  return channel;
}

let departures: ExpeditionDepartureService | null = null;

export function expeditionDepartures(client: Client): ExpeditionDepartureService {
  departures ??= new ExpeditionDepartureService({
    channelId: activityPublicationChannel,
    async send(channelId, run) {
      const channel = await publicationChannel(client, channelId, false);
      const payload = expeditionDeparturePayload(run);
      const components = await withRefugeContextualButtons(payload.components, 'expedition', contextualTargetOf(channel));
      return (await channel.send({ ...payload, components })).id;
    },
    warn: message => LogService.warning(message, LOG),
  });
  return departures;
}

let publications: ExpeditionPublicationService | null = null;

export function expeditionPublications(client: Client): ExpeditionPublicationService {
  publications ??= new ExpeditionPublicationService({
    store: ExpeditionRunRepository,
    channelId: activityPublicationChannel,
    gateway: {
      async send(channelId, run) {
        const mountain = expeditionMountainView(run.draw.mountainId);
        if (!mountain) throw new ExpeditionPublicationRefusedError(`Montagne inconnue : ${run.draw.mountainId}`);
        const [channel, tcgOpen] = await Promise.all([publicationChannel(client, channelId), tcgGateway.tcgOpen().catch(() => true)]).catch(error => {
          if (error instanceof ExpeditionPublicationRefusedError) throw error;
          throw new ExpeditionPublicationNotSentError((error as Error).message);
        });
        try {
          return (await channel.send(expeditionReturnPayload(run, mountain, tcgOpen))).id;
        } catch (error) {
          throw isDefinitive(error) ? new ExpeditionPublicationRefusedError((error as Error).message) : error;
        }
      },
    },
    report: async (run, outcome) => {
      const message = `Retour d’expédition de <@${run.userId}> non publié : ${outcome.error}`;
      if (outcome.status === 'failed') await LogService.warning(message, LOG);
      else await LogService.info(message, LOG);
    },
    now: Date.now,
  });
  return publications;
}

export function expeditionCardDeps(): ExpeditionCardDeps {
  return { service: expeditions(), mountain: expeditionMountainView, rarityLabel: expeditionRarityLabel, now: Date.now };
}

export const expeditionAdmin = new ExpeditionAdminService({
  load: guildId => ExpeditionConfigRepository.rules(guildId),
  save: ExpeditionConfigRepository.save,
  pricesCharged: expeditionTestDebitEnabled,
});
