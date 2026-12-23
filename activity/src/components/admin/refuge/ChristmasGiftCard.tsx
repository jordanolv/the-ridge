import { useCallback, useEffect, useState } from 'react';
import { Gift, RefreshCw, Send, Trash2 } from 'lucide-react';
import type { ChristmasGiftAdminView } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { useBranding } from '../../../lib/branding';
import { Card, CardTitle, Skeleton } from '../../ui';
import { ActionButton, StatusPill, type PillTone } from '../shared/AdminControls';
import type { ConfirmState } from '../shared/AdminDialogs';

interface ChristmasGiftCardProps {
  api: AdminApi;
  notify: (tone: 'info' | 'error', text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}

const parisDate = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function phaseLabel(view: ChristmasGiftAdminView): { tone: PillTone; label: string; detail: string } {
  if (view.phase === 'before') return { tone: 'info', label: 'Bientôt', detail: `S’ouvre le ${parisDate(view.opensAt)}` };
  if (view.phase === 'open') return { tone: 'ok', label: 'Ouvert', detail: `Jusqu’au ${parisDate(view.closesAt)}` };
  return { tone: 'off', label: 'Terminé', detail: 'Distribution close pour cette année' };
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-white/45">{label}</p>
      <p className="truncate text-sm font-semibold text-white">{value}</p>
      {hint && <p className="truncate text-xs text-white/50">{hint}</p>}
    </div>
  );
}

export function ChristmasGiftCard({ api, notify, onConfirm }: ChristmasGiftCardProps) {
  const { refugeDefaultName } = useBranding();
  const [view, setView] = useState<ChristmasGiftAdminView | null>(null);
  const [busy, setBusy] = useState<'publish' | 'remove' | 'refresh' | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await api.christmasGift());
    } catch (error) {
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (kind: 'publish' | 'remove' | 'refresh', action: () => Promise<void>) => {
    setBusy(kind);
    try {
      await action();
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const publish = () =>
    run('publish', async () => {
      const result = await api.publishChristmasGift();
      setView(result);
      notify('info', result.outcome === 'updated' ? 'Message du cadeau mis à jour.' : 'Message du cadeau publié dans Le Refuge.');
    });

  const remove = () =>
    onConfirm({
      title: 'Retirer le cadeau de Noël ?',
      message: 'Le message du cadeau est supprimé du Refuge. Le panneau permanent et les cadeaux déjà ouverts ne bougent pas.',
      confirmLabel: 'Retirer',
      tone: 'danger',
      onConfirm: () =>
        run('remove', async () => {
          const result = await api.removeChristmasGift();
          setView(result);
          notify('info', result.removed ? 'Message du cadeau retiré.' : 'Aucun message du cadeau à retirer.');
        }),
    });

  if (!view) return <Skeleton className="h-48" />;

  const phase = phaseLabel(view);
  const { message } = view;
  const location = message.channel ? `#${message.channel.name}` : view.refugeChannel ? `#${view.refugeChannel.name}` : 'aucun salon';
  const messageValue = message.published ? (message.upToDate ? 'Publié · à jour' : 'Publié · à actualiser') : 'Non publié';

  return (
    <Card delay={120}>
      <CardTitle
        icon={<Gift size={16} />}
        aside={
          <div className="flex items-center gap-2">
            <StatusPill tone={phase.tone}>{phase.label}</StatusPill>
            <button
              type="button"
              onClick={() => void run('refresh', load)}
              aria-label="Actualiser le statut du cadeau"
              className="rounded-lg p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        }
      >
        🎄 Cadeau de Noël ({refugeDefaultName})
      </CardTitle>

      <p className="mb-4 text-sm text-white/60">
        Un message à part dans le salon du Refuge, distinct du panneau. Chaque membre ouvre un cadeau aléatoire le 25 décembre (heure de Paris),
        annoncé dans le salon d’activité.
      </p>

      <div className="grid gap-2 sm:grid-cols-3">
        <Stat label="Fenêtre" value={phase.label} hint={phase.detail} />
        <Stat label={`Ouvertures ${view.year}`} value={String(view.openings)} />
        <Stat label="Message" value={messageValue} hint={location} />
      </div>

      {!view.refugeChannel && <p className="mt-3 text-xs text-amber-200">Choisis d’abord le salon du panneau du Refuge, puis publie le cadeau.</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="success" busy={busy === 'publish'} disabled={busy !== null || !view.refugeChannel} icon={<Send size={15} />} onClick={() => void publish()}>
          {message.published ? 'Mettre à jour' : 'Publier'}
        </ActionButton>
        <ActionButton variant="danger" busy={busy === 'remove'} disabled={busy !== null || !message.published} icon={<Trash2 size={15} />} onClick={remove}>
          Retirer
        </ActionButton>
      </div>
    </Card>
  );
}
