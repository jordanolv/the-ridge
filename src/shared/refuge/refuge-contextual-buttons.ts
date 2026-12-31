import type { ActionRowBuilder, ButtonBuilder, SendableChannels } from 'discord.js';
import { contextualButtons, withContextualRows, type ContextualPublication } from '../../features/refuge/services/refuge-contextual-buttons';
import { refugeConfig } from '../../features/refuge/services/refuge.runtime';

export type { ContextualPublication };

export interface ContextualTarget {
  guildId: string | null;
  inThread: boolean;
}

export const contextualTargetOf = (channel: SendableChannels): ContextualTarget => ({
  guildId: channel.isDMBased() ? null : channel.guildId,
  inThread: channel.isThread(),
});

/** Config illisible : le message part avec ses seuls boutons métier plutôt que pas du tout. */
async function contextualSettings(guildId: string | null) {
  if (!guildId) return null;
  return refugeConfig.load(guildId).then(config => config.settings).catch(() => null);
}

export async function withRefugeContextualButtons<T>(
  components: readonly T[] | undefined,
  publication: ContextualPublication,
  { guildId, inThread }: ContextualTarget,
): Promise<(T | ActionRowBuilder<ButtonBuilder>)[]> {
  const settings = await contextualSettings(guildId);
  return withContextualRows(components, settings ? contextualButtons(publication, settings, { inThread }) : []);
}

export async function canShowActivityButton(
  guildId: string | null,
  inThread: boolean,
  loadSettings: (id: string | null) => Promise<{ contextualButtonsEnabled: boolean } | null> = contextualSettings,
): Promise<boolean> {
  if (inThread) return false;
  const settings = await loadSettings(guildId);
  return Boolean(settings?.contextualButtonsEnabled);
}
