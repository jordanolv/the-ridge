import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChallengeRecord } from '../../../../../src/features/challenges/challenge.types';
import type {
  ChallengeDetailsView,
  ChallengeListItem,
  ChallengeListView,
  ChallengePayoutView,
  ChallengePreviewView,
  ChallengeProofDecision,
  ChallengeProofView,
  NamedOption,
} from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText, type ChallengeFormValues } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { LoadFailure, Skeleton } from '../../ui';
import { NoticeBanner, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../shared/AdminDialogs';
import { ChallengeDetailCard } from './ChallengeDetailCard';
import { ChallengeFormCard } from './ChallengeFormCard';
import { ChallengeListCard } from './ChallengeListCard';
import { formatChallengeDay } from './challenges.helpers';

export function ChallengesSection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [listData, setListData] = useState<ChallengeListView | null>(null);
  const [roles, setRoles] = useState<NamedOption[]>([]);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [detail, setDetail] = useState<ChallengeDetailsView | null>(null);
  const [editing, setEditing] = useState<ChallengeRecord | null>(null);
  const [preview, setPreview] = useState<ChallengePreviewView | null>(null);
  const [pendingChanges, setPendingChanges] = useState<string[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [resyncing, setResyncing] = useState(false);
  const [reviewingProofId, setReviewingProofId] = useState<string | null>(null);
  const [resolvingPayoutId, setResolvingPayoutId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const detailIdRef = useRef<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const setActiveDetail = useCallback((next: ChallengeDetailsView | null) => {
    detailIdRef.current = next?.challenge.id ?? null;
    setDetail(next);
  }, []);

  const loadDetail = useCallback(
    async (id: string) => {
      try {
        setActiveDetail(await api.challenge(id));
      } catch (error) {
        setActiveDetail(null);
        notify('error', errorText(error));
      }
    },
    [api, notify, setActiveDetail],
  );

  const load = useCallback(
    async (keepDetailId?: string | null) => {
      setStatus(current => (current === 'ready' ? 'ready' : 'loading'));
      try {
        const [challenges, meta] = await Promise.all([api.challenges(), api.guildMeta().catch(() => ({ roles: [] }))]);
        setListData(challenges);
        setRoles(meta.roles ?? []);
        setStatus('ready');
        if (keepDetailId === null) {
          setActiveDetail(null);
        } else {
          const targetId = keepDetailId ?? detailIdRef.current;
          if (targetId && challenges.challenges.some(item => item.id === targetId)) {
            await loadDetail(targetId);
          } else if (challenges.challenges.length > 0) {
            const preferred = challenges.challenges.find(item => item.status === 'published') ?? challenges.challenges[0];
            await loadDetail(preferred.id);
          } else {
            setActiveDetail(null);
          }
        }
      } catch (error) {
        console.error(error);
        setStatus(current => (current === 'ready' ? 'ready' : 'error'));
        notify('error', errorText(error));
      }
    },
    [api, loadDetail, notify, setActiveDetail],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (id: string) => {
    await loadDetail(id);
    detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const startEdit = async (id: string) => {
    setBusyId(id);
    try {
      const data = await api.challenge(id);
      setEditing(data.challenge);
      setPreview(null);
      setPendingChanges(null);
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusyId(null);
    }
  };

  const resetForm = () => {
    setEditing(null);
    setPreview(null);
    setPendingChanges(null);
  };

  const handlePreview = async (values: ChallengeFormValues) => {
    setPreviewing(true);
    try {
      setPreview(await api.previewChallenge(values));
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setPreviewing(false);
    }
  };

  const submitForm = async (values: ChallengeFormValues) => {
    setSaving(true);
    try {
      if (editing) {
        await api.updateChallenge(editing.id, values);
        notify('success', 'Défi mis à jour.');
      } else {
        const created = await api.createChallenge(values);
        notify('success', 'Brouillon enregistré.');
        await load(created.id);
        resetForm();
        return;
      }
      const keepId = detail?.challenge.id ?? editing.id;
      resetForm();
      await load(keepId);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (values: ChallengeFormValues, isPublishedEdit: boolean) => {
    if (editing && isPublishedEdit) {
      setSaving(true);
      try {
        const { changes } = await api.challengeChanges(editing.id, values);
        if (changes.length === 0) {
          notify('info', 'Aucune modification à enregistrer.');
          setPendingChanges(null);
        } else {
          setPendingChanges(changes);
        }
      } catch (error) {
        notify('error', errorText(error));
      } finally {
        setSaving(false);
      }
      return;
    }
    await submitForm(values);
  };

  const requestPublish = (item: ChallengeListItem) => {
    setConfirm({
      title: `Publier « ${item.title} » ?`,
      message: 'Le défi sera publié dans #challenges et un fil dédié sera ouvert.',
      confirmLabel: 'Publier le défi',
      tone: 'success',
      onConfirm: async () => {
        setBusyId(item.id);
        try {
          await api.publishChallenge(item.id);
          notify('success', 'Défi publié dans #challenges.');
          await load(item.id);
        } catch (error) {
          notify('error', errorText(error));
          await load(item.id);
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const requestClose = (item: ChallengeListItem) => {
    setConfirm({
      title: `Terminer « ${item.title} » ?`,
      message: 'Les preuves en attente seront closes et plus aucun dépôt ne sera compté.',
      confirmLabel: 'Terminer le défi',
      tone: 'danger',
      onConfirm: async () => {
        setBusyId(item.id);
        try {
          await api.closeChallenge(item.id);
          notify('info', 'Défi terminé.');
          await load(detail?.challenge.id ?? item.id);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const requestDelete = (item: ChallengeListItem) => {
    setConfirm({
      title: `Supprimer le brouillon « ${item.title} » ?`,
      message: 'Cette suppression est définitive.',
      confirmLabel: 'Supprimer',
      tone: 'danger',
      onConfirm: async () => {
        setBusyId(item.id);
        try {
          await api.deleteChallenge(item.id);
          if (editing?.id === item.id) resetForm();
          notify('info', 'Brouillon supprimé.');
          await load(detail?.challenge.id === item.id ? null : detail?.challenge.id ?? null);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleResync = async () => {
    if (!detail) return;
    setResyncing(true);
    try {
      await api.resyncChallenge(detail.challenge.id);
      notify('success', 'Discord resynchronisé.');
      await load(detail.challenge.id);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setResyncing(false);
    }
  };

  const requestReviewProof = (proof: ChallengeProofView, action: ChallengeProofDecision) => {
    const validating = action === 'validate';
    setConfirm({
      title: validating ? `Valider la preuve de ${proof.userName} ?` : `Refuser la preuve de ${proof.userName} ?`,
      message: validating
        ? `Valider le palier du ${formatChallengeDay(proof.day)} pour ${proof.userName} ? La cible du relais avancera et la prime sera planifiée.`
        : `Refuser la preuve déposée par ${proof.userName} pour le ${formatChallengeDay(proof.day)} ?`,
      confirmLabel: validating ? 'Valider la preuve' : 'Refuser la preuve',
      tone: validating ? 'success' : 'danger',
      onConfirm: async () => {
        setReviewingProofId(proof.id);
        try {
          const result = await api.reviewProof(proof.id, action);
          notify('success', result.message);
          await load(detail?.challenge.id ?? null);
        } catch (error) {
          notify('error', errorText(error));
          await load(detail?.challenge.id ?? null);
        } finally {
          setReviewingProofId(null);
        }
      },
    });
  };

  const requestResolveReward = (payout: ChallengePayoutView, paid: boolean) => {
    if (!detail) return;
    setConfirm({
      title: paid ? 'Confirmer le versement ?' : 'Reverser la prime au prochain récap ?',
      message: paid
        ? `Confirmer que la prime de ${payout.name} a bien été versée (vérifie le solde du joueur) ? Elle ne sera pas reversée.`
        : `Confirmer que la prime de ${payout.name} n’a PAS été versée ? Elle sera versée au prochain récap.`,
      confirmLabel: paid ? 'Marquer déjà versée' : 'Programmer le versement',
      tone: paid ? 'success' : 'primary',
      onConfirm: async () => {
        setResolvingPayoutId(payout.id);
        try {
          await api.resolveChallengeReward(detail.challenge.id, payout.id, paid);
          notify('success', 'Prime tranchée.');
          await loadDetail(detail.challenge.id);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setResolvingPayoutId(null);
        }
      },
    });
  };

  if (status === 'loading') {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-44" />
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (status === 'error' || !listData) return <LoadFailure onRetry={() => void load()} />;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />

      <ChallengeListCard
        challenges={listData.challenges}
        activeId={detail?.challenge.id ?? null}
        busyId={busyId}
        onRefresh={() => void load(detail?.challenge.id ?? null)}
        onOpen={id => void openDetail(id)}
        onEdit={id => void startEdit(id)}
        onPublish={requestPublish}
        onClose={requestClose}
        onDelete={requestDelete}
      />

      {detail && (
        <div ref={detailRef}>
          <ChallengeDetailCard
            detail={detail}
            roles={roles}
            resyncing={resyncing}
            reviewingProofId={reviewingProofId}
            resolvingPayoutId={resolvingPayoutId}
            onResync={() => void handleResync()}
            onClosePanel={() => setActiveDetail(null)}
            onReviewProof={requestReviewProof}
            onResolveReward={requestResolveReward}
          />
        </div>
      )}

      <div ref={formRef}>
        <ChallengeFormCard
          defaults={listData.defaults}
          editing={editing}
          roles={roles}
          saving={saving}
          previewing={previewing}
          preview={preview}
          pendingChanges={pendingChanges}
          onCancelEdit={resetForm}
          onClearChanges={() => setPendingChanges(null)}
          onPreview={values => void handlePreview(values)}
          onSave={(values, isPublishedEdit) => void handleSave(values, isPublishedEdit)}
          onConfirmChanges={values => void submitForm(values)}
          onValidationError={message => notify('error', message)}
        />
      </div>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
