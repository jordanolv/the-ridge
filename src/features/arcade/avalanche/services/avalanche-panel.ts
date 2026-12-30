import { ContainerBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { toZonedTime } from 'date-fns-tz';
import { PARIS_TZ } from '../../../../shared/time/day-split';
import { rc } from '../../../../shared/economy/currency';
import {
  AVALANCHE_ACCENT_COLOR,
  AVALANCHE_DEATHS,
  AVALANCHE_ELIMINATION_END_HOUR,
  AVALANCHE_FINISHED_ACCENT_COLOR,
  AVALANCHE_NUMBER_MAX,
  AVALANCHE_NUMBER_MIN,
  AVALANCHE_PARTICIPATION_FRAGMENTS,
  AVALANCHE_REWARD,
} from '../constants/avalanche.constants';

export const MOUNTAIN_MAX_WIDTH = 28;
const MOUNTAIN_HEIGHT = 7;
const MOUNTAIN_INDENT = '    ';
const JOURNAL_MAX_CHARS = 1800;
const SURVIVORS_LISTED_MAX = 12;
const ROSTER_MAX_CHARS = 2000;

export type AvalanchePhase = 'registration' | 'running' | 'finished' | 'cancelled';

export interface AvalanchePlayer {
  userId: string;
  num: number;
}

export interface AvalancheElimination extends AvalanchePlayer {
  at: Date;
}

export interface AvalanchePanelView {
  phase: AvalanchePhase;
  registrationEndsAt: Date;
  players: AvalanchePlayer[];
  eliminations: AvalancheElimination[];
  nextEliminationAt?: Date | null;
  winner?: AvalanchePlayer | null;
  rewardSummary?: string;
}

export interface AvalancheStateSnapshot {
  registrationEndsAt?: Date;
  players?: Record<string, number>;
  eliminationTimes?: Date[];
  eliminatedNumbers?: number[];
}

export function panelViewFromState(state: AvalancheStateSnapshot): AvalanchePanelView {
  const players = Object.entries(state.players ?? {}).map(([userId, num]) => ({ userId, num }));
  const byNum = new Map(players.map((p) => [p.num, p.userId]));
  const times = state.eliminationTimes ?? [];
  const eliminations = (state.eliminatedNumbers ?? []).flatMap((num, i) => {
    const userId = byNum.get(num);
    return userId ? [{ userId, num, at: new Date(times[i] ?? Date.now()) }] : [];
  });
  return {
    phase: times.length > 0 ? 'running' : 'registration',
    registrationEndsAt: state.registrationEndsAt ?? new Date(),
    players,
    eliminations,
    nextEliminationAt: times[eliminations.length] ? new Date(times[eliminations.length]) : null,
  };
}

export function survivorsOf(view: Pick<AvalanchePanelView, 'players' | 'eliminations'>): AvalanchePlayer[] {
  const gone = new Set(view.eliminations.map((e) => e.num));
  return view.players.filter((p) => !gone.has(p.num)).sort((a, b) => a.num - b.num);
}

function deathOf(view: AvalanchePanelView, index: number): string {
  const seed = view.players.reduce((sum, p) => sum + p.num, 0);
  return AVALANCHE_DEATHS[(seed + index) % AVALANCHE_DEATHS.length];
}

function snowRowsFor(view: AvalanchePanelView): number {
  if (view.phase === 'finished') return MOUNTAIN_HEIGHT;
  if (view.phase !== 'running' || view.eliminations.length === 0) return 0;
  const waves = Math.max(view.players.length - 1, 1);
  const progress = view.eliminations.length / waves;
  return Math.min(MOUNTAIN_HEIGHT - 2, Math.max(1, Math.ceil(progress * (MOUNTAIN_HEIGHT - 2))));
}

function placeClimbers(rows: string[][], firstFreeRow: number, climbers: number): void {
  const slots: [number, number][] = [];
  for (let r = MOUNTAIN_HEIGHT - 1; r >= Math.max(firstFreeRow, 1); r--) {
    for (let c = r % 2; c < rows[r].length; c += 2) slots.push([r, c]);
  }
  const count = Math.min(climbers, slots.length);
  for (let i = 0; i < count; i++) {
    const [r, c] = slots[Math.floor((i * slots.length) / count)];
    rows[r][c] = 'o';
  }
}

function mountainLabel(view: AvalanchePanelView): string {
  const alive = survivorsOf(view).length;
  switch (view.phase) {
    case 'registration':
      return `CAMP DE BASE : ${view.players.length} INSCRIT${view.players.length > 1 ? 'S' : ''}`;
    case 'cancelled':
      return 'BROUILLARD : REPORTEE';
    case 'finished':
      return 'SOMMET ! 1 SURVIVANT';
    default:
      return view.eliminations.length === 0
        ? 'LA MONTAGNE GRONDE...'
        : `COULEE ${view.eliminations.length}/${Math.max(view.players.length - 1, 1)} - ${alive} EN VIE`;
  }
}

export function renderMountain(view: AvalanchePanelView): string[] {
  const snowRows = snowRowsFor(view);
  const rows = Array.from({ length: MOUNTAIN_HEIGHT }, (_, i) => {
    const fill = i < snowRows ? '*' : view.phase === 'cancelled' ? '.' : ' ';
    return Array.from({ length: 2 * i }, (): string => fill);
  });
  if (view.phase === 'running' && snowRows > 0 && snowRows < MOUNTAIN_HEIGHT) {
    rows[snowRows] = rows[snowRows].map(() => '~');
  }
  if (view.phase === 'registration' || view.phase === 'running') {
    const climbers = view.phase === 'registration' ? view.players.length : survivorsOf(view).length;
    placeClimbers(rows, snowRows + 1, climbers);
  }

  const top = view.phase === 'finished' ? `${MOUNTAIN_INDENT}${' '.repeat(MOUNTAIN_HEIGHT - 1)}|>` : '';
  const slopes = rows.map((fill, i) => `${MOUNTAIN_INDENT}${' '.repeat(MOUNTAIN_HEIGHT - 1 - i)}/${fill.join('')}\\`);
  const ground = `${MOUNTAIN_INDENT.slice(1)}${'='.repeat(2 * MOUNTAIN_HEIGHT + 2)}`;
  return [...(top ? [top] : []), ...slopes, ground, mountainLabel(view)].map((line) => line.trimEnd());
}

function parisHour(date: Date): string {
  const p = toZonedTime(date, PARIS_TZ);
  return `${p.getHours()}h`;
}

export function journalLines(view: AvalanchePanelView): string[] {
  const waves: { hour: string; entries: string[] }[] = [];
  for (const e of view.eliminations) {
    const hour = parisHour(e.at);
    const entry = `<@${e.userId}> (${e.num})`;
    const last = waves[waves.length - 1];
    if (last?.hour === hour) last.entries.push(entry);
    else waves.push({ hour, entries: [entry] });
  }
  const lines = waves.map((w, i) => ({
    text: `**Vague ${i + 1}** · ${w.hour} — ${w.entries.join(' · ')}`,
    count: w.entries.length,
  }));

  let hidden = 0;
  let total = lines.reduce((sum, l) => sum + l.text.length + 1, 0);
  while (lines.length > 1 && total > JOURNAL_MAX_CHARS) {
    const dropped = lines.shift()!;
    total -= dropped.text.length + 1;
    hidden += dropped.count;
  }
  const texts = lines.map((l) => l.text);
  return hidden > 0 ? [`… ${hidden} emporté${hidden > 1 ? 's' : ''} plus tôt`, ...texts] : texts;
}

const rosterEntry = (p: AvalanchePlayer) => `**${p.num}** <@${p.userId}>`;
const ROSTER_SEPARATOR = ' · ';

export function rosterOf(view: Pick<AvalanchePanelView, 'players'>): { listed: AvalanchePlayer[]; hidden: number } {
  const sorted = [...view.players].sort((a, b) => a.num - b.num);
  const listed: AvalanchePlayer[] = [];
  let length = 0;
  for (const player of sorted) {
    length += rosterEntry(player).length + (listed.length > 0 ? ROSTER_SEPARATOR.length : 0);
    if (length > ROSTER_MAX_CHARS) break;
    listed.push(player);
  }
  return { listed, hidden: sorted.length - listed.length };
}

function rosterLine(view: AvalanchePanelView): string[] {
  const { listed, hidden } = rosterOf(view);
  if (listed.length === 0) return [];
  const more = hidden > 0 ? `${ROSTER_SEPARATOR}… et **${hidden}** autre${hidden > 1 ? 's' : ''}` : '';
  return [`${listed.map(rosterEntry).join(ROSTER_SEPARATOR)}${more}`];
}

function survivorsLine(survivors: AvalanchePlayer[]): string {
  if (survivors.length > SURVIVORS_LISTED_MAX) return `🧗 Encore **${survivors.length}** grimpeurs en course.`;
  return `🧗 Encore **${survivors.length}** en course : ${survivors.map((s) => `**${s.num}** <@${s.userId}>`).join(' · ')}`;
}

const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const rewardLine = () =>
  `**${AVALANCHE_REWARD.money}** ${rc()} · **${AVALANCHE_REWARD.xp}** XP · **${AVALANCHE_REWARD.expeditions}** packs`;

function statusText(view: AvalanchePanelView): string {
  const ends = unix(view.registrationEndsAt);
  switch (view.phase) {
    case 'registration':
      return [
        `Prends ta position sur la montagne : envoie un nombre entre **${AVALANCHE_NUMBER_MIN}** et **${AVALANCHE_NUMBER_MAX}** ici.`,
        '',
        '• Une position par grimpeur, premier arrivé premier servi — la renvoyer la change',
        `• Inscriptions ouvertes jusqu'à <t:${ends}:t> (<t:${ends}:R>)`,
        `• Ensuite l'avalanche emporte une position au hasard, régulièrement, jusqu'à ${AVALANCHE_ELIMINATION_END_HOUR}h`,
        '• **Le dernier grimpeur debout remporte tout !**',
        '',
        `🏆 Le survivant : ${rewardLine()}`,
        `🤝 Les emportés repartent avec **${AVALANCHE_PARTICIPATION_FRAGMENTS}** fragments`,
        '',
        `👥 **${view.players.length}** grimpeur${view.players.length > 1 ? 's' : ''} inscrit${view.players.length > 1 ? 's' : ''}`,
        ...rosterLine(view),
      ].join('\n');
    case 'cancelled':
      return `🌫️ Pas assez de grimpeurs sur la montagne (**${view.players.length}**)… l'avalanche est reportée. À la prochaine !`;
    case 'finished': {
      const winner = view.winner;
      const others = view.players.length - 1;
      return [
        winner
          ? `🏆 **Dernier grimpeur debout : <@${winner.userId}>** (position **${winner.num}**)`
          : '🏆 La montagne a parlé.',
        `🎉 +${rewardLine()}${view.rewardSummary ? ` ${view.rewardSummary}` : ''}`,
        ...(others > 0
          ? [`🤝 Les ${others} emporté${others > 1 ? 's' : ''} repartent avec **${AVALANCHE_PARTICIPATION_FRAGMENTS}** fragments chacun`]
          : []),
        `👥 ${view.players.length} grimpeur${view.players.length > 1 ? 's' : ''} au départ · ${view.eliminations.length} coulée${view.eliminations.length > 1 ? 's' : ''}`,
      ].join('\n');
    }
    default: {
      const last = view.eliminations[view.eliminations.length - 1];
      return [
        `🔒 Inscriptions closes : **${view.players.length}** grimpeurs sur la montagne.`,
        ...(last
          ? [`🌨️ Dernière coulée : <@${last.userId}> (position **${last.num}**) ${deathOf(view, view.eliminations.length - 1)}… 💀`]
          : []),
        ...(view.nextEliminationAt ? [`⏳ Prochaine coulée <t:${unix(view.nextEliminationAt)}:R>`] : []),
        survivorsLine(survivorsOf(view)),
      ].join('\n');
    }
  }
}

export function buildAvalanchePanel(view: AvalanchePanelView): ContainerBuilder {
  const finished = view.phase === 'finished';
  const container = new ContainerBuilder()
    .setAccentColor(finished ? AVALANCHE_FINISHED_ACCENT_COLOR : AVALANCHE_ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(finished ? '# 🏔️ AVALANCHE — TERMINÉE' : "# 🏔️ L'AVALANCHE"))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(['```', ...renderMountain(view), '```'].join('\n')))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(statusText(view)));

  const journal = journalLines(view);
  if (journal.length > 0) {
    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(['### 📜 Journal des coulées', ...journal].join('\n')));
  }
  return container;
}
