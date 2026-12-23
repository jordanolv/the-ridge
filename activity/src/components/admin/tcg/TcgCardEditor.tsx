import { Save, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  defaultFullArt,
  TCG_DEFAULT_FOCUS_Y,
  TCG_RARITIES,
  TCG_RARITY_COLORS,
  TCG_RARITY_LABELS,
  type TcgCardInput,
  type TcgCardView,
  type TcgConfigView,
  type TcgRarity,
  type TcgSetView,
} from '../../../../../src/features/tcg/tcg.types';
import type { TcgStyleView } from '../../../../../src/features/tcg/tcg-style';
import { errorText } from '../../../lib/admin-sections-api';
import type { TcgAdminApi } from '../../../lib/tcg-admin-api';
import { tcgCardLook, tcgCardSet, tcgImageUrl } from '../../../lib/tcg-display';
import { TcgCard } from '../../tcg/TcgCard';
import { ActionButton, CheckRow, Field, Input, Select, Textarea, type NoticeTone } from '../shared/AdminControls';
import { TcgImageDrop } from './TcgImageDrop';

const CATEGORY_CHIPS = ['PORTRAIT', 'REF', 'LÉGENDE', 'MOMENT', 'NOËL'];
const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';
const OVERLAY_ACCEPT = 'image/png,image/webp';

interface Draft {
  number: string;
  title: string;
  subtitle: string;
  categoryLabel: string;
  rarity: TcgRarity;
  fullArt: boolean;
  flavorText: string;
  quote: string;
  accentColor: string;
  artistCredit: string;
  imageAssetId: string | null;
  imageUrl: string | null;
  imageFocusY: number;
  customOverlayAssetId: string | null;
  customOverlayHidesText: boolean;
}

function draftOf(card: TcgCardView | null, nextNumber: number): Draft {
  return {
    number: String(card?.number ?? nextNumber),
    title: card?.title ?? '',
    subtitle: card?.subtitle ?? '',
    categoryLabel: card?.categoryLabel ?? 'PORTRAIT',
    rarity: card?.rarity ?? 'common',
    fullArt: card?.fullArt ?? false,
    flavorText: card?.flavorText ?? '',
    quote: card?.quote ?? '',
    accentColor: card?.accentColor ?? '',
    artistCredit: card?.artistCredit ?? '',
    imageAssetId: card?.imageAssetId ?? null,
    imageUrl: card?.imageAssetId ? tcgImageUrl(card.imageAssetId) : card?.imageUrl ?? null,
    imageFocusY: card?.imageFocusY ?? TCG_DEFAULT_FOCUS_Y,
    customOverlayAssetId: card?.customOverlayAssetId ?? null,
    customOverlayHidesText: card?.customOverlayHidesText ?? false,
  };
}

const inputOf = (draft: Draft): TcgCardInput => ({
  number: Number(draft.number),
  title: draft.title,
  subtitle: draft.subtitle || null,
  categoryLabel: draft.categoryLabel,
  rarity: draft.rarity,
  fullArt: draft.fullArt,
  flavorText: draft.flavorText,
  quote: draft.quote || null,
  accentColor: draft.accentColor || null,
  artistCredit: draft.artistCredit || null,
  imageAssetId: draft.imageAssetId,
  imageFocusY: draft.imageFocusY,
  customOverlayAssetId: draft.customOverlayAssetId,
  customOverlayHidesText: draft.customOverlayHidesText,
});

function previewCard(draft: Draft, base: TcgCardView | null): TcgCardView {
  const now = new Date().toISOString();
  return {
    ...(inputOf(draft) as Required<TcgCardInput>),
    id: base?.id ?? 'draft',
    setId: base?.setId ?? '',
    number: Number(draft.number) || 0,
    title: draft.title || 'Titre de la carte',
    categoryLabel: draft.categoryLabel || 'PORTRAIT',
    imageUrl: draft.imageUrl,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
}

export function TcgCardEditor({
  api,
  set,
  config,
  styles,
  card,
  nextNumber,
  notify,
  onSaved,
  onDeleted,
  onClose,
  onRequestDelete,
}: {
  api: TcgAdminApi;
  set: TcgSetView;
  config: TcgConfigView;
  styles: TcgStyleView[];
  card: TcgCardView | null;
  nextNumber: number;
  notify: (tone: NoticeTone, text: string) => void;
  onSaved: (card: TcgCardView) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
  onRequestDelete: (title: string, run: () => Promise<void>) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(card, nextNumber));
  const [fullArtTouched, setFullArtTouched] = useState(card !== null);
  const [busy, setBusy] = useState<'save' | 'image' | 'overlay' | null>(null);

  useEffect(() => {
    setDraft(draftOf(card, nextNumber));
    setFullArtTouched(card !== null);
  }, [card, nextNumber]);

  const patch = (changes: Partial<Draft>) => setDraft(current => ({ ...current, ...changes }));

  const setRarity = (rarity: TcgRarity) => patch(fullArtTouched ? { rarity } : { rarity, fullArt: defaultFullArt(rarity) });

  const upload = async (file: File, kind: 'image' | 'overlay') => {
    setBusy(kind);
    try {
      const uploaded = await api.uploadImage(file, kind === 'overlay' ? 'overlay' : 'illustration');
      const url = tcgImageUrl(uploaded.id);
      patch(kind === 'image' ? { imageAssetId: uploaded.id, imageUrl: url } : { customOverlayAssetId: uploaded.id });
      notify('success', kind === 'image' ? 'Illustration téléversée : enregistre la carte pour la garder.' : 'Overlay téléversé : enregistre la carte pour le garder.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('save');
    try {
      const saved = card ? await api.updateCard(card.id, inputOf(draft)) : await api.createCard(set.id, inputOf(draft));
      onSaved(saved);
      notify('success', card ? `Carte « ${saved.title} » enregistrée.` : `Carte « ${saved.title} » créée.`);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestDelete = () => {
    if (!card) return;
    onRequestDelete(card.title, async () => {
      await api.deleteCard(card.id);
      onDeleted(card.id);
      notify('success', `Carte « ${card.title} » supprimée.`);
    });
  };

  const live = previewCard(draft, card);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-[90px_minmax(0,1fr)]">
          <Field label="N°">
            <Input type="number" min={1} max={999} value={draft.number} onChange={event => patch({ number: event.target.value })} />
          </Field>
          <Field label="Titre">
            <Input maxLength={40} value={draft.title} placeholder="Le Guetteur" onChange={event => patch({ title: event.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Sous-titre (optionnel)">
            <Input maxLength={40} value={draft.subtitle} onChange={event => patch({ subtitle: event.target.value })} />
          </Field>
          <Field label="Rareté">
            <Select value={draft.rarity} onChange={event => setRarity(event.target.value as TcgRarity)}>
              {TCG_RARITIES.map(rarity => (
                <option key={rarity} value={rarity}>
                  {TCG_RARITY_LABELS[rarity]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Catégorie">
          <div className="flex flex-col gap-2">
            <Input maxLength={24} value={draft.categoryLabel} onChange={event => patch({ categoryLabel: event.target.value.toUpperCase() })} />
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_CHIPS.map(chip => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => patch({ categoryLabel: chip })}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    draft.categoryLabel === chip ? 'border-glow-violet/60 bg-glow-violet/20 text-white' : 'border-white/12 text-white/60 hover:text-white'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </Field>
        <Field label="Texte / anecdote">
          <Textarea rows={3} maxLength={240} value={draft.flavorText} onChange={event => patch({ flavorText: event.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Citation (optionnelle)">
            <Input maxLength={160} value={draft.quote} onChange={event => patch({ quote: event.target.value })} />
          </Field>
          <Field label="Crédit artiste (optionnel)">
            <Input maxLength={40} value={draft.artistCredit} onChange={event => patch({ artistCredit: event.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Couleur d’accent" hint="Vide : couleur de la rareté">
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Couleur d’accent"
                value={draft.accentColor || TCG_RARITY_COLORS[draft.rarity]}
                onChange={event => patch({ accentColor: event.target.value.toUpperCase() })}
                className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent"
              />
              <Input value={draft.accentColor} placeholder={TCG_RARITY_COLORS[draft.rarity]} maxLength={7} onChange={event => patch({ accentColor: event.target.value.toUpperCase() })} />
            </div>
          </Field>
          <div className="flex flex-col justify-end gap-2 pb-1">
            <CheckRow
              checked={draft.fullArt}
              onChange={fullArt => {
                setFullArtTouched(true);
                patch({ fullArt });
              }}
            >
              Full art (illustration plein cadre)
            </CheckRow>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Illustration">
            <TcgImageDrop
              label={draft.imageAssetId ? 'Remplacer l’illustration' : 'Déposer une illustration'}
              hint="PNG, JPEG ou WebP · 2 Mo max"
              accept={IMAGE_ACCEPT}
              busy={busy === 'image'}
              onFile={file => void upload(file, 'image')}
            />
          </Field>
          <Field label={`Recadrage vertical : ${draft.imageFocusY} %`} hint="0 % = haut de l’image, 100 % = bas">
            <input
              type="range"
              min={0}
              max={100}
              value={draft.imageFocusY}
              onChange={event => patch({ imageFocusY: Number(event.target.value) })}
              className="mt-2 w-full accent-glow-violet"
            />
          </Field>
        </div>
        <details className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-white/75">Overlay perso de cette carte</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <TcgImageDrop
              compact
              label={draft.customOverlayAssetId ? 'Remplacer l’overlay' : 'PNG ou WebP transparent'}
              hint=""
              accept={OVERLAY_ACCEPT}
              busy={busy === 'overlay'}
              onFile={file => void upload(file, 'overlay')}
            />
            {draft.customOverlayAssetId && (
              <ActionButton variant="ghost" size="sm" icon={<X size={13} />} onClick={() => patch({ customOverlayAssetId: null })}>
                Retirer
              </ActionButton>
            )}
          </div>
          <CheckRow className="mt-2" checked={draft.customOverlayHidesText} disabled={!draft.customOverlayAssetId} onChange={customOverlayHidesText => patch({ customOverlayHidesText })}>
            L’overlay contient déjà le texte (masquer titre, lore et numéro)
          </CheckRow>
        </details>
        <div className="flex flex-wrap gap-2 pt-1">
          <ActionButton busy={busy === 'save'} disabled={busy !== null} icon={<Save size={15} />} onClick={() => void save()}>
            {card ? 'Enregistrer' : 'Créer la carte'}
          </ActionButton>
          <ActionButton variant="ghost" disabled={busy !== null} onClick={onClose}>
            Fermer
          </ActionButton>
          {card && (
            <ActionButton variant="danger" disabled={busy !== null} icon={<Trash2 size={15} />} onClick={requestDelete} className="ml-auto">
              Supprimer
            </ActionButton>
          )}
        </div>
      </div>
      <div className="order-first flex min-w-0 flex-col items-center gap-2 lg:order-none lg:sticky lg:top-4 lg:self-start">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Aperçu en direct</span>
        <TcgCard card={live} set={tcgCardSet(set)} {...tcgCardLook({ ...live, setId: set.id }, set, config, styles)} size="lg" />
      </div>
    </div>
  );
}
