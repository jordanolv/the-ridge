import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import type { Riddle, Solver } from '../models/enigme-state.model';
import { ENIGME_TYPE_LABELS, sourceCredit } from './enigme-bank.service';
import { podiumSolvers, rankSolvers } from './enigme-ranking';
import { chronoLine, COMPONENTS_V2_TEXT_LIMIT, fitLines, formatDuration, hasChrono, overflowLine } from './enigme-recap';
import {
  ENIGME_ACCENT_COLOR,
  ENIGME_CHRONOS_BUTTON_PREFIX,
  ENIGME_FINISHED_ACCENT_COLOR,
  ENIGME_MAX_ATTEMPTS,
  ENIGME_PARTICIPATION_FRAGMENTS,
  ENIGME_PODIUM_REWARDS,
  ENIGME_REVEAL_BUTTON_ID,
  ENIGME_SOLVER_FRAGMENTS,
} from '../constants/enigme.constants';
import { rc } from '../../../../shared/economy/currency';

export const MEDALS = ['🥇', '🥈', '🥉'];
export const LIVE_SOLVERS_SHOWN = 50;
const OTHER_CHRONOS_TITLE = '**⏱️ Les autres chronos**';

export interface EnigmeOpenView {
  phase: 'open';
  riddle: Riddle;
  endsAt: Date;
  startedAt?: Date;
  solvers: Solver[];
}

export interface EnigmeFinishedView {
  phase: 'finished';
  riddle: Riddle;
  startedAt?: Date;
  solvers: Solver[];
  triedCount: number;
  podiumRewardSummaries?: string[];
  chronosKey?: string;
}

export type EnigmePanelView = EnigmeOpenView | EnigmeFinishedView;

const plural = (n: number, word: string) => `${word}${n > 1 ? 's' : ''}`;

export const chronosButtonId = (key: string) => `${ENIGME_CHRONOS_BUTTON_PREFIX}${key}`;

function rewardLines(): string[] {
  const podium = ENIGME_PODIUM_REWARDS.map((r, i) => `${MEDALS[i]} **${r.money}** ${rc()} · **${r.xp}** XP · **${r.expeditions}** ${plural(r.expeditions, 'pack')}`);
  return [
    ...podium,
    `🧠 Bonne réponse hors podium ou avec indice : **${ENIGME_SOLVER_FRAGMENTS}** fragments · tentative : **${ENIGME_PARTICIPATION_FRAGMENTS}** fragments`,
  ];
}

/** Classement provisoire au chrono, sans les temps ni la réponse : rien n'est divulgué avant la révélation. */
export function liveSolverLines(solvers: Solver[], startedAt?: Date): string[] {
  if (solvers.length === 0) return ['-# Personne n\'a encore trouvé.'];
  const podium = podiumSolvers(solvers, startedAt);
  const podiumIds = new Set(podium.map((s) => s.userId));
  const others = rankSolvers(solvers, startedAt).filter((s) => !podiumIds.has(s.userId));
  const shown = others.slice(0, LIVE_SOLVERS_SHOWN).map((s) => `${s.usedHint ? '💡' : '🧠'} <@${s.userId}>`);
  const hidden = others.length - shown.length;
  return [
    ...podium.map((s, i) => `${MEDALS[i]} <@${s.userId}>`),
    ...(shown.length > 0 ? [shown.join(' · ') + (hidden > 0 ? ` · … et **${hidden}** ${plural(hidden, 'autre')}` : '')] : []),
    '-# Classement provisoire au chrono · temps dévoilés à la révélation · 💡 = avec indice, hors podium',
  ];
}

function openPanel(view: EnigmeOpenView): ContainerBuilder {
  const unix = Math.floor(view.endsAt.getTime() / 1000);
  return new ContainerBuilder()
    .setAccentColor(ENIGME_ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# 🧩 ÉNIGME DU JOUR\n-# ${ENIGME_TYPE_LABELS[view.riddle.type]}`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      '🔒 **L\'énigme est scellée.** Ouvre-la quand tu es prêt : ton chrono démarre à cet instant, pas avant.',
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      [
        `Tout se joue en secret, chronos compris : ils sont tous dévoilés à la révélation. **${ENIGME_MAX_ATTEMPTS}** essais par personne, et un indice si tu le demandes.`,
        `Le podium récompense les **trois meilleurs chronos sans indice**, pas les plus matinaux · révélation <t:${unix}:t> (<t:${unix}:R>)`,
        '',
        ...rewardLines(),
      ].join('\n'),
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      [`### 🧠 Ont trouvé (${view.solvers.length})`, ...liveSolverLines(view.solvers, view.startedAt)].join('\n'),
    ))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(ENIGME_REVEAL_BUTTON_ID)
          .setLabel("Découvrir l'énigme")
          .setEmoji('🔍')
          .setStyle(ButtonStyle.Primary),
      ),
    );
}

function podiumLine(solver: Solver, place: number, rewardSummary?: string): string {
  const reward = ENIGME_PODIUM_REWARDS[place];
  const gains = `+${reward.money} ${rc()} · +${reward.xp} XP · +${reward.expeditions} ${plural(reward.expeditions, 'pack')}`;
  return `${MEDALS[place]} <@${solver.userId}> · ${formatDuration(solver.durationMs)} · ${gains}${rewardSummary ? ` ${rewardSummary}` : ''}`;
}

export function hiddenChronos(view: EnigmeFinishedView): string[] {
  return finishedLayout(view).hidden;
}

function finishedLayout(view: EnigmeFinishedView) {
  const { riddle } = view;
  const winners = podiumSolvers(view.solvers, view.startedAt);
  const winnerIds = new Set(winners.map((s) => s.userId));
  const others = rankSolvers(view.solvers, view.startedAt).filter((s) => !winnerIds.has(s.userId));
  const othersWithChrono = others.filter(hasChrono);

  const header = `# 🧩 ÉNIGME — TERMINÉE\n-# ${ENIGME_TYPE_LABELS[riddle.type]}`;
  const results = [
    `✅ La réponse était : **${riddle.answers[0]}**`,
    '',
    ...(winners.length > 0
      ? winners.map((s, i) => podiumLine(s, i, view.podiumRewardSummaries?.[i]))
      : ['💨 Personne n\'a trouvé sans indice cette fois !']),
    ...(others.length > 0
      ? ['', `🧠 ${others.length} ${plural(others.length, 'autre')} ${others.length > 1 ? 'ont' : 'a'} trouvé et ${others.length > 1 ? 'repartent' : 'repart'} avec **${ENIGME_SOLVER_FRAGMENTS}** fragments.`]
      : []),
  ].join('\n');
  const footer = [
    `👥 ${view.triedCount} ${plural(view.triedCount, 'participant')}`,
    "-# L'indice fait sortir du podium, mais garde les fragments.",
    ...(riddle.source ? [sourceCredit(riddle.source)] : []),
  ].join('\n');

  const usedText = [header, riddle.question, results, footer, `${OTHER_CHRONOS_TITLE}\n`].join('').length;
  const chronos = fitLines(othersWithChrono.map(chronoLine), COMPONENTS_V2_TEXT_LIMIT - usedText);
  return { header, results, footer, shown: chronos.shown, hidden: chronos.hidden };
}

function finishedPanel(view: EnigmeFinishedView): ContainerBuilder {
  const layout = finishedLayout(view);
  const container = new ContainerBuilder()
    .setAccentColor(ENIGME_FINISHED_ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(layout.header))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(view.riddle.question))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(layout.results));

  const withButton = layout.hidden.length > 0 && Boolean(view.chronosKey);
  if (layout.shown.length > 0) {
    const overflow = layout.hidden.length > 0 ? [overflowLine(layout.hidden.length, withButton)] : [];
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent([OTHER_CHRONOS_TITLE, ...layout.shown, ...overflow].join('\n')));
  }

  container
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(layout.footer));

  if (withButton) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(chronosButtonId(view.chronosKey!))
          .setLabel('Tous les chronos')
          .setEmoji('⏱️')
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  }
  return container;
}

export function buildEnigmePanel(view: EnigmePanelView): ContainerBuilder {
  return view.phase === 'open' ? openPanel(view) : finishedPanel(view);
}
