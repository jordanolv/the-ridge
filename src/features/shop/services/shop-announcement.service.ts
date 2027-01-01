import { createHash } from 'node:crypto';
import { Guild, RESTJSONErrorCodes, Routes } from 'discord.js';
import { SHOP_ITEMS, ShopItem } from '../catalog';
import { shopAnnouncements } from '../repositories/shop-announcement.repository';
import { announcementView } from './shop-announcement.view';

const DAY_MS = 24 * 60 * 60_000;

export function announcementKey(item: ShopItem): string {
  return item.ascensionSkin ? `ascension-skin:${item.ascensionSkin}` : item.id;
}

export class ShopAnnouncementService {
  constructor(
    private readonly store = shopAnnouncements,
    private readonly warn = (message: string) => console.warn('[Boutique]', message),
  ) {}

  async publish(guild: Guild, channelId: string | null, items = SHOP_ITEMS, now = new Date()) {
    const known = await this.store.claim(guild.id, now);
    if (!known) return;
    try {
      const fresh = items.filter(item => !item.soon && !known.includes(announcementKey(item)));
      if (!fresh.length) return;
      if (!channelId) return this.warn(`Serveur ${guild.id} : annonce reportée, panelChannelId absent.`);
      const channel = await guild.channels.fetch(channelId);
      if (!channel?.isSendable() || channel.guildId !== guild.id) throw new Error('Salon introuvable ou incompatible');
      const itemKeys = fresh.map(announcementKey);
      const expiresAt = new Date(now.getTime() + DAY_MS);
      const nonce = createHash('sha256').update(JSON.stringify([guild.id, ...itemKeys])).digest('hex').slice(0, 24);
      const message = await channel.send({ ...announcementView(fresh, expiresAt), nonce, enforceNonce: true });
      await this.store.record({ guildId: guild.id, channelId, messageId: message.id, itemKeys, postedAt: now, expiresAt });
      known.push(...itemKeys);
    } catch (error) {
      this.warn(`Serveur ${guild.id}, salon ${channelId} : annonce boutique échouée, ${error}`);
    } finally {
      await this.store.finish(guild.id, now, known);
    }
  }

  async expire(guild: Guild, now = new Date()) {
    for (const { messageId, channelId } of await this.store.due(guild.id, now)) {
      if (!await this.store.claimDeletion(messageId, now)) continue;
      let done = true;
      try {
        await guild.client.rest.delete(Routes.channelMessage(channelId, messageId));
      } catch (error) {
        const code = (error as { code?: number }).code;
        if (code === RESTJSONErrorCodes.MissingPermissions || code === RESTJSONErrorCodes.MissingAccess) {
          this.warn(`Accès refusé dans ${channelId} : supprimer manuellement l’annonce boutique ${messageId}.`);
        } else if (code !== RESTJSONErrorCodes.UnknownMessage && code !== RESTJSONErrorCodes.UnknownChannel) {
          done = false;
          this.warn(`Suppression de l’annonce boutique ${messageId} reportée : ${error}`);
        }
      }
      await this.store.finishDeletion(messageId, now, done);
    }
  }
}

export const shopAnnouncementService = new ShopAnnouncementService();
