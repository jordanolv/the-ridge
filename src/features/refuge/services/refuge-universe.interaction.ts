import { MessageFlags, type ContainerBuilder } from 'discord.js';
import type { RefugeSettings } from '../refuge.types';
import { DISABLED_MESSAGE, FAILED_MESSAGE, UNKNOWN_MESSAGE } from './refuge-action.registry';
import { universeCard } from './refuge-universe.view';

export interface UniverseInteraction {
  guildId: string | null;
  user: { id: string };
  values: readonly string[];
  replied: boolean;
  reply(options: { content: string; flags: number } | { components: ContainerBuilder[]; flags: number; allowedMentions: { parse: [] } }): Promise<unknown>;
  followUp(options: { content: string; flags: number }): Promise<unknown>;
}

export interface UniverseInteractionDeps {
  settings(guildId: string): Promise<RefugeSettings>;
  error(message: string): Promise<void>;
}

const ephemeral = (content: string) => ({ content, flags: MessageFlags.Ephemeral });

export function refugeUniverseHandler(deps: UniverseInteractionDeps) {
  return async (interaction: UniverseInteraction): Promise<void> => {
    const [choice] = interaction.values;
    const guildId = interaction.guildId;
    if (!guildId || !choice) {
      await interaction.reply(ephemeral(UNKNOWN_MESSAGE));
      return;
    }

    try {
      const card = universeCard(await deps.settings(guildId), choice);
      if (!card) {
        await interaction.reply(ephemeral(DISABLED_MESSAGE));
        return;
      }
      await interaction.reply({ components: [card], flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    } catch (error) {
      await deps.error(`Univers \`${choice}\` du Refuge en échec pour <@${interaction.user.id}> : ${(error as Error).message}`).catch(() => undefined);
      const failure = ephemeral(FAILED_MESSAGE);
      await (interaction.replied ? interaction.followUp(failure) : interaction.reply(failure)).catch(() => undefined);
    }
  };
}
