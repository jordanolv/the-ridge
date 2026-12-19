import { MessageFlags, type Guild, type InteractionEditReplyOptions, type User } from 'discord.js';
import type { RefugeConfig, RefugeSettings, RefugeTargetChannel } from '../refuge.types';
import type { RefugeActionContext, RefugeActionHandler, RefugeActionInteraction } from '../services/refuge-action.registry';
import { privateReply, withShareNote, type RefugeCard } from '../services/refuge-card';
import type { RefugeEchoService } from '../services/refuge-echo.service';
import type { RefugeRequester, SharedCards } from './refuge-action.sources';

export interface RefugeButtonInteraction extends RefugeActionInteraction {
  user: User;
  guild: Guild | null;
  channel: { isThread(): boolean } | null;
  deferReply(options: { flags: number }): Promise<unknown>;
  editReply(options: InteractionEditReplyOptions): Promise<unknown>;
}

export interface RefugeActionRequest {
  requester: RefugeRequester;
  context: RefugeActionContext;
  settings: RefugeSettings;
}

export interface RefugeEcho {
  target: RefugeTargetChannel;
  headline: string;
  card: RefugeCard;
  milestone?: boolean;
}

export interface RefugeActionResult {
  reply: RefugeCard;
  echo?: RefugeEcho;
}

export type RefugeAction = (request: RefugeActionRequest) => Promise<RefugeActionResult>;

export interface RefugeActionRunnerDeps {
  config: (guildId: string) => Promise<RefugeConfig>;
  echo: Pick<RefugeEchoService, 'publish'>;
}

export class RefugeGuildUnavailableError extends Error {
  constructor() {
    super('Serveur Discord indisponible pour cette interaction');
  }
}

export const sharedResult = (cards: SharedCards, target: RefugeTargetChannel, headline: string): RefugeActionResult => ({
  reply: cards.reply,
  echo: { target, headline, card: cards.share },
});

export function refugeActionHandler(action: RefugeAction, deps: RefugeActionRunnerDeps): RefugeActionHandler<RefugeButtonInteraction> {
  return async (interaction, context) => {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!interaction.guild) throw new RefugeGuildUnavailableError();

    const config = await deps.config(context.guildId);
    const requester: RefugeRequester = { user: interaction.user, guild: interaction.guild, inThread: interaction.channel?.isThread() ?? false };
    const result = await action({ requester, context, settings: config.settings });
    await interaction.editReply(privateReply(result.reply));
    if (!result.echo) return;

    const outcome = await deps.echo.publish({ config, key: context.key, userId: context.userId, ...result.echo });
    if (outcome.status === 'posted') await interaction.editReply(withShareNote(result.reply, outcome.channelId)).catch(() => undefined);
  };
}
