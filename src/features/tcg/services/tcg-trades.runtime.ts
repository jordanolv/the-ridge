import { randomBytes } from 'node:crypto';
import { PermissionFlagsBits, type Client } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import { LogService } from '../../../shared/logs/logs.service';
import { activityPublicationChannel } from '../../../shared/refuge/peak-hunters-channel';
import { parisWeekKey } from '../../../shared/time/week-key';
import { TcgCatalogRepository } from '../repositories/tcg-catalog.repository';
import { TcgInventoryRepository } from '../repositories/tcg-inventory.repository';
import { TcgTradeQuotaRepository } from '../repositories/tcg-trade-quota.repository';
import { TcgTradeRepository } from '../repositories/tcg-trade.repository';
import type { TcgTradeGuard, TcgTradeLogEntry } from '../tcg.types';
import type { TcgTradeCard } from './tcg-trade.rules';
import { TcgTradeService, type TcgTradeEvent, type TcgTradeRecord } from './tcg-trade.service';
import { tcgTradeButtons, tcgTradeNotice, tcgTradeRecipients, type TcgTradeCardLabel } from './tcg-trade.view';

const LOG = { feature: 'tcg', title: '🃏 Échanges' };

export const TCG_TRADE_GUARD_LABELS: Record<TcgTradeGuard, string> = {
  'proposer-not-member': 'le proposant n’est plus sur le serveur',
  'target-not-member': 'le destinataire n’est pas sur le serveur',
  'proposer-new-member': 'le proposant est arrivé trop récemment',
  'target-new-member': 'le destinataire est arrivé trop récemment',
  'proposer-new-account': 'le compte Discord du proposant est trop récent',
  'target-new-account': 'le compte Discord du destinataire est trop récent',
};

async function tradeCards(guildId: string, cardIds: readonly string[]): Promise<Map<string, TcgTradeCard>> {
  const [cards, sets] = await Promise.all([TcgCatalogRepository.cardsByIds(guildId, cardIds), TcgCatalogRepository.listSets(guildId)]);
  const published = new Set(sets.filter(set => set.status !== 'draft').map(set => set.id));
  return new Map(cards.map(card => [card.id, { id: card.id, rarity: card.rarity, published: published.has(card.setId) }]));
}

async function cardLabels(trade: TcgTradeRecord): Promise<Map<string, TcgTradeCardLabel>> {
  const cards = await TcgCatalogRepository.cardsByIds(trade.guildId, [...trade.offered, ...trade.requested]);
  return new Map(cards.map(card => [card.id, { title: card.title, rarity: card.rarity }]));
}

async function postInActivityChannel(client: Client, userId: string, content: string): Promise<boolean> {
  const channelId = await activityPublicationChannel(getGuildId());
  if (!channelId || !client.user) return false;
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isSendable() || channel.isDMBased()) return false;
  const send = channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages;
  if ((channel.permissionsFor(client.user)?.missing([PermissionFlagsBits.ViewChannel, send]) ?? ['inconnues']).length > 0) return false;
  const components = channel.isThread() ? [] : [tcgTradeButtons()];
  await channel.send({ content, components, allowedMentions: { users: [userId] } });
  return true;
}

async function deliver(client: Client, userId: string, content: string): Promise<void> {
  const user = await client.users.fetch(userId).catch(() => null);
  const direct = await user
    ?.send({ content, allowedMentions: { parse: [] } })
    .then(() => true)
    .catch(() => false);
  if (direct) return;
  if (await postInActivityChannel(client, userId, content).catch(() => false)) return;
  await LogService.warning(`Notification d'échange non remise à <@${userId}> (MP fermés, salon d'activité indisponible).`, LOG);
}

async function notify(client: Client, event: TcgTradeEvent, trade: TcgTradeRecord): Promise<void> {
  const content = tcgTradeNotice(event, trade, await cardLabels(trade));
  await Promise.all(tcgTradeRecipients(event, trade).map(userId => deliver(client, userId, content)));
}

let trades: TcgTradeService | null = null;

export function tcgTrades(client: Client): TcgTradeService {
  trades ??= new TcgTradeService({
    store: TcgTradeRepository,
    quota: TcgTradeQuotaRepository,
    inventory: TcgInventoryRepository,
    config: guildId => TcgCatalogRepository.config(guildId),
    cards: tradeCards,
    async memberAges(userId) {
      const member = await client.guilds.cache.get(getGuildId())?.members.fetch(userId).catch(() => null);
      if (!member || member.user.bot) return null;
      return { joinedAt: member.joinedAt, createdAt: member.user.createdAt };
    },
    notify: (event, trade) => notify(client, event, trade).catch(error => console.error(`[TCG] notification d'échange ${trade.tradeId} :`, error)),
    blocked: (trade, guard) =>
      LogService.warning(`Échange bloqué entre <@${trade.fromUserId}> et <@${trade.toUserId}> : ${TCG_TRADE_GUARD_LABELS[guard]}.`, LOG).catch(() => undefined),
    weekKey: parisWeekKey,
    newId: () => randomBytes(12).toString('hex'),
    now: Date.now,
  });
  return trades;
}

const TRADE_LOG_LIMIT = 100;

export function tcgTradeLog(client: Client) {
  return async (guildId: string): Promise<TcgTradeLogEntry[]> => {
    const trades = await TcgTradeRepository.recent(guildId, TRADE_LOG_LIMIT);
    const [cards, sets] = await Promise.all([
      TcgCatalogRepository.cardsByIds(guildId, trades.flatMap(trade => [...trade.offered, ...trade.requested])),
      TcgCatalogRepository.listSets(guildId),
    ]);
    const setCodes = new Map(sets.map(set => [set.id, set.code]));
    const byId = new Map(cards.map(card => [card.id, card]));
    const guild = client.guilds.cache.get(guildId);
    const member = (id: string) => ({ id, displayName: guild?.members.cache.get(id)?.displayName ?? id });
    const labels = (ids: readonly string[]) =>
      ids.map(id => {
        const card = byId.get(id);
        return card
          ? { title: card.title, rarity: card.rarity, label: `${setCodes.get(card.setId) ?? '?'} ${String(card.number).padStart(3, '0')}` }
          : { title: 'Carte supprimée', rarity: 'common' as const, label: '—' };
      });
    return trades.map(trade => ({
      id: trade.tradeId,
      from: member(trade.fromUserId),
      to: member(trade.toUserId),
      offered: labels(trade.offered),
      requested: labels(trade.requested),
      status: trade.status,
      failure: trade.status === 'blocked' && trade.failure ? (TCG_TRADE_GUARD_LABELS[trade.failure as TcgTradeGuard] ?? trade.failure) : trade.failure,
      createdAt: trade.createdAt.toISOString(),
      resolvedAt: trade.resolvedAt?.toISOString() ?? null,
    }));
  };
}
