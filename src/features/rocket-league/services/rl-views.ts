import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { ShopLine, ShopSection, StoredTournament } from '../rocket-league.types';
import { CREDITS_CURRENCY_ID, RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';

const ACCENT = 0x1f8bff;
const ACCENT_ESTIMATED = 0xf5a623;
const ACCENT_SHOP = 0xf2c94c;
const MAX_TEXT = 3800;

export const joinButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:join:${id}`;
export const leaveButtonId = (id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:leave:${id}`;

const mentions = (userIds: string[]) => userIds.map((id) => `<@${id}>`).join(' ');

export function participantsLine(tournament: Pick<StoredTournament, 'participants'>): string {
  const count = tournament.participants.length;
  return count === 0
    ? '✋ Personne d\'inscrit pour l\'instant.'
    : `✋ Inscrits (${count}) : ${mentions(tournament.participants)}`;
}

export function scheduleLines(tournament: StoredTournament): string[] {
  const lines = [
    `🎮 Mode : **${tournament.mode}** · 👥 Équipes de **${tournament.teamSize}** (${tournament.teamSize}v${tournament.teamSize})`,
    `🕒 Début : <t:${tournament.startTime}:t> (<t:${tournament.startTime}:R>)`,
  ];
  if (tournament.secondChanceTime) lines.push(`🔁 2nd Chance : <t:${tournament.secondChanceTime}:t>`);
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
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(participantsLine(tournament)))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(joinButtonId(tournament.id)).setLabel('Je participe').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(leaveButtonId(tournament.id)).setLabel('Me désinscrire').setStyle(ButtonStyle.Secondary),
    ));
  return [container];
}

export function reminderContent(tournament: StoredTournament, roleId: string | null): string {
  const ping = [roleId ? `<@&${roleId}>` : '', mentions(tournament.participants)].filter(Boolean).join(' ');
  const estimated = tournament.estimated ? ' (horaire estimé)' : '';
  return `⏰ **${tournament.title}** commence <t:${tournament.startTime}:R>, à <t:${tournament.startTime}:t>${estimated} !${ping ? `\n${ping}` : ''}`;
}

function priceLabel(line: ShopLine): string {
  if (line.price === null) return '';
  const currency = line.currencyId === CREDITS_CURRENCY_ID ? 'crédits' : `(devise ${line.currencyId})`;
  return ` · **${line.price.toLocaleString('fr-FR')}** ${currency}`;
}

const shopLine = (line: ShopLine) => `• **${line.name}**${line.detail ? ` — ${line.detail}` : ''}${priceLabel(line)}`;

export function shopComponents(sections: ShopSection[], endsAt: number | null): ContainerBuilder[] {
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_SHOP)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `### 🛒 Boutique Rocket League du jour${endsAt ? `\nProchaine rotation <t:${endsAt}:R>` : ''}`,
    ));
  let budget = MAX_TEXT;
  for (const section of sections) {
    const lines: string[] = [];
    for (const line of [`**${section.shopName}**`, ...section.lines.map(shopLine)]) {
      if (line.length + 1 > budget) break;
      lines.push(line);
      budget -= line.length + 1;
    }
    if (lines.length < 2) break;
    const text = lines.join('\n');
    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
  }
  return [container];
}
