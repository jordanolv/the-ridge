import { ArrowLeft, Check, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MemberPhotosReviewDetail, MemberPhotosReviewSummary } from '../../../../src/features/member-photos/member-photos.types';
import { formatDate } from '../../lib/format';
import { reviewReadiness, type PhotoDisplay } from '../../lib/photo-review-readiness';
import { errorMessage, memberPhotosApi, type MemberPhotosApi } from '../../lib/member-photos-api';
import type { Session } from '../../lib/session';
import { useResource } from '../../lib/use-resource';
import { Card, LoadFailure, Skeleton } from '../ui';
import { PrivatePhoto } from './PhotoSlot';
import { PhotoStatusBadge } from './PhotoStatus';

function MemberRow({ member, onOpen }: { member: MemberPhotosReviewSummary; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="glass flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left transition hover:bg-white/[0.06]"
    >
      <span className="flex flex-col">
        <span className="font-semibold">{member.displayName}</span>
        <span className="text-xs text-white/50">
          {member.photoCount} photo{member.photoCount > 1 ? 's' : ''} · mises à jour le {formatDate(Date.parse(member.updatedAt))}
        </span>
      </span>
      <PhotoStatusBadge status={member.status} />
    </button>
  );
}

function ReviewDetail({ session, api, userId, onBack }: { session: Session; api: MemberPhotosApi; userId: string; onBack: () => void }) {
  const load = useCallback(() => api.reviewDetail(userId), [api, userId]);
  const { resource, reload } = useResource(load);
  const [detail, setDetail] = useState<MemberPhotosReviewDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [displays, setDisplays] = useState<Record<string, PhotoDisplay>>({});
  const [attempt, setAttempt] = useState(0);
  const onDisplay = useCallback(
    (url: string, display: PhotoDisplay) => setDisplays(current => (current[url] === display ? current : { ...current, [url]: display })),
    [],
  );

  useEffect(() => {
    if (resource.status === 'ready') setDetail(resource.data);
  }, [resource]);

  async function act(action: () => Promise<MemberPhotosReviewDetail>) {
    setBusy(true);
    setError(null);
    try {
      setDetail(await action());
    } catch (failure) {
      setError(errorMessage(failure));
      reload();
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-white/70 transition hover:text-white">
      <ArrowLeft size={16} /> Tous les membres
    </button>
  );

  if (!detail) return <div className="flex flex-col gap-4">{back}{resource.status === 'error' ? <LoadFailure onRetry={reload} /> : <Skeleton className="h-64" />}</div>;

  const urlOf = (slot: (typeof detail.slots)[number]) => (slot.photo ? api.reviewPhotoUrl(userId, slot.slot, slot.photo.version) : null);
  const readiness = reviewReadiness(detail.slots.map(urlOf).filter((url): url is string => url !== null), displays);
  const canDecide = !busy && readiness === 'ready';
  const canApprove = detail.photoCount >= 2 && detail.status !== 'approved';

  return (
    <div className="flex flex-col gap-4">
      {back}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">{detail.displayName}</h2>
          <p className="text-xs text-white/50">Révision {detail.revision}{detail.reviewedAt ? ` · décision du ${formatDate(Date.parse(detail.reviewedAt))}` : ''}</p>
        </div>
        <PhotoStatusBadge status={detail.status} />
      </Card>
      {error && (
        <p role="alert" className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-2.5 text-sm text-amber-100">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        {detail.slots.map(slot => (
          <figure key={`${slot.slot}:${attempt}`} className="glass overflow-hidden">
            <div className="aspect-[4/5]">
              <PrivatePhoto session={session} url={urlOf(slot)} alt={`Photo ${slot.slot + 1} de ${detail.displayName}`} onDisplay={onDisplay} />
            </div>
            <figcaption className="p-3 text-xs text-white/50">
              Photo {slot.slot + 1}
              {slot.photo ? ` · ${slot.photo.width} × ${slot.photo.height} px` : ' · vide'}
            </figcaption>
          </figure>
        ))}
      </div>
      {readiness === 'broken' && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-2.5 text-sm text-amber-100">
          Une photo n’a pas pu être affichée ou a changé : recharge la fiche avant de décider.
          <button
            type="button"
            onClick={() => {
              setAttempt(current => current + 1);
              setDisplays({});
              reload();
            }}
            className="inline-flex items-center gap-1.5 font-semibold underline-offset-2 hover:underline">
            <RefreshCw size={14} /> Recharger
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!canDecide || !canApprove}
          onClick={() => void act(() => api.decide(userId, 'approve', detail))}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/80 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Check size={16} /> Valider
        </button>
        <button
          type="button"
          disabled={!canDecide || detail.status === 'rejected'}
          onClick={() => void act(() => api.decide(userId, 'reject', detail))}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <X size={16} /> Refuser
        </button>
      </div>
      <p className="text-xs text-white/45">Valider n’entraîne aucune publication : rien ne part sur Discord dans cette version.</p>
    </div>
  );
}

export function PhotoReview({ session }: { session: Session }) {
  const api = useMemo(() => memberPhotosApi(session), [session]);
  const load = useCallback(() => api.reviewList(), [api]);
  const { resource, reload } = useResource(load);
  const [selected, setSelected] = useState<string | null>(null);

  if (selected) {
    return (
      <ReviewDetail
        session={session}
        api={api}
        userId={selected}
        onBack={() => {
          setSelected(null);
          reload();
        }}
      />
    );
  }
  if (resource.status === 'error') return <LoadFailure onRetry={reload} />;
  if (resource.status === 'loading') return <Skeleton className="h-40" />;

  const { members, storage } = resource.data;
  return (
    <div className="flex flex-col gap-3">
      {storage !== 'ready' && <p className="text-sm text-amber-200">Stockage des photos indisponible : le dépôt est fermé côté serveur.</p>}
      {members.length === 0 && <Card className="text-sm text-white/60">Aucun membre n’a encore déposé de photo.</Card>}
      {members.map(member => (
        <MemberRow key={member.userId} member={member} onOpen={() => setSelected(member.userId)} />
      ))}
    </div>
  );
}
