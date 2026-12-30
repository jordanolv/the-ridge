import { ArrowRightLeft, CheckCircle2 } from 'lucide-react';
import { TCG_PH_TIERS, type TcgPeakHuntersTier, type TcgTransitionPrerequisites, type TcgTransitionPreview } from '../../../../../src/features/tcg/tcg.types';
import { formatNumber } from '../../../lib/format';
import { ActionButton, StatusPill } from '../shared/AdminControls';

const TIER_LABELS: Record<TcgPeakHuntersTier, string> = { sentier: 'Sentier', falaise: 'Falaise', sommet: 'Sommet' };

function Row({ label, rate, count, money }: { label: string; rate: string; count: number; money: number }) {
  return (
    <tr className="border-t border-white/8">
      <td className="py-1.5 pr-2">{label}</td>
      <td className="py-1.5 pr-2 text-white/55">{rate}</td>
      <td className="py-1.5 pr-2 text-right tabular-nums">{formatNumber(count)}</td>
      <td className="py-1.5 text-right font-semibold tabular-nums">{formatNumber(money)}</td>
    </tr>
  );
}

function prerequisitesLabel({ activeSets, playableCards, freeChoiceBoosters, ready }: TcgTransitionPrerequisites): string {
  if (activeSets === 0 || playableCards === 0) return 'Aucune série active avec des cartes';
  if (!ready) return 'Aucun booster standard en vente : les boosters au choix ne pourraient pas s’ouvrir';
  return `${activeSets} série(s) active(s) · ${playableCards} carte(s) · ${freeChoiceBoosters} booster(s) au choix`;
}

export function TcgTransitionPanel({ preview, busy, onActivate }: { preview: TcgTransitionPreview; busy: boolean; onActivate: () => void }) {
  const { rates, prerequisites } = preview;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill tone={preview.enabled ? 'ok' : 'off'}>{preview.enabled ? 'TCG activé' : 'Peak Hunters en place'}</StatusPill>
        <StatusPill tone={prerequisites.ready ? 'ok' : 'warn'}>{prerequisitesLabel(prerequisites)}</StatusPill>
        {preview.transitionDoneAt && <span className="text-xs text-white/55">Bascule faite le {new Date(preview.transitionDoneAt).toLocaleString('fr-FR')}</span>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat value={formatNumber(preview.membersWithStock)} label="Membres avec du stock" />
        <Stat value={formatNumber(preview.totalMoney)} label="Monnaie distribuée" />
        <Stat value={formatNumber(preview.transitionBoosters)} label="Boosters de transition" />
        <Stat value={`${rates.cardValue}`} label="Valeur d’une carte" />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-xs text-white/80">
          <thead className="text-[11px] uppercase tracking-wider text-white/45">
            <tr>
              <th className="pb-1.5 font-semibold">Stock Peak Hunters</th>
              <th className="pb-1.5 font-semibold">Barème</th>
              <th className="pb-1.5 text-right font-semibold">Quantité</th>
              <th className="pb-1.5 text-right font-semibold">Monnaie</th>
            </tr>
          </thead>
          <tbody>
            {TCG_PH_TIERS.map(tier => (
              <Row key={`pack-${tier}`} label={`Pack ${TIER_LABELS[tier]}`} rate={`${rates.packs[tier]} / pack (prix boutique)`} {...preview.packs[tier]} />
            ))}
            {TCG_PH_TIERS.map(tier => (
              <Row key={`ticket-${tier}`} label={`Expédition ${TIER_LABELS[tier]}`} rate={`${rates.tickets[tier]} / expédition`} {...preview.tickets[tier]} />
            ))}
            <Row label="Fragments" rate={`${rates.cardValue} / ${rates.fragmentsPerCard} fragments`} {...preview.fragments} />
          </tbody>
        </table>
      </div>

      <p className="text-xs text-white/55">
        Une expédition vaut la dernière carte du pack de son palier (prix du pack moins ses cartes Sentier) ; les fragments sont arrondis à l’unité inférieure par
        membre. Les montagnes déjà collectionnées restent dans l’album. Chaque membre ayant au moins une montagne reçoit 1 booster de transition. Relancer ne
        verse jamais deux fois.
      </p>

      <ActionButton
        variant={preview.enabled ? 'ghost' : 'success'}
        busy={busy}
        disabled={!prerequisites.ready}
        icon={preview.enabled ? <CheckCircle2 size={15} /> : <ArrowRightLeft size={15} />}
        onClick={onActivate}
        className="self-start"
      >
        {preview.enabled ? 'Relancer la conversion (reprise)' : 'Activer le TCG & convertir les stocks'}
      </ActionButton>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="text-lg font-bold">{value}</div>
      <div className="text-[11px] text-white/55">{label}</div>
    </div>
  );
}
