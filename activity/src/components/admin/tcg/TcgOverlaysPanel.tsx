import { X } from 'lucide-react';
import { useState } from 'react';
import {
  TCG_CARD_MODES,
  TCG_RARITIES,
  TCG_RARITY_COLORS,
  TCG_RARITY_LABELS,
  type TcgCardMode,
  type TcgOverlaySlot,
  type TcgRarity,
  type TcgSetView,
  type TcgWorkshopView,
} from '../../../../../src/features/tcg/tcg.types';
import { errorText } from '../../../lib/admin-sections-api';
import type { TcgAdminApi } from '../../../lib/tcg-admin-api';
import { tcgImageUrl } from '../../../lib/tcg-display';
import { ActionButton, CheckRow, Field, Select, type NoticeTone } from '../shared/AdminControls';
import { TcgImageDrop } from './TcgImageDrop';

const MODE_LABELS: Record<TcgCardMode, string> = { classic: 'Classique', fullArt: 'Full art' };

export function TcgOverlaysPanel({
  api,
  workshop,
  currentSet,
  notify,
  onSaved,
}: {
  api: TcgAdminApi;
  workshop: TcgWorkshopView;
  currentSet: TcgSetView | null;
  notify: (tone: NoticeTone, text: string) => void;
  onSaved: (workshop: TcgWorkshopView) => void;
}) {
  const [scope, setScope] = useState<string>('global');
  const [busy, setBusy] = useState<string | null>(null);
  const owner = scope === 'global' ? workshop.config : workshop.sets.find(set => set.id === scope) ?? workshop.config;
  const slotOf = (rarity: TcgRarity, mode: TcgCardMode): TcgOverlaySlot | undefined =>
    owner.overlays.find(slot => slot.rarity === rarity && slot.mode === mode);

  const save = async (rarity: TcgRarity, mode: TcgCardMode, assetId: string | null, hideText: boolean) => {
    setBusy(`${rarity}:${mode}`);
    try {
      onSaved(await api.saveOverlay({ scope, rarity, mode, assetId, hideText }));
      notify('success', assetId ? `Overlay ${TCG_RARITY_LABELS[rarity]} · ${MODE_LABELS[mode]} enregistré.` : 'Overlay retiré : retour au cadre par défaut.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const upload = async (rarity: TcgRarity, mode: TcgCardMode, file: File) => {
    setBusy(`${rarity}:${mode}`);
    try {
      const uploaded = await api.uploadImage(file, 'overlay');
      await save(rarity, mode, uploaded.id, slotOf(rarity, mode)?.hideText ?? false);
    } catch (error) {
      notify('error', errorText(error));
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-white/55">
        Un PNG ou WebP transparent au format 5:7 remplace le cadre par défaut. Ordre appliqué : overlay de la carte, puis celui de la série, puis le global.
      </p>
      <Field label="Portée" className="max-w-xs">
        <Select value={scope} onChange={event => setScope(event.target.value)}>
          <option value="global">Global (toutes les séries)</option>
          {workshop.sets.map(set => (
            <option key={set.id} value={set.id}>
              Série {set.code} · {set.name}
              {currentSet?.id === set.id ? ' (ouverte)' : ''}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {TCG_RARITIES.map(rarity =>
          TCG_CARD_MODES.map(mode => {
            const slot = slotOf(rarity, mode);
            const key = `${rarity}:${mode}`;
            return (
              <div key={key} className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="flex items-center gap-2">
                  <div
                    className="h-14 w-10 shrink-0 rounded-md border bg-cover bg-center"
                    style={{ borderColor: TCG_RARITY_COLORS[rarity], backgroundImage: slot ? `url("${tcgImageUrl(slot.assetId)}")` : undefined }}
                  />
                  <div className="min-w-0 text-xs">
                    <div className="font-semibold" style={{ color: TCG_RARITY_COLORS[rarity] }}>
                      {TCG_RARITY_LABELS[rarity]}
                    </div>
                    <div className="text-white/55">{MODE_LABELS[mode]}</div>
                  </div>
                  {slot && (
                    <button
                      type="button"
                      aria-label="Retirer l’overlay"
                      disabled={busy !== null}
                      onClick={() => void save(rarity, mode, null, false)}
                      className="ml-auto rounded-lg p-1 text-white/50 transition hover:bg-white/10 hover:text-white"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <TcgImageDrop compact label={slot ? 'Remplacer' : 'Téléverser'} hint="" accept="image/png,image/webp" busy={busy === key} onFile={file => void upload(rarity, mode, file)} />
                {slot && (
                  <CheckRow checked={slot.hideText} disabled={busy !== null} onChange={hideText => void save(rarity, mode, slot.assetId, hideText)}>
                    <span className="text-xs">Le PNG contient le texte</span>
                  </CheckRow>
                )}
              </div>
            );
          }),
        )}
      </div>
      {busy && (
        <ActionButton variant="ghost" size="sm" busy disabled className="self-start">
          Enregistrement…
        </ActionButton>
      )}
    </div>
  );
}
