import { ContainerBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import {
  JP_ACCENT_COLOR,
  JP_EXACT_BONUS_EXPEDITIONS,
  JP_FINISHED_ACCENT_COLOR,
  JP_NUMBER_MAX,
  JP_NUMBER_MIN,
  JP_PARTICIPATION_FRAGMENTS,
  JP_REWARD_CLOSEST,
} from '../constants/juste-prix.constants';
import { rc } from '../../../../shared/economy/currency';

export const JP_PARTICIPANTS_SHOWN = 60;
const MEDALS = ['🥇', '🥈', '🥉'];

export interface JustePrixEntry {
  userId: string;
  value: number;
  at: number;
  diff: number;
}

export type JustePrixPanelView =
  | { phase: 'open'; endsAt: Date; participants: string[] }
  | { phase: 'finished'; target: number; ranking: JustePrixEntry[]; rewardSummary?: string };

export function rankGuesses(guesses: Record<string, { value: number; at: Date }>, target: number): JustePrixEntry[] {
  return Object.entries(guesses)
    .map(([userId, g]) => ({ userId, value: g.value, at: new Date(g.at).getTime(), diff: Math.abs(g.value - target) }))
    .sort((a, b) => a.diff - b.diff || a.at - b.at);
}

export function participantsInOrder(guesses: Record<string, { value: number; at: Date }>): string[] {
  return Object.entries(guesses)
    .sort(([, a], [, b]) => new Date(a.at).getTime() - new Date(b.at).getTime())
    .map(([userId]) => userId);
}

export function participantsLine(participants: string[]): string {
  if (participants.length === 0) return '-# Personne pour l\'instant : envoie ton nombre ici !';
  const shown = participants.slice(0, JP_PARTICIPANTS_SHOWN).map((id) => `<@${id}>`).join(' · ');
  const hidden = participants.length - JP_PARTICIPANTS_SHOWN;
  return hidden > 0 ? `${shown} · … et **${hidden}** autre${hidden > 1 ? 's' : ''}` : shown;
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

function openPanel(endsAt: Date, participants: string[]): ContainerBuilder {
  const unix = Math.floor(endsAt.getTime() / 1000);
  return new ContainerBuilder()
    .setAccentColor(JP_ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('# 💰 LE JUSTE PRIX'))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      [
        `Un nombre mystère entre **${JP_NUMBER_MIN}** et **${JP_NUMBER_MAX}** a été tiré.`,
        '',
        '**Règles :**',
        '• Envoie **UN SEUL** nombre ici — le renvoyer remplace ta proposition',
        '• Ta proposition reste **secrète** : ton message disparaît, ton nom s\'ajoute ci-dessous',
        `• Révélation <t:${unix}:R> (<t:${unix}:t>)`,
        '• **Le plus proche gagne** — tomber juste double la mise !',
        '',
        `🏆 Le plus proche : **${JP_REWARD_CLOSEST.money}** ${rc()} · **${JP_REWARD_CLOSEST.xp}** XP · **${JP_REWARD_CLOSEST.expeditions}** packs`,
        `🎯 Nombre exact : **+${JP_EXACT_BONUS_EXPEDITIONS}** packs bonus !`,
        `🤝 Les autres participants repartent avec **${JP_PARTICIPATION_FRAGMENTS}** fragments`,
      ].join('\n'),
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      [`### 👥 Participants (${participants.length})`, participantsLine(participants)].join('\n'),
    ));
}

function finishedPanel(target: number, ranking: JustePrixEntry[], rewardSummary?: string): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(JP_FINISHED_ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('# 💰 JUSTE PRIX — RÉSULTAT'))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true));

  const winner = ranking[0];
  if (!winner) {
    return container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `💨 Le nombre mystère était **${target}**… mais personne n'a joué cette fois !`,
    ));
  }

  const exact = winner.diff === 0;
  const packs = JP_REWARD_CLOSEST.expeditions + (exact ? JP_EXACT_BONUS_EXPEDITIONS : 0);
  const podium = ranking.slice(0, 3).map((r, i) =>
    `${MEDALS[i]} <@${r.userId}> — **${r.value}** (${r.diff === 0 ? '🎯 EXACT' : `à ${r.diff} près`})`);
  const others = ranking.length - 1;

  return container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
    [
      exact
        ? `🎯 **INCROYABLE !** <@${winner.userId}> a trouvé le nombre EXACT : **${target}** !`
        : `💰 **RÉVÉLATION !** Le nombre mystère était **${target}** !`,
      '',
      ...podium,
      '',
      `🏆 <@${winner.userId}> : +**${JP_REWARD_CLOSEST.money}** ${rc()} · +**${JP_REWARD_CLOSEST.xp}** XP · +**${packs}** pack${packs > 1 ? 's' : ''}${rewardSummary ? ` ${rewardSummary}` : ''}`,
      ...(others > 0 ? [`🤝 ${others > 1 ? `${others} autres participants repartent` : '1 autre participant repart'} avec **${JP_PARTICIPATION_FRAGMENTS}** fragments`] : []),
      `👥 ${plural(ranking.length, 'participant')}`,
    ].join('\n'),
  ));
}

export function buildJustePrixPanel(view: JustePrixPanelView): ContainerBuilder {
  return view.phase === 'open'
    ? openPanel(view.endsAt, view.participants)
    : finishedPanel(view.target, view.ranking, view.rewardSummary);
}
