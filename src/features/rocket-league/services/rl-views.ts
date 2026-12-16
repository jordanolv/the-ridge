import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { StoredTournament, TournamentReminder } from '../rocket-league.types';
import { RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';

const ACCENT = 0x1f8bff;
const ACCENT_ESTIMATED = 0xf5a623;

export const joinButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:join:${id}`;
export const secondChanceButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:second:${id}`;
export const leaveButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:leave:${id}`;

const mentions = (userIds: string[]) => userIds.map((id) => `<@${id}>`).join(' ');

function registeredLine(emoji: string, label: string, userIds: string[]): string {
  return userIds.length === 0
    ? `${emoji} ${label} : personne pour l'instant.`
    : `${emoji} ${label} (${userIds.length}) : ${mentions(userIds)}`;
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
  if (tournament.estimated) lines.push('⚠️ Horaire **estimé** d\'après la grille de la semaine dernière : le planning officiel était indisponible.');
  return lines;
}

export function tournamentComponents(tournament: StoredTournament): ContainerBuilder[] {
  const container = new ContainerBuilder()
    .setAccentColor(tournament.estimated ? ACCENT_ESTIMATED : ACCENT)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      [`### 🏆 Tournoi Rocket League : ${tournament.title}`, ...scheduleLines(tournament)].join('\n'),
    ))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(participantsLines(tournament)))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(tournamentButtons(tournament)));
  return [container];
}

function tournamentButtons(tournament: StoredTournament): ButtonBuilder[] {
  return [
    new ButtonBuilder().setCustomId(joinButtonId(tournament.id)).setLabel('Je participe').setEmoji('✅').setStyle(ButtonStyle.Success),
    tournament.secondChanceTime !== null
      ? new ButtonBuilder().setCustomId(secondChanceButtonId(tournament.id)).setLabel('Seconde chance').setEmoji('🔁').setStyle(ButtonStyle.Primary)
      : null,
    new ButtonBuilder().setCustomId(leaveButtonId(tournament.id)).setLabel('Me désinscrire').setStyle(ButtonStyle.Secondary),
  ].filter((button): button is ButtonBuilder => button !== null);
}

export function reminderContent(tournament: StoredTournament, reminder: TournamentReminder): string {
  const ping = [reminder.roleId ? `<@&${reminder.roleId}>` : '', mentions(reminder.userIds)].filter(Boolean).join(' ');
  const estimated = tournament.estimated ? ' (horaire estimé)' : '';
  const secondChance = tournament.secondChanceTime;
  const text = reminder.entry === 'secondChance' && secondChance !== null
    ? `🔁 **${tournament.title}** : la seconde chance commence <t:${secondChance}:R>, à <t:${secondChance}:t>${estimated} !`
    : `⏰ **${tournament.title}** commence <t:${tournament.startTime}:R>, à <t:${tournament.startTime}:t>${estimated} !`
      + (secondChance !== null ? `\n🔁 Seconde chance à <t:${secondChance}:t>.` : '');
  return ping ? `${text}\n${ping}` : text;
}
