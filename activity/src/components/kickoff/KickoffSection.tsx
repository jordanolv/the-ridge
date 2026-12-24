import { CalendarClock, Gauge, ListOrdered, Trophy, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { KickoffEditionView, KickoffMatchView, KickoffProfileInput, KickoffSummary } from '../../../../src/features/kickoff/kickoff.types';
import { useBranding } from '../../lib/branding';
import { fetchKickoff, registerKickoff, revealKickoff, saveKickoffProfile, setKickoffSpoiler, type RevealTarget } from '../../lib/kickoff-api';
import { focusedTab, matchFocus, type KickoffFocus, type KickoffTab } from '../../lib/kickoff-focus';
import type { Session } from '../../lib/session';
import { useResource } from '../../lib/use-resource';
import { Badge, Card, LoadFailure, Segmented, Skeleton } from '../ui';
import { BracketView } from './BracketView';
import { CarSprite } from './CarSprite';
import { KickoffLeaderboards } from './KickoffLeaderboards';
import { MatchViewer } from './MatchViewer';
import { PilotBuilder, type BuilderAction } from './PilotBuilder';

type Tab = KickoffTab;

const dateLabel = (iso: string) => new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const STATUS_LABEL: Record<KickoffEditionView['status'], string> = {
  registration: 'Inscriptions ouvertes',
  running: 'En cours',
  awards: 'Finale jouée',
  finished: 'Terminée',
  cancelled: 'Annulée',
};

function nextStepLabel(edition: KickoffEditionView): string | null {
  if (!edition.nextEventAt) return null;
  if (edition.status === 'registration') return `Clôture des inscriptions ${dateLabel(edition.nextEventAt)}`;
  if (edition.status === 'awards') return `Remise des prix ${dateLabel(edition.nextEventAt)}`;
  return `Prochains matchs ${dateLabel(edition.nextEventAt)}`;
}

function defaultTab(summary: KickoffSummary): Tab {
  const status = summary.edition?.status;
  if (status === 'running' || status === 'awards') return 'tableau';
  if (status === 'finished') return 'classements';
  return 'pilote';
}

function EditionBanner({ summary, busy, onRegistration }: { summary: KickoffSummary; busy: boolean; onRegistration: (action: 'join' | 'leave') => void }) {
  const { currencySymbol } = useBranding();
  const { edition, me } = summary;
  const live = edition && edition.status !== 'cancelled';

  if (!live) {
    return (
      <Card className="flex flex-col gap-2" delay={0}>
        <p className="text-lg font-black">🏆 Kickoff 1v1</p>
        <p className="text-sm text-white/60">Pas d’édition en cours. Prépare ton pilote : il sera prêt à s’inscrire dès l’annonce de la prochaine.</p>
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
          <p className="text-xl font-black" data-testid="kickoff-title">
            🏆 Kickoff 1v1 · Édition #{edition.number}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            <Badge className={open ? 'text-emerald-300' : 'text-glow-cyan'}>{STATUS_LABEL[edition.status]}</Badge>
            <Badge>
              <Users size={12} /> {edition.status === 'registration' ? edition.entrants.length : edition.entrants.filter(entrant => !entrant.isBot).length} / {edition.config.bracketSize}
            </Badge>
            <Badge>
              <Trophy size={12} /> {edition.rewards.champion} · {edition.rewards.finalist} · {edition.rewards.semifinalist} {currencySymbol}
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
            data-testid="kickoff-registration"
            className={`rounded-xl px-4 py-2 text-sm font-bold transition disabled:opacity-40 ${
              me.registered ? 'border border-white/15 text-white/75 hover:bg-white/5' : 'bg-gradient-to-r from-glow-cyan to-glow-violet text-slate-950'
            }`}
          >
            {me.registered ? 'Me désinscrire' : 'M’inscrire'}
          </button>
        )}
      </div>
      {open && me.registered && <p className="mt-3 text-sm font-semibold text-emerald-300">✅ Tu es inscrit. Ton pilote jouera seul : reviens chaque jour voir ses matchs.</p>}
    </Card>
  );
}

function Registered({ edition }: { edition: KickoffEditionView }) {
  return (
    <Card>
      <p className="mb-3 text-sm text-white/60">
        Le Swiss sera tiré {dateLabel(edition.startsAt)} et complété par des bots. Inscrits pour l’instant :
      </p>
      {edition.entrants.length === 0 ? (
        <p className="text-sm text-white/45">Personne… pour l’instant.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {edition.entrants.map(entrant => (
            <div key={entrant.id} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-2 py-1.5">
              <CarSprite car={entrant.car} size={36} />
              <span className={`truncate text-sm ${entrant.isMe ? 'font-bold text-glow-cyan' : 'font-medium'}`}>{entrant.name}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

type Viewing = { editionId: string; matchId: string; revealed: boolean };

const viewingOf = (editionId: string, match: KickoffMatchView): Viewing => ({ editionId, matchId: match.id, revealed: match.state === 'revealed' });

export function KickoffSection({ session, focus, onFocusUsed }: { session: Session; focus?: KickoffFocus; onFocusUsed?: () => void }) {
  const load = useCallback(() => fetchKickoff(session), [session]);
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
    if (target.kind === 'locked') setNotice({ tone: 'error', text: 'Ce match se débloque quand tu as vu les matchs précédents de ses pilotes.' });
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
    <p className="text-sm font-semibold text-white/60" data-testid="kickoff-past-board">
      Édition #{board.number} · terminée
    </p>
  );
  const canJoin = edition?.status === 'registration' && !me.registered;

  const submitProfile = (input: KickoffProfileInput, action: BuilderAction) =>
    run(async () => {
      await saveKickoffProfile(session, input);
      if (action === 'save-and-join') await registerKickoff(session, 'join');
    }, action === 'save-and-join' ? 'Pilote enregistré, tu es inscrit !' : 'Pilote enregistré.');

  const reveal = (target: RevealTarget) => run(() => revealKickoff(session, target));

  return (
    <div className="flex flex-col gap-4" data-testid="kickoff-section">
      <EditionBanner
        summary={summary}
        busy={busy}
        onRegistration={action => run(() => registerKickoff(session, action), action === 'join' ? 'Inscription confirmée.' : 'Désinscription faite.')}
      />

      {notice && (
        <p role="status" className={`rounded-xl px-3 py-2 text-sm font-semibold ${notice.tone === 'ok' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-rose-400/10 text-rose-300'}`}>
          {notice.text}
        </p>
      )}

      <div className="max-w-full overflow-x-auto pb-1">
        <Segmented<Tab>
          value={current}
          onChange={setTab}
          options={[
            { id: 'pilote', label: <><Gauge size={14} /> Mon pilote</> },
            { id: 'tableau', label: <><ListOrdered size={14} /> Tableau</> },
            { id: 'classements', label: <><Trophy size={14} /> Classements</> },
          ]}
        />
      </div>

      <div key={current} className="animate-fade-in">
        {current === 'pilote' && <PilotBuilder profile={me.profile} name={me.profile?.name ?? me.defaultName} canJoin={canJoin} busy={busy} onSubmit={submitProfile} />}
        {current === 'tableau' && (
          <div className="flex flex-col gap-4">
            {edition?.status === 'registration' && <Registered edition={edition} />}
            {board && board.schedule.length > 0 ? (
              <>
                {pastBoard}
                <BracketView
                  edition={board}
                  antiSpoiler={me.antiSpoiler}
                  onToggleSpoiler={enabled => run(() => setKickoffSpoiler(session, enabled))}
                  onRevealAll={() => reveal({ all: true, editionId: board.id })}
                  onOpen={match => setViewing(viewingOf(board.id, match))}
                />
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
            <KickoffLeaderboards boards={summary.leaderboards} hallOfFame={summary.hallOfFame} onRevealFinal={editionId => reveal({ finalOf: editionId })} />
          </div>
        )}
      </div>

      {viewing && (
        <MatchViewer
          session={session}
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
