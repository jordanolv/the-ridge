import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { DISABLED, PRIME_DOWN, RlRankCards, type RlCardResult } from './rl-rank.replies';
import { RlRankServices } from './rl-ranks.services';
import { withRefugeContextualButtons, type ContextualPublication } from '../../../shared/refuge/refuge-contextual-buttons';

export class RlRankCommands {
  private readonly cards: RlRankCards;

  constructor(private readonly services: RlRankServices) {
    this.cards = new RlRankCards(services);
  }

  async rank(interaction: ChatInputCommandInteraction): Promise<void> {
    const target = interaction.options.getUser('membre') ?? interaction.user;
    const self = target.id === interaction.user.id;
    if (!this.services.enabled) {
      await interaction.reply({ content: DISABLED, flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply();
    const result = await this.cards.rank(interaction, target.id, interaction.user.id);
    if (result.status === 'not-linked') {
      await interaction.editReply(self
        ? 'Tu n\'as pas encore lié ton compte Epic : `/rl lier pseudo:<ton pseudo Epic>`.'
        : `${target.displayName} n'a pas lié de compte Epic.`);
      return;
    }
    await this.answer(interaction, result, 'rl-rank');
  }

  async leaderboard(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!this.services.enabled) {
      await interaction.reply({ content: DISABLED, flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply();
    await this.answer(interaction, await this.cards.leaderboard(interaction.user.id), 'rl-leaderboard');
  }

  private async answer(interaction: ChatInputCommandInteraction, result: RlCardResult, publication: ContextualPublication): Promise<void> {
    if (result.status !== 'ok') {
      await interaction.editReply(result.status === 'unavailable' ? result.message : PRIME_DOWN);
      return;
    }
    const inThread = interaction.channel?.isThread() ?? false;
    const message = result.render(!inThread);
    const components = await withRefugeContextualButtons(message.components, publication, { guildId: interaction.guildId, inThread });
    await interaction.editReply({ ...message, components, allowedMentions: { parse: [] } });
  }

  async link(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await this.services.ranks.link(interaction.user.id, interaction.options.getString('pseudo', true));
    const messages: Record<Exclude<typeof result.outcome, 'linked'>, string> = {
      disabled: DISABLED,
      invalid: '❌ Ce pseudo n\'est pas valide.',
      'not-found': '❌ Aucun compte Epic ne porte ce pseudo. Vérifie l\'orthographe exacte (pseudo Epic, pas celui de la console).',
      taken: '❌ Ce compte Epic est déjà lié à un autre membre du serveur.',
      failed: PRIME_DOWN,
    };
    await interaction.editReply(result.outcome === 'linked'
      ? `✅ Compte Epic **${result.epicName}** lié. Tes ranks : \`/rl rank\`. Tu comptes désormais pour le podium du lundi.`
      : messages[result.outcome]);
  }

  async unlink(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const removed = await this.services.ranks.unlink(interaction.user.id);
    await interaction.editReply(removed ? '✅ Ton compte Epic n\'est plus lié, et ton rôle de rank éventuel est retiré.' : 'Aucun compte Epic n\'était lié.');
  }
}
