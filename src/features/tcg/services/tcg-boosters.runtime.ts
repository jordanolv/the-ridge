import { randomInt } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { AttachmentBuilder, DiscordAPIError, MessageFlags, PermissionFlagsBits, type Client, type SendableChannels } from 'discord.js';
import { debitOnce, logBurnOnce } from '../../../shared/economy/wallet';
import { LogService } from '../../../shared/logs/logs.service';
import { activityPublicationChannel } from '../../../shared/refuge/peak-hunters-channel';
import { shopGateway } from '../../../shared/shop';
import { parisWeekKey } from '../../../shared/time/week-key';
import { TcgAssetRepository } from '../repositories/tcg-asset.repository';
import { TcgBoosterRepository } from '../repositories/tcg-booster.repository';
import { TcgCatalogRepository } from '../repositories/tcg-catalog.repository';
import { TcgInventoryRepository } from '../repositories/tcg-inventory.repository';
import { TcgOpeningRepository } from '../repositories/tcg-opening.repository';
import { TcgPurchaseRepository, TcgShopWeekRepository } from '../repositories/tcg-purchase.repository';
import { TcgStyleRepository } from '../repositories/tcg-style.repository';
import { tcgReservedCards } from '../repositories/tcg-trade.repository';
import { TcgAlbumService } from './tcg-album.service';
import { TcgBoosterCatalogService } from './tcg-booster-catalog.service';
import type { TcgOpeningRecord } from './tcg-opening.store';
import { newTcgOpeningId, TcgOpeningService } from './tcg-opening.service';
import { TcgPlayerService } from './tcg-player.service';
import { TcgPublicationNotSentError, TcgPublicationRefusedError, TcgPublicationService } from './tcg-publication.service';
import { TCG_GALLERY_MAX_ITEMS, tcgPublicationMessage, type TcgPublishedCard } from './tcg-publication.view';
import { newTcgPurchaseId, TcgPurchaseService } from './tcg-purchase.service';

const LOG = { feature: 'tcg', title: '🃏 Ouvertures de boosters' };
const IMAGE_EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

const isEnabled = async (guildId: string) => (await TcgCatalogRepository.config(guildId)).enabled;

let boosterCatalog: TcgBoosterCatalogService | null = null;

export function tcgBoosterCatalog(): TcgBoosterCatalogService {
  boosterCatalog ??= new TcgBoosterCatalogService(TcgBoosterRepository);
  return boosterCatalog;
}

let openings: TcgOpeningService | null = null;

export function tcgOpenings(): TcgOpeningService {
  openings ??= new TcgOpeningService({
    store: TcgOpeningRepository,
    inventory: TcgInventoryRepository,
    isEnabled,
    openableBooster: (guildId, boosterId) => tcgBoosterCatalog().openable(guildId, boosterId),
    random: max => randomInt(max),
    now: Date.now,
    newOpeningId: newTcgOpeningId,
  });
  return openings;
}

let purchases: TcgPurchaseService | null = null;

export function tcgPurchases(): TcgPurchaseService {
  purchases ??= new TcgPurchaseService({
    store: TcgPurchaseRepository,
    isEnabled,
    shopOpen: () => shopGateway.isOpen(),
    purchasableBooster: (guildId, boosterId) => tcgBoosterCatalog().purchasable(guildId, boosterId),
    weeklyLimit: async guildId => (await TcgCatalogRepository.config(guildId)).shopWeeklyLimit,
    reserveWeekly: TcgShopWeekRepository.reserve,
    releaseWeekly: TcgShopWeekRepository.release,
    debitOnce,
    grantOnce: (purchase, receipt) => TcgInventoryRepository.grantBoostersOnce(purchase.guildId, purchase.userId, purchase.boosterId, purchase.quantity, receipt),
    logBurnOnce: (userId, amount, reason, receipt) => logBurnOnce(userId, amount, reason, receipt, 'tcg'),
    weekKey: parisWeekKey,
    now: Date.now,
    sleep: ms => sleep(ms),
    newPurchaseId: newTcgPurchaseId,
  });
  return purchases;
}

let player: TcgPlayerService | null = null;

export function tcgPlayer(): TcgPlayerService {
  player ??= new TcgPlayerService({
    config: guildId => TcgCatalogRepository.config(guildId),
    boosters: guildId => TcgBoosterRepository.list(guildId),
    sets: guildId => TcgCatalogRepository.listSets(guildId),
    styles: guildId => TcgStyleRepository.list(guildId),
    cards: (guildId, cardIds) => TcgCatalogRepository.cardsByIds(guildId, cardIds),
    inventory: (guildId, userId) => TcgInventoryRepository.snapshot(guildId, userId),
    balance: async userId => (await shopGateway.wallet(userId)).balance,
    shopOpen: () => shopGateway.isOpen(),
    boughtThisWeek: (guildId, userId, weekKey) => TcgPurchaseRepository.boughtThisWeek(guildId, userId, weekKey),
    weekKey: parisWeekKey,
    hasReceipt: TcgInventoryRepository.hasReceipt,
    reservedCards: tcgReservedCards,
    now: Date.now,
  });
  return player;
}

let album: TcgAlbumService | null = null;

export function tcgAlbum(): TcgAlbumService {
  album ??= new TcgAlbumService({
    config: guildId => TcgCatalogRepository.config(guildId),
    sets: guildId => TcgCatalogRepository.listSets(guildId),
    cards: (guildId, setId) => TcgCatalogRepository.listCards(guildId, setId),
    styles: guildId => TcgStyleRepository.list(guildId),
    owned: (guildId, userId) => TcgInventoryRepository.owned(guildId, userId),
    reserved: tcgReservedCards,
  });
  return album;
}

const isDefinitive = (error: unknown) => error instanceof DiscordAPIError && error.status >= 400 && error.status < 500 && error.status !== 429;

async function publicationChannel(client: Client, channelId: string): Promise<SendableChannels> {
  const channel = await client.channels.fetch(channelId).catch(error => {
    throw isDefinitive(error) ? new TcgPublicationRefusedError(`Salon <#${channelId}> introuvable`) : error;
  });
  if (!channel?.isSendable() || channel.isDMBased() || !client.user) throw new TcgPublicationRefusedError(`Le salon <#${channelId}> n'accepte pas les publications`);
  const send = channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages;
  const missing = channel.permissionsFor(client.user)?.missing([PermissionFlagsBits.ViewChannel, send, PermissionFlagsBits.AttachFiles]);
  if (!missing || missing.length > 0) throw new TcgPublicationRefusedError(`Permissions manquantes dans <#${channelId}> : ${missing?.join(', ') ?? 'inconnues'}`);
  return channel;
}

async function publishedCards(opening: TcgOpeningRecord): Promise<{ cards: TcgPublishedCard[]; files: AttachmentBuilder[] }> {
  const [cards, sets] = await Promise.all([
    TcgCatalogRepository.cardsByIds(opening.guildId, opening.cards.map(card => card.cardId)),
    TcgCatalogRepository.listSets(opening.guildId),
  ]);
  const cardsById = new Map(cards.map(card => [card.id, card]));
  const setsById = new Map(sets.map(set => [set.id, set]));
  const files: AttachmentBuilder[] = [];
  const published: TcgPublishedCard[] = [];
  for (const [index, drawn] of opening.cards.entries()) {
    const card = cardsById.get(drawn.cardId);
    if (!card) continue;
    const set = setsById.get(card.setId);
    const asset = card.imageAssetId && files.length < TCG_GALLERY_MAX_ITEMS ? await TcgAssetRepository.read(card.imageAssetId).catch(() => null) : null;
    const extension = asset ? IMAGE_EXTENSIONS[asset.contentType] : undefined;
    const imageFile = asset && extension ? `tcg-${opening.openingId}-${index}.${extension}` : null;
    if (asset && imageFile) files.push(new AttachmentBuilder(asset.data, { name: imageFile }));
    published.push({
      title: card.title,
      rarity: card.rarity,
      number: card.number,
      setCode: set?.code ?? '',
      printedTotal: set?.printedTotal ?? 0,
      isNew: drawn.isNew,
      imageFile,
    });
  }
  return { cards: published, files };
}

let publications: TcgPublicationService | null = null;

export function tcgPublications(client: Client): TcgPublicationService {
  publications ??= new TcgPublicationService({
    store: TcgOpeningRepository,
    channelId: activityPublicationChannel,
    gateway: {
      async send(channelId, opening) {
        const { channel, booster, cards, files } = await Promise.all([
          publicationChannel(client, channelId),
          TcgBoosterRepository.find(opening.guildId, opening.boosterId),
          publishedCards(opening),
        ])
          .then(([channel, booster, published]) => ({ channel, booster, ...published }))
          .catch(error => {
            if (error instanceof TcgPublicationRefusedError) throw error;
            throw new TcgPublicationNotSentError((error as Error).message);
          });
        try {
          const message = await channel.send({
            components: [tcgPublicationMessage({ userId: opening.userId, boosterName: booster?.name ?? 'Booster', boosterIcon: booster?.icon ?? '', cards })],
            files,
            flags: MessageFlags.IsComponentsV2,
            allowedMentions: { parse: [] },
            nonce: opening.openingId,
            enforceNonce: true,
          });
          return message.id;
        } catch (error) {
          throw isDefinitive(error) ? new TcgPublicationRefusedError((error as Error).message) : error;
        }
      },
    },
    report: async (opening, outcome) => {
      const message = `Ouverture de booster de <@${opening.userId}> non publiée : ${outcome.error}`;
      if (outcome.status === 'failed') await LogService.warning(message, LOG);
      else await LogService.info(message, LOG);
    },
    now: Date.now,
  });
  return publications;
}
