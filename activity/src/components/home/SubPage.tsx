import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

export function SubPage({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 self-start rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
      >
        <ArrowLeft size={15} />
        Retour à l'accueil
      </button>
      {children}
    </div>
  );
}
