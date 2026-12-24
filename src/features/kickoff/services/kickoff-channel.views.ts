import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SectionBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { rc } from '../../../shared/economy/currency';
import { decisiveFinal, placements, type KickoffMatch } from '../bracket/bracket';
import { matchCode } from '../bracket/tournament';
import type { KickoffEditionRecord } from '../kickoff.ports';
import { nextEventAt, scheduleView } from './kickoff-view';
import { formatLine, KICKOFF_ACTIVITY_TARGET, KICKOFF_ORANGE, rewardsLine } from './kickoff.views';

export type KickoffMessage = ContainerBuilder[];
export type KickoffBoardTab = 'tableau' | 'classements';

export const KICKOFF_CHANNEL_NAME_PREFIX = '🏆・kickoff-';
export const MATCHES_PER_MESSAGE = 10;
const REGISTRATIONS_LISTED = 30;
const STAGE_ORDER = { swiss: 0, upper: 1, lower: 2, final: 3 } as const;

const text = (content: string) => new TextDisplayBuilder().setContent(content);
const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const title = (edition: KickoffEditionRecord) => `# 🏆 Kickoff 1v1 · Édition #${edition.number}`;

export const kickoffChannelName = (edition: Pick<KickoffEditionRecord, 'number'>) => `${KICKOFF_CHANNEL_NAME_PREFIX}${edition.number}`;

function kickoffButtonId(params: Record<string, string> = {}): string {
  return activityLaunchButtonId(KICKOFF_ACTIVITY_TARGET.view, { ...KICKOFF_ACTIVITY_TARGET.params, ...params });
}

export const matchButtonId = (edition: Pick<KickoffEditionRecord, 'id'>, match: Pick<KickoffMatch, 'id'>) => kickoffButtonId({ edition: edition.id, match: match.id });

const button = (label: string, emoji: string, customId: string, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(customId).setLabel(label).setEmoji(emoji).setStyle(style);

const boardButton = (tab: KickoffBoardTab) =>
  tab === 'tableau' ? button('Tableau', '🗂️', kickoffButtonId({ tab })) : button('Classements', '🏅', kickoffButtonId({ tab }));

function container(lines: readonly string[], buttons: readonly ButtonBuilder[] = []): ContainerBuilder {
  const result = new ContainerBuilder().setAccentColor(KICKOFF_ORANGE).addTextDisplayComponents(text(lines.filter(Boolean).join('\n\n')));
  if (buttons.length === 0) return result;
  return result.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
}

function entrantLabel(edition: KickoffEditionRecord, id: string | null): string {
  const entrant = id ? edition.entrants.find(candidate => candidate.id === id) : undefined;
  if (!entrant) return '—';
  return entrant.isBot ? `🤖 ${entrant.name}` : `<@${entrant.id}>`;
}

function registeredLine(edition: KickoffEditionRecord): string {
  const humans = edition.registrations;
  if (humans.length === 0) return `**0 / ${edition.config.bracketSize}** pilote inscrit pour l’instant.`;
  const listed = humans.slice(0, REGISTRATIONS_LISTED).map(entrant => `<@${entrant.id}>`).join(' · ');
  const more = humans.length > REGISTRATIONS_LISTED ? ` · et ${humans.length - REGISTRATIONS_LISTED} autres` : '';
  return `**${humans.length} / ${edition.config.bracketSize}** pilote${humans.length > 1 ? 's' : ''} inscrit${humans.length > 1 ? 's' : ''} : ${listed}${more}`;
}

function programme(edition: KickoffEditionRecord): string {
  const steps = scheduleView(edition);
  if (steps.length === 0) return '';
  const lines = steps.map(step => (step.resolved ? `✅ ${step.name}` : `⏳ ${step.name} — <t:${unix(new Date(step.resolvesAt))}:f>`));
  return ['### 📅 Programme', ...lines].join('\n');
}

function statusLine(edition: KickoffEditionRecord): string {
  const next = nextEventAt(edition);
  switch (edition.status) {
    case 'registration':
      return `📝 **Inscriptions ouvertes** · clôture <t:${unix(edition.startsAt)}:R>`;
    case 'running':
      return `⚔️ **En cours**${next ? ` · prochains matchs <t:${unix(next)}:R>` : ''}`;
    case 'awards':
      return `🎬 **Tous les matchs sont joués**${next ? ` · remise des prix <t:${unix(next)}:R>, le temps de regarder la finale` : ''}`;
    case 'finished':
      return `🏁 **Terminée** · champion : ${entrantLabel(edition, placements(edition.matches).champion)}`;
    case 'cancelled':
      return '❌ **Édition annulée**';
  }
}

export function trackerMessage(edition: KickoffEditionRecord, archived: boolean): KickoffMessage {
  const lines = [
    title(edition),
    statusLine(edition),
    edition.status === 'registration' ? registeredLine(edition) : '',
    edition.status === 'registration' ? formatLine(edition) : programme(edition),
    edition.status === 'cancelled' ? '' : rewardsLine(edition),
    archived ? '🔒 Salon archivé, en lecture seule.' : '',
  ];
  if (edition.status === 'cancelled') return [container(lines)];
  const open =
    edition.status === 'registration'
      ? button('Créer mon pilote', '🚀', kickoffButtonId({ tab: 'pilote' }), ButtonStyle.Success)
      : button('Ouvrir la Kickoff', '🚀', kickoffButtonId(), ButtonStyle.Primary);
  return [container(lines, [open, boardButton('tableau'), boardButton('classements')])];
}

export function drawMessage(edition: KickoffEditionRecord): KickoffMessage {
  const humans = edition.registrations.length;
  const bots = edition.entrants.filter(entrant => entrant.isBot).length;
  const opening = edition.matches.filter(match => match.step === 0).sort(byBracketOrder);
  const pairings = opening.map(match => `**${matchCode(match)}** · ${entrantLabel(edition, match.a)} contre ${entrantLabel(edition, match.b)}`);
  const next = nextEventAt(edition);
  return [
    container(
      [
        `## 🎲 Tirage de l’édition #${edition.number}`,
        `**${humans}** pilote${humans > 1 ? 's' : ''} du serveur${bots > 0 ? ` et **${bots}** bot${bots > 1 ? 's' : ''}` : ''} sur la grille.`,
        pairings.length > 0 ? ['### Premier tour', ...pairings].join('\n') : '',
        next ? `Coup d’envoi <t:${unix(next)}:R>. Chaque match a son replay dans l’Activity.` : '',
      ],
      [boardButton('tableau')],
    ),
  ];
}

function byBracketOrder(left: KickoffMatch, right: KickoffMatch): number {
  return STAGE_ORDER[left.stage] - STAGE_ORDER[right.stage] || left.round - right.round || left.slot - right.slot;
}

function resultLine(edition: KickoffEditionRecord, match: KickoffMatch): string {
  if (match.skipped) return '||Pas de reset : la grande finale a suffi.||';
  const a = entrantLabel(edition, match.a);
  const b = entrantLabel(edition, match.b);
  if (!match.wins) return `||${a} contre ${b}||`;
  return `||${a} **${match.wins[0]} – ${match.wins[1]}** ${b}||`;
}

function matchSection(edition: KickoffEditionRecord, match: KickoffMatch): SectionBuilder {
  return new SectionBuilder()
    .addTextDisplayComponents(text(`**${matchCode(match)}** · BO${match.bestOf}\n${resultLine(edition, match)}`))
    .setButtonAccessory(button('Replay', '▶️', matchButtonId(edition, match)));
}

function stepFooter(edition: KickoffEditionRecord): string {
  if (edition.status === 'awards' && edition.awardsAt) return `Remise des prix <t:${unix(edition.awardsAt)}:R> : le temps de regarder la finale.`;
  const next = nextEventAt(edition);
  return next ? `Prochains matchs <t:${unix(next)}:R>.` : '';
}

export function lastResolvedStep(edition: KickoffEditionRecord): number | null {
  const resolved = edition.rounds.filter(round => round.resolved).map(round => round.index);
  return resolved.length > 0 ? Math.max(...resolved) : null;
}

export function stepMessages(edition: KickoffEditionRecord, step: number): KickoffMessage[] {
  const name = scheduleView(edition).find(candidate => candidate.index === step)?.name ?? `Passage ${step + 1}`;
  const matches = edition.matches.filter(match => match.step === step).sort(byBracketOrder);
  const isFinal = matches.length > 0 && matches.every(match => match.stage === 'final');
  const chunks = Array.from({ length: Math.max(1, Math.ceil(matches.length / MATCHES_PER_MESSAGE)) }, (_, index) =>
    matches.slice(index * MATCHES_PER_MESSAGE, (index + 1) * MATCHES_PER_MESSAGE),
  );
  return chunks.map((chunk, index) => {
    const first = index === 0;
    const last = index === chunks.length - 1;
    const result = new ContainerBuilder().setAccentColor(KICKOFF_ORANGE);
    if (first) {
      result.addTextDisplayComponents(
        text([`## ${isFinal ? '🏆' : '⚔️'} ${name}`, `${matches.length > 1 ? 'Les matchs sont joués' : 'Le match est joué'}. Résultats sous spoiler : regarde les replays avant de cliquer.`].join('\n')),
      );
    }
    for (const match of chunk) result.addSectionComponents(matchSection(edition, match));
    if (!last) return [result];
    const footer = stepFooter(edition);
    if (footer) result.addTextDisplayComponents(text(footer));
    result.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(boardButton('tableau')));
    return [result];
  });
}

function prizeSuffix(edition: KickoffEditionRecord, id: string | null, amount: number): string {
  const entrant = id ? edition.entrants.find(candidate => candidate.id === id) : undefined;
  if (!entrant || entrant.isBot || amount <= 0) return '';
  return ` · +${amount} ${rc()}`;
}

export function awardsMessage(edition: KickoffEditionRecord): KickoffMessage {
  const { champion, finalist, semifinalists } = placements(edition.matches);
  const { rewards } = edition;
  const thirds = semifinalists.map(id => `${entrantLabel(edition, id)}${prizeSuffix(edition, id, rewards.semifinalist)}`);
  const paid = rewards.champion + rewards.finalist + rewards.semifinalist > 0;
  const final = decisiveFinal(edition.matches);
  return [
    container(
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
        'Hall of Fame, meilleurs buteurs et rois des démos dans l’Activity.',
      ],
      [...(final ? [button('Revoir la finale', '▶️', matchButtonId(edition, final), ButtonStyle.Primary)] : []), boardButton('tableau'), boardButton('classements')],
    ),
  ];
}
