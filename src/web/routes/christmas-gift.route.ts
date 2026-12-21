import type { Request, Response, Router } from 'express';
import type { BotClient } from '../../bot/client';
import { ChristmasGiftRefugeMissingError, type ChristmasGiftMessageService } from '../../features/christmas-gift/services/christmas-gift-message.service';
import type { ChristmasGiftClaimService } from '../../features/christmas-gift/services/christmas-gift-claim.service';
import { christmasGiftClaims, christmasGiftMessages } from '../../features/christmas-gift/services/christmas-gift.runtime';
import { isMissingPermission, UnsupportedPanelChannelError } from '../../shared/discord/panel-messages';
import type { ChristmasGiftAdminView, NamedOption } from '../admin/admin-sections.types';

export interface ChristmasGiftRouteDeps {
  guildId: () => string | null;
  claims: Pick<ChristmasGiftClaimService, 'window' | 'openings'>;
  messages: Pick<ChristmasGiftMessageService, 'publishOrUpdate' | 'remove' | 'status'>;
  channelName: (channelId: string) => string | null;
}

export function christmasGiftRouteDeps(client: BotClient): ChristmasGiftRouteDeps {
  return {
    guildId: () => process.env.GUILD_ID ?? null,
    claims: christmasGiftClaims(client),
    messages: christmasGiftMessages(client),
    channelName: channelId => {
      const channel = client.channels.cache.get(channelId);
      return channel && 'name' in channel && channel.name ? channel.name : null;
    },
  };
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function describeError(error: unknown, channelId: string | null): string | null {
  const channel = channelId ? `<#${channelId}>` : 'le salon du Refuge';
  if (error instanceof ChristmasGiftRefugeMissingError) return error.message;
  if (error instanceof UnsupportedPanelChannelError) return `Je ne peux pas publier dans ${channel} : choisis un salon textuel ou un fil pour Le Refuge.`;
  if (isMissingPermission(error)) return `Il me manque les permissions *Voir le salon* et *Envoyer des messages* dans ${channel}.`;
  return null;
}

export function registerChristmasGiftRoutes(router: Router, base: string, deps: ChristmasGiftRouteDeps): void {
  function guildOf(res: Response): string | null {
    const guildId = deps.guildId();
    if (!guildId) res.status(503).json({ error: 'GUILD_ID absent : serveur Discord inconnu' });
    return guildId;
  }

  const named = (id: string | null): NamedOption | null => (id ? { id, name: deps.channelName(id) ?? id } : null);

  async function view(guildId: string): Promise<ChristmasGiftAdminView> {
    const window = deps.claims.window();
    const [status, openings] = await Promise.all([deps.messages.status(guildId), deps.claims.openings(guildId, window.year)]);
    return {
      year: window.year,
      phase: window.phase,
      opensAt: window.opensAt.toISOString(),
      closesAt: window.closesAt.toISOString(),
      openings,
      refugeChannel: named(status.refugeChannelId),
      message: { published: status.published, upToDate: status.upToDate, channel: named(status.channelId), messageId: status.messageId },
    };
  }

  router.get(base, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    res.json(await view(guildId));
  });

  router.post(`${base}/publish`, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    try {
      const outcome = await deps.messages.publishOrUpdate(guildId);
      res.json({ outcome, ...(await view(guildId)) });
    } catch (error) {
      const message = describeError(error, (await deps.messages.status(guildId)).refugeChannelId);
      res.status(message ? 400 : 502).json({ error: message ?? `Publication impossible : ${errorMessage(error)}` });
    }
  });

  router.delete(base, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    try {
      const removed = await deps.messages.remove(guildId);
      res.json({ removed, ...(await view(guildId)) });
    } catch (error) {
      const message = describeError(error, (await deps.messages.status(guildId)).channelId);
      res.status(message ? 400 : 502).json({ error: message ?? `Retrait impossible : ${errorMessage(error)}` });
    }
  });
}
