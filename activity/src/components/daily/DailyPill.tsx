import { Check, Gift, Loader2 } from 'lucide-react';
import { useDaily } from '../../lib/daily';

export function DailyPill() {
  const { status, available, claiming, inlineClaimShown, open } = useDaily();
  if (!status || (available && inlineClaimShown)) return null;

  const label = available ? 'Réclamer le daily' : status.hasAccount ? 'Daily déjà réclamé' : 'Daily indisponible';

  return (
    <button
      type="button"
      onClick={open}
      disabled={claiming}
      title={label}
      aria-label={label}
      className={`relative inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11px] font-bold transition disabled:opacity-70 ${
        available
          ? 'bg-gradient-to-r from-glow-violet to-glow-cyan text-night-950 shadow-[0_0_14px_rgba(103,232,249,0.45)] hover:brightness-110'
          : 'border border-white/10 bg-white/[0.04] text-white/45 hover:bg-white/10 hover:text-white/70'
      }`}
    >
      {available && !claiming && (
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-ping rounded-full bg-glow-cyan" aria-hidden />
      )}
      {claiming ? <Loader2 size={12} className="animate-spin" /> : available ? <Gift size={12} /> : <Check size={12} />}
      Daily
    </button>
  );
}
