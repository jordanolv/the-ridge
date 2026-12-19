import { CheckCircle2, Coins } from 'lucide-react';
import type { BetCard as Bet, BetStatus } from '../../../../src/features/activity/games.types';
import { formatNumber, plural, timeAgo } from '../../lib/format';
import type { Session } from '../../lib/session';
import { Badge, Card } from '../ui';
import { DiscordLinkButton } from './DiscordLinkButton';

const STATUSES: Record<BetStatus, { label: string; className: string }> = {
  open: { label: 'Ouvert', className: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100' },
  locked: { label: 'Mises closes', className: 'border-amber-300/30 bg-amber-300/10 text-amber-100' },
  closed: { label: 'Tranché', className: 'text-white/70' },
  refunded: { label: 'Remboursé', className: 'text-white/70' },
};

export function BetCard({ bet, session, delay }: { bet: Bet; session: Session; delay: number }) {
  const status = STATUSES[bet.status];
  const settled = bet.status === 'closed' || bet.status === 'refunded';

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap gap-2">
            <Badge className={status.className}>{status.label}</Badge>
            {settled && <span className="text-xs text-white/45">{timeAgo(bet.updatedAt)}</span>}
          </div>
          <h3 className="text-lg font-bold leading-tight">{bet.title}</h3>
          <p className="flex items-center gap-1 text-sm text-white/55">
            Pot {formatNumber(bet.pot)} <Coins size={13} />
          </p>
        </div>
        <DiscordLinkButton session={session} link={bet.link} className="w-full sm:w-auto" />
      </div>
      <ul className="flex flex-col gap-2.5">
        {bet.options.map(option => {
          const share = bet.pot > 0 ? Math.round((option.total / bet.pot) * 100) : 0;
          return (
            <li key={option.name} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                <span className="flex min-w-0 items-center gap-1.5 font-medium">
                  {option.winner && <CheckCircle2 size={14} className="shrink-0 text-emerald-300" />}
                  <span className="break-words">{option.name}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-white/55 sm:text-sm">
                  {formatNumber(option.total)} · {plural(option.entries, 'parieur')} · cote ×{option.odds.toLocaleString('fr-FR')}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className={`h-full rounded-full ${option.winner ? 'bg-emerald-300' : 'bg-glow-violet'}`} style={{ width: `${share}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-white/70">
        {bet.mine ? (
          <>
            Ta mise : <strong>{formatNumber(bet.mine.amount)}</strong> sur « {bet.mine.option} »
          </>
        ) : bet.status === 'open' ? (
          'Pour miser, passe par le message du pari sur Discord.'
        ) : (
          'Tu n’as pas misé sur ce pari.'
        )}
      </p>
    </Card>
  );
}
