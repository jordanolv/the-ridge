import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { rc } from '../../../shared/economy/currency';
import { placements } from '../bracket/bracket';
import type { KickoffAnnouncement, KickoffEditionRecord } from '../kickoff.ports';
import { nextEventAt, scheduleView } from './kickoff-view';

export const KICKOFF_ORANGE = 0xf97316;
export const KICKOFF_ACTIVITY_TARGET = { view: 'rocket-league', params: { section: 'kickoff' } } as const;

export const text = (content: string) => new TextDisplayBuilder().setContent(content);
export const unix = (date: Date) => Math.floor(date.getTime() / 1000);

export function entrantLabel(edition: KickoffEditionRecord, id: string | null): string {
  const entrant = id ? edition.entrants.find(candidate => candidate.id === id) : undefined;
  if (!entrant) return '—';
  return entrant.isBot ? `🤖 ${entrant.name}` : `<@${entrant.id}>`;
}

export function rewardsLine(edition: KickoffEditionRecord): string {
  const { champion, finalist, semifinalist } = edition.rewards;
  const currency = `${rc()} ${getBranding().currencyName}`;
  return `🏆 Champion **${champion}** · 🥈 Finaliste **${finalist}** · 🥉 3e et 4e **${semifinalist}** — en ${currency}`;
}

function lastPlayedStep(edition: KickoffEditionRecord): string {
  const played = scheduleView(edition).filter(step => step.resolved);
  return played[played.length - 1]?.name ?? 'Tour';
}

function hoursLine(hours: readonly number[]): string {
  const labels = hours.map(hour => `${hour} h`);
  return labels.length === 1 ? `chaque jour à ${labels[0]}` : `chaque jour à ${labels.slice(0, -1).join(', ')} et ${labels[labels.length - 1]}`;
}

export function formatLine(edition: KickoffEditionRecord): string {
  const { bracketSize, swissBestOf, bracketBestOf, grandFinalReset, matchHours } = edition.config;
  return [
    `**${bracketSize}** pilotes, complétés par des bots. Phase suisse en BO${swissBestOf} (3 victoires qualifient, 3 défaites éliminent),`,
    `puis double élimination en BO${bracketBestOf} pour les ${bracketSize / 2} qualifiés${grandFinalReset ? ', grande finale avec reset' : ''}.`,
    `Des matchs se jouent ${hoursLine(matchHours)}.`,
  ].join(' ');
}

function body(kind: KickoffAnnouncement, edition: KickoffEditionRecord): string[] {
  const title = `# 🏆 Kickoff 1v1 · Édition #${edition.number}`;
  const next = nextEventAt(edition);
  switch (kind) {
    case 'open':
      return [
        title,
        'Les inscriptions sont ouvertes ! Crée ton pilote en 1 minute — 5 stats, une voiture, tes couleurs — et laisse-le jouer pour toi.',
        formatLine(edition),
        `Clôture des inscriptions <t:${unix(edition.startsAt)}:R>.`,
        rewardsLine(edition),
      ];
    case 'draw':
      return [
        title,
        `Le tirage est fait : **${edition.registrations.length}** pilote${edition.registrations.length > 1 ? 's' : ''} du serveur sur la grille.`,
        next ? `Premier tour${edition.format === 'swiss' ? ' du Swiss' : ''} <t:${unix(next)}:R>. Les replays s’ouvrent dans l’Activity.` : '',
      ];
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
      const { champion, finalist } = placements(edition.matches);
      return [
        title,
        `🏆 **Champion : ${entrantLabel(edition, champion)}**`,
        `🥈 Finaliste : ${entrantLabel(edition, finalist)}`,
        'Les récompenses sont versées. Hall of Fame, meilleurs buteurs et rois des démos dans l’Activity.',
      ];
    }
    case 'cancelled':
      return [title, 'Cette édition est annulée. Rendez-vous à la prochaine !'];
  }
}

export function kickoffAnnouncement(kind: KickoffAnnouncement, edition: KickoffEditionRecord, tournamentChannelId?: string): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(KICKOFF_ORANGE);
  const pointer = tournamentChannelId ? `📺 Tout le tournoi se suit dans <#${tournamentChannelId}> : tirage, matchs, replays et podium.` : '';
  container.addTextDisplayComponents(text([...body(kind, edition), pointer].filter(Boolean).join('\n\n')));
  if (kind === 'cancelled') return container;
  container.addSeparatorComponents(new SeparatorBuilder());
  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(activityLaunchButtonId(KICKOFF_ACTIVITY_TARGET.view, KICKOFF_ACTIVITY_TARGET.params))
        .setLabel(kind === 'open' ? 'Créer mon pilote' : 'Ouvrir la Kickoff')
        .setEmoji('🚀')
        .setStyle(kind === 'open' ? ButtonStyle.Success : ButtonStyle.Primary),
    ),
  );
  return container;
}
