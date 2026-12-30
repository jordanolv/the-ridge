import { Ban, Camera, CircleUser, EyeOff, Glasses, Lock, ScanFace, ShieldCheck, Trash2, UsersRound } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { MemberPhotosView } from '../../../../src/features/member-photos/member-photos.types';
import { PhotoSlot } from './PhotoSlot';
import { PhotoStatusBadge } from './PhotoStatus';
import { Card, CardTitle } from '../ui';
import { errorMessage, memberPhotosApi } from '../../lib/member-photos-api';
import { normalizePhotoForUpload } from '../../lib/member-photos-normalize';
import type { Session } from '../../lib/session';

const GUIDELINES: { icon: ReactNode; text: string }[] = [
  { icon: <ScanFace size={16} />, text: 'Visage bien visible et net, de face ou presque' },
  { icon: <Glasses size={16} />, text: 'Sans lunettes de soleil ni masque' },
  { icon: <CircleUser size={16} />, text: 'Une seule personne : toi' },
  { icon: <UsersRound size={16} />, text: 'Aucune photo de groupe' },
];

function Notice() {
  return (
    <Card delay={120} className="flex flex-col gap-3 text-sm text-thieves-cream/80">
      <p className="flex gap-2.5">
        <Lock size={16} className="mt-0.5 shrink-0 text-thieves-sky" />
        <span>
          Ces photos pourront servir plus tard à créer des cartes du Ridge TCG à ton image. Elles restent <strong className="text-thieves-cream">privées</strong> :
          seuls toi et Jordan, qui les vérifie, pouvez les voir.
        </span>
      </p>
      <p className="flex gap-2.5">
        <EyeOff size={16} className="mt-0.5 shrink-0 text-thieves-sky" />
        <span>Rien n’est publié ni généré pour l’instant. Une carte à ton image ne sera visible sur Discord qu’après validation de tes photos.</span>
      </p>
    </Card>
  );
}

function Guidelines({ view }: { view: MemberPhotosView }) {
  const { limits } = view;
  return (
    <Card delay={60}>
      <CardTitle icon={<Camera size={16} />}>Bien choisir tes photos</CardTitle>
      <ul className="grid gap-2 text-sm text-thieves-cream/85 sm:grid-cols-2 lg:grid-cols-1">
        {GUIDELINES.map(({ icon, text }) => (
          <li key={text} className="flex items-center gap-2.5">
            <span className="shrink-0 text-thieves-sky">{icon}</span>
            {text}
          </li>
        ))}
      </ul>
      <p className="mt-3 font-mono text-[11px] leading-relaxed text-thieves-muted">
        {limits.minPhotos} à {limits.maxPhotos} photos · {limits.formats.join(', ')} · {Math.round(limits.maxBytes / 1024 / 1024)} Mo au plus · au moins {limits.minSide} px de côté
      </p>
    </Card>
  );
}

function DeleteAll({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirming) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setConfirming(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Trash2 size={16} /> Supprimer mes photos
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label="Confirmer la suppression" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-white/75">Tout effacer, fichiers et validation compris ?</span>
      <button
        type="button"
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          await onConfirm().finally(() => setBusy(false));
          setConfirming(false);
        }}
        className="inline-flex items-center gap-2 rounded-xl bg-rose-500/80 px-4 py-2 font-semibold text-white transition hover:bg-rose-500 disabled:cursor-wait"
      >
        <Trash2 size={16} /> Oui, tout supprimer
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="rounded-xl border border-white/15 px-4 py-2 font-semibold text-white/80 transition hover:bg-white/5">
        Annuler
      </button>
    </div>
  );
}

function PhotoCount({ count, limits }: { count: number; limits: MemberPhotosView['limits'] }) {
  return (
    <div className="flex items-center gap-3">
      <div aria-hidden className="flex gap-1">
        {Array.from({ length: limits.maxPhotos }, (_, index) => (
          <span key={index} className={`h-1.5 w-6 transition-colors duration-300 ${index < count ? 'bg-thieves-sky' : index < limits.minPhotos ? 'bg-thieves-line' : 'bg-thieves-line/50'}`} />
        ))}
      </div>
      <p className="font-mono text-xs text-thieves-muted">
        {count} photo{count > 1 ? 's' : ''} sur {limits.maxPhotos}
        {count < limits.minPhotos && <span className="max-sm:hidden"> · {limits.minPhotos} au minimum</span>}
      </p>
    </div>
  );
}

export function MyPhotosPanel({ session, view, onChange }: { session: Session; view: MemberPhotosView; onChange: (view: MemberPhotosView) => void }) {
  const api = useMemo(() => memberPhotosApi(session), [session]);
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = view.storage !== 'ready';
  const count = view.slots.filter(slot => slot.photo).length;

  async function upload(slot: number, file: File) {
    setBusySlot(slot);
    setError(null);
    try {
      onChange(await api.upload(slot, await normalizePhotoForUpload(file)));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusySlot(null);
    }
  }

  async function removeAll() {
    setError(null);
    try {
      onChange(await api.removeAll());
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <div data-testid="my-photos" className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(18rem,1fr)] lg:items-start">
      <Card className="flex flex-col gap-4 max-sm:p-4">
        <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h2 className="text-xl font-black tracking-tight">Mes photos</h2>
            <p className="text-sm text-thieves-muted">Deux ou trois photos de toi, pour de futures cartes du Ridge TCG à ton image.</p>
          </div>
          <PhotoStatusBadge status={view.status} />
        </header>
        <PhotoCount count={count} limits={view.limits} />
        {closed && (
          <p role="status" className="flex items-center gap-2.5 border border-thieves-amber/40 bg-thieves-amber/10 px-3 py-2.5 text-sm text-thieves-cream">
            <Ban size={16} className="shrink-0 text-thieves-amber" /> Le dépôt de photos n’est pas encore ouvert : réessaie plus tard.
          </p>
        )}
        {error && (
          <p role="alert" className="border border-rose-300/40 bg-rose-500/10 px-3 py-2.5 text-sm text-rose-100">
            {error}
          </p>
        )}
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {view.slots.map(slot => (
            <PhotoSlot
              key={slot.slot}
              session={session}
              slot={slot}
              url={slot.photo ? api.ownPhotoUrl(slot.slot, slot.photo.version) : null}
              busy={busySlot === slot.slot}
              disabled={closed || busySlot !== null}
              onPick={file => void upload(slot.slot, file)}
            />
          ))}
        </div>
        {count > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-thieves-line pt-4">
            <p className="flex items-center gap-2 text-xs text-thieves-muted">
              <ShieldCheck size={14} className="shrink-0" /> Remplacer une photo relance la validation.
            </p>
            <DeleteAll disabled={busySlot !== null} onConfirm={removeAll} />
          </div>
        )}
      </Card>
      <div className="flex flex-col gap-4">
        <Guidelines view={view} />
        <Notice />
      </div>
    </div>
  );
}
