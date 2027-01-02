import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { rc } from '../../../shared/economy/currency';
import type { ArenaAnnouncement, ArenaEditionRecord } from '../arena.ports';
import type { AnyDiscipline } from '../discipline';
import { describeFormat } from '../formats/format.rules';
import { podiumSize } from '../formats/phases';
import { placements } from '../formats/tournament';
import { nextEventAt, scheduleView, tournamentOf } from './arena-view';

export const text = (content: string) => new TextDisplayBuilder().setContent(content);
export const unix = (date: Date) => Math.floor(date.getTime() / 1000);

export const editionTitle = (edition: Pick<ArenaEditionRecord, 'number'>, discipline: AnyDiscipline) => `${discipline.view.emoji} ${discipline.view.name} · Édition #${edition.number}`;

export function activityButtonId(discipline: AnyDiscipline): string {
  return activityLaunchButtonId(discipline.view.activity.view, discipline.view.activity.params);
}

export function entrantLabel(edition: ArenaEditionRecord, id: string | null): string {
  const entrant = id ? edition.entrants.find(candidate => candidate.id === id) : undefined;
  if (!entrant) return '—';
  return entrant.isBot ? `🤖 ${entrant.name}` : `<@${entrant.id}>`;
}

export function rewardsLine(edition: ArenaEditionRecord): string {
  const { champion, finalist, semifinalist } = edition.rewards;
  const currency = `${rc()} ${getBranding().currencyName}`;
  const count = podiumSize(edition);
  const bronze = count >= 3 ? ` · 🥉 ${count === 3 ? '3e' : '3e et 4e'} **${semifinalist}**` : '';
  return `🏆 Champion **${champion}** · 🥈 Finaliste **${finalist}**${bronze} — en ${currency}`;
}

function lastPlayedStep(edition: ArenaEditionRecord): string {
  const played = scheduleView(edition).filter(step => step.resolved);
  return played[played.length - 1]?.name ?? 'Tour';
}

function hoursLine(hours: readonly number[]): string {
  const labels = hours.map(hour => `${hour} h`);
  return labels.length === 1 ? `chaque jour à ${labels[0]}` : `chaque jour à ${labels.slice(0, -1).join(', ')} et ${labels[labels.length - 1]}`;
}

export function formatLine(edition: ArenaEditionRecord, discipline: AnyDiscipline): string {
  return [
    edition.fillBots === false
      ? `Jusqu’à **${edition.size}** ${discipline.view.participant.many}, sans bots. Dès 2 inscrits, le format s’adapte au tirage.`
      : `**${edition.size}** ${discipline.view.participant.many}, complétés par des bots.`,
    describeFormat(edition.format, edition.size),
    `Des matchs se jouent ${hoursLine(edition.matchHours)}.`,
  ].join(' ');
}

function plural(count: number, word: string): string {
  return `**${count}** ${word}${count > 1 ? 's' : ''}`;
}

function body(kind: ArenaAnnouncement, edition: ArenaEditionRecord, discipline: AnyDiscipline): string[] {
  const title = `# 🏆 ${editionTitle(edition, discipline)}`;
  const next = nextEventAt(edition);
  switch (kind) {
    case 'open':
      return [title, `Les inscriptions sont ouvertes ! ${discipline.texts.pitch}`, formatLine(edition, discipline), `Clôture des inscriptions <t:${unix(edition.startsAt)}:R>.`, rewardsLine(edition)];
    case 'draw': {
      const first = scheduleView(edition)[0]?.name;
      return [
        title,
        `Le tirage est fait : ${plural(edition.registrations.length, discipline.view.participant.one)} du serveur sur la grille.`,
        next ? `${first ? `Premier passage (${first})` : 'Premier passage'} <t:${unix(next)}:R>. Les replays s’ouvrent dans l’Activity.` : '',
      ];
    }
    case 'round':
      return [
        title,
        `**${lastPlayedStep(edition)}** : les matchs sont joués. Pas de score ici — regarde les replays avant de te faire spoiler.`,
        edition.status === 'awards' && edition.awardsAt
          ? `Remise des prix <t:${unix(edition.awardsAt)}:R> : le temps de regarder la finale.`
          : next
            ? `Prochains matchs <t:${unix(next)}:R>.`
            : '',
      ];
    case 'awards': {
      const { champion, finalist } = placements(tournamentOf(edition));
      return [title, `🏆 **Champion : ${entrantLabel(edition, champion)}**`, `🥈 Finaliste : ${entrantLabel(edition, finalist)}`, `Les récompenses sont versées. ${discipline.texts.awardsFooter}`];
    }
    case 'cancelled':
      return [title, 'Cette édition est annulée. Rendez-vous à la prochaine !'];
  }
}

export function arenaAnnouncement(kind: ArenaAnnouncement, edition: ArenaEditionRecord, discipline: AnyDiscipline, tournamentChannelId?: string): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(discipline.accentColor);
  const pointer = tournamentChannelId ? `📺 Tout le tournoi se suit dans <#${tournamentChannelId}> : tirage, matchs, replays et podium.` : '';
  container.addTextDisplayComponents(text([...body(kind, edition, discipline), pointer].filter(Boolean).join('\n\n')));
  if (kind === 'cancelled') return container;
  container.addSeparatorComponents(new SeparatorBuilder());
  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(activityButtonId(discipline))
        .setLabel(kind === 'open' ? discipline.texts.createProfile : discipline.texts.open)
        .setEmoji('🚀')
        .setStyle(kind === 'open' ? ButtonStyle.Success : ButtonStyle.Primary),
    ),
  );
  return container;
}
