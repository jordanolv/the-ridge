import { ActionRowBuilder, ButtonBuilder, ButtonStyle, TextDisplayBuilder } from 'discord.js';
import { StoredTournament } from '../rocket-league.types';
import { RL_TOURNAMENT_BUTTON_PREFIX, TEST_TOURNAMENT_ID_PREFIX } from '../rocket-league.constants';

export const joinButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:join:${id}`;
export const secondChanceButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:second:${id}`;
export const leaveButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:leave:${id}`;

const registered = (count: number) => `${count} inscrit${count > 1 ? 's' : ''}`;
const localTime = (epochS: number) => `<t:${epochS}:t>`;

export function announcementText(tournament: StoredTournament): string {
  const headline = [
    tournament.announcementRoleId ? `<@&${tournament.announcementRoleId}> · ${tournament.title}` : `🏆 ${tournament.title}`,
    localTime(tournament.startTime),
    tournament.estimated ? '⚠️ horaire estimé' : null,
  ];
  const counters = [
    registered(tournament.participants.length),
    tournament.secondChanceTime !== null
      ? `Seconde chance${tournament.fictiveSecondChance ? ' fictive' : ''} ${localTime(tournament.secondChanceTime)} (${registered(tournament.secondChanceParticipants.length)})`
      : null,
    tournament.test ? `🧪 test${tournament.announcementRoleId ? ', rôle non notifié' : ''}` : null,
  ];
  return [headline, counters].map((parts) => parts.filter(Boolean).join(' · ')).join('\n');
}

export function tournamentComponents(tournament: StoredTournament): [TextDisplayBuilder, ActionRowBuilder<ButtonBuilder>] {
  return [
    new TextDisplayBuilder().setContent(announcementText(tournament)),
    new ActionRowBuilder<ButtonBuilder>().addComponents(tournamentButtons(tournament)),
  ];
}

const buttonTarget = (tournament: StoredTournament) => (tournament.test ? TEST_TOURNAMENT_ID_PREFIX : '') + tournament.id;

function tournamentButtons(tournament: StoredTournament): ButtonBuilder[] {
  const target = buttonTarget(tournament);
  return [
    new ButtonBuilder().setCustomId(joinButtonId(target)).setLabel('Je participe').setEmoji('✅').setStyle(ButtonStyle.Success),
    tournament.secondChanceTime !== null
      ? new ButtonBuilder().setCustomId(secondChanceButtonId(target)).setLabel('Seconde chance').setEmoji('🔁').setStyle(ButtonStyle.Primary)
      : null,
    new ButtonBuilder().setCustomId(leaveButtonId(target)).setLabel('Me désinscrire').setStyle(ButtonStyle.Secondary),
  ].filter((button): button is ButtonBuilder => button !== null);
}
