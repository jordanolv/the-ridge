import { Trophy } from 'lucide-react';
import type { DashboardOverview } from '../../../../../src/features/activity/admin.types';
import { formatDuration, formatNumber } from '../../../lib/format';
import { Card, CardTitle } from '../../ui';

export function TopActivityCard({ top }: { top: DashboardOverview['topActivity'] }) {
  return (
    <Card delay={300}>
      <CardTitle icon={<Trophy size={16} />} aside={<span className="text-xs text-white/45">Semaine en cours</span>}>
        Top activité
      </CardTitle>
      {top.length === 0 ? (
        <p className="text-sm text-white/55">Personne n’a encore de points cette semaine.</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {top.map((member, index) => (
            <li key={`${member.name}-${index}`} className="flex items-center gap-3 rounded-xl px-2 py-2 odd:bg-white/[0.03]">
              <span className="w-5 shrink-0 text-center text-sm font-black text-white/45">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{member.name}</p>
                <p className="truncate text-xs text-white/50">
                  {formatNumber(member.totalMsg)} msg · {formatDuration(member.voiceTime)} de vocal
                </p>
              </div>
              <span className="shrink-0 text-sm font-bold text-glow-cyan">{formatNumber(member.activityPoints)} pts</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
