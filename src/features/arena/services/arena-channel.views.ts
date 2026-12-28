import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SectionBuilder, SeparatorBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { optionalBanner, withBanner } from '../../../shared/discord/banners';
import { rc } from '../../../shared/economy/currency';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { ArenaEditionRecord } from '../arena.ports';
import type { AnyDiscipline } from '../discipline';
import type { ArenaMatch } from '../formats/format.types';
import { matchCode, matchRoundName, placements } from '../formats/tournament';
import { finalMatches, nextEventAt, scheduleView, tournamentOf } from './arena-view';
import { editionTitle, entrantLabel, formatLine, rewardsLine, text, unix } from './arena.views';

export type ArenaMessage = ContainerBuilder[];
export type ArenaBoardTab = 'tableau' | 'classements';

export const MATCHES_PER_MESSAGE = 10;
const REGISTRATIONS_LISTED = 30;
const STAGE_ORDER = { swiss: 0, group: 0, league: 0, upper: 1, lower: 2, final: 3 } as const;

export const ARENA_CHANNEL_NAME_PREFIX = '🏆・';
export const arenaChannelName = (edition: Pick<ArenaEditionRecord, 'number'>, discipline: AnyDiscipline) => `${ARENA_CHANNEL_NAME_PREFIX}${discipline.channelSlug}-${edition.number}`;

function arenaButtonId(discipline: AnyDiscipline, params: Record<string, string> = {}): string {
  return activityLaunchButtonId(discipline.view.activity.view, { ...discipline.view.activity.params, ...params });
}

export const matchButtonId = (edition: Pick<ArenaEditionRecord, 'id'>, match: Pick<ArenaMatch, 'id'>, discipline: AnyDiscipline) =>
  arenaButtonId(discipline, { edition: edition.id, match: match.id });

const button = (label: string, emoji: string, customId: string, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(customId).setLabel(label).setEmoji(emoji).setStyle(style);

export const boardButtonId = (discipline: AnyDiscipline, tab: ArenaBoardTab) => arenaButtonId(discipline, { tab });

const boardButton = (discipline: AnyDiscipline, tab: ArenaBoardTab) =>
  tab === 'tableau' ? button('Tableau', '🗂️', boardButtonId(discipline, tab)) : button('Classements', '🏅', boardButtonId(discipline, tab));

function container(accent: number, lines: readonly string[], buttons: readonly ButtonBuilder[] = [], banner: PanelFile | null = null): ContainerBuilder {
  const result = withBanner(new ContainerBuilder().setAccentColor(accent), 'arene', banner).addTextDisplayComponents(text(lines.filter(Boolean).join('\n\n')));
  if (buttons.length === 0) return result;
  return result.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
}

function registeredLine(edition: ArenaEditionRecord, discipline: AnyDiscipline): string {
  const humans = edition.registrations;
  const { one, many } = discipline.view.participant;
  if (humans.length === 0) return `**0 / ${edition.size}** ${one} inscrit pour l’instant.`;
  const listed = humans.slice(0, REGISTRATIONS_LISTED).map(entrant => `<@${entrant.id}>`).join(' · ');
  const more = humans.length > REGISTRATIONS_LISTED ? ` · et ${humans.length - REGISTRATIONS_LISTED} autres` : '';
  return `**${humans.length} / ${edition.size}** ${humans.length > 1 ? `${many} inscrits` : `${one} inscrit`} : ${listed}${more}`;
}

function programme(edition: ArenaEditionRecord): string {
  const steps = scheduleView(edition);
  if (steps.length === 0) return '';
  const lines = steps.map(step => (step.resolved ? `✅ ${step.name}` : `⏳ ${step.name} — <t:${unix(new Date(step.resolvesAt))}:f>`));
  return ['### 📅 Programme', ...lines].join('\n');
}

function statusLine(edition: ArenaEditionRecord, championShown: boolean): string {
  const next = nextEventAt(edition);
  switch (edition.status) {
    case 'registration':
      return `📝 **Inscriptions ouvertes** · clôture <t:${unix(edition.startsAt)}:R>`;
    case 'running':
      return `⚔️ **En cours**${next ? ` · prochains matchs <t:${unix(next)}:R>` : ''}`;
    case 'awards':
      return `🎬 **Tous les matchs sont joués**${next ? ` · remise des prix <t:${unix(next)}:R>, le temps de regarder la finale` : ''}`;
    case 'finished':
      if (!championShown) return '🏁 **Tous les matchs sont joués** · le palmarès sort quand les derniers résultats deviennent publics';
      return `🏁 **Terminée** · champion : ${entrantLabel(edition, placements(tournamentOf(edition)).champion)}`;
    case 'cancelled':
      return '❌ **Édition annulée**';
  }
}

export function trackerMessage(edition: ArenaEditionRecord, discipline: AnyDiscipline, archived: boolean, championShown = true): ArenaMessage {
  const lines = [
    `# 🏆 ${editionTitle(edition, discipline)}`,
    edition.status === 'registration' ? discipline.texts.pitch : '',
    statusLine(edition, championShown),
    edition.status === 'registration' ? registeredLine(edition, discipline) : '',
    edition.status === 'registration' ? formatLine(edition, discipline) : programme(edition),
    edition.status === 'cancelled' ? '' : rewardsLine(edition),
    archived ? '🔒 Salon archivé, en lecture seule.' : '',
  ];
  if (edition.status === 'cancelled') return [container(discipline.accentColor, lines)];
  const open =
    edition.status === 'registration'
      ? button(discipline.texts.createProfile, '🚀', arenaButtonId(discipline, { tab: 'profil' }), ButtonStyle.Success)
      : button(discipline.texts.open, '🚀', arenaButtonId(discipline), ButtonStyle.Primary);
  return [container(discipline.accentColor, lines, [open, boardButton(discipline, 'tableau'), boardButton(discipline, 'classements')])];
}

export function drawMessage(edition: ArenaEditionRecord, discipline: AnyDiscipline): ArenaMessage {
  const humans = edition.registrations.length;
  const bots = edition.entrants.filter(entrant => entrant.isBot).length;
  const opening = edition.matches.filter(match => match.step === 0).sort(byBracketOrder);
  const pairings = opening.map(match => `**${matchCode(match)}** · ${match.b ? `${entrantLabel(edition, match.a)} contre ${entrantLabel(edition, match.b)}` : `${entrantLabel(edition, match.a)} exempté`}`);
  const next = nextEventAt(edition);
  return [
    container(
      discipline.accentColor,
      [
        `## 🎲 Tirage de l’édition #${edition.number}`,
        `**${humans}** ${humans > 1 ? discipline.view.participant.many : discipline.view.participant.one} du serveur${bots > 0 ? ` et **${bots}** bot${bots > 1 ? 's' : ''}` : ''} sur la grille.`,
        pairings.length > 0 ? ['### Premier tour', ...pairings].join('\n') : '',
        next ? `Coup d’envoi <t:${unix(next)}:R>. Chaque match a son replay dans l’Activity.` : '',
      ],
      [boardButton(discipline, 'tableau')],
    ),
  ];
}

function byBracketOrder(left: ArenaMatch, right: ArenaMatch): number {
  return left.phase - right.phase || STAGE_ORDER[left.stage] - STAGE_ORDER[right.stage] || left.round - right.round || (left.group ?? 0) - (right.group ?? 0) || left.slot - right.slot;
}

function matchSection(edition: ArenaEditionRecord, match: ArenaMatch, discipline: AnyDiscipline): SectionBuilder {
  return new SectionBuilder()
    .addTextDisplayComponents(text(`**${matchCode(match)}** · ${matchRoundName(tournamentOf(edition), match)} · BO${match.bestOf}`))
    .setButtonAccessory(button('Replay', '▶️', matchButtonId(edition, match, discipline)));
}

function stepFooter(edition: ArenaEditionRecord): string {
  if (edition.status === 'awards' && edition.awardsAt) return `Remise des prix <t:${unix(edition.awardsAt)}:R> : le temps de regarder la finale.`;
  const next = nextEventAt(edition);
  return next ? `Prochains matchs <t:${unix(next)}:R>.` : '';
}

export function stepMessages(edition: ArenaEditionRecord, discipline: AnyDiscipline, step: number): ArenaMessage[] {
  const name = scheduleView(edition).find(candidate => candidate.index === step)?.name ?? `Passage ${step + 1}`;
  const matches = edition.matches.filter(match => match.step === step && !match.bye).sort(byBracketOrder);
  const isFinal = matches.length > 0 && matches.every(match => match.stage === 'final');
  const chunks = Array.from({ length: Math.max(1, Math.ceil(matches.length / MATCHES_PER_MESSAGE)) }, (_, index) =>
    matches.slice(index * MATCHES_PER_MESSAGE, (index + 1) * MATCHES_PER_MESSAGE),
  );
  return chunks.map((chunk, index) => {
    const first = index === 0;
    const last = index === chunks.length - 1;
    const result = new ContainerBuilder().setAccentColor(discipline.accentColor);
    if (first) {
      result.addTextDisplayComponents(
        text([`## ${isFinal ? '🏆' : '⚔️'} ${name}`, matches.length > 1 ? 'Les replays sont prêts : les résultats se découvrent dans l’Activity.' : 'Le replay est prêt : le résultat se découvre dans l’Activity.'].join('\n')),
      );
    }
    for (const match of chunk) result.addSectionComponents(matchSection(edition, match, discipline));
    if (!last) return [result];
    const footer = stepFooter(edition);
    if (footer) result.addTextDisplayComponents(text(footer));
    result.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(boardButton(discipline, 'tableau')));
    return [result];
  });
}

function prizeSuffix(edition: ArenaEditionRecord, id: string | null, amount: number): string {
  const entrant = id ? edition.entrants.find(candidate => candidate.id === id) : undefined;
  if (!entrant || entrant.isBot || amount <= 0) return '';
  return ` · +${amount} ${rc()}`;
}

export function awardsMessage(edition: ArenaEditionRecord, discipline: AnyDiscipline, banner: PanelFile | null = optionalBanner('arene')): ArenaMessage {
  const { champion, finalist, semifinalists } = placements(tournamentOf(edition));
  const { rewards } = edition;
  const thirds = semifinalists.map(id => `${entrantLabel(edition, id)}${prizeSuffix(edition, id, rewards.semifinalist)}`);
  const paid = rewards.champion + rewards.finalist + rewards.semifinalist > 0;
  const final = finalMatches(edition).filter(match => match.winner).at(-1);
  return [
    container(
      discipline.accentColor,
      [
        `## 🏆 Palmarès de l’édition #${edition.number}`,
        [
          `🥇 **Champion : ${entrantLabel(edition, champion)}**${prizeSuffix(edition, champion, rewards.champion)}`,
          `🥈 Finaliste : ${entrantLabel(edition, finalist)}${prizeSuffix(edition, finalist, rewards.finalist)}`,
          thirds.length > 0 ? `🥉 3e et 4e : ${thirds.join(' · ')}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        paid ? `Les récompenses sont versées en ${rc()} ${getBranding().currencyName}.` : '',
        discipline.texts.awardsFooter,
      ],
      [...(final ? [button('Revoir la finale', '▶️', matchButtonId(edition, final, discipline), ButtonStyle.Primary)] : []), boardButton(discipline, 'tableau'), boardButton(discipline, 'classements')],
      banner,
    ),
  ];
}
