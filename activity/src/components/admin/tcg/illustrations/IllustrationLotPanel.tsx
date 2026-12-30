import { Ban, Check, Link2, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { TCG_RARITY_LABELS, TCG_SET_STATUS_LABELS, type TcgCardView, type TcgSetView } from '../../../../../../src/features/tcg/tcg.types';
import {
  TCG_ILLUSTRATION_FRAMING_LABELS,
  TCG_ILLUSTRATION_ITEM_STATUS_LABELS,
  type TcgIllustrationItemStatus,
  type TcgIllustrationItemView,
  type TcgIllustrationLotSummary,
  type TcgIllustrationLotView,
} from '../../../../../../src/features/tcg/tcg-illustration.types';
import { AdminActionError, errorText } from '../../../../lib/admin-sections-api';
import { formatUsd } from '../../../../lib/tcg-illustration-api';
import { ActionButton, Select, StatusPill, type PillTone } from '../../shared/AdminControls';
import { PrivateImage } from './PrivateImage';
import type { StudioContext } from './studio-context';

const POLL_MS = 20_000;

const ITEM_TONES: Record<TcgIllustrationItemStatus, PillTone> = {
  queued: 'info',
  submitted: 'info',
  ready: 'warn',
  failed: 'off',
  approved: 'ok',
  rejected: 'off',
  assigned: 'ok',
  cancelled: 'off',
};

const LOT_LABELS: Record<TcgIllustrationLotSummary['status'], string> = { running: 'En cours', review: 'À valider', done: 'Terminé', cancelled: 'Annulé' };

function labelOf(context: StudioContext, item: TcgIllustrationItemView) {
  const { catalog } = context.studio;
  const name = (list: typeof catalog.scenes, id: string | null) => (id ? (list.find(entry => entry.id === id)?.label ?? id) : null);
  return [item.memberName ?? 'Sans membre', name(catalog.scenes, item.sceneId), name(catalog.outfits, item.outfitId), name(catalog.settings, item.settingId)].filter(Boolean).join(' · ');
}

function AssignForm({ context, item, onDone }: { context: StudioContext; item: TcgIllustrationItemView; onDone: (item: TcgIllustrationItemView) => void }) {
  const { cardsApi, api, notify, confirm } = context;
  const [sets, setSets] = useState<TcgSetView[]>([]);
  const [setId, setSetId] = useState('');
  const [cards, setCards] = useState<TcgCardView[]>([]);
  const [cardId, setCardId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void cardsApi
      .workshop()
      .then(workshop => setSets(workshop.sets))
      .catch(error => notify('error', errorText(error)));
  }, [cardsApi, notify]);

  useEffect(() => {
    setCardId('');
    if (!setId) return setCards([]);
    void cardsApi
      .setCards(setId)
      .then(result => setCards(result.cards))
      .catch(error => notify('error', errorText(error)));
  }, [cardsApi, notify, setId]);

  const assign = async (confirmLive: boolean) => {
    setBusy(true);
    try {
      const result = await api.assign(item.id, cardId, confirmLive);
      notify('success', 'Illustration posée sur la carte. La série garde son statut : publie-la depuis l’atelier quand tu veux.');
      onDone(result.item);
    } catch (error) {
      if (error instanceof AdminActionError && error.status === 409 && !confirmLive && /publiée/.test(error.message))
        confirm({ title: 'Carte déjà en jeu', message: error.message, confirmLabel: 'Remplacer l’illustration', tone: 'danger', onConfirm: () => assign(true) });
      else notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const chosen = cards.find(card => card.id === cardId);
  const modeMismatch = chosen && chosen.fullArt !== (item.framing === 'fullArt');

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-white/10 bg-night-900/60 p-2">
      <Select value={setId} onChange={event => setSetId(event.target.value)}>
        <option value="">Série…</option>
        {sets.map(set => (
          <option key={set.id} value={set.id}>
            {set.code} · {set.name} ({TCG_SET_STATUS_LABELS[set.status]})
          </option>
        ))}
      </Select>
      <Select value={cardId} disabled={!setId} onChange={event => setCardId(event.target.value)}>
        <option value="">Carte…</option>
        {cards.map(card => (
          <option key={card.id} value={card.id}>
            #{card.number} {card.title} · {TCG_RARITY_LABELS[card.rarity]}
            {card.imageAssetId ? ' (illustrée)' : ''}
          </option>
        ))}
      </Select>
      {modeMismatch && <p className="text-xs text-amber-200/80">Cette carte est en mode {chosen.fullArt ? 'full art' : 'standard'} : le cadrage ne correspond pas.</p>}
      <ActionButton size="sm" icon={<Link2 size={13} />} disabled={!cardId} busy={busy} onClick={() => void assign(false)}>
        Associer
      </ActionButton>
    </div>
  );
}

function ItemCard({
  context,
  item,
  lotCancelled,
  onChange,
}: {
  context: StudioContext;
  item: TcgIllustrationItemView;
  lotCancelled: boolean;
  onChange: (item: TcgIllustrationItemView) => void;
}) {
  const { api, notify, confirm, session } = context;
  const [assigning, setAssigning] = useState(false);
  const [busy, setBusy] = useState(false);

  const act = async (run: () => Promise<TcgIllustrationItemView>) => {
    setBusy(true);
    try {
      onChange(await run());
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async () => {
    try {
      const cost = await api.regenerationEstimate(item.id);
      confirm({
        title: 'Régénérer cette image ?',
        message: `Une nouvelle demande part avec le catalogue actuel. Dépense estimée : ${formatUsd(cost.totalUsd)}${cost.billable ? '' : ' (simulation, rien n’est facturé)'}. L’image actuelle reste visible jusqu’à l’arrivée de la nouvelle.`,
        confirmLabel: `Confirmer ${formatUsd(cost.totalUsd)}`,
        tone: 'success',
        onConfirm: () => act(() => api.regenerate(item.id, item.attempt, cost.totalUsd)),
      });
    } catch (error) {
      notify('error', errorText(error));
    }
  };

  const reviewable = item.status === 'ready' || item.status === 'approved' || item.status === 'rejected';
  const inFlight = item.status === 'queued' || item.status === 'submitted';

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2">
      <PrivateImage
        session={session}
        url={item.candidate?.url ?? null}
        alt={labelOf(context, item)}
        className={`w-full rounded-lg ${item.framing === 'fullArt' ? 'aspect-[2/3]' : 'aspect-[5/4]'} ${inFlight ? 'opacity-50' : ''}`}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill tone={ITEM_TONES[item.status]}>{TCG_ILLUSTRATION_ITEM_STATUS_LABELS[item.status]}</StatusPill>
        <span className="text-xs text-white/50">
          {TCG_RARITY_LABELS[item.rarity]} · {TCG_ILLUSTRATION_FRAMING_LABELS[item.framing].split(' ')[0]}
          {item.attempt > 1 ? ` · essai ${item.attempt}` : ''}
        </span>
      </div>
      <p className="text-xs text-white/70">{labelOf(context, item)}</p>
      {item.error && <p className="text-xs text-rose-200/80">{item.error}</p>}
      {item.costUsd > 0 && <p className="text-xs text-white/45">Coût réel : {formatUsd(item.costUsd)}</p>}
      <div className="flex flex-wrap gap-1.5">
        {reviewable && item.status !== 'approved' && (
          <ActionButton size="sm" variant="success" icon={<Check size={12} />} busy={busy} onClick={() => void act(() => api.review(item.id, 'approve'))}>
            Valider
          </ActionButton>
        )}
        {reviewable && item.status !== 'rejected' && (
          <ActionButton size="sm" variant="ghost" icon={<X size={12} />} busy={busy} onClick={() => void act(() => api.review(item.id, 'reject'))}>
            Refuser
          </ActionButton>
        )}
        {!inFlight && !lotCancelled && item.status !== 'assigned' && (
          <ActionButton size="sm" variant="ghost" icon={<RefreshCw size={12} />} disabled={busy} onClick={() => void regenerate()}>
            Régénérer
          </ActionButton>
        )}
        {(item.status === 'approved' || item.status === 'assigned') && (
          <ActionButton size="sm" icon={<Link2 size={12} />} onClick={() => setAssigning(open => !open)}>
            {item.status === 'assigned' ? 'Autre carte' : 'Associer'}
          </ActionButton>
        )}
      </div>
      {assigning && (
        <AssignForm
          context={context}
          item={item}
          onDone={updated => {
            setAssigning(false);
            onChange(updated);
          }}
        />
      )}
      <details>
        <summary className="cursor-pointer text-[11px] text-white/40">Texte envoyé au modèle</summary>
        <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap text-[11px] text-white/55">{item.prompt}</pre>
      </details>
    </div>
  );
}

export function IllustrationLotPanel({ context, openLot, onOpenLot }: { context: StudioContext; openLot: TcgIllustrationLotView | null; onOpenLot: (lot: TcgIllustrationLotView | null) => void }) {
  const { studio, api, notify, confirm, reload } = context;
  const lotId = openLot?.lot.id ?? null;
  const running = openLot?.lot.status === 'running';
  const tracking = running || openLot?.remoteCancel === 'pending';

  const refresh = useCallback(async () => {
    if (!lotId) return;
    try {
      onOpenLot(await api.lot(lotId));
    } catch (error) {
      notify('error', errorText(error));
    }
  }, [api, lotId, notify, onOpenLot]);

  useEffect(() => {
    if (!tracking) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [tracking, refresh]);

  const open = async (id: string) => {
    try {
      onOpenLot(await api.lot(id));
    } catch (error) {
      notify('error', errorText(error));
    }
  };

  const cancel = () =>
    openLot &&
    confirm({
      title: 'Annuler ce lot ?',
      message: 'Les images encore en file ne partent pas, le lot déjà envoyé est annulé chez Google. Les images déjà produites peuvent rester facturées par Google.',
      confirmLabel: 'Annuler le lot',
      tone: 'danger',
      onConfirm: async () => {
        try {
          onOpenLot(await api.cancelLot(openLot.lot.id));
          await reload();
        } catch (error) {
          notify('error', errorText(error));
        }
      },
    });

  return (
    <div className="flex flex-col gap-3">
      {studio.lots.length === 0 ? (
        <p className="text-sm text-white/45">Aucun lot lancé.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {studio.lots.map(lot => (
            <button
              key={lot.id}
              type="button"
              onClick={() => void open(lot.id)}
              className={`rounded-xl border px-3 py-2 text-left text-xs transition ${lot.id === lotId ? 'border-glow-violet/60 bg-glow-violet/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}
            >
              <span className="block font-semibold">
                {lot.kind === 'pilot' ? 'Pilote' : 'Série'} · {new Date(lot.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
              </span>
              <span className="text-white/55">
                {LOT_LABELS[lot.status]} · {lot.estimate.imageCount} image(s) · {formatUsd(lot.spentUsd)} / {formatUsd(lot.estimate.totalUsd)} estimés
              </span>
            </button>
          ))}
        </div>
      )}

      {openLot && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-white/70">
              {LOT_LABELS[openLot.lot.status]} · {openLot.lot.counts.ready} à valider · {openLot.lot.counts.approved + openLot.lot.counts.assigned} validée(s) · {openLot.lot.counts.failed} échec(s) ·{' '}
              {openLot.lot.counts.queued + openLot.lot.counts.submitted} en génération
            </p>
            <div className="flex gap-2">
              <ActionButton variant="ghost" size="sm" icon={<RefreshCw size={13} />} onClick={() => void refresh()}>
                Actualiser
              </ActionButton>
              {running && (
                <ActionButton variant="danger" size="sm" icon={<Ban size={13} />} onClick={cancel}>
                  Annuler le lot
                </ActionButton>
              )}
            </div>
          </div>
          {openLot.remoteCancel === 'pending' && (
            <p className="text-xs text-amber-200/80" role="status">
              Google n’a pas encore confirmé l’annulation : nouvel essai automatique toutes les quelques minutes.
            </p>
          )}
          {openLot.remoteCancel === 'unconfirmed' && (
            <p className="text-xs text-rose-200/90" role="alert">
              Google n’a jamais confirmé l’annulation : vérifie dans Google AI Studio que le lot ne tourne plus, il peut encore être facturé.
            </p>
          )}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
            {openLot.items.map(item => (
              <ItemCard
                key={item.id}
                context={context}
                item={item}
                lotCancelled={openLot.lot.status === 'cancelled'}
                onChange={updated => {
                  onOpenLot({ ...openLot, items: openLot.items.map(candidate => (candidate.id === updated.id ? updated : candidate)) });
                  void refresh().then(reload);
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
