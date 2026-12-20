import { Trophy } from 'lucide-react';
import { useState } from 'react';
import type { Leaderboard, LeaderboardEntry, LeaderboardId, ScopedLeaderboard } from '../../../../src/features/activity/activity.types';
import { formatStat } from '../../lib/format';
import { Avatar } from '../Avatar';
import { Card, CardTitle, Segmented } from '../ui';

const MEDALS = ['🥇', '🥈', '🥉'];

const SUBTITLES: Partial<Record<LeaderboardId, string>> = {
  weekly: 'Points de la semaine, remis à zéro chaque lundi',
  mountains: 'Sommets différents découverts',
};

interface LeaderboardCardProps {
  boards: (Leaderboard | ScopedLeaderboard)[];
  myId: string;
  delay: number;
  initial?: string;
  /** Mention sur la ligne surlignée ; `null` quand on regarde un autre membre. */
  markLabel?: string | null;
  /** Sous-titre des classements qui suivent la période choisie. */
  periodLabel?: string;
}

const followsPeriod = (board: Leaderboard | ScopedLeaderboard) => 'scope' in board && board.scope === 'period';

function Row({ entry, board, mine, markLabel }: { entry: LeaderboardEntry; board: Leaderboard; mine: boolean; markLabel: string | null }) {
  return (
    <li className={`flex items-center gap-3 rounded-xl px-3 py-2 ${mine ? 'bg-glow-violet/15 shadow-[inset_0_0_0_1px_rgba(167,139,250,0.35)]' : 'bg-white/[0.03]'}`}>
      <span className="w-7 text-center text-sm font-bold tabular-nums text-white/60">{MEDALS[entry.rank - 1] ?? entry.rank}</span>
      <Avatar userId={entry.userId} name={entry.name} size={30} />
      <span className="min-w-0 flex-1 truncate font-medium">
        {entry.name}
        {mine && markLabel && <span className="ml-2 text-xs font-semibold text-glow-violet">{markLabel}</span>}
      </span>
      <span className="text-sm font-semibold tabular-nums text-white/85">{formatStat(entry.value, board.unit)}</span>
    </li>
  );
}

export function LeaderboardCard({ boards, myId, delay, initial, markLabel = 'toi', periodLabel }: LeaderboardCardProps) {
  const [active, setActive] = useState<LeaderboardId>(boards.find(b => b.id === initial)?.id ?? boards[0].id);
  const board = boards.find(b => b.id === active) ?? boards[0];
  const meOutside = board.me && !board.entries.some(e => e.userId === myId) ? board.me : null;

  return (
    <Card delay={delay} className="flex min-w-0 flex-col">
      <CardTitle icon={<Trophy size={16} />}>Classements</CardTitle>
      <div className="-mx-1 mb-1 overflow-x-auto px-1 pb-1">
        <Segmented<LeaderboardId> value={board.id} onChange={setActive} options={boards.map(b => ({ id: b.id, label: b.label }))} />
      </div>
      <p className="mb-3 text-xs text-white/45">{SUBTITLES[board.id] ?? (periodLabel && followsPeriod(board) ? periodLabel : 'Depuis toujours')}</p>
      {board.entries.length === 0 ? (
        <p className="py-8 text-center text-sm text-white/50">Personne au classement pour l'instant.</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {board.entries.map(entry => (
            <Row key={entry.userId} entry={entry} board={board} mine={entry.userId === myId} markLabel={markLabel} />
          ))}
          {meOutside && (
            <>
              <li aria-hidden className="text-center text-white/30">⋯</li>
              <Row entry={meOutside} board={board} mine markLabel={markLabel} />
            </>
          )}
        </ol>
      )}
    </Card>
  );
}
