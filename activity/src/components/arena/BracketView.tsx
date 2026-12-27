import { Lock, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ArenaEditionView, ArenaMatchView, ArenaPhaseView, ArenaRoundView, ArenaSectionView, ArenaSlotView } from '../../../../src/features/arena/arena.types';
import { bracketLayout, focusedRound, roundProgress } from '../../lib/arena-board';
import { useElementWidth } from '../../lib/use-element-width';
import type { ArenaModuleView } from './modules/module';
import { StandingsTable } from './StandingsTable';

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type OpenMatch = (match: ArenaMatchView) => void;
type Module = ArenaModuleView | null;

interface BoardContext {
  module: Module;
  antiSpoiler: boolean;
  onOpen: OpenMatch;
}

function EntrantDot({ module, profile }: { module: Module; profile: unknown }) {
  return <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: module?.color(profile) ?? 'rgba(255,255,255,0.4)' }} />;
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
      <EntrantDot module={module} profile={entrant.profile} />
      <span className={`min-w-0 flex-1 truncate ${entrant.isMe ? 'font-bold text-glow-cyan' : winner ? 'font-bold' : 'font-medium'}`}>
        {entrant.isBot ? '🤖 ' : ''}
        {entrant.name}
      </span>
      {wins !== undefined && <span className={`tabular-nums ${winner ? 'font-black' : 'text-white/60'}`}>{wins}</span>}
    </div>
  );
}

function MatchStatus({ match, antiSpoiler }: { match: ArenaMatchView; antiSpoiler: boolean }) {
  if (match.state === 'unseen') {
    return (
      <span className="flex items-center gap-1 text-[11px] font-semibold text-amber-300">
        <Play size={11} /> {match.watchable ? 'Masqué · à regarder' : 'Masqué'}
      </span>
    );
  }
  if (match.state === 'revealed') return antiSpoiler ? <span className="text-[11px] font-semibold text-white/40">Révélé</span> : null;
  if (match.bye) return <span className="text-[11px] font-semibold text-white/40">Exempté</span>;
  if (match.state === 'skipped') return <span className="text-[11px] font-semibold text-white/40">Pas de reset : le vainqueur upper est sacré</span>;
  return null;
}

function MatchCard({ match, context }: { match: ArenaMatchView; context: BoardContext }) {
  const clickable = (match.state === 'unseen' || match.state === 'revealed') && match.watchable && !match.bye;
  const winner = (side: 'a' | 'b') => (match.winner && !match.bye ? match.winner === side : undefined);
  return (
    <button
      type="button"
      onClick={() => clickable && context.onOpen(match)}
      disabled={!clickable}
      data-testid={`arena-match-${match.id}`}
      data-state={match.state}
      title={match.state === 'unseen' && !match.watchable ? 'Regarde d’abord les matchs précédents' : undefined}
      className={`w-full min-w-0 overflow-hidden rounded-xl border text-left transition ${match.mine ? 'border-glow-cyan/40' : 'border-white/10'} ${
        clickable ? 'bg-white/[0.05] hover:border-white/25 hover:bg-white/[0.08]' : 'cursor-default bg-white/[0.025]'
      }`}
    >
      <SlotLine side="a" slot={match.a} wins={match.bye ? undefined : match.wins?.[0]} winner={winner('a')} module={context.module} />
      <div className="h-px bg-white/5" />
      <SlotLine side="b" slot={match.b} wins={match.bye ? undefined : match.wins?.[1]} winner={winner('b')} module={context.module} />
      <div className="flex items-center justify-between gap-2 border-t border-white/5 px-2.5 py-1">
        <MatchStatus match={match} antiSpoiler={context.antiSpoiler} />
        <span className="ml-auto text-[10px] font-bold uppercase tracking-wide text-white/30">{match.code}</span>
      </div>
    </button>
  );
}

function ProgressChip({ round }: { round: ArenaRoundView }) {
  const progress = roundProgress(round);
  if (progress.kind === 'unseen') return <span className="rounded-full bg-amber-300/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">{progress.count} à regarder</span>;
  if (progress.kind === 'played') return <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/45">Jouée</span>;
  return <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-bold text-white/45">À venir</span>;
}

function RoundHeader({ round, chip = false }: { round: ArenaRoundView; chip?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-2 px-1">
      <div className="min-w-0">
        <p className="truncate text-sm font-bold">{round.name}</p>
        <p className="text-[11px] text-white/45">
          BO{round.bestOf} · {round.resolvesAt ? dateLabel(round.resolvesAt) : 'date à venir'}
        </p>
      </div>
      {chip && <ProgressChip round={round} />}
    </div>
  );
}

function Placeholder({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-white/10 px-2.5 py-3 text-center text-xs text-white/40">{children}</p>;
}

function RoundCard({ round, sectionKey, focused, context }: { round: ArenaRoundView; sectionKey: string; focused: boolean; context: BoardContext }) {
  const pooled = round.stage === 'swiss';
  const pools = new Map<string, ArenaMatchView[]>();
  for (const match of round.matches) pools.set(match.pool ?? '', [...(pools.get(match.pool ?? '') ?? []), match]);
  const ordered = [...pools.entries()].sort(([left], [right]) => (left === '' ? 1 : right === '' ? -1 : right.localeCompare(left)));
  return (
    <section
      className={`flex min-w-0 flex-col gap-2 rounded-2xl border p-2.5 ${focused ? 'border-glow-cyan/35 bg-glow-cyan/[0.04]' : 'border-white/10 bg-white/[0.02]'}`}
      data-testid={`arena-round-${sectionKey}-${round.index}`}
      data-focused={focused || undefined}
    >
      <RoundHeader round={round} chip />
      {ordered.map(([pool, matches]) => (
        <div key={pool || 'caches'} className="flex flex-col gap-1.5">
          {pooled && <p className="px-1 text-[11px] font-bold uppercase tracking-wide text-white/45">{pool ? `Bilan ${pool}` : 'Bilan caché'}</p>}
          {matches.map(match => (
            <MatchCard key={match.id} match={match} context={context} />
          ))}
        </div>
      ))}
      {round.concealed && <Placeholder>🔒 Appariements cachés : regarde d’abord le tour précédent</Placeholder>}
      {round.matches.length === 0 && !round.concealed && <Placeholder>{pooled ? 'Appariés d’après les bilans du tour précédent' : 'À venir'}</Placeholder>}
    </section>
  );
}

function RankingSection({ section, titled, context }: { section: ArenaSectionView; titled: boolean; context: BoardContext }) {
  const focused = focusedRound(section.rounds);
  return (
    <div className="@container flex min-w-0 flex-col gap-3" data-testid={`arena-section-${section.key}`}>
      {titled && <p className="text-xs font-bold uppercase tracking-wide text-white/50">{section.title}</p>}
      <div className="grid min-w-0 items-start gap-4 @5xl:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
        <div className="min-w-0 @5xl:sticky @5xl:top-2">
          {section.standings ? (
            <StandingsTable standings={section.standings} table={section.table} module={context.module} sectionKey={section.key} />
          ) : (
            <Placeholder>Classement affiché dès que les participants de cette phase sont connus.</Placeholder>
          )}
        </div>
        <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3" data-testid={`arena-calendar-${section.key}`}>
          {section.rounds.map(round => (
            <RoundCard key={round.index} round={round} sectionKey={section.key} focused={round.index === focused} context={context} />
          ))}
        </div>
      </div>
    </div>
  );
}

function BracketSection({ section, context }: { section: ArenaSectionView; context: BoardContext }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  if (section.rounds.length === 0) return null;
  const layout = bracketLayout(width, section.rounds.length);
  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-2" data-testid={`arena-section-${section.key}`} data-layout={layout}>
      <p className="text-xs font-bold uppercase tracking-wide text-white/50">{section.title}</p>
      {layout === 'columns' ? (
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${section.rounds.length}, minmax(0, 1fr))` }}>
          {section.rounds.map(round => (
            <div key={`${round.stage}-${round.index}`} className="flex min-w-0 flex-col gap-2">
              <RoundHeader round={round} />
              <div className="flex flex-1 flex-col justify-around gap-2">
                {round.matches.map(match => (
                  <MatchCard key={match.id} match={match} context={context} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {section.rounds.map(round => (
            <div key={`${round.stage}-${round.index}`} className="flex flex-col gap-2">
              <RoundHeader round={round} chip />
              <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2">
                {round.matches.map(match => (
                  <MatchCard key={match.id} match={match} context={context} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const phaseAnchor = (edition: ArenaEditionView, phase: ArenaPhaseView) => `arena-phase-${edition.id}-${phase.index}`;

function PhaseCard({ edition, phase, context }: { edition: ArenaEditionView; phase: ArenaPhaseView; context: BoardContext }) {
  const titled = phase.sections.length > 1;
  const settings = phase.index === 0 ? edition.settingsSummary : [];
  return (
    <section
      id={phaseAnchor(edition, phase)}
      className="flex min-w-0 scroll-mt-4 flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-3 md:p-4"
      data-testid={`arena-phase-${phase.index}`}
      data-kind={phase.kind}
    >
      <div>
        <p className="font-bold">{phase.name}</p>
        <p className="text-xs text-white/50">{[phase.summary, ...settings].join(' · ')}</p>
      </div>
      {phase.sections.map(section =>
        section.layout === 'bracket' ? (
          <BracketSection key={section.key} section={section} context={context} />
        ) : (
          <RankingSection key={section.key} section={section} titled={titled} context={context} />
        ),
      )}
    </section>
  );
}

export function BracketView({ edition, module, antiSpoiler, onOpen }: { edition: ArenaEditionView; module: Module; antiSpoiler: boolean; onOpen: OpenMatch }) {
  const context: BoardContext = { module, antiSpoiler, onOpen };
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="arena-bracket">
      {edition.phases.length > 1 && (
        <nav className="flex flex-wrap gap-1.5" aria-label="Phases de l’édition">
          {edition.phases.map(phase => (
            <button
              key={phase.index}
              type="button"
              onClick={() => document.getElementById(phaseAnchor(edition, phase))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-semibold text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              {phase.index + 1}. {phase.name}
            </button>
          ))}
        </nav>
      )}
      {edition.phases.map(phase => (
        <PhaseCard key={phase.index} edition={edition} phase={phase} context={context} />
      ))}
    </div>
  );
}
