import { ArrowLeft, Images, ListChecks, Palette, Users, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TcgIllustrationLotView, TcgIllustrationStudioView } from '../../../../../../src/features/tcg/tcg-illustration.types';
import { errorText } from '../../../../lib/admin-sections-api';
import type { Session } from '../../../../lib/session';
import { tcgAdminApi } from '../../../../lib/tcg-admin-api';
import { tcgIllustrationApi } from '../../../../lib/tcg-illustration-api';
import { Card, CardTitle, LoadFailure, Skeleton } from '../../../ui';
import { ActionButton, NoticeBanner, StatusPill, useNotice } from '../../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../../shared/AdminDialogs';
import { IllustrationCatalogPanel } from './IllustrationCatalogPanel';
import { IllustrationLotPanel } from './IllustrationLotPanel';
import { IllustrationPlanner } from './IllustrationPlanner';
import { IllustrationSubjectsPanel } from './IllustrationSubjectsPanel';
import type { StudioContext } from './studio-context';

const PROVIDER_LABELS = {
  gemini: { tone: 'ok', text: 'Gemini Batch prêt' },
  simulated: { tone: 'info', text: 'Fournisseur simulé (gratuit)' },
  none: { tone: 'warn', text: 'Aucun fournisseur configuré' },
} as const;

export function TcgIllustrationStudio({ session, onBack }: { session: Session; onBack: () => void }) {
  const api = useMemo(() => tcgIllustrationApi(session), [session]);
  const cardsApi = useMemo(() => tcgAdminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [studio, setStudio] = useState<TcgIllustrationStudioView | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [openLot, setOpenLot] = useState<TcgIllustrationLotView | null>(null);

  const load = useCallback(async () => {
    try {
      setStudio(await api.studio());
      setStatus('ready');
    } catch (error) {
      setStatus(current => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (status === 'loading') return <Skeleton className="h-72" />;
  if (status === 'error' || !studio) return <LoadFailure onRetry={() => void load()} />;

  const context: StudioContext = { session, api, cardsApi, studio, notify, confirm: setConfirm, reload: load, setStudio };
  const provider = PROVIDER_LABELS[studio.provider.name];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ActionButton variant="ghost" size="sm" icon={<ArrowLeft size={13} />} onClick={onBack}>
          Retour à l’atelier
        </ActionButton>
        <StatusPill tone={provider.tone}>{provider.text}</StatusPill>
      </div>
      <NoticeBanner notice={notice} onClose={clear} />

      <Card delay={20}>
        <CardTitle icon={<Wand2 size={16} />}>Générateur d’illustrations</CardTitle>
        <p className="text-sm text-white/65">
          Les illustrations sont peintes par Gemini (Batch API, modèle <code className="text-white/85">{studio.generation.model}</code>) à partir des photos des membres
          qui ont donné leur accord. Rien n’est dépensé sans ta confirmation du montant estimé, et une illustration validée n’est posée sur une carte que si tu
          le demandes : la série garde son statut.
        </p>
      </Card>

      <Card delay={40}>
        <CardTitle icon={<Users size={16} />}>Membres et photos</CardTitle>
        <IllustrationSubjectsPanel context={context} />
      </Card>

      <Card delay={60}>
        <CardTitle icon={<Palette size={16} />}>Style, thème et catalogue</CardTitle>
        <IllustrationCatalogPanel context={context} />
      </Card>

      <Card delay={80}>
        <CardTitle icon={<ListChecks size={16} />}>Nouveau lot</CardTitle>
        <IllustrationPlanner context={context} onCreated={setOpenLot} />
      </Card>

      <Card delay={100}>
        <CardTitle icon={<Images size={16} />}>Lots</CardTitle>
        <IllustrationLotPanel context={context} openLot={openLot} onOpenLot={setOpenLot} />
      </Card>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
