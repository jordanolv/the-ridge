import { createHash } from 'node:crypto';
import { Guild, RESTJSONErrorCodes, Routes } from 'discord.js';
import { SHOP_ITEMS, ShopItem } from '../catalog';
import { shopAnnouncements } from '../repositories/shop-announcement.repository';
import { announcementView } from './shop-announcement.view';

const DAY_MS = 24 * 60 * 60_000;
const RECORD_MAX_ATTEMPTS = 3;

export function announcementKey(item: ShopItem): string {
  return item.ascensionSkin ? `ascension-skin:${item.ascensionSkin}` : item.id;
}

export class ShopAnnouncementService {
  constructor(
    private readonly store = shopAnnouncements,
    private readonly warn = (message: string) => console.warn('[Boutique]', message),
    private readonly recordRetryDelayMs = 250,
  ) {}

  private async recordWithRetry(entry: Parameters<typeof shopAnnouncements.record>[0]): Promise<{ ok: true } | { ok: false; error: unknown }> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= RECORD_MAX_ATTEMPTS; attempt++) {
      try {
        await this.store.record(entry);
        return { ok: true };
      } catch (error) {
        lastError = error;
        if (attempt < RECORD_MAX_ATTEMPTS && this.recordRetryDelayMs > 0) {
          await new Promise(resolve => setTimeout(resolve, this.recordRetryDelayMs * attempt));
        }
      }
    }
    return { ok: false, error: lastError };
  }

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
      const recorded = await this.recordWithRetry({ guildId: guild.id, channelId, messageId: message.id, itemKeys, postedAt: now, expiresAt });
      if (recorded.ok === false) {
        this.warn(`Serveur ${guild.id}, salon ${channelId} : annonce boutique ${message.id} envoyée mais non enregistrée (${recorded.error}) — suppression manuelle à prévoir.`);
        return;
      }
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
