import { Compass, Gem, Map as MapIcon, Package } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ExpeditionTierName } from '../../../../src/features/activity/activity.types';
import type { InventorySummary } from '../../../../src/features/activity/inventory.types';
import { formatNumber, plural } from '../../lib/format';
import type { Navigate } from '../../views/view';
import { Badge, Card, CardTitle, ProgressBar } from '../ui';
import { PEAK_HUNTERS_VIEW_ID } from '../../../../src/features/activity/views/peak-hunters.view';

const TIERS: { id: ExpeditionTierName; label: string; dot: string }[] = [
  { id: 'sentier', label: 'Sentier', dot: 'bg-tier-sentier' },
  { id: 'falaise', label: 'Falaise', dot: 'bg-tier-falaise' },
  { id: 'sommet', label: 'Sommet', dot: 'bg-tier-sommet' },
];

function StockButton({ children, highlighted, onClick }: { children: ReactNode; highlighted: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
        highlighted
          ? 'bg-gradient-to-r from-glow-violet to-glow-cyan text-night-950 hover:brightness-110'
          : 'border border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/10'
      }`}
    >
      {children}
    </button>
  );
}

export function StockCard({
  peakHunters,
  onNavigate,
}: {
  peakHunters: InventorySummary['peakHunters'];
  onNavigate: Navigate;
}) {
  const totalPacks = TIERS.reduce((sum, tier) => sum + peakHunters.packs[tier.id], 0);
  const totalExpeditions = TIERS.reduce((sum, tier) => sum + peakHunters.expeditions[tier.id], 0);

  return (
    <Card delay={100} className="flex flex-col gap-4">
      <CardTitle
        icon={<Package size={16} />}
        aside={totalPacks > 0 && <Badge className="text-glow-cyan">{plural(totalPacks, 'pack')} à ouvrir</Badge>}
      >
        Mes stocks
      </CardTitle>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-white/40">
          <span className="flex-1">Palier</span>
          <span className="w-14 text-right">Packs</span>
          <span className="w-14 text-right">Tickets</span>
        </div>
        {TIERS.map(tier => (
          <div key={tier.id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 text-sm">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tier.dot}`} />
            <span className="min-w-0 flex-1 truncate font-medium">{tier.label}</span>
            <span className="flex w-14 items-center justify-end gap-1.5 tabular-nums text-white/85">
              <Package size={14} className="text-white/45" />
              <strong>{formatNumber(peakHunters.packs[tier.id])}</strong>
            </span>
            <span className="flex w-14 items-center justify-end gap-1.5 tabular-nums text-white/85">
              <MapIcon size={14} className="text-white/45" />
              <strong>{formatNumber(peakHunters.expeditions[tier.id])}</strong>
            </span>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs text-white/55">
          <span className="flex items-center gap-1.5">
            <Gem size={13} className="text-emerald-300" /> Fragments vers le prochain ticket
          </span>
          <span className="font-semibold tabular-nums text-white/80">
            {formatNumber(peakHunters.fragments)} / {formatNumber(peakHunters.fragmentsPerExpedition)}
          </span>
        </div>
        <ProgressBar
          value={peakHunters.fragments}
          max={peakHunters.fragmentsPerExpedition}
          className="from-emerald-300 to-glow-cyan"
        />
      </div>

      <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
        <StockButton onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID, { section: 'packs' })} highlighted={totalPacks > 0}>
          <Package size={14} /> Packs
        </StockButton>
        <StockButton onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID, { section: 'expeditions' })} highlighted={totalPacks === 0 && totalExpeditions > 0}>
          <Compass size={14} /> Expéditions
        </StockButton>
      </div>
    </Card>
  );
}
