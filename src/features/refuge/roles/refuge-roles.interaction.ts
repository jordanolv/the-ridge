import { ContainerBuilder, MessageFlags, type InteractionEditReplyOptions } from 'discord.js';
import { DISABLED_MESSAGE, FAILED_MESSAGE, UNKNOWN_MESSAGE } from '../services/refuge-action.registry';
import { parseRolesPageId, parseRolesPickId } from './refuge-roles-id';
import type { RefugeRolesService, RoleFailure } from './refuge-roles.service';

export interface RolesInteraction {
  customId: string;
  guildId: string | null;
  user: { id: string };
  /** Auteur de l'interaction qui a ouvert ce menu éphémère (`message.interactionMetadata.user.id`). */
  ownerId: string | null;
  values: readonly string[] | null;
  replied: boolean;
  deferred: boolean;
  reply(options: { content: string; flags: number }): Promise<unknown>;
  followUp(options: { content: string; flags: number }): Promise<unknown>;
  deferUpdate(): Promise<unknown>;
  editReply(options: InteractionEditReplyOptions): Promise<unknown>;
}

export interface RolesInteractionDeps {
  service: Pick<RefugeRolesService, 'menu' | 'apply'>;
  enabled(guildId: string): Promise<boolean>;
  warn(message: string): Promise<void>;
  error(message: string): Promise<void>;
}

export const NOT_YOUR_MENU_MESSAGE = '🔒 Ce menu ne t’appartient pas : ouvre le tien avec le bouton 🎭 Mes rôles du Refuge.';

const NO_MENTIONS = { parse: [] };
const ephemeral = (content: string) => ({ content, flags: MessageFlags.Ephemeral });
const textContainer = (content: string) => new ContainerBuilder().addTextDisplayComponents(text => text.setContent(content));

function failureLog(userId: string, failures: readonly RoleFailure[]): string {
  const details = failures.map(({ roleId, error }) => `<@&${roleId}> (${error.message})`).join(', ');
  return `Rôles en libre-service non modifiés pour <@${userId}> : ${details}`;
}

async function answer(interaction: RolesInteraction, content: string): Promise<void> {
  if (interaction.replied || interaction.deferred) await interaction.followUp(ephemeral(content));
  else await interaction.reply(ephemeral(content));
}

export function refugeRolesInteractionHandler(deps: RolesInteractionDeps) {
  return async (interaction: RolesInteraction): Promise<void> => {
    const pick = parseRolesPickId(interaction.customId);
    const turn = pick ? null : parseRolesPageId(interaction.customId);
    const guildId = interaction.guildId;
    if ((!pick && !turn) || !guildId || (pick && !interaction.values)) return answer(interaction, UNKNOWN_MESSAGE);
    if (interaction.ownerId && interaction.ownerId !== interaction.user.id) return answer(interaction, NOT_YOUR_MENU_MESSAGE);

    try {
      if (!(await deps.enabled(guildId))) return answer(interaction, DISABLED_MESSAGE);
      await interaction.deferUpdate();
      const userId = interaction.user.id;
      const outcome = pick ? await deps.service.apply(guildId, userId, pick, interaction.values!) : await deps.service.menu(guildId, userId, turn!.pages);
      if (outcome.status === 'refused') {
        await interaction.editReply({ components: [textContainer(outcome.message)], allowedMentions: NO_MENTIONS });
        return;
      }
      await interaction.editReply({ components: [outcome.card], allowedMentions: NO_MENTIONS });
      if (outcome.failures.length) await deps.warn(failureLog(userId, outcome.failures)).catch(() => undefined);
    } catch (error) {
      await deps.error(`Menu « Mes rôles » du Refuge en échec pour <@${interaction.user.id}> : ${(error as Error).message}`).catch(() => undefined);
      await answer(interaction, FAILED_MESSAGE).catch(() => undefined);
    }
  };
}
