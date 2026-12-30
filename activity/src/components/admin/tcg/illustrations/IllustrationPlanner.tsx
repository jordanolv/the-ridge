import { Calculator, Rocket } from 'lucide-react';
import { useState } from 'react';
import { TCG_RARITIES, TCG_RARITY_LABELS, type TcgRarity } from '../../../../../../src/features/tcg/tcg.types';
import {
  TCG_ILLUSTRATION_FRAMING_LABELS,
  TCG_ILLUSTRATION_FRAMINGS,
  TCG_ILLUSTRATION_VARIANTS_MAX,
  type TcgIllustrationEstimate,
  type TcgIllustrationFraming,
  type TcgIllustrationLotKind,
  type TcgIllustrationLotView,
  type TcgIllustrationPlan,
} from '../../../../../../src/features/tcg/tcg-illustration.types';
import { errorText } from '../../../../lib/admin-sections-api';
import { formatUsd } from '../../../../lib/tcg-illustration-api';
import { Segmented } from '../../../ui';
import { ActionButton, CheckRow, Field, Select } from '../../shared/AdminControls';
import type { StudioContext } from './studio-context';

const toggle = <T,>(list: T[], value: T, on: boolean) => (on ? [...new Set([...list, value])] : list.filter(item => item !== value));

function Choices<T extends string>({ label, options, selected, onChange }: { label: string; options: { id: T; label: string }[]; selected: T[]; onChange: (selected: T[]) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-white/50">{label}</p>
      {options.length === 0 ? (
        <p className="text-xs text-white/40">Rien à choisir pour l’instant.</p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          {options.map(option => (
            <CheckRow key={option.id} checked={selected.includes(option.id)} onChange={on => onChange(toggle(selected, option.id, on))}>
              {option.label}
            </CheckRow>
          ))}
        </div>
      )}
    </div>
  );
}

function EstimateSummary({ estimate }: { estimate: TcgIllustrationEstimate }) {
  const rows = [
    ['Images générées', `${estimate.imageCount}${estimate.combinations !== estimate.imageCount ? ` (sur ${estimate.combinations} combinaisons)` : ''}`],
    ['Modèle · taille', `${estimate.model} · ${estimate.imageSize}`],
    ['Jetons en entrée (texte + références)', estimate.inputTokens.toLocaleString('fr-FR')],
    ['Jetons image en sortie', estimate.outputImageTokens.toLocaleString('fr-FR')],
    ['Jetons de réflexion (estimés)', estimate.thinkingTokens.toLocaleString('fr-FR')],
    ['Prix moyen par image', formatUsd(estimate.perImageUsd)],
  ];
  return (
    <div className="rounded-xl border border-glow-cyan/25 bg-glow-cyan/[0.06] p-3 text-sm">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-white/55">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-base font-bold">Total estimé : {formatUsd(estimate.totalUsd)}</p>
      <p className="mt-1 text-xs text-white/50">
        Tarif Batch (−50 %), {estimate.pricing.inputPerMillion} $ / M jetons en entrée, {estimate.pricing.imageOutputPerMillion} $ / M en sortie image, {estimate.pricing.textOutputPerMillion} $ / M
        en texte, hors taxes. Le coût réel, relevé dans la réponse de Google, s’affiche sur chaque image.
        {!estimate.billable && ' Fournisseur simulé : rien ne sera facturé.'}
      </p>
    </div>
  );
}

export function IllustrationPlanner({ context, onCreated }: { context: StudioContext; onCreated: (lot: TcgIllustrationLotView) => void }) {
  const { studio, api, notify, confirm, reload } = context;
  const { catalog } = studio;
  const [kind, setKind] = useState<TcgIllustrationLotKind>('pilot');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [sceneIds, setSceneIds] = useState<string[]>([]);
  const [outfitIds, setOutfitIds] = useState<string[]>([]);
  const [settingIds, setSettingIds] = useState<string[]>([]);
  const [rarities, setRarities] = useState<TcgRarity[]>(['legendary']);
  const [framings, setFramings] = useState<TcgIllustrationFraming[]>(['fullArt']);
  const [variants, setVariants] = useState(1);
  const [estimate, setEstimate] = useState<{ plan: TcgIllustrationPlan; value: TcgIllustrationEstimate; requestId: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const plan: TcgIllustrationPlan = { kind, memberIds, sceneIds, outfitIds, settingIds, rarities, framings, variants };
  const stale = estimate !== null && JSON.stringify(estimate.plan) !== JSON.stringify(plan);
  const enabled = (list: typeof catalog.scenes) => list.filter(entry => entry.enabled).map(entry => ({ id: entry.id, label: entry.label }));

  const runEstimate = async () => {
    setBusy(true);
    try {
      setEstimate({ plan, value: await api.estimate(plan), requestId: crypto.randomUUID() });
    } catch (error) {
      setEstimate(null);
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const launch = () => {
    if (!estimate) return;
    const { value, requestId } = estimate;
    confirm({
      title: `Lancer ${value.imageCount} image(s) ?`,
      message: `Dépense estimée : ${formatUsd(value.totalUsd)} sur le compte Google de l’API Gemini (${value.model}, ${value.imageSize}). Les images arrivent en général en quelques heures, au plus 24 h. Tu valides chaque image avant de la poser sur une carte.`,
      confirmLabel: `Confirmer ${formatUsd(value.totalUsd)}`,
      tone: 'success',
      onConfirm: async () => {
        try {
          const lot = await api.createLot({ requestId, plan: estimate.plan, confirm: true, expectedTotalUsd: value.totalUsd });
          setEstimate(null);
          onCreated(lot);
          await reload();
          notify('success', `Lot lancé : ${lot.items.length} image(s) en file.`);
        } catch (error) {
          notify('error', errorText(error));
        }
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Segmented
        options={[
          { id: 'pilot', label: `Lot pilote (${studio.generation.pilotSize} images)` },
          { id: 'full', label: 'Série complète' },
        ]}
        value={kind}
        onChange={setKind}
      />
      <Choices
        label="Membres (aucun = paysages sans personne reconnaissable)"
        options={studio.subjects.filter(subject => subject.photos.length > 0).map(subject => ({ id: subject.memberId, label: subject.displayName }))}
        selected={memberIds}
        onChange={setMemberIds}
      />
      <Choices label="Scènes" options={enabled(catalog.scenes)} selected={sceneIds} onChange={setSceneIds} />
      <Choices label="Tenues" options={enabled(catalog.outfits)} selected={outfitIds} onChange={setOutfitIds} />
      <Choices label="Décors" options={enabled(catalog.settings)} selected={settingIds} onChange={setSettingIds} />
      <Choices label="Raretés" options={TCG_RARITIES.map(rarity => ({ id: rarity, label: TCG_RARITY_LABELS[rarity] }))} selected={rarities} onChange={setRarities} />
      <Choices
        label="Cadrages"
        options={TCG_ILLUSTRATION_FRAMINGS.map(framing => ({ id: framing, label: TCG_ILLUSTRATION_FRAMING_LABELS[framing] }))}
        selected={framings}
        onChange={setFramings}
      />
      <Field label="Variantes par combinaison" className="max-w-[220px]">
        <Select value={variants} onChange={event => setVariants(Number(event.target.value))}>
          {Array.from({ length: TCG_ILLUSTRATION_VARIANTS_MAX }, (_, index) => index + 1).map(count => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </Select>
      </Field>

      {estimate && !stale && <EstimateSummary estimate={estimate.value} />}
      {stale && <p className="text-xs text-amber-200/80">La sélection a changé : relance l’estimation.</p>}

      <div className="flex flex-wrap justify-end gap-2">
        <ActionButton variant="ghost" icon={<Calculator size={14} />} busy={busy} onClick={() => void runEstimate()}>
          Estimer le coût
        </ActionButton>
        <ActionButton variant="success" icon={<Rocket size={14} />} disabled={!estimate || stale || !studio.provider.ready || estimate.value.imageCount === 0} onClick={launch}>
          Lancer…
        </ActionButton>
      </div>
      {!studio.provider.ready && (
        <p className="text-xs text-amber-200/80">Aucun fournisseur : l’estimation fonctionne, le lancement attend la clé GEMINI_API_KEY côté serveur (voir docs/tcg.md).</p>
      )}
    </div>
  );
}
