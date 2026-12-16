import { ButtonInteraction, Events, Interaction, MessageFlags } from 'discord.js';
import { RL_SHOP_BUTTON_PREFIX, RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';
import { rlServices } from '../services/rl.runtime';
import { RegistrationAction } from '../services/rl-reminder.service';
import { tournamentComponents } from '../services/rl-views';
import { parseShopButtonId, shopMessage } from '../services/rl-shop.views';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';

const CLOSED_REASONS = {
  unknown: 'Ce tournoi n\'est plus suivi.',
  closed: 'Ce tournoi a déjà commencé.',
  'second-chance-closed': 'La seconde chance a déjà commencé.',
  'no-second-chance': 'Ce tournoi n\'a pas de seconde chance.',
} as const;

const ACTIONS: RegistrationAction[] = ['join', 'second', 'leave'];

async function handleTournamentButton(interaction: ButtonInteraction): Promise<void> {
  const [action, tournamentId] = interaction.customId.slice(RL_TOURNAMENT_BUTTON_PREFIX.length + 1).split(':');
  if (!ACTIONS.includes(action as RegistrationAction) || !tournamentId) return;

  const result = await rlServices().reminders.register(tournamentId, interaction.user.id, action as RegistrationAction);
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

async function handleShopButton(interaction: ButtonInteraction): Promise<void> {
  const target = parseShopButtonId(interaction.customId);
  if (!target) return;
  await interaction.deferUpdate();
  const view = await rlServices().shop.view(target.snapshotId, target.sectionIndex);
  if (!view) {
    await interaction.followUp({ content: 'Cette boutique n\'est plus disponible.', flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.editReply({ ...shopMessage(view), attachments: [], allowedMentions: { parse: [] } });
}

const isButtonOf = (customId: string, prefix: string) => customId.startsWith(prefix + ':');

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton()) return;
    const handler = isButtonOf(interaction.customId, RL_TOURNAMENT_BUTTON_PREFIX) ? handleTournamentButton
      : isButtonOf(interaction.customId, RL_SHOP_BUTTON_PREFIX) ? handleShopButton
        : null;
    if (!handler) return;
    try {
      await handler(interaction);
    } catch (error) {
      if (isSilentDiscordError(error)) return;
      console.error('[Rocket League] Bouton en échec :', error);
      const reply = { content: 'Une erreur est survenue, réessaie dans un instant.', flags: MessageFlags.Ephemeral } as const;
      await (interaction.replied || interaction.deferred ? interaction.followUp(reply) : interaction.reply(reply)).catch(() => {});
    }
  },
};
