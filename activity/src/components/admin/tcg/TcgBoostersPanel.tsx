import { Package, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  defaultTcgBoosterSlots,
  guaranteedTcgSlot,
  TCG_BOOSTER_KIND_LABELS,
  TCG_BOOSTER_KINDS,
  TCG_BOOSTER_STATUS_LABELS,
  TCG_BOOSTER_STATUSES,
  TCG_GUARANTEE_CAP,
  TCG_RARITIES,
  TCG_RARITY_LABELS,
  TCG_RARITY_SYMBOLS,
  tcgSlotOdds,
  type TcgBoosterInput,
  type TcgBoosterSlot,
  type TcgBoosterView,
  type TcgConfigView,
  type TcgRarity,
  type TcgSetView,
} from '../../../../../src/features/tcg/tcg.types';
import { errorText } from '../../../lib/admin-sections-api';
import type { tcgAdminApi } from '../../../lib/tcg-admin-api';
import { Segmented } from '../../ui';
import { ActionButton, CheckRow, Field, Input, type NoticeTone, StatusPill, Textarea } from '../shared/AdminControls';

type Api = ReturnType<typeof tcgAdminApi>;
type Notify = (tone: NoticeTone, text: string) => void;

const STATUS_TONES = { draft: 'warn', active: 'ok', retired: 'off' } as const;

const KIND_HINTS: Record<TcgBoosterView['kind'], string> = {
  standard: 'Booster d’une extension : vendu tant qu’il est en vente, même après la suivante. Aucune Rare garantie.',
  exceptional: 'Seul type qui peut garantir : un emplacement qui ne contient que des Rares ou mieux est une garantie.',
  archive: 'Booster permanent des anciennes saisonnières, avec des taux plus faibles. Aucune Rare garantie.',
};

interface BoosterDraft {
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  kind: TcgBoosterView['kind'];
  status: TcgBoosterView['status'];
  featured: boolean;
  setIds: string[];
  price: string;
  sortOrder: string;
  slots: TcgBoosterSlot[];
}

const draftOf = (booster: TcgBoosterView | null, defaultPrice: number): BoosterDraft => ({
  name: booster?.name ?? '',
  description: booster?.description ?? '',
  icon: booster?.icon ?? '',
  accentColor: booster?.accentColor ?? '#F5C451',
  kind: booster?.kind ?? 'standard',
  status: booster?.status ?? 'draft',
  featured: booster?.featured ?? false,
  setIds: booster?.setIds ?? [],
  price: booster ? (booster.price === null ? '' : String(booster.price)) : String(defaultPrice),
  sortOrder: String(booster?.sortOrder ?? 0),
  slots: booster?.slots ?? defaultTcgBoosterSlots(),
});

const inputOf = (draft: BoosterDraft): TcgBoosterInput => ({
  name: draft.name,
  description: draft.description,
  icon: draft.icon,
  accentColor: draft.accentColor,
  kind: draft.kind,
  status: draft.status,
  featured: draft.featured,
  setIds: draft.setIds,
  price: draft.price ? Number(draft.price) : null,
  sortOrder: Number(draft.sortOrder) || 0,
  slots: draft.slots,
});

function weightOf(slot: TcgBoosterSlot, rarity: TcgRarity): number {
  return slot.weights.find(entry => entry.rarity === rarity)?.weight ?? 0;
}

function withWeight(slot: TcgBoosterSlot, rarity: TcgRarity, weight: number): TcgBoosterSlot {
  const others = slot.weights.filter(entry => entry.rarity !== rarity);
  const weights = weight > 0 ? [...others, { rarity, weight }] : others;
  return { weights: TCG_RARITIES.flatMap(id => weights.filter(entry => entry.rarity === id)) };
}

function oddsText(chance: number): string {
  if (chance >= 0.995) return '100 %';
  if (chance >= 0.1) return `${Math.round(chance * 100)} %`;
  return `1/${Math.round(1 / chance)}`;
}

function SlotEditor({ index, slot, locked, onChange }: { index: number; slot: TcgBoosterSlot; locked: boolean; onChange: (slot: TcgBoosterSlot) => void }) {
  const odds = tcgSlotOdds(slot);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-white/85">Carte {index + 1}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TCG_RARITIES.map(rarity => (
          <label key={rarity} className="flex min-w-0 flex-col gap-1 text-xs text-white/60">
            <span className="truncate">
              {TCG_RARITY_SYMBOLS[rarity]} {TCG_RARITY_LABELS[rarity]}
            </span>
            <Input
              type="number"
              min={0}
              disabled={locked}
              value={weightOf(slot, rarity) || ''}
              placeholder="0"
              onChange={event => onChange(withWeight(slot, rarity, Math.max(0, Math.floor(Number(event.target.value) || 0))))}
            />
            <span className="text-[11px] text-white/45">{odds[rarity] ? oddsText(odds[rarity]!) : '—'}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function BoosterForm({
  booster,
  sets,
  config,
  busy,
  onSubmit,
  onDelete,
  onCancel,
}: {
  booster: TcgBoosterView | null;
  sets: TcgSetView[];
  config: TcgConfigView;
  busy: boolean;
  onSubmit: (input: TcgBoosterInput) => void;
  onDelete?: () => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<BoosterDraft>(() => draftOf(booster, config.boosterPrice));
  useEffect(() => setDraft(draftOf(booster, config.boosterPrice)), [booster, config.boosterPrice]);
  const patch = (changes: Partial<BoosterDraft>) => setDraft(current => ({ ...current, ...changes }));
  const locked = booster && booster.status !== 'draft';
  const statuses = booster && booster.status !== 'draft' ? TCG_BOOSTER_STATUSES.filter(id => id !== 'draft') : TCG_BOOSTER_STATUSES;
  const toggleSet = (id: string) => patch({ setIds: draft.setIds.includes(id) ? draft.setIds.filter(candidate => candidate !== id) : [...draft.setIds, id] });
  const updateSlot = (index: number, slot: TcgBoosterSlot) => patch({ slots: draft.slots.map((current, position) => (position === index ? slot : current)) });

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[80px_minmax(0,1fr)]">
        <Field label="Icône">
          <Input value={draft.icon} maxLength={16} placeholder="🎴" onChange={event => patch({ icon: event.target.value })} />
        </Field>
        <Field label="Nom">
          <Input value={draft.name} maxLength={60} placeholder="Booster Première ascension" onChange={event => patch({ name: event.target.value })} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea rows={2} maxLength={280} value={draft.description} onChange={event => patch({ description: event.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Couleur">
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Couleur du booster"
              value={draft.accentColor}
              onChange={event => patch({ accentColor: event.target.value.toUpperCase() })}
              className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent"
            />
            <Input value={draft.accentColor} maxLength={7} onChange={event => patch({ accentColor: event.target.value.toUpperCase() })} />
          </div>
        </Field>
        <Field label="Prix" hint="Vide : pas vendu en boutique">
          <Input type="number" min={1} value={draft.price} onChange={event => patch({ price: event.target.value })} />
        </Field>
        <Field label="Ordre">
          <Input type="number" min={0} max={999} value={draft.sortOrder} onChange={event => patch({ sortOrder: event.target.value })} />
        </Field>
      </div>
      <Field label="Type" hint={KIND_HINTS[draft.kind]}>
        <Segmented options={TCG_BOOSTER_KINDS.map(id => ({ id, label: TCG_BOOSTER_KIND_LABELS[id] }))} value={draft.kind} onChange={kind => patch({ kind })} />
      </Field>
      <Field label="Statut" hint="Un booster en vente ou retiré ne repasse jamais en brouillon : il a pu être acheté.">
        <Segmented options={statuses.map(id => ({ id, label: TCG_BOOSTER_STATUS_LABELS[id] }))} value={draft.status} onChange={status => patch({ status })} />
      </Field>
      <CheckRow checked={draft.featured} onChange={featured => patch({ featured })}>
        Mis en avant dans la boutique
      </CheckRow>
      <Field label="Séries tirées" hint="Seules les cartes des séries publiées entrent dans le tirage.">
        {sets.length === 0 ? (
          <p className="text-sm text-white/55">Crée d’abord une série.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {sets.map(set => (
              <button
                key={set.id}
                type="button"
                data-testid="tcg-booster-set"
                aria-pressed={draft.setIds.includes(set.id)}
                onClick={() => toggleSet(set.id)}
                className={`rounded-xl border px-3 py-1.5 text-sm transition ${draft.setIds.includes(set.id) ? 'border-glow-violet/60 bg-glow-violet/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}
              >
                {set.icon || '🃏'} <span className="font-bold">{set.code}</span> <span className="text-white/60">{set.cardCount} cartes</span>
              </button>
            ))}
          </div>
        )}
      </Field>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-white/85">Composition ({draft.slots.length} cartes)</span>
          {!locked && (
            <ActionButton variant="ghost" size="sm" icon={<RotateCcw size={13} />} onClick={() => patch({ slots: defaultTcgBoosterSlots() })}>
              Taux par défaut
            </ActionButton>
          )}
        </div>
        <p className="text-xs text-white/50">
          {locked
            ? `Taux figés depuis la mise en vente : les boosters déjà achetés s’ouvrent avec les chances affichées. Crée un nouveau booster pour d’autres taux.${
                guaranteedTcgSlot(draft.slots, draft.kind) >= 0
                  ? ` Ce booster garantit une ${TCG_RARITY_LABELS[TCG_GUARANTEE_CAP]} ou mieux, désormais réservé à l’exceptionnel : retire-le de la vente et remplace-le.`
                  : ''
              }`
            : `Chaque carte tire sa rareté selon des poids relatifs ; la chance s’affiche sous chaque poids. Une rareté absente de la série est remplacée par la plus proche. Garantir une ${TCG_RARITY_LABELS[TCG_GUARANTEE_CAP]} ou mieux est réservé au booster exceptionnel.`}
        </p>
        {draft.slots.map((slot, index) => (
          <SlotEditor key={index} index={index} slot={slot} locked={!!locked} onChange={next => updateSlot(index, next)} />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <ActionButton busy={busy} icon={<Save size={15} />} onClick={() => onSubmit(inputOf(draft))}>
          {booster ? 'Enregistrer le booster' : 'Créer le booster'}
        </ActionButton>
        {onCancel && (
          <ActionButton variant="ghost" disabled={busy} onClick={onCancel}>
            Annuler
          </ActionButton>
        )}
        {onDelete && (
          <ActionButton variant="danger" disabled={busy} icon={<Trash2 size={14} />} onClick={onDelete}>
            Supprimer
          </ActionButton>
        )}
      </div>
    </div>
  );
}

const NUMBER_SETTINGS = [
  'weeklyFreeBoosters',
  'voiceFragmentsPerHour',
  'fragmentsPerBooster',
  'gameBoosterChance',
  'weeklyTradeLimit',
  'tradeRarityTolerance',
  'tradeMinServerDays',
  'tradeMinAccountDays',
] as const;

type GainsDraft = Record<'shopWeeklyLimit' | (typeof NUMBER_SETTINGS)[number], string> & {
  duplicateFragments: Record<TcgRarity, string>;
};

const gainsDraftOf = (config: TcgConfigView): GainsDraft => ({
  shopWeeklyLimit: config.shopWeeklyLimit === null ? '' : String(config.shopWeeklyLimit),
  ...(Object.fromEntries(NUMBER_SETTINGS.map(key => [key, String(config[key])])) as Record<(typeof NUMBER_SETTINGS)[number], string>),
  duplicateFragments: Object.fromEntries(TCG_RARITIES.map(rarity => [rarity, String(config.duplicateFragments[rarity])])) as Record<TcgRarity, string>,
});

const GAIN_FIELDS = [
  { key: 'weeklyFreeBoosters', label: 'Booster du lundi', hint: 'Boosters au choix offerts chaque semaine. 0 : coupé.', max: 10 },
  { key: 'voiceFragmentsPerHour', label: 'Fragments par heure de vocal', hint: 'Calculé à la minute, à la fin de chaque session. 0 : coupé.', max: 100 },
  { key: 'fragmentsPerBooster', label: 'Fragments pour un booster', hint: 'Atteint : un booster au choix, le reste est gardé.', max: 10000 },
  { key: 'gameBoosterChance', label: 'Chance de booster sur une victoire (%)', hint: 'En plus de l’argent des jeux du midi.', max: 100 },
] as const;

const TRADE_FIELDS = [
  { key: 'weeklyTradeLimit', label: 'Échanges conclus par semaine', hint: 'Par membre, des deux côtés. 0 : sans limite.', max: 50 },
  { key: 'tradeRarityTolerance', label: 'Écart de rareté toléré', hint: '0 : même rareté carte pour carte. 1 : une rareté d’écart.', max: 2 },
  { key: 'tradeMinServerDays', label: 'Ancienneté sur le serveur (jours)', hint: 'Exigée des deux membres. Anti double compte.', max: 365 },
  { key: 'tradeMinAccountDays', label: 'Âge du compte Discord (jours)', hint: 'Exigé des deux membres. Anti double compte.', max: 3650 },
] as const;

function GainsForm({ config, api, notify, onSaved }: { config: TcgConfigView; api: Api; notify: Notify; onSaved: (config: TcgConfigView) => void }) {
  const [draft, setDraft] = useState(() => gainsDraftOf(config));
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(gainsDraftOf(config)), [config]);

  const save = async () => {
    setBusy(true);
    try {
      const saved = await api.saveConfig({
        shopWeeklyLimit: draft.shopWeeklyLimit ? Number(draft.shopWeeklyLimit) : null,
        ...Object.fromEntries(NUMBER_SETTINGS.map(key => [key, Number(draft[key])])),
        duplicateFragments: Object.fromEntries(TCG_RARITIES.map(rarity => [rarity, Number(draft.duplicateFragments[rarity])])) as Record<TcgRarity, number>,
      });
      onSaved(saved);
      notify('success', 'Gains, boutique et échanges enregistrés.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-white/10 p-3">
      <p className="text-sm font-semibold">Gains, boutique et échanges</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Achats par semaine" hint="Vide : aucune limite. Seule la boutique est limitée, jamais les autres sources.">
          <Input type="number" min={1} value={draft.shopWeeklyLimit} placeholder="Sans limite" onChange={event => setDraft({ ...draft, shopWeeklyLimit: event.target.value })} />
        </Field>
        {GAIN_FIELDS.map(field => (
          <Field key={field.key} label={field.label} hint={field.hint}>
            <Input type="number" min={0} max={field.max} value={draft[field.key]} onChange={event => setDraft({ ...draft, [field.key]: event.target.value })} />
          </Field>
        ))}
      </div>
      <p className="text-xs text-white/55">Fragments rendus par double recyclé (un exemplaire de chaque carte est toujours gardé)</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TCG_RARITIES.map(rarity => (
          <Field key={rarity} label={TCG_RARITY_LABELS[rarity]}>
            <Input
              type="number"
              min={0}
              value={draft.duplicateFragments[rarity]}
              onChange={event => setDraft({ ...draft, duplicateFragments: { ...draft.duplicateFragments, [rarity]: event.target.value } })}
            />
          </Field>
        ))}
      </div>
      <p className="text-xs text-white/55">Échanges (cartes seulement, Secrète Or jamais échangeable, offre valable 72 h)</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {TRADE_FIELDS.map(field => (
          <Field key={field.key} label={field.label} hint={field.hint}>
            <Input type="number" min={0} max={field.max} value={draft[field.key]} onChange={event => setDraft({ ...draft, [field.key]: event.target.value })} />
          </Field>
        ))}
      </div>
      <ActionButton busy={busy} size="sm" icon={<Save size={13} />} onClick={() => void save()}>
        Enregistrer
      </ActionButton>
    </div>
  );
}

export function TcgBoostersPanel({
  api,
  sets,
  config,
  notify,
  onConfigSaved,
  onRequestDelete,
}: {
  api: Api;
  sets: TcgSetView[];
  config: TcgConfigView;
  notify: Notify;
  onConfigSaved: (config: TcgConfigView) => void;
  onRequestDelete: (title: string, run: () => Promise<void>) => void;
}) {
  const [boosters, setBoosters] = useState<TcgBoosterView[] | null>(null);
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const loaded = await api.boosters();
      setBoosters(loaded);
      setSelected(current => current ?? loaded[0]?.id ?? 'new');
    } catch (error) {
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!boosters) return <p className="text-sm text-white/55">Chargement des boosters…</p>;

  const booster = boosters.find(candidate => candidate.id === selected) ?? null;

  const submit = async (input: TcgBoosterInput) => {
    setBusy(true);
    try {
      const saved = booster ? await api.updateBooster(booster.id, input) : await api.createBooster(input);
      setSelected(saved.id);
      await load();
      notify('success', `${saved.name} enregistré (${TCG_BOOSTER_STATUS_LABELS[saved.status].toLowerCase()}, ${saved.poolSize} carte(s) tirables).`);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const requestDelete = (target: TcgBoosterView) =>
    onRequestDelete(target.name, async () => {
      await api.deleteBooster(target.id);
      setSelected(null);
      await load();
    });

  return (
    <div className="flex flex-col gap-4">
      <GainsForm config={config} api={api} notify={notify} onSaved={onConfigSaved} />
      <div className="flex flex-wrap gap-2">
        {boosters.map(candidate => (
          <button
            key={candidate.id}
            type="button"
            onClick={() => setSelected(candidate.id)}
            className={`flex min-w-0 max-w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${
              candidate.id === selected ? 'border-glow-violet/60 bg-glow-violet/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'
            }`}
          >
            <span>{candidate.icon || <Package size={14} />}</span>
            <span className="min-w-0 truncate font-bold">{candidate.name}</span>
            <span className="text-white/55">{candidate.price === null ? 'hors boutique' : candidate.price}</span>
            <StatusPill tone={STATUS_TONES[candidate.status]}>{TCG_BOOSTER_STATUS_LABELS[candidate.status]}</StatusPill>
            {candidate.status === 'active' && guaranteedTcgSlot(candidate.slots, candidate.kind) >= 0 && <StatusPill tone="warn">Rare garantie</StatusPill>}
          </button>
        ))}
        <ActionButton variant="ghost" size="sm" icon={<Plus size={13} />} disabled={selected === 'new'} onClick={() => setSelected('new')}>
          Nouveau booster
        </ActionButton>
      </div>
      <BoosterForm
        booster={booster}
        sets={sets}
        config={config}
        busy={busy}
        onSubmit={input => void submit(input)}
        onCancel={booster || boosters.length === 0 ? undefined : () => setSelected(boosters[0].id)}
        onDelete={booster?.status === 'draft' ? () => requestDelete(booster) : undefined}
      />
    </div>
  );
}
