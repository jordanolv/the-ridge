import { useEffect, useState } from 'react';
import { ActionButton, Field, Input } from './AdminControls';

export interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'primary' | 'success' | 'danger';
  onConfirm: () => Promise<void> | void;
}

export function ConfirmDialog({ state, onClose }: { state: ConfirmState | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!state) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, busy, onClose]);

  if (!state) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      await state.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 pt-below-overlay-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="glass-blur w-full max-w-md border-white/15 bg-night-900/95 p-5 shadow-2xl">
        <h3 id="confirm-title" className="text-base font-bold text-white">
          {state.title}
        </h3>
        <p className="mt-2 whitespace-pre-line text-sm text-white/70">{state.message}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <ActionButton variant="ghost" disabled={busy} onClick={onClose}>
            Annuler
          </ActionButton>
          <ActionButton variant={state.tone ?? 'danger'} busy={busy} onClick={() => void confirm()}>
            {state.confirmLabel}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

export interface PromptState {
  title: string;
  label: string;
  placeholder?: string;
  defaultValue?: string;
  maxLength?: number;
  confirmLabel: string;
  onSubmit: (value: string) => Promise<void> | void;
}

export function PromptDialog({ state, onClose }: { state: PromptState | null; onClose: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state) setValue(state.defaultValue ?? '');
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, busy, onClose]);

  if (!state) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await state.onSubmit(trimmed);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 pt-below-overlay-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="prompt-title">
      <form onSubmit={submit} className="glass-blur w-full max-w-md border-white/15 bg-night-900/95 p-5 shadow-2xl">
        <h3 id="prompt-title" className="text-base font-bold text-white">
          {state.title}
        </h3>
        <div className="mt-3">
          <Field label={state.label}>
            <Input autoFocus value={value} onChange={event => setValue(event.target.value)} placeholder={state.placeholder} maxLength={state.maxLength ?? 90} />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <ActionButton variant="ghost" disabled={busy} onClick={onClose}>
            Annuler
          </ActionButton>
          <ActionButton type="submit" variant="primary" busy={busy} disabled={!value.trim()}>
            {state.confirmLabel}
          </ActionButton>
        </div>
      </form>
    </div>
  );
}
