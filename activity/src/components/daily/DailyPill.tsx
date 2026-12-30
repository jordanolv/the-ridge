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
      className={`relative inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] transition disabled:opacity-70 ${
        available
          ? 'bg-thieves-sky text-thieves-rail hover:brightness-110'
          : 'border border-thieves-line text-thieves-muted hover:border-thieves-muted hover:text-thieves-cream'
      }`}
    >
      {available && !claiming && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-ping bg-thieves-sky" aria-hidden />}
      {claiming ? <Loader2 size={12} className="animate-spin" /> : available ? <Gift size={12} /> : <Check size={12} />}
      Daily
    </button>
  );
}
