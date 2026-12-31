import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, EmbedBuilder, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder } from 'discord.js';
import { DEFAULT_COLOR } from '../../../shared/constants';
import { getBranding } from '../../../shared/config/branding';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { StoredTournament } from '../rocket-league.types';
import { RL_TOURNAMENT_BUTTON_PREFIX, TEST_TOURNAMENT_ID_PREFIX } from '../rocket-league.constants';

export const joinButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:join:${id}`;
export const secondChanceButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:second:${id}`;
export const leaveButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:leave:${id}`;

export const SESSION_LINE_MAX = 1024;

const registered = (count: number) => `${count} inscrit${count > 1 ? 's' : ''}`;
const localTime = (epochS: number) => `<t:${epochS}:t>`;
const hiddenCount = (hidden: number) => (hidden > 0 ? ` … +${hidden}` : '');

function sessionLine(label: string, userIds: string[]): string {
  const head = `${label} · ${registered(userIds.length)} : `;
  if (userIds.length === 0) return `${head}—`;
  const mentions = userIds.map((id) => `<@${id}>`);
  const lineShowing = (count: number) => head + mentions.slice(0, count).join(', ') + hiddenCount(mentions.length - count);
  let shown = mentions.length;
  while (shown > 1 && lineShowing(shown).length > SESSION_LINE_MAX) shown--;
  return lineShowing(shown);
}

export function announcementText(tournament: StoredTournament): string {
  const headline = [
    tournament.announcementRoleId ? `<@&${tournament.announcementRoleId}> · ${tournament.title}` : `🏆 ${tournament.title}`,
    tournament.estimated ? '⚠️ horaire estimé' : null,
    tournament.test ? `🧪 test${tournament.announcementRoleId ? ', rôle non notifié' : ''}` : null,
  ].filter(Boolean).join(' · ');
  const sessions = [sessionLine(`✅ Tournoi ${localTime(tournament.startTime)}`, tournament.participants)];
  if (tournament.secondChanceTime !== null) {
    const label = `🔁 Seconde chance${tournament.fictiveSecondChance ? ' fictive' : ''} ${localTime(tournament.secondChanceTime)}`;
    sessions.push(sessionLine(label, tournament.secondChanceParticipants));
  }
  return [headline, ...sessions].join('\n');
}

export const UPCOMING_SHOWN_MAX = 5;
const UPCOMING_DESCRIPTION_MAX = 4096;
/** Plafond Discord V2 = 4000 caractères cumulés sur les TextDisplay : garde une marge pour le titre, le pied et l'en-tête d'écho. */
export const UPCOMING_V2_BODY_MAX = 3600;
export const NO_UPCOMING_TOURNAMENT = 'Aucun tournoi Rocket League à venir pour le moment : les annonces arrivent 30 minutes avant le début.';

function upcomingBlock(tournament: StoredTournament, guildId: string): string {
  const { announcementChannelId: channelId, announcementMessageId: messageId } = tournament;
  const link = channelId && messageId && !tournament.announcementDeleted
    ? `\n[→ S'inscrire sur l'annonce](https://discord.com/channels/${guildId}/${channelId}/${messageId})`
    : '';
  return announcementText(tournament) + link;
}

function upcomingBlocks(tournaments: StoredTournament[], guildId: string, maxLength: number): string[] {
  const blocks: string[] = [];
  for (const tournament of tournaments.slice(0, UPCOMING_SHOWN_MAX)) {
    const block = upcomingBlock(tournament, guildId);
    if ([...blocks, block].join('\n\n').length > maxLength) {
      if (blocks.length === 0) blocks.push(`${block.slice(0, Math.max(0, maxLength - 1))}…`);
      break;
    }
    blocks.push(block);
  }
  return blocks;
}

export function upcomingTournamentsEmbed(tournaments: StoredTournament[], guildId: string): EmbedBuilder {
  const blocks = upcomingBlocks(tournaments, guildId, UPCOMING_DESCRIPTION_MAX);
  return new EmbedBuilder()
    .setColor(Number.parseInt(DEFAULT_COLOR.slice(1), 16))
    .setTitle('🏅 Prochains tournois Rocket League')
    .setDescription(blocks.length ? blocks.join('\n\n') : NO_UPCOMING_TOURNAMENT)
    .setFooter({ text: `${getBranding().brandName} · Tournois Rocket League` });
}

export function upcomingTournamentsCard(tournaments: StoredTournament[], guildId: string): ContainerBuilder {
  const blocks = upcomingBlocks(tournaments, guildId, UPCOMING_V2_BODY_MAX);
  const body = blocks.length ? blocks.join('\n\n') : NO_UPCOMING_TOURNAMENT;
  return new ContainerBuilder()
    .setAccentColor(Number.parseInt(DEFAULT_COLOR.slice(1), 16))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('## 🏅 Prochains tournois Rocket League'))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(body))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${getBranding().brandName} · Tournois Rocket League`));
}

export function tournamentComponents(
  tournament: StoredTournament,
  options: { includeActivityButton?: boolean } = {},
): [TextDisplayBuilder, ActionRowBuilder<ButtonBuilder>] {
  return [
    new TextDisplayBuilder().setContent(announcementText(tournament)),
    new ActionRowBuilder<ButtonBuilder>().addComponents(tournamentButtons(tournament, options.includeActivityButton)),
  ];
}

const buttonTarget = (tournament: StoredTournament) => (tournament.test ? TEST_TOURNAMENT_ID_PREFIX : '') + tournament.id;

function tournamentButtons(tournament: StoredTournament, includeActivityButton = false): ButtonBuilder[] {
  const target = buttonTarget(tournament);
  return [
    new ButtonBuilder().setCustomId(joinButtonId(target)).setLabel('Je participe').setEmoji('✅').setStyle(ButtonStyle.Success),
    tournament.secondChanceTime !== null
      ? new ButtonBuilder().setCustomId(secondChanceButtonId(target)).setLabel('Seconde chance').setEmoji('🔁').setStyle(ButtonStyle.Primary)
      : null,
    new ButtonBuilder().setCustomId(leaveButtonId(target)).setLabel('Me désinscrire').setStyle(ButtonStyle.Secondary),
    includeActivityButton && !tournament.test
      ? new ButtonBuilder()
        .setCustomId(activityLaunchButtonId('rocket-league', { section: 'tournaments' }))
        .setLabel('Activity')
        .setEmoji('🚀')
        .setStyle(ButtonStyle.Secondary)
      : null,
  ].filter((button): button is ButtonBuilder => button !== null);
}
