import { DiscordAPIError, MessageFlags, PermissionFlagsBits, type ButtonInteraction } from 'discord.js';
import { parseLaunchButtonId, type ActivityViewDefinition } from '../activity-views';
import type { ActivityScope, LaunchIntentStore } from './launch-intents';

export interface ActivityLaunchDeps {
  views: () => readonly ActivityViewDefinition[];
  intents: LaunchIntentStore;
  /** Prévient l'Activity déjà ouverte par ce membre dans ce salon ; vrai si elle l'a reçu. */
  notifyOpenActivity: (userId: string, scope: ActivityScope) => boolean;
  reportFailure: (error: unknown, interaction: ButtonInteraction) => void;
}

const HOW_TO_OPEN = 'Tu peux aussi l’ouvrir depuis le lanceur d’applications 🚀 d’un salon vocal : choisis « Camp de base ».';

export const LAUNCH_MESSAGES = {
  outdated: `Ce bouton n’est plus à jour. ${HOW_TO_OPEN}`,
  guildOnly: 'Le camp de base s’ouvre depuis un salon du serveur.',
  missingPermission: `Tu n’as pas la permission de lancer une activité dans ce salon. ${HOW_TO_OPEN}`,
  alreadyOpen: (label: string) => `Le camp de base est déjà ouvert dans ce salon : la page « ${label} » s’y affiche.`,
  failed: (code: string) => `Discord n’a pas pu ouvrir le camp de base ici${code}. ${HOW_TO_OPEN}`,
};

const errorCode = (error: unknown) => (error instanceof DiscordAPIError ? ` (code ${error.code})` : '');

async function replyPrivately(interaction: ButtonInteraction, content: string): Promise<void> {
  await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
}

/** Discord n'accepte `LAUNCH_ACTIVITY` qu'en toute première réponse : rien n'est différé avant. */
export async function handleActivityLaunchButton(interaction: ButtonInteraction, deps: ActivityLaunchDeps): Promise<void> {
  const views = deps.views();
  const target = parseLaunchButtonId(interaction.customId, views);
  if (!target) return replyPrivately(interaction, LAUNCH_MESSAGES.outdated);
  if (!interaction.inGuild()) return replyPrivately(interaction, LAUNCH_MESSAGES.guildOnly);
  if (!interaction.memberPermissions.has(PermissionFlagsBits.UseEmbeddedActivities)) {
    return replyPrivately(interaction, LAUNCH_MESSAGES.missingPermission);
  }

  const scope: ActivityScope = { guildId: interaction.guildId, channelId: interaction.channelId };
  const intent = deps.intents.record(interaction.user.id, scope, target);
  const alreadyOpen = deps.notifyOpenActivity(interaction.user.id, scope);

  try {
    await interaction.launchActivity();
  } catch (error) {
    if (alreadyOpen) {
      const label = views.find(view => view.id === target.view)?.label ?? target.view;
      return replyPrivately(interaction, LAUNCH_MESSAGES.alreadyOpen(label));
    }
    deps.intents.discard(intent);
    deps.reportFailure(error, interaction);
    return replyPrivately(interaction, LAUNCH_MESSAGES.failed(errorCode(error)));
  }
}
