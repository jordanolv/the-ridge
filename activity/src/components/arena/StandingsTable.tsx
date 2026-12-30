import { EyeOff } from 'lucide-react';
import { Fragment } from 'react';
import type { ArenaStandingView, ArenaTableView } from '../../../../src/features/arena/arena.types';
import { hasVisibleResults, standingRanks, TIEBREAK_COLUMNS } from '../../lib/arena-board';
import type { ArenaModuleView } from './modules/module';

const name = (standing: ArenaStandingView) => `${standing.entrant.isBot ? '🤖 ' : ''}${standing.entrant.name}`;

function rowTone(standing: ArenaStandingView): string {
  if (standing.entrant.isMe) return 'bg-glow-cyan/10';
  if (standing.status === 'eliminated') return 'opacity-50';
  return '';
}

function Legend({ table, provisional, shown }: { table: ArenaTableView; provisional: boolean; shown: boolean }) {
  const byRecord = table.ranks === 'record';
  const order = ['victoires', 'défaites', ...(byRecord ? [] : [...table.tiebreaks.map(tiebreak => tiebreak.label.toLowerCase()), 'tirage'])].join(' › ');
  return (
    <div className="flex flex-col gap-0.5 px-1 text-[11px] text-white/45">
      {table.recordTarget !== null && (
        <p>
          {table.recordTarget} victoires qualifient, {table.recordTarget} défaites éliminent.
        </p>
      )}
      {table.qualifying !== null && !shown && (
        <p>
          Les {table.qualifying} premiers se qualifient{table.qualifyingTo ? ` pour : ${table.qualifyingTo}` : ''}.
        </p>
      )}
      <p>
        Rang : {order}.{byRecord && table.tiebreaks.length > 0 ? ' Même bilan, même rang : les départages ne départagent qu’une phase jouée et révélée.' : ''}
      </p>
      {provisional && <p className="text-amber-300/80">Provisoire : seuls les matchs révélés comptent.</p>}
    </div>
  );
}

export function StandingsTable({ standings, table, module, sectionKey }: { standings: ArenaStandingView[]; table: ArenaTableView | null; module: ArenaModuleView | null; sectionKey: string }) {
  const columns = (table?.tiebreaks ?? []).flatMap(tiebreak => {
    const column = TIEBREAK_COLUMNS[tiebreak.key];
    return column ? [{ ...column, key: tiebreak.key, label: tiebreak.label }] : [];
  });
  const shown = hasVisibleResults(standings);
  const qualifying = shown ? (table?.qualifying ?? null) : null;
  const provisional = standings.some(standing => standing.behind);
  const ranks = standingRanks(standings, table?.ranks ?? 'position');
  const span = 5 + columns.length;

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid={`arena-standings-${sectionKey}`}>
      <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02]">
        <table className="w-full table-fixed text-sm tabular-nums">
          <thead className="text-[11px] font-bold uppercase tracking-wide text-white/45">
            <tr className="border-b border-white/10">
              <th scope="col" className="w-9 py-1.5 pl-2 text-left" title="Rang">
                #
              </th>
              <th scope="col" className="py-1.5 text-left">
                Joueur
              </th>
              <th scope="col" className="w-8 py-1.5 text-center" title="Matchs joués">
                J
              </th>
              <th scope="col" className="w-8 py-1.5 text-center" title="Victoires">
                V
              </th>
              <th scope="col" className="w-8 py-1.5 text-center" title="Défaites">
                D
              </th>
              {columns.map(column => (
                <th key={column.key} scope="col" className="w-10 py-1.5 pr-2 text-center" title={column.label}>
                  {column.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {standings.map((standing, index) => (
              <Fragment key={standing.entrant.id}>
                <tr className={`border-b border-white/5 last:border-0 ${rowTone(standing)}`} data-testid="arena-standing-row" data-status={standing.status} data-me={standing.entrant.isMe || undefined}>
                  <td className={`py-1.5 pl-2 text-xs font-black ${standing.status === 'qualified' ? 'text-emerald-300' : 'text-white/55'}`}>{shown ? ranks[index] : '–'}</td>
                  <td className="min-w-0 py-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: module?.color(standing.entrant.profile) ?? 'rgba(255,255,255,0.4)' }} />
                      <span className={`min-w-0 truncate ${standing.entrant.isMe ? 'font-bold text-glow-cyan' : 'font-medium'}`}>{name(standing)}</span>
                      {standing.status === 'qualified' && <span className="shrink-0 rounded bg-emerald-400/15 px-1 text-[10px] font-bold text-emerald-300">Q</span>}
                      {standing.behind && <EyeOff size={12} className="shrink-0 text-amber-300/80" aria-label="Des matchs de ce joueur restent masqués" />}
                    </span>
                  </td>
                  <td className="py-1.5 text-center text-white/70">{standing.wins + standing.losses}</td>
                  <td className="py-1.5 text-center font-bold">{standing.wins}</td>
                  <td className="py-1.5 text-center text-white/70">{standing.losses}</td>
                  {columns.map(column => (
                    <td key={column.key} className="py-1.5 pr-2 text-center text-white/70">
                      {column.value(standing)}
                    </td>
                  ))}
                </tr>
                {qualifying !== null && index === qualifying - 1 && index < standings.length - 1 && (
                  <tr aria-hidden="true" data-testid="arena-qualifying-line">
                    <td colSpan={span} className="border-b border-dashed border-emerald-400/40 bg-emerald-400/[0.04] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300/80">
                      ▲ Qualifiés{table?.qualifyingTo ? ` · ${table.qualifyingTo}` : ''}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {table && <Legend table={table} provisional={provisional} shown={shown} />}
    </div>
  );
}
