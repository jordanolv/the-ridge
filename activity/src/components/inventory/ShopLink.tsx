import { Store } from 'lucide-react';
import { VIEWS } from '../../views/registry';
import type { Navigate } from '../../views/view';

export function ShopLink({ onNavigate, label = 'Ouvrir la Boutique' }: { onNavigate: Navigate; label?: string }) {
  const hasShop = VIEWS.some(view => view.id === 'shop');
  if (hasShop) {
    return (
      <button
        type="button"
        onClick={() => onNavigate('shop')}
        className="inline-flex items-center gap-2 rounded-xl border border-glow-cyan/30 bg-glow-cyan/10 px-3.5 py-2 text-sm font-semibold text-glow-cyan transition hover:bg-glow-cyan/20"
      >
        <Store size={15} />
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/65">
      <Store size={14} className="shrink-0 text-glow-cyan" />
      Disponible dans la Boutique (<code className="font-semibold text-white/85">/shop</code> sur Discord)
    </span>
  );
}
