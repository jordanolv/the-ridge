import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { DEFAULT_COLOR } from '../../../shared/constants';
import { getBranding } from '../../../shared/config/branding';
import { PlaylistRank, PodiumView, RankCardView } from '../rl-ranks.types';
import { PlaylistStanding } from './ranking.rules';
import { PODIUM_CATEGORIES } from './podium.rules';
import { RANKED_PLAYLISTS, bestRank, divisionLabel, tierInfo } from './rank.rules';
import { formatNumber } from './rl-rank.cards';

const COLOR = Number.parseInt(DEFAULT_COLOR.slice(1), 16);
const MEDALS = ['🥇', '🥈', '🥉'];

export interface ImageMessage {
  embeds: EmbedBuilder[];
  files: AttachmentBuilder[];
  components?: ActionRowBuilder<ButtonBuilder>[];
}

function activityRow(section: 'ranks'): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(activityLaunchButtonId('rocket-league', { section }))
        .setLabel("Ouvrir dans l'Activity")
        .setEmoji('🚀')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function withImage(embed: EmbedBuilder, image: Buffer | null, name: string, includeActivityButton = false): ImageMessage {
  const components = includeActivityButton ? activityRow('ranks') : undefined;
  if (!image) return { embeds: [embed], files: [], ...(components ? { components } : {}) };
  embed.setImage(`attachment://${name}`);
  return { embeds: [embed], files: [new AttachmentBuilder(image, { name })], ...(components ? { components } : {}) };
}

function rankField(rank: PlaylistRank | undefined): string {
  if (!rank) return 'Aucune donnée';
  const division = divisionLabel(rank);
  return `**${tierInfo(rank.tier).label}**${division ? `\n${division}` : ''}\n${formatNumber(rank.mmr)} MMR`;
}

export function rankMessage(view: RankCardView, image: Buffer | null, includeActivityButton = false): ImageMessage {
  const best = bestRank(view.ranks);
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`Ranks Rocket League de ${view.member.name}`)
    .setDescription(`Compte Epic : **${view.epicName}**\n${best ? `Meilleur rank : **${tierInfo(best.tier).label}**` : 'Pas encore classé dans les modes compétitifs.'}`)
    .addFields(RANKED_PLAYLISTS.map((p) => ({ name: `${p.label} (${p.format})`, value: rankField(view.ranks.find((r) => r.playlist === p.id)), inline: true })))
    .setFooter({ text: `${getBranding().brandName} · Ranks Rocket League` });
  return withImage(embed, image, 'rank-rl.png', includeActivityButton);
}

export function leaderboardMessage(
  linkedCount: number,
  standings: PlaylistStanding[],
  image: Buffer | null,
  includeActivityButton = false,
): ImageMessage {
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('Classement Rocket League du serveur')
    .setDescription(linkedCount === 0
      ? 'Aucun membre n\'a lié son compte Epic. Lance `/rl lier` pour apparaître ici.'
      : `Meilleur rank par mode parmi les ${linkedCount} membre${linkedCount > 1 ? 's' : ''} lié${linkedCount > 1 ? 's' : ''}.`)
    .addFields(standings.map(({ playlist, rows }) => {
      const meta = RANKED_PLAYLISTS.find((p) => p.id === playlist);
      const top = rows[0];
      return {
        name: meta ? `${meta.label} (${meta.format})` : playlist,
        value: top ? `<@${top.discordId}>\n${tierInfo(top.rank.tier).label} · ${formatNumber(top.rank.mmr)} MMR` : 'Personne',
        inline: true,
      };
    }))
    .setFooter({ text: `${getBranding().brandName} · Ranks Rocket League` });
  return withImage(embed, image, 'classement-rl.png', includeActivityButton);
}

function podiumLine(category: typeof PODIUM_CATEGORIES[number], view: PodiumView): string {
  const result = view.podium.categories.find((c) => c.category === category.id);
  if (!result || result.entries.length === 0) return 'Personne cette semaine.';
  return result.entries.map((entry, place) => {
    const value = category.id === 'wins' ? `${entry.value} victoire${entry.value > 1 ? 's' : ''}`
      : category.id === 'mmr' ? `+${entry.value} MMR${entry.detail ? ` (${entry.detail})` : ''}`
        : `${entry.value} % de MVP`;
    const reward = entry.reward > 0 ? ` · **+${entry.reward} ${getBranding().currencySymbol}**${view.test ? ' (test, non versé)' : ''}` : entry.alreadyRewarded ? ' · déjà récompensé' : '';
    return `${MEDALS[place]} <@${entry.discordId}> — ${value}${reward}`;
  }).join('\n');
}

export function podiumMessage(view: PodiumView, image: Buffer | null, includeActivityButton = false): ImageMessage {
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`${view.test ? '[TEST] ' : ''}🏆 Podium Rocket League de la semaine`)
    .setDescription(view.test
      ? 'Aperçu calculé sur les données actuelles : aucune récompense versée, aucun relevé enregistré.'
      : `${view.podium.participants} joueur${view.podium.participants > 1 ? 's' : ''} suivi${view.podium.participants > 1 ? 's' : ''} cette semaine. Une seule récompense par membre.`)
    .addFields(PODIUM_CATEGORIES.map((c) => ({ name: c.title, value: podiumLine(c, view) })))
    .setFooter({ text: `${getBranding().brandName} · Podium Rocket League · lie ton compte avec /rl lier` });
  return withImage(embed, image, `podium-rl-${view.podium.week}.png`, includeActivityButton && !view.test);
}
