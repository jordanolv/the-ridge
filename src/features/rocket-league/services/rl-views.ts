import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { StoredTournament } from '../rocket-league.types';
import { RL_TOURNAMENT_BUTTON_PREFIX, TEST_TOURNAMENT_ID_PREFIX } from '../rocket-league.constants';

const ACCENT = 0x1f8bff;
const ACCENT_ESTIMATED = 0xf5a623;
const ACCENT_TEST = 0x8b93b8;

export const joinButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:join:${id}`;
export const secondChanceButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:second:${id}`;
export const leaveButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:leave:${id}`;

/** Deux listes de cette taille tiennent sous les 4 000 caractères de texte d'un message Components V2. */
const ANNOUNCED_MENTIONS_PER_LIST = 50;

const mentions = (userIds: string[]) => userIds.map((id) => `<@${id}>`).join(' ');

function registeredLine(emoji: string, label: string, userIds: string[]): string {
  if (userIds.length === 0) return `${emoji} ${label} : personne pour l'instant.`;
  const shown = userIds.slice(0, ANNOUNCED_MENTIONS_PER_LIST);
  const hidden = userIds.length - shown.length;
  const rest = hidden > 0 ? ` et ${hidden} autre${hidden > 1 ? 's' : ''}` : '';
  return `${emoji} ${label} (${userIds.length}) : ${mentions(shown)}${rest}`;
}

export function participantsLines(tournament: Pick<StoredTournament, 'participants' | 'secondChanceParticipants' | 'secondChanceTime'>): string {
  if (tournament.secondChanceTime === null) return registeredLine('✋', 'Inscrits', tournament.participants);
  return [
    registeredLine('✋', 'Tournoi principal', tournament.participants),
    registeredLine('🔁', 'Seconde chance', tournament.secondChanceParticipants),
  ].join('\n');
}

export function scheduleLines(tournament: StoredTournament): string[] {
  const lines = [
    `🎮 Mode : **${tournament.mode}** · 👥 Équipes de **${tournament.teamSize}** (${tournament.teamSize}v${tournament.teamSize})`,
    `🕒 Début : <t:${tournament.startTime}:t> (<t:${tournament.startTime}:R>)`,
  ];
  if (tournament.secondChanceTime) lines.push(`🔁 Seconde chance : <t:${tournament.secondChanceTime}:t> (<t:${tournament.secondChanceTime}:R>)`);
  lines.push('🌍 Europe · PC');
  if (tournament.announcementRoleId) lines.push(`📣 <@&${tournament.announcementRoleId}>`);
  if (tournament.test) {
    lines.push('🧪 **Message de test** envoyé depuis le dashboard : sans effet sur le vrai tournoi ni sur ses inscrits.');
    if (tournament.announcementRoleId) lines.push('🧪 Le rôle est affiché mais pas notifié.');
    if (tournament.fictiveSecondChance) lines.push('🧪 Seconde chance **fictive**, ajoutée pour tester son bouton.');
  }
  if (tournament.estimated) lines.push('⚠️ Horaire **estimé** d\'après la grille de la semaine dernière : le planning officiel était indisponible.');
  return lines;
}

export function tournamentComponents(tournament: StoredTournament): ContainerBuilder[] {
  const container = new ContainerBuilder()
    .setAccentColor(tournament.test ? ACCENT_TEST : tournament.estimated ? ACCENT_ESTIMATED : ACCENT)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      [`### 🏆 Tournoi Rocket League : ${tournament.title}`, ...scheduleLines(tournament)].join('\n'),
    ))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(participantsLines(tournament)))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(tournamentButtons(tournament)));
  return [container];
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
