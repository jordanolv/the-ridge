import { Eye, EyeOff, Lock, Play } from 'lucide-react';
import type { KickoffEditionView, KickoffMatchView, KickoffRoundView, KickoffSlotView } from '../../../../src/features/kickoff/kickoff.types';
import { Badge } from '../ui';

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function SlotLine({ slot, wins, winner, side }: { slot: KickoffSlotView; wins?: number; winner?: boolean; side: 'a' | 'b' }) {
  if (slot.kind !== 'entrant') {
    return (
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-white/40" data-slot={side}>
        {slot.kind === 'hidden' ? <Lock size={12} /> : <span className="h-2.5 w-2.5 rounded-full border border-white/20" />}
        <span className="truncate italic">{slot.kind === 'hidden' ? 'Qualifié caché' : 'À déterminer'}</span>
      </div>
    );
  }
  const { entrant } = slot;
  return (
    <div className={`flex items-center gap-2 px-2.5 py-1.5 text-sm ${winner === false ? 'opacity-45' : ''}`} data-slot={side}>
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: entrant.car.primary }} />
      <span className={`min-w-0 flex-1 truncate ${entrant.isMe ? 'font-bold text-glow-cyan' : winner ? 'font-bold' : 'font-medium'}`}>
        {entrant.isBot ? '🤖 ' : ''}
        {entrant.name}
      </span>
      {wins !== undefined && <span className={`tabular-nums ${winner ? 'font-black' : 'text-white/60'}`}>{wins}</span>}
    </div>
  );
}

function MatchCard({ match, onOpen }: { match: KickoffMatchView; onOpen: (match: KickoffMatchView) => void }) {
  const clickable = match.state !== 'scheduled' && match.watchable;
  const status =
    match.state === 'unseen' ? (
      <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-300">
        <Play size={11} /> À regarder
      </span>
    ) : match.state === 'revealed' ? (
      <span className="text-[11px] font-semibold text-white/40">Vu</span>
    ) : null;

  return (
    <button
      type="button"
      onClick={() => clickable && onOpen(match)}
      disabled={!clickable}
      data-testid={`kickoff-match-${match.id}`}
      data-state={match.state}
      title={match.state === 'unseen' && !match.watchable ? 'Regarde d’abord les matchs précédents' : undefined}
      className={`w-full overflow-hidden rounded-xl border text-left transition ${
        match.mine ? 'border-glow-cyan/40' : 'border-white/10'
      } ${clickable ? 'bg-white/[0.05] hover:border-white/25 hover:bg-white/[0.08]' : 'cursor-default bg-white/[0.025]'}`}
    >
      <SlotLine side="a" slot={match.a} wins={match.wins?.[0]} winner={match.winner ? match.winner === 'a' : undefined} />
      <div className="h-px bg-white/5" />
      <SlotLine side="b" slot={match.b} wins={match.wins?.[1]} winner={match.winner ? match.winner === 'b' : undefined} />
      {status && <div className="border-t border-white/5 px-2.5 py-1">{status}</div>}
    </button>
  );
}

function RoundColumn({ round, onOpen }: { round: KickoffRoundView; onOpen: (match: KickoffMatchView, round: KickoffRoundView) => void }) {
  return (
    <div className="flex w-56 shrink-0 flex-col gap-2">
      <div className="px-1">
        <p className="text-sm font-bold">{round.name}</p>
        <p className="text-[11px] text-white/45">
          BO{round.bestOf} · {round.resolved ? 'joué' : dateLabel(round.resolvesAt)}
        </p>
      </div>
      <div className="flex flex-1 flex-col justify-around gap-2">
        {round.matches.map(match => (
          <MatchCard key={match.id} match={match} onOpen={selected => onOpen(selected, round)} />
        ))}
      </div>
    </div>
  );
}

export function BracketView({
  edition,
  antiSpoiler,
  onToggleSpoiler,
  onRevealAll,
  onOpen,
}: {
  edition: KickoffEditionView;
  antiSpoiler: boolean;
  onToggleSpoiler: (enabled: boolean) => void;
  onRevealAll: () => void;
  onOpen: (match: KickoffMatchView, round: KickoffRoundView) => void;
}) {
  const unseen = edition.rounds.flatMap(round => round.matches).filter(match => match.state === 'unseen').length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onToggleSpoiler(!antiSpoiler)}
          aria-pressed={antiSpoiler}
          data-testid="kickoff-spoiler-toggle"
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
            antiSpoiler ? 'border-glow-cyan/40 bg-glow-cyan/10 text-glow-cyan' : 'border-white/10 bg-white/[0.04] text-white/70'
          }`}
        >
          {antiSpoiler ? <EyeOff size={14} /> : <Eye size={14} />} Anti-spoiler {antiSpoiler ? 'activé' : 'désactivé'}
        </button>
        {antiSpoiler && unseen > 0 && (
          <>
            <Badge className="text-amber-300">{unseen} à regarder</Badge>
            <button type="button" onClick={onRevealAll} className="text-xs font-semibold text-white/50 underline-offset-2 hover:text-white hover:underline">
              Tout révéler
            </button>
          </>
        )}
      </div>
      <div className="-mx-1 overflow-x-auto px-1 pb-2" data-testid="kickoff-bracket">
        <div className="flex min-w-max gap-3">
          {edition.rounds.map(round => (
            <RoundColumn key={round.index} round={round} onOpen={onOpen} />
          ))}
        </div>
      </div>
    </div>
  );
}
