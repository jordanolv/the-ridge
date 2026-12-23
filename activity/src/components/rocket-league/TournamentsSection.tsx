import { AlertTriangle, CalendarClock, CheckCircle2, Lock, Repeat, Trophy, UserMinus, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import type {
  RlRegistrationResponse,
  RlTournamentAction,
  RlTournamentCard,
  RlTournamentSession,
} from '../../../../src/features/activity/rocket-league.types';
import { formatPartyDate, plural, timeUntil } from '../../lib/format';
import { Badge, Card } from '../ui';

const hourFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

function SessionRow({
  label,
  icon,
  session,
  myId,
}: {
  label: string;
  icon: ReactNode;
  session: RlTournamentSession;
  myId: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0" aria-hidden>{icon}</span>
          <span className="font-semibold text-white">{label}</span>
          <span className="text-sm font-semibold tabular-nums text-glow-cyan">{formatPartyDate(session.startsAt)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {session.open ? (
            <span className="rounded-full bg-white/8 px-2 py-0.5 text-[11px] font-medium text-white/70">
              {timeUntil(session.startsAt)}
            </span>
          ) : (
            <span className="rounded-full bg-white/8 px-2 py-0.5 text-[11px] font-medium text-white/45">
              Démarré
            </span>
          )}
          {session.joined && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
              <CheckCircle2 size={11} /> Inscrit
            </span>
          )}
        </div>
      </div>

      <p className="text-xs leading-relaxed text-white/65">
        <span className="font-semibold text-white/80">{plural(session.participants.length, 'inscrit')} :</span>{' '}
        {session.participants.length === 0
          ? '—'
          : session.participants.map((participant, index) => (
            <span key={participant.id}>
              {index > 0 && ', '}
              <span className={participant.id === myId ? 'font-semibold text-glow-violet' : undefined}>
                {participant.name}
              </span>
            </span>
          ))}
      </p>
    </div>
  );
}

function TournamentItem({
  tournament,
  myId,
  delay,
  onAction,
}: {
  tournament: RlTournamentCard;
  myId: string;
  delay: number;
  onAction: (tournamentId: string, action: RlTournamentAction) => Promise<RlRegistrationResponse>;
}) {
  const [pending, setPending] = useState<RlTournamentAction | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const run = async (action: RlTournamentAction) => {
    if (pending) return;
    setPending(action);
    setFeedback(null);
    try {
      const result = await onAction(tournament.id, action);
      if (!result.ok) setFeedback(result.message);
    } catch {
      setFeedback('Impossible de mettre à jour ton inscription. Réessaie dans un instant.');
    } finally {
      setPending(null);
    }
  };

  const onlySecondChanceOpen = !tournament.main.open && Boolean(tournament.secondChance?.open);

  return (
    <Card delay={delay} className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold tracking-tight">{tournament.title}</h3>
            <Badge className="text-white/75">{tournament.teamSize}v{tournament.teamSize}</Badge>
            {tournament.estimated && (
              <Badge className="border-amber-300/30 bg-amber-400/10 text-amber-200">
                <AlertTriangle size={12} /> Horaire estimé
              </Badge>
            )}
          </div>
          {onlySecondChanceOpen && tournament.secondChance && (
            <p className="mt-1 text-xs text-glow-cyan">
              Tournoi principal lancé — la seconde chance reste ouverte jusqu'à {hourFormat.format(tournament.secondChance.startsAt)}.
            </p>
          )}
        </div>
        {tournament.announced && (
          <Badge className="border-glow-cyan/25 bg-glow-cyan/10 text-glow-cyan">Annoncé sur Discord</Badge>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <SessionRow label="Tournoi" icon={<CheckCircle2 size={15} className="text-emerald-300" />} session={tournament.main} myId={myId} />
        {tournament.secondChance && (
          <SessionRow label="Seconde chance" icon={<Repeat size={15} className="text-glow-cyan" />} session={tournament.secondChance} myId={myId} />
        )}
      </div>

      {feedback && (
        <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200">
          {feedback}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {tournament.main.open && !tournament.main.joined && (
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => run('join')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-100 ring-1 ring-emerald-400/35 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UserPlus size={14} /> {pending === 'join' ? 'Inscription…' : "M'inscrire"}
          </button>
        )}

        {tournament.secondChance && tournament.secondChance.open && !tournament.secondChance.joined && (
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => run('second')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-glow-cyan/15 px-3.5 py-2 text-xs font-semibold text-glow-cyan ring-1 ring-glow-cyan/35 transition hover:bg-glow-cyan/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Repeat size={14} /> {pending === 'second' ? 'Inscription…' : 'Seconde chance'}
          </button>
        )}

        {tournament.canLeave && (
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => run('leave')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <UserMinus size={14} /> {pending === 'leave' ? 'Désinscription…' : 'Me désinscrire'}
          </button>
        )}
      </div>
    </Card>
  );
}

export function TournamentsSection({
  tournaments,
  restricted,
  myId,
  onAction,
}: {
  tournaments: RlTournamentCard[];
  restricted: boolean;
  myId: string;
  onAction: (tournamentId: string, action: RlTournamentAction) => Promise<RlRegistrationResponse>;
}) {
  if (restricted) {
    return (
      <Card delay={60} className="flex flex-col items-center gap-2 py-12 text-center">
        <Lock size={30} className="text-white/40" />
        <p className="text-base font-semibold">Tournois non accessibles</p>
        <p className="max-w-sm text-sm text-white/55">
          Le salon des tournois Rocket League n'est pas visible avec tes permissions actuelles.
        </p>
      </Card>
    );
  }

  if (tournaments.length === 0) {
    return (
      <Card delay={60} className="flex flex-col items-center gap-2 py-12 text-center">
        <Trophy size={32} className="text-glow-cyan/60" />
        <p className="text-base font-semibold">Aucun tournoi à venir</p>
        <p className="max-w-sm text-sm text-white/55">
          Les prochains tournois Europe apparaissent ici dès la synchronisation du planning, avec leurs sessions et leurs inscrits.
        </p>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-2 text-xs text-white/55">
        <CalendarClock size={14} />
        <span>Inscriptions synchronisées en direct avec les boutons Discord du serveur.</span>
      </div>
      {tournaments.map((tournament, index) => (
        <TournamentItem
          key={tournament.id}
          tournament={tournament}
          myId={myId}
          delay={60 + Math.min(index, 5) * 50}
          onAction={onAction}
        />
      ))}
    </div>
  );
}
