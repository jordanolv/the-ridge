import { ChatInputCommandInteraction, GuildMember, MessageFlags } from 'discord.js';
import { MemberProfile } from '../rl-ranks.types';
import { memberProfile } from './rl-rank.discord';
import { leaderboardMessage, rankMessage } from './rl-rank.views';
import { RlRankServices } from './rl-ranks.services';

const DISABLED = '🚫 Les ranks Rocket League sont désactivés : le bot n\'a pas d\'accès Prime pour le moment.';
const PRIME_DOWN = '⚠️ Prime (le relais vers l\'API du jeu) ne répond pas. Réessaie dans quelques minutes.';

async function profileOf(interaction: ChatInputCommandInteraction, userId: string): Promise<MemberProfile> {
  const member = await interaction.guild?.members.fetch(userId).catch(() => null);
  if (member instanceof GuildMember) return memberProfile(member);
  const user = await interaction.client.users.fetch(userId);
  return { discordId: userId, name: user.displayName, avatar: null };
}

export class RlRankCommands {
  constructor(private readonly services: RlRankServices) {}

  async rank(interaction: ChatInputCommandInteraction): Promise<void> {
    const target = interaction.options.getUser('membre') ?? interaction.user;
    const self = target.id === interaction.user.id;
    if (!this.services.enabled) {
      await interaction.reply({ content: DISABLED, flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply();
    const result = await this.services.ranks.rankOf(target.id);
    if (result.outcome === 'not-linked') {
      await interaction.editReply(self
        ? 'Tu n\'as pas encore lié ton compte Epic : `/rl lier pseudo:<ton pseudo Epic>`.'
        : `${target.displayName} n'a pas lié de compte Epic.`);
      return;
    }
    if (result.outcome !== 'ok') {
      await interaction.editReply(result.outcome === 'disabled' ? DISABLED : PRIME_DOWN);
      return;
    }
    const view = { member: await profileOf(interaction, target.id), epicName: result.link.epicName, ranks: result.ranks, totals: result.totals };
    const image = await this.services.images.rankCard(view).catch((error) => {
      console.error('[Rocket League] Carte de rank non rendue :', error);
      return null;
    });
    await interaction.editReply({ ...rankMessage(view, image, !interaction.channel?.isThread()), allowedMentions: { parse: [] } });
  }

  async leaderboard(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!this.services.enabled) {
      await interaction.reply({ content: DISABLED, flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply();
    const result = await this.services.ranks.standings();
    if (result.outcome !== 'ok') {
      await interaction.editReply(result.outcome === 'disabled' ? DISABLED : PRIME_DOWN);
      return;
    }
    const ids = result.standings.flatMap((s) => s.rows.map((r) => r.discordId));
    const profiles = await this.services.discord.memberProfiles(ids).catch(() => new Map<string, MemberProfile>());
    const view = {
      linkedCount: result.linkedCount,
      playlists: result.standings.map((s) => ({
        playlist: s.playlist,
        rows: s.rows.map((r) => ({
          member: profiles.get(r.discordId) ?? { discordId: r.discordId, name: r.epicName, avatar: null },
          epicName: r.epicName,
          rank: r.rank,
        })),
      })),
    };
    const image = await this.services.images.leaderboard(view).catch((error) => {
      console.error('[Rocket League] Classement non rendu :', error);
      return null;
    });
    await interaction.editReply({ ...leaderboardMessage(result.linkedCount, result.standings, image, !interaction.channel?.isThread()), allowedMentions: { parse: [] } });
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
