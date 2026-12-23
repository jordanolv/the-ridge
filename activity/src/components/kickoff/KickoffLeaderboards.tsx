import { Crown, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import type { KickoffEntrantView, KickoffHallEntry, KickoffLeaderboards as Boards, KickoffLeaderRow } from '../../../../src/features/kickoff/kickoff.types';
import { Card, CardTitle } from '../ui';
import { CarSprite } from './CarSprite';

const name = (entrant: KickoffEntrantView) => `${entrant.isBot ? '🤖 ' : ''}${entrant.name}`;

function PodiumStep({ entrant, place, height }: { entrant: KickoffEntrantView | null; place: string; height: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
      {entrant ? <CarSprite car={entrant.car} size={56} /> : <Lock size={20} className="my-3 text-white/25" />}
      <p className={`max-w-full truncate text-xs font-bold ${entrant?.isMe ? 'text-glow-cyan' : ''}`}>{entrant ? name(entrant) : 'À révéler'}</p>
      <div className={`flex w-full items-start justify-center rounded-t-xl bg-gradient-to-b from-white/15 to-white/[0.03] pt-1 text-lg font-black ${height}`}>{place}</div>
    </div>
  );
}

function Ranking({ title, emoji, rows, unit }: { title: string; emoji: string; rows: KickoffLeaderRow[]; unit: string }) {
  return (
    <Card>
      <CardTitle>
        {emoji} {title}
      </CardTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-white/45">Rien à afficher pour l’instant.</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {rows.map((row, index) => (
            <li key={row.entrant.id} className="flex items-center gap-2 text-sm">
              <span className="w-5 text-xs font-bold text-white/45">{index + 1}</span>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: row.entrant.car.primary }} />
              <span className={`min-w-0 flex-1 truncate ${row.entrant.isMe ? 'font-bold text-glow-cyan' : ''}`}>{name(row.entrant)}</span>
              <span className="font-black tabular-nums">{row.value}</span>
              <span className="text-xs text-white/40">{unit}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function HallOfFame({ entries, onRevealFinal }: { entries: KickoffHallEntry[]; onRevealFinal: (editionId: string) => void }) {
  return (
    <Card>
      <CardTitle icon={<Crown size={15} />}>Hall of Fame</CardTitle>
      {entries.length === 0 ? (
        <p className="text-sm text-white/45">La première édition n’a pas encore son champion.</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="kickoff-hall">
          {entries.map(entry => (
            <li key={entry.editionId} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2">
              <span className="text-xs font-bold text-white/45">#{entry.number}</span>
              {entry.champion ? (
                <>
                  <CarSprite car={entry.champion.car} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">🏆 {name(entry.champion)}</p>
                    {entry.finalist && <p className="truncate text-xs text-white/45">Finale contre {name(entry.finalist)}</p>}
                  </div>
                </>
              ) : (
                <>
                  <Lock size={16} className="text-white/35" />
                  <p className="flex-1 text-sm text-white/55">Champion caché : la finale n’est pas vue.</p>
                  <button type="button" onClick={() => onRevealFinal(entry.editionId)} className="text-xs font-semibold text-white/60 underline-offset-2 hover:text-white hover:underline">
                    Révéler
                  </button>
                </>
              )}
              <span className="text-[11px] text-white/35">{new Date(entry.finishedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function KickoffLeaderboards({ boards, hallOfFame, onRevealFinal }: { boards: Boards | null; hallOfFame: KickoffHallEntry[]; onRevealFinal: (editionId: string) => void }) {
  let scopeNote: ReactNode = null;
  if (boards?.scope === 'revealed') scopeNote = <p className="text-xs text-white/45">Anti-spoiler : seuls les matchs que tu as vus comptent.</p>;

  return (
    <div className="flex flex-col gap-4" data-testid="kickoff-leaderboards">
      {boards && (
        <>
          <Card>
            <CardTitle>🏆 Podium</CardTitle>
            <div className="flex items-end gap-2">
              <PodiumStep entrant={boards.podium.finalist} place="2" height="h-12" />
              <PodiumStep entrant={boards.podium.champion} place="1" height="h-20" />
              <PodiumStep entrant={boards.podium.semifinalists[0] ?? null} place="3" height="h-8" />
              {boards.podium.semifinalists[1] && <PodiumStep entrant={boards.podium.semifinalists[1]} place="3" height="h-8" />}
            </div>
            <div className="mt-3">{scopeNote}</div>
          </Card>
          <div className="grid gap-4 md:grid-cols-3">
            <Ranking title="Meilleur buteur" emoji="⚽" rows={boards.scorers} unit="buts" />
            <Ranking title="Roi des démos" emoji="💥" rows={boards.demos} unit="démos" />
            <Ranking title="Muraille" emoji="🧱" rows={boards.saves} unit="arrêts" />
          </div>
        </>
      )}
      <HallOfFame entries={hallOfFame} onRevealFinal={onRevealFinal} />
    </div>
  );
}
