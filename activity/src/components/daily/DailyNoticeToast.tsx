import { Coins, Flame, Map as MapIcon, Mountain, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBranding } from '../../lib/branding';
import { useDaily, type DailyNotice } from '../../lib/daily';
import { formatNumber, plural } from '../../lib/format';
import { Badge } from '../ui';

const TIER_LABELS: Record<string, string> = { sentier: 'Sentier', falaise: 'Falaise', sommet: 'Sommet' };

const AUTO_DISMISS_MS: Record<DailyNotice['kind'], number> = { reward: 12_000, waiting: 5_000, error: 7_000 };

function formatCountdown(targetMs: number, nowMs: number): string {
  const remaining = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, '0')}`;
  return minutes > 0 ? `${minutes} min` : `${remaining % 60} s`;
}

function useClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function RewardBody({ notice }: { notice: Extract<DailyNotice, { kind: 'reward' }> }) {
  const { currencySymbol } = useBranding();
  const { reward } = notice;
  return (
    <>
      <p className="flex items-center gap-1.5 text-sm font-bold">
        Daily réclamé
        <span className="flex items-center gap-1 text-xs font-medium text-white/55">
          <Flame size={12} className="text-amber-300" /> {plural(notice.streak, 'jour')}
        </span>
      </p>
      {reward.story && <p className="mt-1.5 text-xs italic text-white/75">« {reward.story} »</p>}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Badge className="border-amber-300/30 bg-amber-300/10 text-amber-200">
          <Coins size={12} /> +{formatNumber(reward.money)} {currencySymbol}
        </Badge>
        <Badge className="border-glow-cyan/30 bg-glow-cyan/10 text-glow-cyan">
          <Sparkles size={12} /> +{formatNumber(reward.xp)} XP
        </Badge>
        {reward.expeditions.count > 0 && (
          <Badge className="border-glow-violet/30 bg-glow-violet/10 text-glow-violet">
            <MapIcon size={12} /> +{plural(reward.expeditions.count, 'expédition')} (
            {reward.expeditions.tiers.map(tier => TIER_LABELS[tier] ?? tier).join(', ')})
          </Badge>
        )}
      </div>
      {reward.mountain && (
        <div className="mt-2.5 flex items-center gap-2.5 rounded-xl border border-white/10 bg-night-950/50 p-2">
          {reward.mountain.image ? (
            <img src={reward.mountain.image} alt={reward.mountain.label} className="h-10 w-16 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="grid h-10 w-16 shrink-0 place-items-center rounded-lg bg-white/[0.06]">
              <Mountain size={16} style={{ color: reward.mountain.color }} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{reward.mountain.label}</p>
            <p className="text-[11px] text-white/60">
              <span style={{ color: reward.mountain.color }}>{reward.mountain.rarityLabel}</span>
              {' · '}
              {reward.mountain.isDuplicate
                ? `Doublon → +${plural(reward.mountain.fragmentsGained, 'fragment')}`
                : 'Nouvelle montagne !'}
            </p>
          </div>
        </div>
      )}
    </>
  );
}

function WaitingBody() {
  const { status } = useDaily();
  const now = useClock();
  if (!status) return null;
  return (
    <>
      <p className="text-sm font-bold">Daily déjà réclamé</p>
      <p className="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-white/60">
        <Flame size={12} className="shrink-0 text-amber-300" />
        Série : {plural(status.streak, 'jour')}
        {status.nextAvailableAt && ` · prochain dans ${formatCountdown(status.nextAvailableAt, now)}`}
      </p>
    </>
  );
}

export function DailyNoticeToast() {
  const { notice, dismiss } = useDaily();

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismiss, AUTO_DISMISS_MS[notice.kind]);
    return () => window.clearTimeout(timer);
  }, [notice, dismiss]);

  if (!notice) return null;

  return (
    <div
      role={notice.kind === 'error' ? 'alert' : 'status'}
      className={`animate-rise fixed inset-x-3 top-below-overlay-3 z-50 mx-auto max-w-sm rounded-2xl border bg-night-900/95 p-3.5 pr-10 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl ${
        notice.kind === 'reward' ? 'border-emerald-400/30' : notice.kind === 'error' ? 'border-rose-400/30' : 'border-white/15'
      }`}
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label="Fermer"
        className="absolute right-2.5 top-2.5 grid h-6 w-6 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
      >
        <X size={14} />
      </button>
      {notice.kind === 'reward' && <RewardBody notice={notice} />}
      {notice.kind === 'waiting' && <WaitingBody />}
      {notice.kind === 'error' && <p className="text-sm text-rose-200">{notice.message}</p>}
    </div>
  );
}
