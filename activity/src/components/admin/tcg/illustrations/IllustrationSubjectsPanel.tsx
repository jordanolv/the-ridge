import { ImagePlus, Trash2, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import {
  TCG_ILLUSTRATION_PHOTOS_PER_MEMBER,
  type TcgIllustrationCardToReview,
  type TcgIllustrationSubjectView,
} from '../../../../../../src/features/tcg/tcg-illustration.types';
import { errorText } from '../../../../lib/admin-sections-api';
import { ActionButton, CheckRow, Field, Input } from '../../shared/AdminControls';
import { PrivateImage } from './PrivateImage';
import type { StudioContext } from './studio-context';

const MEMBER_ID = /^\d{15,21}$/;

type CardsToReview = { memberName: string; cards: TcgIllustrationCardToReview[] };

function SubjectRow({ context, subject, onRemoved }: { context: StudioContext; subject: TcgIllustrationSubjectView; onRemoved: (review: CardsToReview) => void }) {
  const { api, notify, confirm, reload, session } = context;
  const [busy, setBusy] = useState(false);
  const full = subject.photos.length >= TCG_ILLUSTRATION_PHOTOS_PER_MEMBER;

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of [...files].slice(0, TCG_ILLUSTRATION_PHOTOS_PER_MEMBER - subject.photos.length)) await api.addPhoto(subject.memberId, file);
      await reload();
    } catch (error) {
      notify('error', errorText(error));
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const removeSubject = () =>
    confirm({
      title: `Retirer ${subject.displayName} ?`,
      message:
        'Ses photos sont effacées, ses demandes en attente annulées et ses illustrations non associées supprimées. Les cartes déjà illustrées gardent leur image : elles te sont listées pour que tu les remplaces si besoin.',
      confirmLabel: 'Tout supprimer',
      tone: 'danger',
      onConfirm: async () => {
        try {
          const result = await api.removeSubject(subject.memberId);
          onRemoved({ memberName: subject.displayName, cards: result.cardsToReview });
          await reload();
          notify('success', `${result.photosDeleted} photo(s) et ${result.candidatesDeleted} illustration(s) supprimées.`);
        } catch (error) {
          notify('error', errorText(error));
        }
      },
    });

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{subject.displayName}</p>
          <p className="text-xs text-white/50">
            Accord confirmé le {new Date(subject.consent.confirmedAt).toLocaleDateString('fr-FR')} · {subject.photos.length}/{TCG_ILLUSTRATION_PHOTOS_PER_MEMBER} photos
          </p>
        </div>
        <div className="flex gap-2">
          <label className={`inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold ${full || busy ? 'cursor-not-allowed opacity-45' : 'cursor-pointer hover:bg-white/[0.09]'}`}>
            <ImagePlus size={13} /> Photos
            <input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden disabled={full || busy} onChange={event => void upload(event.target.files)} />
          </label>
          <ActionButton variant="danger" size="sm" icon={<Trash2 size={13} />} onClick={removeSubject}>
            Retirer
          </ActionButton>
        </div>
      </div>
      {subject.photos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {subject.photos.map(photo => (
            <div key={photo.id} className="relative">
              <PrivateImage session={session} url={photo.url} alt={`Photo de ${subject.displayName}`} className="h-20 w-20 rounded-lg" />
              <button
                type="button"
                aria-label="Supprimer la photo"
                className="absolute -right-1.5 -top-1.5 rounded-full border border-white/20 bg-night-900 p-0.5 text-white/80 hover:text-rose-300"
                onClick={() =>
                  void api
                    .removePhoto(subject.memberId, photo.id)
                    .then(reload)
                    .catch(error => notify('error', errorText(error)))
                }
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function IllustrationSubjectsPanel({ context }: { context: StudioContext }) {
  const { studio, api, notify, reload } = context;
  const [memberId, setMemberId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<CardsToReview | null>(null);
  const valid = MEMBER_ID.test(memberId.trim()) && displayName.trim().length > 0 && consent;

  const save = async () => {
    setBusy(true);
    try {
      await api.saveSubject({ memberId: memberId.trim(), displayName: displayName.trim(), consent: true, consentVersion: studio.consent.version });
      setMemberId('');
      setDisplayName('');
      setConsent(false);
      await reload();
      notify('success', 'Accord enregistré : tu peux importer ses photos.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-white/60">
        Photos privées : jamais publiées, servies seulement aux admins, réencodées à l’import (métadonnées et position GPS retirées). Une photo nette du visage,
        de face, suffit ; jusqu’à {TCG_ILLUSTRATION_PHOTOS_PER_MEMBER} par membre.
      </p>
      {review && review.cards.length > 0 && (
        <div className="rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-sm text-amber-100" role="status">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold">Ces cartes montrent encore {review.memberName} : remplace leur illustration dans l’atelier des cartes.</p>
            <button type="button" aria-label="Fermer la liste" className="shrink-0 text-amber-100/70 hover:text-amber-50" onClick={() => setReview(null)}>
              <X size={14} />
            </button>
          </div>
          <ul className="mt-1.5 list-disc pl-5 text-xs">
            {review.cards.map(card => (
              <li key={card.cardId}>{card.label}</li>
            ))}
          </ul>
        </div>
      )}
      {studio.subjects.length === 0 ? (
        <p className="text-sm text-white/45">Aucun membre pour l’instant.</p>
      ) : (
        <div className="grid gap-2 lg:grid-cols-2">
          {studio.subjects.map(subject => (
            <SubjectRow key={subject.memberId} context={context} subject={subject} onRemoved={setReview} />
          ))}
        </div>
      )}
      <div className="rounded-xl border border-dashed border-white/15 p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Identifiant Discord du membre">
            <Input value={memberId} inputMode="numeric" placeholder="17 à 20 chiffres" onChange={event => setMemberId(event.target.value)} />
          </Field>
          <Field label="Nom affiché dans l’atelier">
            <Input value={displayName} maxLength={60} onChange={event => setDisplayName(event.target.value)} />
          </Field>
        </div>
        <CheckRow className="mt-3" checked={consent} onChange={setConsent}>
          {studio.consent.text}
        </CheckRow>
        <div className="mt-3 flex justify-end">
          <ActionButton icon={<UserPlus size={14} />} disabled={!valid} busy={busy} onClick={() => void save()}>
            Confirmer l’accord
          </ActionButton>
        </div>
      </div>
    </div>
  );
}
