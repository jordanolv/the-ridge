import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { StoredTournament, TournamentReminder } from '../rocket-league.types';
import { RL_TOURNAMENT_BUTTON_PREFIX, TEST_TOURNAMENT_ID_PREFIX } from '../rocket-league.constants';

const ACCENT = 0x1f8bff;
const ACCENT_ESTIMATED = 0xf5a623;
const ACCENT_TEST = 0x8b93b8;

export const joinButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:join:${id}`;
export const secondChanceButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:second:${id}`;
export const leaveButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:leave:${id}`;

export const MESSAGE_CONTENT_LIMIT = 2000;
const ALLOWED_MENTIONS_LIMIT = 100;
/** Deux listes de cette taille tiennent sous les 4 000 caractères de texte d'un message Components V2. */
const ANNOUNCED_MENTIONS_PER_LIST = 50;

const userMention = (id: string) => `<@${id}>`;
const mentions = (userIds: string[]) => userIds.map(userMention).join(' ');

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
  if (tournament.test) {
    lines.push('🧪 **Message de test** envoyé depuis le dashboard : sans effet sur le vrai tournoi ni sur ses inscrits.');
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

export interface ReminderMessage {
  content: string;
  userIds: string[];
  roleIds: string[];
}

function reminderHeader(tournament: StoredTournament, reminder: TournamentReminder): string {
  const estimated = tournament.estimated ? ' (horaire estimé)' : '';
  const secondChance = tournament.secondChanceTime;
  const text = reminder.entry === 'secondChance' && secondChance !== null
    ? `🔁 **${tournament.title}** : la seconde chance commence <t:${secondChance}:R>, à <t:${secondChance}:t>${estimated} !`
    : `⏰ **${tournament.title}** commence <t:${tournament.startTime}:R>, à <t:${tournament.startTime}:t>${estimated} !`
      + (secondChance !== null ? `\n🔁 Seconde chance à <t:${secondChance}:t>.` : '');
  return [text, ...testNotes(tournament, reminder)].join('\n');
}

export function reminderMessages(tournament: StoredTournament, reminder: TournamentReminder): ReminderMessage[] {
  const first: ReminderMessage = { content: reminderHeader(tournament, reminder), userIds: [], roleIds: [] };
  if (reminder.roleId) {
    first.content += `\n<@&${reminder.roleId}>`;
    if (!tournament.test) first.roleIds.push(reminder.roleId);
  }
  const messages = [first];
  let pingsInCurrent = Boolean(reminder.roleId);
  for (const userId of reminder.userIds) {
    const mention = userMention(userId);
    const current = messages[messages.length - 1];
    const separator = pingsInCurrent ? ' ' : '\n';
    if (current.content.length + separator.length + mention.length <= MESSAGE_CONTENT_LIMIT && current.userIds.length < ALLOWED_MENTIONS_LIMIT) {
      current.content += separator + mention;
      current.userIds.push(userId);
    } else {
      messages.push({ content: mention, userIds: [userId], roleIds: [] });
    }
    pingsInCurrent = true;
  }
  return messages;
}

function testNotes(tournament: StoredTournament, reminder: TournamentReminder): string[] {
  if (!tournament.test) return [];
  const notes = ['🧪 Rappel de test envoyé depuis le dashboard : le rôle est affiché mais pas notifié.'];
  if (reminder.entry === 'secondChance' && reminder.userIds.length === 0) {
    notes.push('🧪 Personne d\'inscrit à la seule seconde chance : en vrai, ce rappel ne partirait pas.');
  }
  return notes;
}
