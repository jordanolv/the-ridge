import { CalendarDays, History } from 'lucide-react';
import type { DailyGameId, GameResultCard, WeekDay } from '../../../../src/features/activity/games.types';
import { SERVER_GAMES } from '../../../../src/features/activity/services/game-scores';
import { formatPartyDate } from '../../lib/format';
import { weekdayInitial } from '../../lib/games-format';
import { Card, CardTitle } from '../ui';

const GAMES = Object.fromEntries(SERVER_GAMES.map(game => [game.id, game])) as Record<DailyGameId, (typeof SERVER_GAMES)[number]>;

const MEDALS = ['🥇', '🥈', '🥉'];

export function WeekStrip({ week, today, delay }: { week: WeekDay[]; today: string; delay: number }) {
  if (week.length === 0) return null;
  return (
    <Card delay={delay}>
      <CardTitle icon={<CalendarDays size={16} />}>Planning de la semaine</CardTitle>
      <ol className="grid grid-cols-7 gap-1.5">
        {week.map(({ day, game }) => (
          <li
            key={day}
            title={game ? GAMES[game].label : 'Repos'}
            className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center ${
              day === today ? 'bg-glow-violet/20 ring-1 ring-glow-violet/50' : day < today ? 'bg-white/[0.02] opacity-50' : 'bg-white/[0.04]'
            }`}
          >
            <span className="text-[11px] font-semibold uppercase text-white/55">{weekdayInitial(day)}</span>
            <span className="text-lg leading-none">{game ? GAMES[game].emoji : '·'}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function RecentResults({ title, results, empty, delay }: { title: string; results: GameResultCard[]; empty: string; delay: number }) {
  return (
    <Card delay={delay}>
      <CardTitle icon={<History size={16} />}>{title}</CardTitle>
      {results.length === 0 ? (
        <p className="text-sm text-white/55">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {results.map((result, index) => (
            <li key={`${result.at}-${index}`} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2">
              <span className="text-lg">{GAMES[result.game]?.emoji ?? '🎮'}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {MEDALS[result.rank - 1] ?? `#${result.rank}`} {result.name}
                </p>
                <p className="truncate text-xs text-white/50">
                  {GAMES[result.game]?.label ?? result.game} · {formatPartyDate(result.at)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
