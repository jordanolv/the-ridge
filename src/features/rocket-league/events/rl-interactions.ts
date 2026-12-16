import { ButtonInteraction, Events, Interaction, MessageFlags } from 'discord.js';
import { RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';
import { rlServices } from '../services/rl.runtime';
import { tournamentComponents } from '../services/rl-views';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';

const CLOSED_REASONS = {
  unknown: 'Ce tournoi n\'est plus suivi.',
  closed: 'Ce tournoi a déjà commencé.',
} as const;

async function handleTournamentButton(interaction: ButtonInteraction): Promise<void> {
  const [action, tournamentId] = interaction.customId.slice(RL_TOURNAMENT_BUTTON_PREFIX.length + 1).split(':');
  if ((action !== 'join' && action !== 'leave') || !tournamentId) return;

  const result = await rlServices().reminders.register(tournamentId, interaction.user.id, action === 'join');
  if ('reason' in result) {
    await interaction.reply({ content: CLOSED_REASONS[result.reason], flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.update({
    components: tournamentComponents(result.tournament),
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton() || !interaction.customId.startsWith(RL_TOURNAMENT_BUTTON_PREFIX + ':')) return;
    try {
      await handleTournamentButton(interaction);
    } catch (error) {
      if (isSilentDiscordError(error)) return;
      console.error('[Rocket League] Inscription au tournoi échouée :', error);
      const reply = { content: 'Une erreur est survenue, réessaie dans un instant.', flags: MessageFlags.Ephemeral } as const;
      await (interaction.replied || interaction.deferred ? interaction.followUp(reply) : interaction.reply(reply)).catch(() => {});
    }
  },
};
