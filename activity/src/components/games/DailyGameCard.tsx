import { CheckCircle2, Lightbulb, Lock, Radio } from 'lucide-react';
import type { DailyGameCard as DailyGame, DailyGamePhase, EnigmeLive } from '../../../../src/features/activity/games.types';
import { plural, timeUntil } from '../../lib/format';
import type { Session } from '../../lib/session';
import { Badge, Card } from '../ui';
import { DiscordLinkButton } from './DiscordLinkButton';

const PHASES: Record<DailyGamePhase, { label: string; className: string }> = {
  live: { label: 'En cours', className: 'border-rose-400/40 bg-rose-500/15 text-rose-200' },
  upcoming: { label: 'À venir', className: 'border-sky-300/30 bg-sky-300/10 text-sky-100' },
  finished: { label: 'Terminé', className: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100' },
  idle: { label: 'Pas de partie en cours', className: 'text-white/60' },
};

function timing(game: DailyGame): string | null {
  if (game.phase === 'upcoming' && game.startsAt) return `Commence ${timeUntil(game.startsAt)}`;
  if (game.phase === 'live' && game.endsAt) return game.id === 'enigme' ? `Révélation ${timeUntil(game.endsAt)}` : `Fin ${timeUntil(game.endsAt)}`;
  return null;
}

function EnigmeStatus({ enigme }: { enigme: EnigmeLive }) {
  const { me } = enigme;
  const left = Math.max(0, enigme.maxAttempts - me.attemptsUsed);
  const mine = me.solved
    ? me.hintTaken
      ? '✅ Trouvé avec l’indice : hors podium, tu repars avec les fragments.'
      : '✅ Trouvé sans indice : ton chrono est enregistré, dévoilé à la révélation.'
    : !me.opened
      ? '🔒 Pas encore ouverte : ton chrono ne démarre que quand tu l’ouvres dans Discord.'
      : left === 0
        ? '❌ Plus d’essai : réponse à la révélation.'
        : `⏱️ Ton chrono tourne · ${plural(left, 'essai')} restant${left > 1 ? 's' : ''}${me.hintTaken ? ' · indice pris, hors podium' : ''}.`;

  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-xl border border-violet-300/25 bg-violet-300/10 px-3.5 py-3 text-sm font-medium text-violet-100">{mine}</p>
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/55">{plural(enigme.solvers.length, 'résolution')}</p>
        {enigme.solvers.length > 0 ? (
          <ul className="flex flex-wrap gap-2 text-sm">
            {enigme.solvers.map((solver, index) => (
              <li key={index} className="flex items-center gap-1 rounded-full bg-white/[0.05] px-3 py-1">
                {solver.usedHint ? <Lightbulb size={12} className="text-amber-200" /> : <CheckCircle2 size={12} className="text-emerald-200" />}
                {solver.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-white/55">Personne n’a encore trouvé.</p>
        )}
      </div>
      <p className="flex items-start gap-1.5 text-xs text-white/50">
        <Lock size={12} className="mt-0.5 shrink-0" />
        Réponse, indice et chronos restent secrets jusqu’à la révélation. Demander l’indice fait sortir du podium.
      </p>
    </div>
  );
}

export function DailyGameCard({ game, session, delay }: { game: DailyGame; session: Session; delay: number }) {
  const phase = PHASES[game.phase];
  const when = timing(game);

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap gap-2">
            <Badge className={phase.className}>
              {game.phase === 'live' && <Radio size={12} className="animate-pulse" />} {phase.label}
            </Badge>
            {game.scheduledToday && <Badge>Jeu du jour</Badge>}
            {game.joined && <Badge className="border-emerald-300/30 text-emerald-200">Tu participes</Badge>}
          </div>
          <h3 className="text-xl font-black tracking-tight">
            <span className="mr-2">{game.emoji}</span>
            {game.label}
            {game.enigme && <span className="ml-2 text-base font-semibold text-white/60">{game.enigme.typeLabel}</span>}
          </h3>
          <p className="text-sm text-white/55">
            {[when, game.players !== null ? plural(game.players, 'joueur') : null].filter(Boolean).join(' · ') || 'Rendez-vous dans le forum des jeux.'}
          </p>
        </div>
        <DiscordLinkButton session={session} link={game.thread} className="w-full sm:w-auto" />
      </div>
      {game.enigme && <EnigmeStatus enigme={game.enigme} />}
      <p className="text-xs text-white/45">On joue dans le fil Discord : les réponses et actions restent là-bas.</p>
    </Card>
  );
}
