import { ImagePlus, Plus, Save, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { TCG_RARITY_LABELS } from '../../../../../../src/features/tcg/tcg.types';
import {
  TCG_ILLUSTRATION_SIZES,
  TCG_ILLUSTRATION_STYLE_REFERENCES,
  type TcgIllustrationCatalog,
  type TcgIllustrationEntry,
  type TcgIllustrationGeneration,
  type TcgIllustrationPricing,
  type TcgIllustrationSize,
} from '../../../../../../src/features/tcg/tcg-illustration.types';
import { errorText } from '../../../../lib/admin-sections-api';
import { ActionButton, CheckRow, Field, Input, Select, Textarea } from '../../shared/AdminControls';
import { PrivateImage } from './PrivateImage';
import type { StudioContext } from './studio-context';

type EntryList = 'scenes' | 'outfits' | 'settings';

const LISTS: { key: EntryList; label: string; hint: string }[] = [
  { key: 'scenes', label: 'Scènes', hint: 'Ce que fait le membre (obligatoire dans un lot).' },
  { key: 'outfits', label: 'Tenues', hint: 'Facultatif : sans tenue choisie, celle de la scène.' },
  { key: 'settings', label: 'Décors', hint: 'Facultatif : le paysage autour.' },
];

const PRICE_FIELDS: { key: Exclude<keyof TcgIllustrationPricing, 'imageOutputTokens'>; label: string }[] = [
  { key: 'inputPerMillion', label: 'Entrée ($ / M jetons)' },
  { key: 'textOutputPerMillion', label: 'Sortie texte et réflexion ($ / M)' },
  { key: 'imageOutputPerMillion', label: 'Sortie image ($ / M)' },
  { key: 'referenceImageTokens', label: 'Jetons par image de référence' },
  { key: 'promptTokens', label: 'Jetons du texte' },
  { key: 'thinkingTokens', label: 'Jetons de réflexion' },
];

function EntriesEditor({ entries, onChange }: { entries: TcgIllustrationEntry[]; onChange: (entries: TcgIllustrationEntry[]) => void }) {
  const patch = (index: number, changes: Partial<TcgIllustrationEntry>) => onChange(entries.map((entry, at) => (at === index ? { ...entry, ...changes } : entry)));
  return (
    <div className="flex flex-col gap-2">
      {entries.map((entry, index) => (
        <div key={entry.id || index} className="grid gap-2 rounded-lg border border-white/8 bg-white/[0.02] p-2 sm:grid-cols-[180px_minmax(0,1fr)_auto]">
          <Input value={entry.label} maxLength={60} placeholder="Libellé" onChange={event => patch(index, { label: event.target.value })} />
          <Textarea rows={2} maxLength={600} value={entry.prompt} placeholder="Description envoyée au modèle" onChange={event => patch(index, { prompt: event.target.value })} />
          <div className="flex items-start gap-2">
            <CheckRow checked={entry.enabled} onChange={enabled => patch(index, { enabled })}>
              Actif
            </CheckRow>
            <button type="button" aria-label="Retirer" className="text-white/50 hover:text-rose-300" onClick={() => onChange(entries.filter((_, at) => at !== index))}>
              <X size={15} />
            </button>
          </div>
        </div>
      ))}
      <div>
        <ActionButton variant="ghost" size="sm" icon={<Plus size={13} />} onClick={() => onChange([...entries, { id: '', label: '', prompt: '', enabled: true }])}>
          Ajouter
        </ActionButton>
      </div>
    </div>
  );
}

const numberOf = (value: string) => (value.trim() === '' ? NaN : Number(value));

/** Le brouillon suit le serveur tant qu'il n'a pas été modifié : un rechargement du studio n'efface jamais une saisie en cours. */
function useDraft<T>(saved: T): [T, Dispatch<SetStateAction<T>>] {
  const [draft, setDraft] = useState(saved);
  const synced = useRef(JSON.stringify(saved));
  const savedKey = JSON.stringify(saved);
  useEffect(() => {
    if (savedKey === synced.current) return;
    const previous = synced.current;
    synced.current = savedKey;
    setDraft(current => (JSON.stringify(current) === previous ? (JSON.parse(savedKey) as T) : current));
  }, [savedKey]);
  return [draft, setDraft];
}

export function IllustrationCatalogPanel({ context }: { context: StudioContext }) {
  const { studio, api, notify, setStudio, reload, session } = context;
  const [catalog, setCatalog] = useDraft<TcgIllustrationCatalog>(studio.catalog);
  const [generation, setGeneration] = useDraft<TcgIllustrationGeneration>(studio.generation);
  const [busy, setBusy] = useState(false);

  const patchCatalog = (changes: Partial<TcgIllustrationCatalog>) => setCatalog(current => ({ ...current, ...changes }));
  const patchPricing = (changes: Partial<TcgIllustrationPricing>) => setGeneration(current => ({ ...current, pricing: { ...current.pricing, ...changes } }));

  const save = async () => {
    setBusy(true);
    try {
      const saved = await api.saveCatalog({ ...catalog, generation });
      setCatalog(saved.catalog);
      setGeneration(saved.generation);
      setStudio(saved);
      notify('success', 'Catalogue enregistré. Les lots déjà lancés gardent leur texte et leur tarif.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const uploadStyle = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      for (const file of [...files].slice(0, TCG_ILLUSTRATION_STYLE_REFERENCES - studio.styleReferences.length)) await api.addStyleReference(file);
    } catch (error) {
      notify('error', errorText(error));
    }
    await reload();
  };

  return (
    <div className="flex flex-col gap-4">
      <Field label="Thème de l’extension">
        <Textarea rows={2} maxLength={600} value={catalog.theme} onChange={event => patchCatalog({ theme: event.target.value })} />
      </Field>
      <Field label="Style pictural" hint="Repris dans chaque demande, avec les règles fixes : peinture de montagne, ressemblance gardée, ni cadre, ni texte, ni effet.">
        <Textarea rows={3} maxLength={1000} value={catalog.stylePrompt} onChange={event => patchCatalog({ stylePrompt: event.target.value })} />
      </Field>

      <div>
        <p className="mb-2 text-sm font-semibold text-white/85">Références de style ({studio.styleReferences.length}/{TCG_ILLUSTRATION_STYLE_REFERENCES})</p>
        <div className="flex flex-wrap items-center gap-2">
          {studio.styleReferences.map(reference => (
            <div key={reference.id} className="relative">
              <PrivateImage session={session} url={reference.url} alt="Référence de style" className="h-20 w-20 rounded-lg" />
              <button
                type="button"
                aria-label="Retirer la référence"
                className="absolute -right-1.5 -top-1.5 rounded-full border border-white/20 bg-night-900 p-0.5 text-white/80 hover:text-rose-300"
                onClick={() =>
                  void api
                    .removeStyleReference(reference.id)
                    .then(reload)
                    .catch(error => notify('error', errorText(error)))
                }
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          {studio.styleReferences.length < TCG_ILLUSTRATION_STYLE_REFERENCES && (
            <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/20 text-xs text-white/55 hover:border-white/40">
              <ImagePlus size={16} /> Ajouter
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={event => void uploadStyle(event.target.files)} />
            </label>
          )}
        </div>
        <p className="mt-1 text-xs text-white/45">Le modèle n’en reprend que la palette, la touche et la lumière, jamais le contenu.</p>
      </div>

      {LISTS.map(list => (
        <details key={list.key} className="rounded-xl border border-white/10 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-white/85">
            {list.label} ({catalog[list.key].filter(entry => entry.enabled).length} actives) <span className="font-normal text-white/45">· {list.hint}</span>
          </summary>
          <div className="mt-3">
            <EntriesEditor entries={catalog[list.key]} onChange={entries => patchCatalog({ [list.key]: entries })} />
          </div>
        </details>
      ))}

      <details className="rounded-xl border border-white/10 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-white/85">Ambiance par rareté</summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {catalog.rarities.map(direction => (
            <Field key={direction.rarity} label={TCG_RARITY_LABELS[direction.rarity]}>
              <Input
                value={direction.prompt}
                maxLength={400}
                onChange={event => patchCatalog({ rarities: catalog.rarities.map(item => (item.rarity === direction.rarity ? { ...item, prompt: event.target.value } : item)) })}
              />
            </Field>
          ))}
        </div>
      </details>

      <details className="rounded-xl border border-white/10 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-white/85">
          Modèle et tarifs <span className="font-normal text-white/45">· à revoir si Google change ses prix (ai.google.dev/pricing)</span>
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Field label="Modèle Gemini">
            <Input value={generation.model} onChange={event => setGeneration(current => ({ ...current, model: event.target.value.trim() }))} />
          </Field>
          <Field label="Taille d’image">
            <Select value={generation.imageSize} onChange={event => setGeneration(current => ({ ...current, imageSize: event.target.value as TcgIllustrationSize }))}>
              {TCG_ILLUSTRATION_SIZES.map(size => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Images du lot pilote">
            <Input type="number" min={1} max={20} value={generation.pilotSize} onChange={event => setGeneration(current => ({ ...current, pilotSize: numberOf(event.target.value) }))} />
          </Field>
          <Field label="Images par lot (plafond)">
            <Input type="number" min={1} max={1000} value={generation.maxImagesPerLot} onChange={event => setGeneration(current => ({ ...current, maxImagesPerLot: numberOf(event.target.value) }))} />
          </Field>
          {PRICE_FIELDS.map(field => (
            <Field key={field.key} label={field.label}>
              <Input type="number" min={0} step="any" value={generation.pricing[field.key]} onChange={event => patchPricing({ [field.key]: numberOf(event.target.value) })} />
            </Field>
          ))}
          {TCG_ILLUSTRATION_SIZES.map(size => (
            <Field key={size} label={`Jetons d’une image ${size}`}>
              <Input
                type="number"
                min={1}
                value={generation.pricing.imageOutputTokens[size]}
                onChange={event => patchPricing({ imageOutputTokens: { ...generation.pricing.imageOutputTokens, [size]: numberOf(event.target.value) } })}
              />
            </Field>
          ))}
        </div>
      </details>

      <div className="flex justify-end">
        <ActionButton icon={<Save size={14} />} busy={busy} onClick={() => void save()}>
          Enregistrer le catalogue
        </ActionButton>
      </div>
    </div>
  );
}
