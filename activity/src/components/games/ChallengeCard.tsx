import { CheckCircle2, Clock3, Coins, Flag, Flame, Gift, Hourglass, Trophy, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChallengeCard as Challenge, ChallengeMemberStatus } from '../../../../src/features/activity/games.types';
import { formatNumber, plural } from '../../lib/format';
import { dayLabel, measure } from '../../lib/games-format';
import type { Session } from '../../lib/session';
import { Badge, Card, ProgressBar } from '../ui';
import { DiscordLinkButton } from './DiscordLinkButton';

const PROOF_KINDS = { video: 'vidéo', image: 'capture' } as const;

function statusMessage(status: ChallengeMemberStatus, unit: string): { tone: string; icon: ReactNode; text: string } {
  switch (status.kind) {
    case 'open':
      return { tone: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100', icon: <Flag size={16} />, text: `À toi de jouer : dépose ta preuve de ${measure(status.target, unit)} dans le fil.` };
    case 'pending':
      return { tone: 'border-amber-300/30 bg-amber-300/10 text-amber-100', icon: <Hourglass size={16} />, text: `Ta preuve du ${dayLabel(status.day)} attend l'examen d'un validateur.` };
    case 'day-done':
      return {
        tone: 'border-sky-300/30 bg-sky-300/10 text-sky-100',
        icon: <CheckCircle2 size={16} />,
        text: `Le palier du jour est validé${status.byName ? ` par ${status.byName}` : ''} : le suivant ouvre demain.`,
      };
    case 'cooldown':
      return { tone: 'border-white/15 bg-white/5 text-white/80', icon: <Clock3 size={16} />, text: `Tu pourras de nouveau contribuer le ${dayLabel(status.eligibleFrom)}.` };
    case 'completed':
      return { tone: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100', icon: <Trophy size={16} />, text: 'Relais terminé : la cible finale est atteinte.' };
  }
}

function Progress({ challenge }: { challenge: Challenge }) {
  const { unit } = challenge;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="flex flex-col justify-center rounded-xl bg-white/[0.04] px-2 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">{challenge.completedDay ? 'Finale' : 'Cible'}</p>
          <p className="truncate text-base font-black sm:text-lg">{measure(challenge.completedDay ? challenge.finalTarget ?? challenge.currentTarget : challenge.currentTarget, unit)}</p>
        </div>
        <div className="flex flex-col justify-center rounded-xl bg-white/[0.04] px-2 py-2.5">
          <p className="flex items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-white/50">
            <Flame size={12} /> Série
          </p>
          <p className="whitespace-nowrap text-base font-black sm:text-lg">
            {formatNumber(challenge.streak)}{' '}
            <span className="text-xs font-semibold text-white/60">{challenge.streak > 1 ? 'paliers' : 'palier'}</span>
          </p>
        </div>
        <div className="flex flex-col justify-center rounded-xl bg-white/[0.04] px-2 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">Record</p>
          <p className="truncate text-base font-black sm:text-lg">{challenge.record ? measure(challenge.record.target, unit) : '—'}</p>
        </div>
      </div>
      {challenge.totalTiers !== null && challenge.finalTarget !== null ? (
        <div className="flex flex-col gap-1.5">
          <ProgressBar value={challenge.streak} max={challenge.totalTiers} className="from-amber-300 to-glow-pink" />
          <p className="text-xs text-white/55">
            {challenge.streak} / {plural(challenge.totalTiers, 'palier')} vers la cible finale de {measure(challenge.finalTarget, unit)}
          </p>
        </div>
      ) : (
        <p className="text-xs text-white/55">Sans cible finale : le relais monte sans fin.</p>
      )}
    </div>
  );
}

function Milestones({ challenge }: { challenge: Challenge }) {
  if (challenge.milestones.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/55">
        <Gift size={13} /> Paliers de récompense collectifs
      </p>
      <ul className="flex flex-wrap gap-2">
        {challenge.milestones.map(milestone => (
          <li
            key={milestone.target}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              milestone.reachedDay ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100' : 'border-white/10 bg-white/5 text-white/75'
            }`}
          >
            {milestone.reachedDay && <CheckCircle2 size={12} />}
            {measure(milestone.target, challenge.unit)} → {formatNumber(milestone.money)} <Coins size={12} />
          </li>
        ))}
      </ul>
      <p className="text-xs text-white/45">Atteint une fois, acquis : chaque membre qui a déjà un palier validé reçoit la somme au récap suivant.</p>
    </div>
  );
}

export function ChallengeCard({ challenge, session, delay }: { challenge: Challenge; session: Session; delay: number }) {
  const status = statusMessage(challenge.me.status, challenge.unit);
  const kinds = challenge.proofKinds.map(kind => PROOF_KINDS[kind]).join(' ou ');

  return (
    <Card delay={delay} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap gap-2">
            <Badge className="text-amber-200">🏁 Relais quotidien</Badge>
            {challenge.completedDay && <Badge className="border-emerald-300/30 text-emerald-200">Terminé</Badge>}
          </div>
          <h2 className="text-2xl font-black tracking-tight">{challenge.title}</h2>
        </div>
        <DiscordLinkButton session={session} link={challenge.thread} className="w-full sm:w-auto" />
      </div>

      {challenge.rules && <p className="whitespace-pre-line text-sm text-white/70">{challenge.rules}</p>}

      <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-medium ${status.tone}`}>
        <span className="mt-0.5 shrink-0">{status.icon}</span>
        <p>{status.text}</p>
      </div>

      <Progress challenge={challenge} />

      {challenge.safeUntil && (
        <p className="text-xs text-white/55">
          💤 La série tient si un palier est validé au plus tard le {dayLabel(challenge.safeUntil)}, sinon retour à {measure(challenge.firstTarget, challenge.unit)} (le record reste).
        </p>
      )}

      <Milestones challenge={challenge} />

      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/55">
          <Users size={13} /> {plural(challenge.contributorCount, 'contributeur')}
        </p>
        {challenge.contributors.length > 0 ? (
          <ul className="flex flex-wrap gap-2 text-sm">
            {challenge.contributors.map(contributor => (
              <li key={contributor.userId} className="rounded-full bg-white/[0.05] px-3 py-1">
                {contributor.name} <span className="text-white/50">· {contributor.tiers}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-white/55">Personne n'a encore validé de palier : le premier peut être toi.</p>
        )}
        {challenge.me.tiers > 0 && (
          <p className="flex items-center gap-1.5 text-sm text-white/70">
            Toi : {plural(challenge.me.tiers, 'palier')} validé{challenge.me.tiers > 1 ? 's' : ''} · {formatNumber(challenge.me.earned)} <Coins size={13} /> versés
          </p>
        )}
      </div>

      <ul className="grid gap-1 text-xs text-white/50 sm:grid-cols-2">
        <li>📎 Preuve ({kinds}) dans le fil, comptée le jour où tu la postes.</li>
        <li>🗓️ Un palier par jour, +{measure(challenge.increment, challenge.unit)} à chaque fois.</li>
        <li>⏳ Palier validé le jour J : de nouveau éligible à J+{challenge.cooldownDays}.</li>
        <li>🕘 Récap chaque jour à {challenge.recapTime}.</li>
        {challenge.rewardAmount > 0 && <li>💰 {formatNumber(challenge.rewardAmount)} par palier validé.</li>}
        {challenge.proofOnlyThread && <li>🧹 Fil réservé aux preuves : on discute ailleurs.</li>}
      </ul>
    </Card>
  );
}
