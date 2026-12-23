import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { rc } from '../../../../shared/economy/currency';
import {
  BINGO_ACCENT_COLOR,
  BINGO_BONUS_COUNT,
  BINGO_BONUS_EXPEDITIONS,
  BINGO_EXPIRED_ACCENT_COLOR,
  BINGO_FINISHED_ACCENT_COLOR,
  BINGO_NUMBER_MAX,
  BINGO_NUMBER_MIN,
  BINGO_PARTICIPATION_FRAGMENTS,
  BINGO_PLAY_BUTTON_ID,
  BINGO_REWARD,
} from '../constants/bingo.constants';
import { formatCooldown } from './bingo-rules';

export const BINGO_PLAYERS_SHOWN = 40;
const GRID_COLUMNS = 10;
const CELL_WIDTH = 3;
const LAST_CELL_WIDTH = String(BINGO_NUMBER_MAX).length + 1;
const PLAYED_CELL = '·';

interface BoardGame {
  guesses: number[];
  guessers: string[];
  bonusFound: number[];
}

export type BingoBoardView =
  | (BoardGame & {
      phase: 'open';
      bonusLeft: number;
      lastGuesserId: string | null;
      cooldowns: Map<string, Date>;
      cooldownSeconds: number;
      now: Date;
    })
  | (BoardGame & { phase: 'won'; target: number; winnerId: string })
  | (BoardGame & { phase: 'expired'; target: number });

interface PlayerRow {
  userId: string;
  numbers: number[];
}

const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
const TOTAL = BINGO_NUMBER_MAX - BINGO_NUMBER_MIN + 1;

export function remainingNumbers(guesses: number[]): number[] {
  const played = new Set(guesses);
  return Array.from({ length: TOTAL }, (_, i) => BINGO_NUMBER_MIN + i).filter((n) => !played.has(n));
}

export function numberGrid(guesses: number[]): string {
  const played = new Set(guesses);
  const rows: string[] = [];
  for (let start = BINGO_NUMBER_MIN; start <= BINGO_NUMBER_MAX; start += GRID_COLUMNS) {
    const cells: string[] = [];
    for (let n = start; n < start + GRID_COLUMNS && n <= BINGO_NUMBER_MAX; n++) {
      const width = n === start + GRID_COLUMNS - 1 ? LAST_CELL_WIDTH : CELL_WIDTH;
      cells.push((played.has(n) ? PLAYED_CELL : String(n)).padStart(width));
    }
    rows.push(cells.join(''));
  }
  return ['```', ...rows, '```'].join('\n');
}

export function playerRows(guesses: number[], guessers: string[]): PlayerRow[] {
  const rows = new Map<string, number[]>();
  guessers.forEach((userId, i) => {
    const numbers = rows.get(userId) ?? [];
    if (guesses[i] !== undefined) numbers.push(guesses[i]);
    rows.set(userId, numbers);
  });
  return [...rows.entries()].map(([userId, numbers]) => ({ userId, numbers }));
}

function numbersText(numbers: number[], bonusFound: Set<number>, target: number | null): string {
  return numbers
    .map((n) => (n === target ? `**🎯${n}**` : bonusFound.has(n) ? `🎁${n}` : String(n)))
    .join(' · ');
}

function playerStatus(userId: string, view: Extract<BingoBoardView, { phase: 'open' }>): string {
  const until = view.cooldowns.get(userId);
  if (until && until.getTime() > view.now.getTime()) return `⏳ <t:${unix(until)}:R>`;
  if (userId === view.lastGuesserId) return '⏸️ au tour d’un autre';
  return '✅ prêt';
}

function playerLine(row: PlayerRow, view: BingoBoardView, bonusFound: Set<number>): string {
  const target = view.phase === 'open' ? null : view.target;
  const numbers = numbersText(row.numbers, bonusFound, target);
  if (view.phase === 'open') return `<@${row.userId}> · ${numbers} — ${playerStatus(row.userId, view)}`;
  if (view.phase === 'won' && row.userId === view.winnerId) return `🏆 **<@${row.userId}>** · ${numbers}`;
  return `<@${row.userId}> · ${numbers}`;
}

function playersText(view: BingoBoardView): string {
  const rows = playerRows(view.guesses, view.guessers);
  const header = `### 👥 Joueurs · ${plural(rows.length, 'joueur')} · ${plural(view.guesses.length, 'coup')}`;
  if (rows.length === 0) return `${header}\n-# Personne n’a encore joué : à toi l’honneur !`;
  if (view.phase === 'won') rows.sort((a, b) => Number(b.userId === view.winnerId) - Number(a.userId === view.winnerId));
  const bonusFound = new Set(view.bonusFound);
  const lines = rows.slice(0, BINGO_PLAYERS_SHOWN).map((row) => playerLine(row, view, bonusFound));
  const hidden = rows.length - BINGO_PLAYERS_SHOWN;
  if (hidden > 0) lines.push(`-# … et ${hidden} ${hidden > 1 ? 'autres joueurs' : 'autre joueur'}`);
  return [header, ...lines].join('\n');
}

function openNumbersText(view: Extract<BingoBoardView, { phase: 'open' }>): string {
  const left = remainingNumbers(view.guesses).length;
  const rules = [
    `Écris un nombre de ${BINGO_NUMBER_MIN} à ${BINGO_NUMBER_MAX} ici ou clique sur le bouton`,
    'pas deux coups d’affilée',
    view.cooldownSeconds > 0 ? `${formatCooldown(view.cooldownSeconds)} entre deux coups` : null,
  ].filter(Boolean);
  return [
    `## 🎯 Bingo · ${left}/${TOTAL} numéros restants`,
    `-# ${rules.join(' · ')}`,
    numberGrid(view.guesses),
    `-# 🏆 Nombre mystère : ${BINGO_REWARD.money} ${rc()} · ${BINGO_REWARD.xp} XP · ${BINGO_REWARD.expeditions} packs · 🎁 ${view.bonusLeft}/${BINGO_BONUS_COUNT} bonus encore cachés (${BINGO_BONUS_EXPEDITIONS} pack chacun) · 🤝 ${BINGO_PARTICIPATION_FRAGMENTS} fragments par participant`,
  ].join('\n');
}

function wonNumbersText(view: Extract<BingoBoardView, { phase: 'won' }>): string {
  const others = new Set(view.guessers.filter((id) => id !== view.winnerId)).size;
  return [
    `## ✅ Bingo terminé · le nombre mystère était **${view.target}**`,
    `🏆 <@${view.winnerId}> le trouve en **${plural(view.guesses.length, 'coup')}** · +${BINGO_REWARD.money} ${rc()} · +${BINGO_REWARD.xp} XP · +${BINGO_REWARD.expeditions} packs`,
    ...(others > 0 ? [`-# 🤝 ${others > 1 ? `${others} participants repartent` : '1 participant repart'} avec ${BINGO_PARTICIPATION_FRAGMENTS} fragments`] : []),
  ].join('\n');
}

function expiredNumbersText(view: Extract<BingoBoardView, { phase: 'expired' }>): string {
  return [
    '## ⏰ Bingo terminé · personne n’a trouvé',
    `Le nombre mystère était **${view.target}** · ${view.guesses.length} ${view.guesses.length > 1 ? 'numéros joués' : 'numéro joué'}.`,
  ].join('\n');
}

function playButton(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(BINGO_PLAY_BUTTON_ID).setStyle(ButtonStyle.Primary).setEmoji('🎯').setLabel('Jouer un numéro'),
  );
}

const ACCENT: Record<BingoBoardView['phase'], number> = {
  open: BINGO_ACCENT_COLOR,
  won: BINGO_FINISHED_ACCENT_COLOR,
  expired: BINGO_EXPIRED_ACCENT_COLOR,
};

export function buildBingoBoard(view: BingoBoardView): ContainerBuilder[] {
  const numbers = new ContainerBuilder().setAccentColor(ACCENT[view.phase]);
  if (view.phase === 'open') {
    numbers
      .addTextDisplayComponents((text) => text.setContent(openNumbersText(view)))
      .addActionRowComponents(playButton());
  } else {
    numbers.addTextDisplayComponents((text) => text.setContent(view.phase === 'won' ? wonNumbersText(view) : expiredNumbersText(view)));
  }

  const players = new ContainerBuilder()
    .setAccentColor(ACCENT[view.phase])
    .addTextDisplayComponents((text) => text.setContent(playersText(view)));

  return [numbers, players];
}
