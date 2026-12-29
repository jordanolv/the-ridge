import { MessageFlags, type RepliableInteraction } from 'discord.js';

/** Boutons des anciens messages (accueil, packs, inventaire, spawns, vocal, dons d'expéditions) : `mountain:` est le préfixe historique. */
export const RETIRED_PEAK_HUNTERS_PREFIXES = ['mountain:', 'give_expe:', 'give_expe_modal:'] as const;

export const isRetiredPeakHuntersId = (customId: string) => RETIRED_PEAK_HUNTERS_PREFIXES.some(prefix => customId.startsWith(prefix));

export const PEAK_HUNTERS_RETIRED_MESSAGE =
  '🏔️ Cette ancienne fonctionnalité est retirée : les montagnes se découvrent maintenant en **Expédition**, depuis le bouton 🏔️ Expédition du Refuge. Ta collection est intacte, tes anciens packs et tickets sont conservés.';

export async function replyPeakHuntersRetired(interaction: RepliableInteraction): Promise<void> {
  const reply = { content: PEAK_HUNTERS_RETIRED_MESSAGE, flags: MessageFlags.Ephemeral as const };
  await (interaction.deferred || interaction.replied ? interaction.followUp(reply) : interaction.reply(reply)).catch(() => undefined);
}
