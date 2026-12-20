import { ArrowRight } from 'lucide-react';
import { VIEWS } from '../../views/registry';
import type { Navigate } from '../../views/view';

export function ShopLink({ onNavigate, label = 'Aller à la boutique' }: { onNavigate: Navigate; label?: string }) {
  const hasShop = VIEWS.some(view => view.id === 'shop');
  if (!hasShop) {
    return (
      <span className="text-xs text-white/45">
        En vente dans la boutique (<code className="text-white/70">/shop</code> sur Discord)
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onNavigate('shop')}
      className="inline-flex items-center gap-1 text-xs font-semibold text-glow-cyan/80 transition hover:text-glow-cyan"
    >
      {label}
      <ArrowRight size={13} />
    </button>
  );
}
