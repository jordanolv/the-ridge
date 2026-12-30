import { Ban, Camera, CircleUser, EyeOff, Glasses, Lock, ScanFace, ShieldCheck, Trash2, UsersRound } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { MemberPhotosView } from '../../../src/features/member-photos/member-photos.types';
import { PhotoReview } from '../components/photos/PhotoReview';
import { PhotoSlot } from '../components/photos/PhotoSlot';
import { PhotoStatusBadge } from '../components/photos/PhotoStatus';
import { Card, CardTitle, LoadFailure, PageHeader, Segmented, Skeleton } from '../components/ui';
import { errorMessage, memberPhotosApi } from '../lib/member-photos-api';
import { normalizePhotoForUpload } from '../lib/member-photos-normalize';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import type { Navigate } from '../views/view';

type Section = 'mine' | 'review';

const GUIDELINES: { icon: ReactNode; text: string }[] = [
  { icon: <ScanFace size={16} />, text: 'Visage bien visible et net, de face ou presque' },
  { icon: <Glasses size={16} />, text: 'Sans lunettes de soleil ni masque' },
  { icon: <CircleUser size={16} />, text: 'Une seule personne : toi' },
  { icon: <UsersRound size={16} />, text: 'Aucune photo de groupe' },
];

function Notice() {
  return (
    <Card delay={60} className="flex flex-col gap-3 text-sm text-white/75">
      <p className="flex gap-2.5">
        <Lock size={16} className="mt-0.5 shrink-0 text-glow-cyan" />
        <span>
          Ces photos pourront servir plus tard à créer des cartes du Ridge TCG à ton image. Elles restent <strong className="text-white">privées</strong> :
          seuls toi et Jordan, qui les vérifie, pouvez les voir.
        </span>
      </p>
      <p className="flex gap-2.5">
        <EyeOff size={16} className="mt-0.5 shrink-0 text-glow-cyan" />
        <span>Rien n’est publié ni généré pour l’instant. Une carte à ton image ne sera visible sur Discord qu’après validation de tes photos.</span>
      </p>
    </Card>
  );
}

function Guidelines({ view }: { view: MemberPhotosView }) {
  const { limits } = view;
  return (
    <Card delay={120}>
      <CardTitle icon={<Camera size={16} />}>Bien choisir tes photos</CardTitle>
      <ul className="grid gap-2 text-sm text-white/80 sm:grid-cols-2">
        {GUIDELINES.map(({ icon, text }) => (
          <li key={text} className="flex items-center gap-2.5">
            <span className="text-glow-cyan">{icon}</span>
            {text}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-white/50">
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

function MinePanel({ session, view, onChange }: { session: Session; view: MemberPhotosView; onChange: (view: MemberPhotosView) => void }) {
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
    <div className="flex flex-col gap-4">
      <Notice />
      <Guidelines view={view} />
      {closed && (
        <Card className="flex items-center gap-3 border-amber-300/30 text-sm text-amber-100">
          <Ban size={18} className="shrink-0" /> Le dépôt de photos n’est pas encore ouvert : réessaie plus tard.
        </Card>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-white/60">
          {count} photo{count > 1 ? 's' : ''} sur {view.limits.maxPhotos}
        </p>
        <PhotoStatusBadge status={view.status} />
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-rose-300/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-100">
          {error}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 md:grid-cols-3">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <p className="flex items-center gap-2 text-xs text-white/50">
          <ShieldCheck size={14} /> Remplacer une photo relance la validation.
        </p>
        <DeleteAll disabled={count === 0 || busySlot !== null} onConfirm={removeAll} />
      </div>
    </div>
  );
}

export function MyPhotos({ session, params, navigate }: { session: Session; params: Record<string, string>; navigate: Navigate }) {
  const api = useMemo(() => memberPhotosApi(session), [session]);
  const load = useCallback(() => api.view(), [api]);
  const { resource, reload } = useResource(load);
  const [override, setOverride] = useState<MemberPhotosView | null>(null);
  const view = override ?? (resource.status === 'ready' ? resource.data : null);
  const section: Section = view?.reviewer && params.section === 'review' ? 'review' : 'mine';

  const tabs = view?.reviewer ? (
    <Segmented<Section>
      options={[
        { id: 'mine', label: 'Mes photos' },
        { id: 'review', label: 'Validation' },
      ]}
      value={section}
      onChange={id => navigate('photos', id === 'review' ? { section: 'review' } : {})}
    />
  ) : undefined;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Mes photos" subtitle="Deux ou trois photos de toi, pour de futures cartes à ton image." aside={tabs} />
      {resource.status === 'error' && !view && <LoadFailure onRetry={reload} />}
      {!view && resource.status === 'loading' && (
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map(index => (
            <Skeleton key={index} className="aspect-[4/5]" />
          ))}
        </div>
      )}
      {view && section === 'mine' && <MinePanel session={session} view={view} onChange={setOverride} />}
      {view && section === 'review' && <PhotoReview session={session} />}
    </div>
  );
}
