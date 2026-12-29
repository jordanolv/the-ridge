import { MessageFlags, type Guild, type InteractionEditReplyOptions, type User } from 'discord.js';
import type { RefugeConfig, RefugeSettings, RefugeTargetChannel } from '../refuge.types';
import type { RefugeActionContext, RefugeActionHandler, RefugeActionInteraction } from '../services/refuge-action.registry';
import { privateReply, withShareNote, type RefugeCard } from '../services/refuge-card';
import type { EchoOutcome, RefugeEchoService } from '../services/refuge-echo.service';
import type { RefugeRequester, SharedCards } from './refuge-action.sources';

export interface RefugeButtonInteraction extends RefugeActionInteraction {
  user: User;
  guild: Guild | null;
  channelId: string | null;
  channel: { isThread(): boolean } | null;
  deferReply(options: { flags: number }): Promise<unknown>;
  editReply(options: InteractionEditReplyOptions): Promise<unknown>;
  deleteReply(): Promise<unknown>;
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
  /** La réponse privée s'efface après ce délai. */
  expiresAfterMs?: number;
}

export type RefugeAction = (request: RefugeActionRequest) => Promise<RefugeActionResult>;

export interface RefugeActionRunnerDeps {
  config: (guildId: string) => Promise<RefugeConfig>;
  echo: Pick<RefugeEchoService, 'publish' | 'isEchoChannel'>;
  schedule?: (task: () => void, ms: number) => void;
}

function scheduleLater(task: () => void, ms: number): void {
  setTimeout(task, ms).unref?.();
}

export const PUBLISHED_HERE = '-# 📣 Publié dans ce salon.';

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
    const echo = result.echo && { config, key: context.key, userId: context.userId, ...result.echo };
    if (echo && (await deps.echo.isEchoChannel(config.settings, echo.target, interaction.channelId))) {
      await answerInEchoChannel(interaction, result.reply, await deps.echo.publish(echo));
      return;
    }

    await interaction.editReply(privateReply(result.reply));
    if (result.expiresAfterMs !== undefined) (deps.schedule ?? scheduleLater)(() => void interaction.deleteReply().catch(() => undefined), result.expiresAfterMs);
    if (!echo) return;

    const outcome = await deps.echo.publish(echo);
    if (outcome.status === 'posted') await interaction.editReply(withShareNote(result.reply, outcome.channelId)).catch(() => undefined);
  };
}

/** Dans le salon de l'écho, la publication publique suffit : la carte privée ne sert que si rien n'a été publié (cooldown, écho coupé). */
async function answerInEchoChannel(interaction: RefugeButtonInteraction, reply: RefugeCard, outcome: EchoOutcome): Promise<void> {
  if (outcome.status !== 'posted') {
    await interaction.editReply(privateReply(reply));
    return;
  }
  await interaction.deleteReply().catch(() => interaction.editReply({ content: PUBLISHED_HERE, allowedMentions: { parse: [] } }));
}
