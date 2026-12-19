import { Gem, Map as MapIcon, Package } from 'lucide-react';
import type { ExpeditionTierName } from '../../../../src/features/activity/activity.types';
import type { InventorySummary } from '../../../../src/features/activity/inventory.types';
import { formatNumber, plural } from '../../lib/format';
import type { Navigate } from '../../views/view';
import { Badge, Card, CardTitle, ProgressBar } from '../ui';

const TIERS: { id: ExpeditionTierName; label: string; dot: string }[] = [
  { id: 'sentier', label: 'Sentier', dot: 'bg-tier-sentier' },
  { id: 'falaise', label: 'Falaise', dot: 'bg-tier-falaise' },
  { id: 'sommet', label: 'Sommet', dot: 'bg-tier-sommet' },
];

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
        aside={
          totalPacks > 0 ? (
            <Badge className="text-glow-cyan">{plural(totalPacks, 'pack')}</Badge>
          ) : (
            <Badge className="text-white/50">{plural(totalExpeditions, 'expédition')}</Badge>
          )
        }
      >
        Packs & expéditions
      </CardTitle>

      <div className="flex flex-col gap-2">
        {TIERS.map(tier => (
          <div key={tier.id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5 text-sm">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tier.dot}`} />
            <span className="min-w-0 flex-1 truncate font-medium">{tier.label}</span>
            <span className="flex items-center gap-1.5 tabular-nums text-white/85" title="Packs en stock">
              <Package size={14} className="text-white/50" />
              <strong>{formatNumber(peakHunters.packs[tier.id])}</strong>
              <span className="hidden text-xs text-white/45 sm:inline">
                {peakHunters.packs[tier.id] > 1 ? 'packs' : 'pack'}
              </span>
            </span>
            <span className="flex w-16 items-center justify-end gap-1.5 tabular-nums text-white/60" title="Tickets d'expédition">
              <MapIcon size={14} className="text-white/45" />
              {formatNumber(peakHunters.expeditions[tier.id])}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-auto space-y-2 pt-1">
        <div className="flex items-center justify-between gap-2 text-xs text-white/55">
          <span className="flex items-center gap-1.5">
            <Gem size={13} className="text-emerald-300" /> Fragments avant la prochaine expédition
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
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <p className="text-xs text-white/45">Les expéditions se lancent depuis /peak-hunters.</p>
          <button
            type="button"
            onClick={() => onNavigate('packs')}
            className="rounded-xl bg-gradient-to-r from-glow-violet to-glow-cyan px-4 py-2 text-xs font-bold text-night-950 transition hover:brightness-110"
          >
            {totalPacks > 0 ? 'Ouvrir mes packs' : 'Voir les packs'}
          </button>
        </div>
      </div>
    </Card>
  );
}
