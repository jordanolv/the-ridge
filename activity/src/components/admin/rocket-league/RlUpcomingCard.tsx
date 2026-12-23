import { Calendar } from 'lucide-react';
import type { RocketLeagueOverview } from '../../../../../src/web/admin/admin-sections.types';
import { Card, CardTitle } from '../../ui';
import { StatusPill } from '../shared/AdminControls';

export function RlUpcomingCard({ upcoming }: { upcoming: RocketLeagueOverview['upcoming'] }) {
  const formatStart = (iso: string) => new Date(iso).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

  return (
    <Card delay={190}>
      <CardTitle icon={<Calendar size={16} />} aside={<StatusPill tone="info">{upcoming.length}</StatusPill>}>
        Prochains tournois
      </CardTitle>

      {upcoming.length === 0 ? (
        <p className="text-sm text-white/50">Aucun tournoi à venir en base.</p>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:hidden">
            {upcoming.map(tournament => (
              <div key={tournament.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm font-semibold text-white">{tournament.title}</strong>
                  {tournament.estimated && <StatusPill tone="warn">estimé</StatusPill>}
                </div>
                <p className="mt-1 text-white/60">
                  {formatStart(tournament.startsAt)} · {tournament.participants} inscrit(s)
                  {tournament.secondChanceParticipants === null ? '' : ` · 2nde chance : ${tournament.secondChanceParticipants}`}
                  {tournament.announced ? ' · annoncé' : ''}
                </p>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-white/45">
                  <th className="py-2 pr-3 font-semibold">Heure</th>
                  <th className="px-3 py-2 font-semibold">Tournoi</th>
                  <th className="px-3 py-2 font-semibold">Inscrits</th>
                  <th className="py-2 pl-3 font-semibold">État</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {upcoming.map(tournament => (
                  <tr key={tournament.id}>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-white/75">{formatStart(tournament.startsAt)}</td>
                    <td className="px-3 py-2.5 font-medium text-white">
                      <span className="inline-flex items-center gap-2">
                        {tournament.title}
                        {tournament.estimated && <StatusPill tone="warn">estimé</StatusPill>}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-white/75">
                      {tournament.participants}
                      {tournament.secondChanceParticipants === null ? '' : ` · 2nde chance : ${tournament.secondChanceParticipants}`}
                    </td>
                    <td className="py-2.5 pl-3 text-white/60">{tournament.announced ? 'annoncé' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
