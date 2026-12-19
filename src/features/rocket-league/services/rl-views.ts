import { ActionRowBuilder, ButtonBuilder, ButtonStyle, TextDisplayBuilder } from 'discord.js';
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
