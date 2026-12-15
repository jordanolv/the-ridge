import { ButtonInteraction, Events, Interaction, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { CHALLENGE_PROOF_PREFIX } from '../challenge.constants';
import { challengeServices } from '../services/challenge.runtime';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';

function memberRoleIds(interaction: ButtonInteraction<'cached' | 'raw'>): string[] {
  const roles = interaction.member.roles;
  return Array.isArray(roles) ? roles : [...roles.cache.keys()];
}

async function handleProofButton(interaction: ButtonInteraction): Promise<void> {
  const [action, proofId] = interaction.customId.slice(CHALLENGE_PROOF_PREFIX.length + 1).split(':');
  if ((action !== 'validate' && action !== 'refuse') || !proofId) return;

  if (!interaction.inGuild()) return;
  const actor = {
    id: interaction.user.id,
    isAdmin: interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild),
    roleIds: memberRoleIds(interaction),
  };

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const result = await challengeServices().review.review({ proofId, action, actor });
    await interaction.editReply(result.message);
  } catch (error) {
    console.error('[Challenges] Revue de preuve échouée :', error);
    await interaction.editReply('Une erreur est survenue, la preuve reste en attente : réessaie dans un instant.');
  }
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton() || !interaction.customId.startsWith(CHALLENGE_PROOF_PREFIX + ':')) return;
    try {
      await handleProofButton(interaction);
    } catch (error) {
      if (!isSilentDiscordError(error)) console.error('[Challenges] Interaction échouée :', error);
    }
  },
};
