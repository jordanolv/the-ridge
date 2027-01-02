import { CalendarClock, Gauge, ListOrdered, Trophy, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ArenaEditionView, ArenaMatchView, ArenaSummary } from '../../../../src/features/arena/arena.types';
import { podiumSize } from '../../../../src/features/arena/formats/phases';
import { concealArena, fetchArena, registerArena, revealArena, saveArenaProfile, setArenaSpoiler, type RevealTarget } from '../../lib/arena-api';
import { editionMatches, focusedTab, matchFocus, type ArenaFocus, type ArenaTab } from '../../lib/arena-focus';
import { useBranding } from '../../lib/branding';
import type { Session } from '../../lib/session';
import { useResource } from '../../lib/use-resource';
import { Badge, Card, LoadFailure, Segmented, Skeleton } from '../ui';
import { ArenaLeaderboards } from './ArenaLeaderboards';
import { BracketView } from './BracketView';
import { MatchViewer } from './MatchViewer';
import type { ArenaModuleView, ProfileAction } from './modules/module';
import { SpoilerBar } from './SpoilerBar';

type Tab = ArenaTab;

const capitalized = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

const dateLabel = (iso: string) => new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const STATUS_LABEL: Record<ArenaEditionView['status'], string> = {
  registration: 'Inscriptions ouvertes',
  running: 'En cours',
  awards: 'Finale jouée',
  finished: 'Terminée',
  cancelled: 'Annulée',
};

function nextStepLabel(edition: ArenaEditionView): string | null {
  if (!edition.nextEventAt) return null;
  if (edition.status === 'registration') return `Clôture des inscriptions ${dateLabel(edition.nextEventAt)}`;
  if (edition.status === 'awards') return `Remise des prix ${dateLabel(edition.nextEventAt)}`;
  return `Prochains matchs ${dateLabel(edition.nextEventAt)}`;
}

function defaultTab(summary: ArenaSummary): Tab {
  const status = summary.edition?.status;
  if (status === 'running' || status === 'awards') return 'tableau';
  if (status === 'finished') return 'classements';
  return 'profil';
}

function EditionBanner({ summary, busy, onRegistration }: { summary: ArenaSummary; busy: boolean; onRegistration: (action: 'join' | 'leave') => void }) {
  const { currencySymbol } = useBranding();
  const { edition, me, discipline } = summary;
  const title = `${discipline.emoji} ${discipline.name}`;
  const live = edition && edition.status !== 'cancelled';

  if (!live) {
    return (
      <Card className="flex flex-col gap-2" delay={0}>
        <p className="text-lg font-black">🏆 {title}</p>
        <p className="text-sm text-white/60">
          Pas d’édition en cours. Prépare ton {discipline.participant.one} : il sera prêt à s’inscrire dès l’annonce de la prochaine.
        </p>
      </Card>
    );
  }

  const next = nextStepLabel(edition);
  const open = edition.status === 'registration';
  return (
    <Card className="relative overflow-hidden" delay={0}>
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-orange-400/15 blur-3xl" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xl font-black" data-testid="arena-title">
            🏆 {title} · Édition #{edition.number}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            <Badge className={open ? 'text-emerald-300' : 'text-glow-cyan'}>{STATUS_LABEL[edition.status]}</Badge>
            <Badge>
              <Users size={12} /> {edition.status === 'registration' ? edition.entrants.length : edition.entrants.filter(entrant => !entrant.isBot).length} / {edition.size}
            </Badge>
            <Badge>
              <Trophy size={12} /> {edition.rewards.champion} · {edition.rewards.finalist}{podiumSize(edition) >= 3 && ` · ${edition.rewards.semifinalist}`} {currencySymbol}
            </Badge>
          </div>
          {next && (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-white/65">
              <CalendarClock size={14} /> {next}
            </p>
          )}
        </div>
        {open && me.profile && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRegistration(me.registered ? 'leave' : 'join')}
            data-testid="arena-registration"
            className={`rounded-xl px-4 py-2 text-sm font-bold transition disabled:opacity-40 ${
              me.registered ? 'border border-white/15 text-white/75 hover:bg-white/5' : 'bg-gradient-to-r from-glow-cyan to-glow-violet text-slate-950'
            }`}
          >
            {me.registered ? 'Me désinscrire' : 'M’inscrire'}
          </button>
        )}
      </div>
      {open && me.registered && <p className="mt-3 text-sm font-semibold text-emerald-300">✅ Tu es inscrit. Ton {discipline.participant.one} jouera seul : reviens chaque jour voir ses matchs.</p>}
    </Card>
  );
}

function Registered({ edition, module }: { edition: ArenaEditionView; module: ArenaModuleView | null }) {
  return (
    <Card>
      <p className="mb-3 text-sm text-white/60">{edition.formatSummary}</p>
      <p className="mb-3 text-sm text-white/60">Le tirage se fera {dateLabel(edition.startsAt)}{edition.fillBots === false ? ' sans bots, dès 2 inscrits. Le format s’adaptera au nombre d’inscrits' : ', complété par des bots'}. Inscrits pour l’instant :</p>
      {edition.entrants.length === 0 ? (
        <p className="text-sm text-white/45">Personne… pour l’instant.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {edition.entrants.map(entrant => (
            <div key={entrant.id} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-2 py-1.5">
              {module && <module.Avatar profile={entrant.profile} size={36} />}
              <span className={`truncate text-sm ${entrant.isMe ? 'font-bold text-glow-cyan' : 'font-medium'}`}>{entrant.name}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

type Viewing = { editionId: string; matchId: string; revealed: boolean };

const viewingOf = (editionId: string, match: ArenaMatchView): Viewing => ({ editionId, matchId: match.id, revealed: match.state === 'revealed' });

export interface ArenaSectionProps {
  session: Session;
  discipline: string;
  module: ArenaModuleView | null;
  focus?: ArenaFocus;
  onFocusUsed?: () => void;
}

export function ArenaSection({ session, discipline, module, focus, onFocusUsed }: ArenaSectionProps) {
  const load = useCallback(() => fetchArena(session, discipline), [session, discipline]);
  const { resource, reload } = useResource(load);
  const [tab, setTab] = useState<Tab | null>(() => focusedTab(focus));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [viewing, setViewing] = useState<Viewing | null>(null);

  useEffect(() => {
    const wanted = focusedTab(focus);
    if (wanted) setTab(wanted);
  }, [focus]);

  useEffect(() => {
    if (!focus || resource.status !== 'ready') return;
    onFocusUsed?.();
    const target = matchFocus(focus, resource.data.board);
    if (target.kind === 'open') setViewing({ editionId: target.editionId, matchId: target.matchId, revealed: target.revealed });
    if (target.kind === 'locked') setNotice({ tone: 'error', text: 'Ce match se débloque quand tu as vu les matchs précédents de ses participants.' });
    if (target.kind === 'skipped') setNotice({ tone: 'ok', text: 'Pas de reset : la grande finale a suffi.' });
  }, [focus, resource, onFocusUsed]);

  const run = useCallback(
    async (action: () => Promise<unknown>, success?: string) => {
      setBusy(true);
      setNotice(null);
      try {
        await action();
        if (success) setNotice({ tone: 'ok', text: success });
        reload();
      } catch (error) {
        setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Action impossible.' });
      } finally {
        setBusy(false);
      }
    },
    [reload],
  );

  if (resource.status === 'loading') return <Skeleton className="h-72" />;
  if (resource.status === 'error') return <LoadFailure onRetry={reload} />;

  const summary = resource.data;
  const { edition, board, me } = summary;
  const current = tab ?? defaultTab(summary);
  const pastBoard = board && board.id !== edition?.id && (
    <p className="text-sm font-semibold text-white/60" data-testid="arena-past-board">
      Édition #{board.number} · terminée
    </p>
  );
  const canJoin = edition?.status === 'registration' && !me.registered;

  const saved = `${capitalized(summary.discipline.participant.one)} enregistré`;
  const submitProfile = (input: unknown, action: ProfileAction) =>
    run(async () => {
      await saveArenaProfile(session, discipline, input);
      if (action === 'save-and-join') await registerArena(session, discipline, 'join');
    }, action === 'save-and-join' ? `${saved}, tu es inscrit !` : `${saved}.`);

  const reveal = (target: RevealTarget) => run(() => revealArena(session, discipline, target));
  const played = board ? editionMatches(board) : [];

  return (
    <div className="flex flex-col gap-4" data-testid="arena-section">
      <EditionBanner
        summary={summary}
        busy={busy}
        onRegistration={action => run(() => registerArena(session, discipline, action), action === 'join' ? 'Inscription confirmée.' : 'Désinscription faite.')}
      />

      {notice && (
        <p role="status" className={`rounded-xl px-3 py-2 text-sm font-semibold ${notice.tone === 'ok' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-rose-400/10 text-rose-300'}`}>
          {notice.text}
        </p>
      )}

      {board && board.schedule.length > 0 && (
        <SpoilerBar
          antiSpoiler={me.antiSpoiler}
          revealed={played.filter(match => match.state === 'revealed').length}
          unseen={played.filter(match => match.state === 'unseen').length}
          busy={busy}
          onToggle={enabled => run(() => setArenaSpoiler(session, discipline, enabled))}
          onRevealAll={() => reveal({ all: true, editionId: board.id })}
          onConceal={() => run(() => concealArena(session, discipline, board.id))}
        />
      )}

      <div className="max-w-full overflow-x-auto pb-1">
        <Segmented<Tab>
          value={current}
          onChange={setTab}
          options={[
            { id: 'tableau', label: <><ListOrdered size={14} /> Tableau</> },
            { id: 'classements', label: <><Trophy size={14} /> Classements</> },
            { id: 'profil', label: <><Gauge size={14} /> {summary.discipline.profileTab}</> },
          ]}
        />
      </div>

      <div key={current} className="animate-fade-in">
        {current === 'profil' &&
          (module ? (
            <module.ProfileEditor profile={me.profile} name={me.profile?.name ?? me.defaultName} canJoin={canJoin} busy={busy} onSubmit={submitProfile} />
          ) : (
            <Card>
              <p className="text-sm text-white/55">Cette discipline n’est pas encore disponible dans l’Activity.</p>
            </Card>
          ))}
        {current === 'tableau' && (
          <div className="flex flex-col gap-4">
            {edition?.status === 'registration' && <Registered edition={edition} module={module} />}
            {board && board.schedule.length > 0 ? (
              <>
                {pastBoard}
                <BracketView edition={board} module={module} antiSpoiler={me.antiSpoiler} onOpen={match => setViewing(viewingOf(board.id, match))} />
              </>
            ) : (
              edition?.status !== 'registration' && (
                <Card>
                  <p className="text-sm text-white/55">Aucun tableau à afficher.</p>
                </Card>
              )
            )}
          </div>
        )}
        {current === 'classements' && (
          <div className="flex flex-col gap-4">
            {summary.leaderboards && pastBoard}
            <ArenaLeaderboards places={board ? podiumSize(board) : 0} boards={summary.leaderboards} hallOfFame={summary.hallOfFame} module={module} onRevealFinal={editionId => reveal({ finalOf: editionId })} />
          </div>
        )}
      </div>

      {viewing && module && (
        <MatchViewer
          session={session}
          discipline={summary.discipline}
          module={module}
          editionId={viewing.editionId}
          matchId={viewing.matchId}
          revealed={viewing.revealed}
          onClose={() => setViewing(null)}
          onRevealed={reload}
        />
      )}
    </div>
  );
}
