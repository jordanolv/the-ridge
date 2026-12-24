import { Eye, EyeOff, Lock, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ArenaEditionView, ArenaMatchView, ArenaPhaseView, ArenaRoundView, ArenaSectionView, ArenaSlotView, ArenaStandingView } from '../../../../src/features/arena/arena.types';
import { editionMatches } from '../../lib/arena-focus';
import { Badge } from '../ui';
import type { ArenaModuleView } from './modules/module';

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type OpenMatch = (match: ArenaMatchView) => void;
type Module = ArenaModuleView | null;

function EntrantDot({ module, profile, className }: { module: Module; profile: unknown; className: string }) {
  return <span className={`shrink-0 rounded-full ${className}`} style={{ background: module?.color(profile) ?? 'rgba(255,255,255,0.4)' }} />;
}

function SlotLine({ slot, wins, winner, side, module }: { slot: ArenaSlotView; wins?: number; winner?: boolean; side: 'a' | 'b'; module: Module }) {
  if (slot.kind !== 'entrant') {
    return (
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-white/40" data-slot={side}>
        {slot.kind === 'hidden' ? <Lock size={12} /> : <span className="h-2.5 w-2.5 rounded-full border border-white/20" />}
        <span className="truncate italic">{slot.kind === 'hidden' ? 'Qualifié caché' : slot.from}</span>
      </div>
    );
  }
  const { entrant } = slot;
  return (
    <div className={`flex items-center gap-2 px-2.5 py-1.5 text-sm ${winner === false ? 'opacity-45' : ''}`} data-slot={side}>
      <EntrantDot module={module} profile={entrant.profile} className="h-2.5 w-2.5" />
      <span className={`min-w-0 flex-1 truncate ${entrant.isMe ? 'font-bold text-glow-cyan' : winner ? 'font-bold' : 'font-medium'}`}>
        {entrant.isBot ? '🤖 ' : ''}
        {entrant.name}
      </span>
      {wins !== undefined && <span className={`tabular-nums ${winner ? 'font-black' : 'text-white/60'}`}>{wins}</span>}
    </div>
  );
}

function MatchStatus({ match }: { match: ArenaMatchView }) {
  if (match.state === 'unseen') {
    return (
      <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-300">
        <Play size={11} /> À regarder
      </span>
    );
  }
  if (match.state === 'revealed') return <span className="text-[11px] font-semibold text-white/40">Vu</span>;
  if (match.bye) return <span className="text-[11px] font-semibold text-white/40">Exempté</span>;
  if (match.state === 'skipped') return <span className="text-[11px] font-semibold text-white/40">Pas de reset : le vainqueur upper est sacré</span>;
  return null;
}

function MatchCard({ match, onOpen, module }: { match: ArenaMatchView; onOpen: OpenMatch; module: Module }) {
  const clickable = (match.state === 'unseen' || match.state === 'revealed') && match.watchable && !match.bye;
  return (
    <button
      type="button"
      onClick={() => clickable && onOpen(match)}
      disabled={!clickable}
      data-testid={`arena-match-${match.id}`}
      data-state={match.state}
      title={match.state === 'unseen' && !match.watchable ? 'Regarde d’abord les matchs précédents' : undefined}
      className={`w-full overflow-hidden rounded-xl border text-left transition ${
        match.mine ? 'border-glow-cyan/40' : 'border-white/10'
      } ${clickable ? 'bg-white/[0.05] hover:border-white/25 hover:bg-white/[0.08]' : 'cursor-default bg-white/[0.025]'}`}
    >
      <SlotLine side="a" slot={match.a} wins={match.bye ? undefined : match.wins?.[0]} winner={match.winner && !match.bye ? match.winner === 'a' : undefined} module={module} />
      <div className="h-px bg-white/5" />
      <SlotLine side="b" slot={match.b} wins={match.bye ? undefined : match.wins?.[1]} winner={match.winner && !match.bye ? match.winner === 'b' : undefined} module={module} />
      <div className="flex items-center justify-between gap-2 border-t border-white/5 px-2.5 py-1">
        <MatchStatus match={match} />
        <span className="ml-auto text-[10px] font-bold uppercase tracking-wide text-white/30">{match.code}</span>
      </div>
    </button>
  );
}

function RoundHeader({ round }: { round: ArenaRoundView }) {
  return (
    <div className="px-1">
      <p className="text-sm font-bold">{round.name}</p>
      <p className="text-[11px] text-white/45">
        BO{round.bestOf} · {round.resolved ? 'joué' : round.resolvesAt ? dateLabel(round.resolvesAt) : 'à venir'}
      </p>
    </div>
  );
}

function Placeholder({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-white/10 px-2.5 py-3 text-center text-xs text-white/40">{children}</p>;
}

function RankingRound({ round, sectionKey, onOpen, module }: { round: ArenaRoundView; sectionKey: string; onOpen: OpenMatch; module: Module }) {
  const pools = new Map<string, ArenaMatchView[]>();
  for (const match of round.matches) pools.set(match.pool ?? '', [...(pools.get(match.pool ?? '') ?? []), match]);
  const pooled = round.stage === 'swiss';
  const ordered = [...pools.entries()].sort(([left], [right]) => (left === '' ? 1 : right === '' ? -1 : right.localeCompare(left)));
  return (
    <div className="flex w-56 shrink-0 flex-col gap-2" data-testid={`arena-round-${sectionKey}-${round.index}`}>
      <RoundHeader round={round} />
      {ordered.map(([pool, matches]) => (
        <div key={pool || 'caches'} className="flex flex-col gap-1.5">
          {pooled && <p className="px-1 text-[11px] font-bold uppercase tracking-wide text-white/45">{pool ? `Bilan ${pool}` : 'Bilan caché'}</p>}
          {matches.map(match => (
            <MatchCard key={match.id} match={match} onOpen={onOpen} module={module} />
          ))}
        </div>
      ))}
      {round.concealed && <Placeholder>🔒 Appariements cachés : regarde d’abord le tour précédent</Placeholder>}
      {round.matches.length === 0 && !round.concealed && <Placeholder>{pooled ? 'Appariés d’après les bilans du tour précédent' : 'À venir'}</Placeholder>}
    </div>
  );
}

const STANDING_TONE: Record<ArenaStandingView['status'], string> = {
  qualified: 'border-emerald-400/30 bg-emerald-400/10',
  eliminated: 'border-white/5 bg-white/[0.02] opacity-50',
  active: 'border-white/10 bg-white/[0.04]',
};

function Standings({ standings, module, sectionKey }: { standings: ArenaStandingView[]; module: Module; sectionKey: string }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" data-testid={`arena-standings-${sectionKey}`}>
      {standings.map(standing => (
        <div key={standing.entrant.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1 text-xs ${STANDING_TONE[standing.status]}`}>
          <EntrantDot module={module} profile={standing.entrant.profile} className="h-2 w-2" />
          <span className={`min-w-0 flex-1 truncate ${standing.entrant.isMe ? 'font-bold text-glow-cyan' : 'font-medium'}`}>
            {standing.entrant.isBot ? '🤖 ' : ''}
            {standing.entrant.name}
          </span>
          {standing.behind && <EyeOff size={11} className="shrink-0 text-amber-300/80" aria-label="Bilan à jour après tes replays" />}
          <span className="font-black tabular-nums">
            {standing.wins}-{standing.losses}
          </span>
        </div>
      ))}
    </div>
  );
}

function RankingSection({ section, onOpen, module, titled }: { section: ArenaSectionView; onOpen: OpenMatch; module: Module; titled: boolean }) {
  return (
    <div className="flex flex-col gap-3" data-testid={`arena-section-${section.key}`}>
      {titled && <p className="text-xs font-bold uppercase tracking-wide text-white/50">{section.title}</p>}
      {section.standings && <Standings standings={section.standings} module={module} sectionKey={section.key} />}
      <div className="-mx-1 overflow-x-auto px-1 pb-2">
        <div className="flex min-w-max gap-3">
          {section.rounds.map(round => (
            <RankingRound key={round.index} round={round} sectionKey={section.key} onOpen={onOpen} module={module} />
          ))}
        </div>
      </div>
    </div>
  );
}

function BracketSection({ section, onOpen, module }: { section: ArenaSectionView; onOpen: OpenMatch; module: Module }) {
  if (section.rounds.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid={`arena-section-${section.key}`}>
      <p className="text-xs font-bold uppercase tracking-wide text-white/50">{section.title}</p>
      <div className="-mx-1 overflow-x-auto px-1 pb-2">
        <div className="flex min-w-max gap-3">
          {section.rounds.map(round => (
            <div key={`${round.stage}-${round.index}`} className="flex w-56 shrink-0 flex-col gap-2">
              <RoundHeader round={round} />
              <div className="flex flex-1 flex-col justify-around gap-2">
                {round.matches.map(match => (
                  <MatchCard key={match.id} match={match} onOpen={onOpen} module={module} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PhaseCard({ phase, onOpen, module, settingsSummary }: { phase: ArenaPhaseView; onOpen: OpenMatch; module: Module; settingsSummary: string[] }) {
  const titled = phase.sections.length > 1;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3" data-testid={`arena-phase-${phase.index}`} data-kind={phase.kind}>
      <div>
        <p className="font-bold">{phase.name}</p>
        <p className="text-xs text-white/50">{[phase.summary, ...settingsSummary].join(' · ')}</p>
      </div>
      {phase.sections.map(section =>
        section.layout === 'bracket' ? (
          <BracketSection key={section.key} section={section} onOpen={onOpen} module={module} />
        ) : (
          <RankingSection key={section.key} section={section} onOpen={onOpen} module={module} titled={titled} />
        ),
      )}
    </section>
  );
}

export function BracketView({
  edition,
  module,
  antiSpoiler,
  onToggleSpoiler,
  onRevealAll,
  onOpen,
}: {
  edition: ArenaEditionView;
  module: Module;
  antiSpoiler: boolean;
  onToggleSpoiler: (enabled: boolean) => void;
  onRevealAll: () => void;
  onOpen: OpenMatch;
}) {
  const unseen = editionMatches(edition).filter(match => match.state === 'unseen').length;
  return (
    <div className="flex flex-col gap-4" data-testid="arena-bracket">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onToggleSpoiler(!antiSpoiler)}
          aria-pressed={antiSpoiler}
          data-testid="arena-spoiler-toggle"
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

      {edition.phases.map(phase => (
        <PhaseCard key={phase.index} phase={phase} onOpen={onOpen} module={module} settingsSummary={phase.index === 0 ? edition.settingsSummary : []} />
      ))}
    </div>
  );
}
