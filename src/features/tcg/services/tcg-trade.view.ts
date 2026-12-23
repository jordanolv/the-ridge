import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { TCG_RARITY_SYMBOLS, type TcgRarity } from '../tcg.types';
import { TCG_VIEW_ID } from './tcg-publication.view';
import type { TcgTradeEvent, TcgTradeRecord } from './tcg-trade.service';

export interface TcgTradeCardLabel {
  title: string;
  rarity: TcgRarity;
}

export const tcgTradeRecipients = (event: TcgTradeEvent, trade: TcgTradeRecord): string[] =>
  event === 'offer' || event === 'counter' ? [trade.toUserId] : event === 'failed' ? [trade.fromUserId, trade.toUserId] : [trade.fromUserId];

const list = (ids: readonly string[], labels: ReadonlyMap<string, TcgTradeCardLabel>) =>
  ids
    .map(id => labels.get(id))
    .map(card => (card ? `${TCG_RARITY_SYMBOLS[card.rarity]} ${card.title}` : 'carte retirée'))
    .join(', ');

export function tcgTradeNotice(event: TcgTradeEvent, trade: TcgTradeRecord, labels: ReadonlyMap<string, TcgTradeCardLabel>): string {
  const offered = list(trade.offered, labels);
  const requested = list(trade.requested, labels);
  switch (event) {
    case 'offer':
      return `🃏 <@${trade.fromUserId}> te propose un échange : **${offered}** contre **${requested}**. L'offre tient 72 h, réponds dans l'onglet Cartes → Échanges.`;
    case 'counter':
      return `🃏 <@${trade.fromUserId}> te fait une contre-offre : **${offered}** contre **${requested}**. Réponds dans l'onglet Cartes → Échanges.`;
    case 'accepted':
      return `🤝 <@${trade.toUserId}> a accepté ton échange : tu reçois **${requested}** contre **${offered}**.`;
    case 'refused':
      return `🃏 <@${trade.toUserId}> a refusé ton échange (**${offered}** contre **${requested}**).`;
    case 'failed':
      return `⚠️ L'échange entre <@${trade.fromUserId}> et <@${trade.toUserId}> n'a pas pu se faire : une des cartes n'est plus disponible. Personne n'a rien perdu.`;
  }
}

export const tcgTradeButtons = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(activityLaunchButtonId(TCG_VIEW_ID, { section: 'trades' }))
      .setLabel('Voir mes échanges')
      .setEmoji('🃏')
      .setStyle(ButtonStyle.Primary),
  );
