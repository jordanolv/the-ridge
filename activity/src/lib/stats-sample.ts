import type { StatsMember, StatsMembers, StatsPeriod, StatsSummary } from '../../../src/features/activity/activity.types';
import { PLAYERS, SAMPLE_STATS, sampleDays, series } from './sample';

const MONTHS = 14;

const playerId = (name: string, index: number) => (name === 'Grimpeur' ? '0' : String(index + 1));

const members: StatsMember[] = PLAYERS.map((name, index) => {
  const id = playerId(name, index);
  return { id, displayName: name, avatarUrl: `/api/activity/avatar/${id}` };
}).sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));

export const SAMPLE_STATS_MEMBERS: StatsMembers = { members };

const sampleMonths = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const date = new Date();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - (count - 1 - i));
    return date.toISOString().slice(0, 10);
  });

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Chaque membre d'exemple a son propre rythme, pour que changer de membre se voie. */
export function sampleStats(userId: string, period: StatsPeriod): StatsSummary {
  const index = Math.max(0, members.findIndex(member => member.id === userId));
  const member = members[index];
  const factor = 0.5 + ((index * 37) % 7) / 5;
  const all = period === 'all';
  const columns = period === '7d' ? 7 : all ? MONTHS : 30;
  const perColumn = all ? 30 * factor : factor;
  const voice = series(columns, 9000 * perColumn, index * 0.9);
  const messages = series(columns, 120 * perColumn, index * 0.9 + 1.7);
  const followed = { messages: sum(messages), voice: sum(voice) };

  return {
    ...SAMPLE_STATS,
    period,
    member: { ...member, self: member.id === '0' },
    buckets: all ? sampleMonths(MONTHS) : sampleDays(columns),
    granularity: all ? 'month' : 'day',
    voice,
    messages,
    totals: SAMPLE_STATS.totals.map((total, position) => {
      const rank = 1 + ((index * 5 + position * 3) % 24);
      if (total.id === 'messages' || total.id === 'voice') {
        return all ? { ...total, value: Math.round(followed[total.id] * 1.3), rank, scope: 'lifetime' } : { ...total, value: followed[total.id], rank };
      }
      return { ...total, value: Math.round(total.value * factor), rank };
    }),
    leaderboards: SAMPLE_STATS.leaderboards.map(board => ({
      ...board,
      scope: all && board.scope === 'period' ? 'lifetime' : board.scope,
      me: board.entries.find(entry => entry.userId === member.id) ?? null,
    })),
  };
}
