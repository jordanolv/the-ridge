import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TCG_SET_STATUSES, TCG_SET_STATUS_LABELS, type TcgSetInput, type TcgSetStatus, type TcgSetView } from '../../../../../src/features/tcg/tcg.types';
import { Segmented } from '../../ui';
import { ActionButton, Field, Input, Textarea } from '../shared/AdminControls';

interface SetDraft {
  code: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  boosterPrice: string;
  status: TcgSetStatus;
  sortOrder: string;
}

const draftOf = (set: TcgSetView | null): SetDraft => ({
  code: set?.code ?? '',
  name: set?.name ?? '',
  description: set?.description ?? '',
  icon: set?.icon ?? '',
  accentColor: set?.accentColor ?? '#F5C451',
  boosterPrice: set?.boosterPrice ? String(set.boosterPrice) : '',
  status: set?.status ?? 'draft',
  sortOrder: String(set?.sortOrder ?? 0),
});

const inputOf = (draft: SetDraft): TcgSetInput => ({
  code: draft.code,
  name: draft.name,
  description: draft.description,
  icon: draft.icon,
  accentColor: draft.accentColor,
  boosterPrice: draft.boosterPrice ? Number(draft.boosterPrice) : null,
  status: draft.status,
  sortOrder: Number(draft.sortOrder) || 0,
});

export function TcgSetForm({
  set,
  defaultBoosterPrice,
  busy,
  onSubmit,
  onCancel,
}: {
  set: TcgSetView | null;
  defaultBoosterPrice: number;
  busy: boolean;
  onSubmit: (input: TcgSetInput) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<SetDraft>(() => draftOf(set));
  useEffect(() => setDraft(draftOf(set)), [set]);
  const patch = (changes: Partial<SetDraft>) => setDraft(current => ({ ...current, ...changes }));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[110px_80px_minmax(0,1fr)]">
        <Field label="Code">
          <Input value={draft.code} maxLength={5} placeholder="TRG" onChange={event => patch({ code: event.target.value.toUpperCase() })} />
        </Field>
        <Field label="Icône">
          <Input value={draft.icon} maxLength={16} placeholder="⛰️" onChange={event => patch({ icon: event.target.value })} />
        </Field>
        <Field label="Nom">
          <Input value={draft.name} maxLength={60} placeholder="Première ascension" onChange={event => patch({ name: event.target.value })} />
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
              aria-label="Couleur de la série"
              value={draft.accentColor}
              onChange={event => patch({ accentColor: event.target.value.toUpperCase() })}
              className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent"
            />
            <Input value={draft.accentColor} maxLength={7} onChange={event => patch({ accentColor: event.target.value.toUpperCase() })} />
          </div>
        </Field>
        <Field label="Prix du booster" hint={`Vide : ${defaultBoosterPrice} (réglage global)`}>
          <Input type="number" min={1} max={1000} value={draft.boosterPrice} onChange={event => patch({ boosterPrice: event.target.value })} />
        </Field>
        <Field label="Ordre">
          <Input type="number" min={0} max={999} value={draft.sortOrder} onChange={event => patch({ sortOrder: event.target.value })} />
        </Field>
      </div>
      <Field label="Statut">
        <Segmented options={TCG_SET_STATUSES.map(id => ({ id, label: TCG_SET_STATUS_LABELS[id] }))} value={draft.status} onChange={status => patch({ status })} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <ActionButton busy={busy} icon={<Save size={15} />} onClick={() => onSubmit(inputOf(draft))}>
          {set ? 'Enregistrer la série' : 'Créer la série'}
        </ActionButton>
        {onCancel && (
          <ActionButton variant="ghost" disabled={busy} onClick={onCancel}>
            Annuler
          </ActionButton>
        )}
      </div>
    </div>
  );
}
