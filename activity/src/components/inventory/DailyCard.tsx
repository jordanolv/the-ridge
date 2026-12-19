import { CheckCircle2, Clock, Coins, Flame, Gift, Loader2, Map as MapIcon, Mountain, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DailyClaimFailure, DailyReward, DailyStatus } from '../../../../src/features/activity/inventory.types';
import { formatNumber, plural } from '../../lib/format';
import { claimDaily } from '../../lib/inventory-api';
import type { Session } from '../../lib/session';
import { Badge, Card, CardTitle } from '../ui';

const FAILURE_MESSAGES: Record<DailyClaimFailure, string> = {
  'already-claimed': "Tu as déjà réclamé ton daily aujourd'hui. Reviens après minuit !",
  'no-account': 'Ton compte sera créé dès ton premier message ou passage en vocal sur le serveur.',
  'not-member': 'Tu dois être membre du serveur pour réclamer la récompense quotidienne.',
};

const TIER_LABELS: Record<string, string> = { sentier: 'Sentier', falaise: 'Falaise', sommet: 'Sommet' };

function formatCountdown(targetMs: number, nowMs: number): string {
  const remaining = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const seconds = remaining % 60;
  return `${String(hours).padStart(2, '0')} h ${String(minutes).padStart(2, '0')} min ${String(seconds).padStart(2, '0')} s`;
}

export function DailyCard({
  session,
  daily,
  onClaimed,
}: {
  session: Session;
  daily: DailyStatus;
  onClaimed: (nextDaily: DailyStatus) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [reward, setReward] = useState<DailyReward | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const inFlight = useRef(false);

  useEffect(() => {
    if (daily.canClaim || !daily.nextAvailableAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [daily.canClaim, daily.nextAvailableAt]);

  const unlockedByClock = !daily.canClaim && daily.nextAvailableAt !== null && now >= daily.nextAvailableAt;
  const available = daily.hasAccount && (daily.canClaim || unlockedByClock);

  async function handleClaim() {
    if (inFlight.current || !available) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await claimDaily(session);
      onClaimed(result.daily);
      if (result.ok) {
        setReward(result.reward);
      } else {
        setError(FAILURE_MESSAGES[result.reason]);
      }
    } catch {
      setError('Impossible de réclamer le daily pour le moment. Réessaie dans un instant.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Card delay={40} className="flex flex-col gap-4">
      <CardTitle
        icon={<Gift size={16} />}
        aside={
          available ? (
            <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">Disponible</Badge>
          ) : daily.hasAccount ? (
            <Badge className="text-white/60">
              <CheckCircle2 size={12} /> Réclamé
            </Badge>
          ) : null
        }
      >
        Récompense quotidienne
      </CardTitle>

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm text-white/75">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.04] px-2.5 py-1">
              <Flame size={14} className="text-amber-300" />
              Série active : <strong className="text-white">{plural(daily.streak, 'jour')}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.04] px-2.5 py-1 text-white/65">
              {plural(daily.totalDailies, 'réclamation')} au total
            </span>
          </div>

          {!daily.hasAccount ? (
            <p className="text-sm text-white/60">{FAILURE_MESSAGES['no-account']}</p>
          ) : available ? (
            <p className="text-sm text-white/65">
              Réclame tes RidgeCoins, ton XP, tes expéditions et ta montagne du jour — sans spammer Discord.
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-white/65">
              <Clock size={15} className="shrink-0 text-glow-cyan" />
              <span>
                Prochain daily dans{' '}
                <strong className="tabular-nums text-white">
                  {daily.nextAvailableAt ? formatCountdown(daily.nextAvailableAt, now) : 'bientôt'}
                </strong>{' '}
                (minuit, heure de Paris).
              </span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleClaim()}
          disabled={!available || busy}
          className={`flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition ${
            available && !busy
              ? 'bg-gradient-to-r from-glow-violet to-glow-cyan text-night-950 hover:brightness-110'
              : 'cursor-not-allowed border border-white/10 bg-white/[0.04] text-white/40'
          }`}
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Gift size={16} />}
          {busy ? 'Réclamation…' : available ? 'Réclamer mon daily' : 'Déjà réclamé'}
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/10 px-3.5 py-2.5 text-sm text-rose-200">
          {error}
        </p>
      )}

      {reward && (
        <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.06] p-4">
          {reward.story && <p className="mb-3 text-sm italic text-white/85">« {reward.story} »</p>}
          <div className="flex flex-wrap gap-2">
            <Badge className="border-amber-300/30 bg-amber-300/10 text-amber-200">
              <Coins size={13} /> +{formatNumber(reward.money)} RC
            </Badge>
            <Badge className="border-glow-cyan/30 bg-glow-cyan/10 text-glow-cyan">
              <Sparkles size={13} /> +{formatNumber(reward.xp)} XP
            </Badge>
            {reward.expeditions.count > 0 && (
              <Badge className="border-glow-violet/30 bg-glow-violet/10 text-glow-violet">
                <MapIcon size={13} /> +{plural(reward.expeditions.count, 'expédition')} (
                {reward.expeditions.tiers.map(tier => TIER_LABELS[tier] ?? tier).join(', ')})
              </Badge>
            )}
          </div>

          {reward.mountain && (
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-white/10 bg-night-950/50 p-2.5">
              {reward.mountain.image ? (
                <img
                  src={reward.mountain.image}
                  alt={reward.mountain.label}
                  className="h-12 w-20 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
                  <Mountain size={18} style={{ color: reward.mountain.color }} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{reward.mountain.label}</p>
                <p className="text-xs text-white/65">
                  <span style={{ color: reward.mountain.color }}>{reward.mountain.rarityLabel}</span>
                  {' · '}
                  {reward.mountain.isDuplicate
                    ? `Doublon → +${plural(reward.mountain.fragmentsGained, 'fragment')}`
                    : 'Nouvelle montagne débloquée !'}
                  {reward.mountain.expeditionsAwarded > 0 &&
                    ` · +${plural(reward.mountain.expeditionsAwarded, 'expédition')}`}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
