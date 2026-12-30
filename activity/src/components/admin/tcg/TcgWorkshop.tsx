import { ArrowRightLeft, FolderPlus, Layers, Package, Paintbrush, Plus, Sparkles, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TCG_SET_STATUS_LABELS,
  tcgSetCounts,
  type TcgCardView,
  type TcgSetInput,
  type TcgSetView,
  type TcgTransitionPreview,
  type TcgWorkshopView,
} from '../../../../../src/features/tcg/tcg.types';
import { errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { tcgAdminApi } from '../../../lib/tcg-admin-api';
import { tcgCardFace, tcgCardLook, tcgCardSet } from '../../../lib/tcg-display';
import { TcgCard } from '../../tcg/TcgCard';
import { Card, CardTitle, LoadFailure, Skeleton } from '../../ui';
import { ActionButton, NoticeBanner, StatusPill, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../shared/AdminDialogs';
import { TcgBoostersPanel } from './TcgBoostersPanel';
import { TcgTradeLogPanel } from './TcgTradeLogPanel';
import { TcgCardEditor } from './TcgCardEditor';
import { TcgOverlaysPanel } from './TcgOverlaysPanel';
import { TcgSetForm } from './TcgSetForm';
import { TcgTransitionPanel } from './TcgTransitionPanel';

const STATUS_TONES = { draft: 'warn', active: 'ok', archived: 'off' } as const;

type Editing = { kind: 'card'; card: TcgCardView | null } | null;

export function TcgWorkshop({ session, onOpenStyles, onOpenIllustrations }: { session: Session; onOpenStyles: () => void; onOpenIllustrations: () => void }) {
  const api = useMemo(() => tcgAdminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [workshop, setWorkshop] = useState<TcgWorkshopView | null>(null);
  const [transition, setTransition] = useState<TcgTransitionPreview | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [setId, setSetId] = useState<string | null>(null);
  const selectedSet = useRef<string | null>(null);
  selectedSet.current = setId;
  const [cards, setCards] = useState<TcgCardView[]>([]);
  const [creatingSet, setCreatingSet] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState<'set' | 'transition' | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    try {
      const [data, preview] = await Promise.all([api.workshop(), api.transition()]);
      setWorkshop(data);
      setTransition(preview);
      setSetId(current => current ?? data.sets[0]?.id ?? null);
      setStatus('ready');
    } catch (error) {
      setStatus(current => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, notify]);

  const loadCards = useCallback(
    async (id: string) => {
      try {
        const { cards: loaded } = await api.setCards(id);
        if (selectedSet.current === id) setCards(loaded);
      } catch (error) {
        notify('error', errorText(error));
      }
    },
    [api, notify],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setEditing(null);
    if (setId) void loadCards(setId);
    else setCards([]);
  }, [setId, loadCards]);

  if (status === 'loading') return <Skeleton className="h-72" />;
  if (status === 'error' || !workshop || !transition) return <LoadFailure onRetry={() => void load()} />;

  const set = workshop.sets.find(candidate => candidate.id === setId) ?? null;
  const shownSet: TcgSetView | null = set ? { ...set, ...tcgSetCounts(cards) } : null;
  const nextNumber = cards.reduce((max, card) => Math.max(max, card.number), 0) + 1;

  const refresh = async () => {
    await load();
    if (setId) await loadCards(setId);
  };

  const submitSet = async (input: TcgSetInput) => {
    setBusy('set');
    try {
      const saved = creatingSet || !set ? await api.createSet(input) : await api.updateSet(set.id, input);
      setCreatingSet(false);
      setSetId(saved.id);
      await load();
      notify('success', `Série ${saved.code} enregistrée (${TCG_SET_STATUS_LABELS[saved.status].toLowerCase()}).`);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestActivate = () => {
    setConfirm({
      title: transition.enabled ? 'Relancer la conversion ?' : 'Activer le TCG et convertir les stocks ?',
      message: `${transition.membersWithStock} membre(s) voient leurs packs, expéditions et fragments Peak Hunters convertis en ${transition.totalMoney} de monnaie au total, et ${transition.transitionBoosters} reçoivent un booster de transition. Les montagnes restent dans l’album. Un membre déjà converti n’est jamais crédité deux fois.`,
      confirmLabel: transition.enabled ? 'Relancer' : 'Activer le TCG',
      tone: 'success',
      onConfirm: async () => {
        setBusy('transition');
        try {
          const result = await api.activate();
          await load();
          if (result.failures.length) notify('error', `${result.failures.length} membre(s) en échec, TCG non activé : relance la conversion.`);
          else notify('success', `TCG activé : ${result.processed} membre(s) converti(s), ${result.boostersCredited} booster(s) de transition.`);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const requestDeleteCard = (title: string, run: () => Promise<void>) => {
    setConfirm({
      title: `Supprimer « ${title} » ?`,
      message: 'La carte disparaît de la série. Son illustration est supprimée si aucune autre carte ne l’utilise.',
      confirmLabel: 'Supprimer',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await run();
          await refresh();
        } catch (error) {
          notify('error', errorText(error));
        }
      },
    });
  };

  const requestDeleteBooster = (title: string, run: () => Promise<void>) => {
    setConfirm({
      title: `Supprimer « ${title} » ?`,
      message: 'Le brouillon disparaît. Un booster déjà mis en vente se retire au lieu d’être supprimé.',
      confirmLabel: 'Supprimer',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await run();
        } catch (error) {
          notify('error', errorText(error));
        }
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />

      <Card delay={40}>
        <CardTitle
          icon={<Layers size={16} />}
          aside={
            <ActionButton variant="ghost" size="sm" icon={<FolderPlus size={13} />} disabled={creatingSet} onClick={() => setCreatingSet(true)}>
              Nouvelle série
            </ActionButton>
          }
        >
          Séries
        </CardTitle>
        {workshop.sets.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {workshop.sets.map(candidate => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => {
                  setCreatingSet(false);
                  setSetId(candidate.id);
                }}
                className={`flex min-w-0 max-w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${
                  candidate.id === setId && !creatingSet ? 'border-glow-violet/60 bg-glow-violet/15' : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                }`}
              >
                <span>{candidate.icon || '🃏'}</span>
                <span className="font-bold">{candidate.code}</span>
                <span className="min-w-0 truncate text-white/70">{candidate.name}</span>
                <StatusPill tone={STATUS_TONES[candidate.status]}>{TCG_SET_STATUS_LABELS[candidate.status]}</StatusPill>
              </button>
            ))}
          </div>
        )}
        {creatingSet || !set ? (
          <TcgSetForm set={null} defaultBoosterPrice={workshop.config.boosterPrice} busy={busy === 'set'} onSubmit={input => void submitSet(input)} onCancel={set ? () => setCreatingSet(false) : undefined} />
        ) : (
          <TcgSetForm set={set} defaultBoosterPrice={workshop.config.boosterPrice} busy={busy === 'set'} onSubmit={input => void submitSet(input)} />
        )}
      </Card>

      {shownSet && !creatingSet && (
        <Card delay={80}>
          <CardTitle
            icon={<Sparkles size={16} />}
            aside={
              <ActionButton size="sm" icon={<Plus size={13} />} onClick={() => setEditing({ kind: 'card', card: null })}>
                Nouvelle carte
              </ActionButton>
            }
          >
            Cartes · {shownSet.code} ({cards.length})
          </CardTitle>
          {editing && (
            <div className="mb-5 rounded-2xl border border-white/10 bg-night-900/60 p-3 sm:p-4">
              <TcgCardEditor
                api={api}
                set={shownSet}
                config={workshop.config}
                styles={workshop.styles}
                card={editing.card}
                nextNumber={nextNumber}
                notify={notify}
                onSaved={saved => {
                  setEditing({ kind: 'card', card: saved });
                  void refresh();
                }}
                onDeleted={() => setEditing(null)}
                onClose={() => setEditing(null)}
                onRequestDelete={requestDeleteCard}
              />
            </div>
          )}
          {cards.length === 0 ? (
            <p className="text-sm text-white/55">Aucune carte dans cette série pour l’instant.</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] justify-items-center gap-4">
              {cards.map(card => (
                <button key={card.id} type="button" onClick={() => setEditing({ kind: 'card', card })} className="w-full max-w-[168px] rounded-[4.2%] text-left focus-visible:outline-2 focus-visible:outline-glow-cyan">
                  <TcgCard card={tcgCardFace(card)} set={tcgCardSet(shownSet)} {...tcgCardLook(card, shownSet, workshop.config, workshop.styles)} size="sm" />
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card delay={90}>
        <CardTitle
          icon={<Wand2 size={16} />}
          aside={
            <ActionButton size="sm" icon={<Wand2 size={13} />} onClick={onOpenIllustrations}>
              Ouvrir le générateur
            </ActionButton>
          }
        >
          Générateur d’illustrations
        </CardTitle>
        <p className="text-sm text-white/60">
          Peint les membres qui ont donné leur accord dans le style montagne de The Ridge, en lot pilote ou en série, avec le coût estimé avant chaque lancement.
        </p>
      </Card>

      <Card delay={100}>
        <CardTitle icon={<Package size={16} />}>Boosters et boutique</CardTitle>
        <TcgBoostersPanel
          api={api}
          sets={workshop.sets}
          config={workshop.config}
          notify={notify}
          onConfigSaved={config => setWorkshop(current => (current ? { ...current, config } : current))}
          onRequestDelete={requestDeleteBooster}
        />
      </Card>

      <Card delay={105}>
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-white/85">Journal des échanges (dont tentatives bloquées par les garde-fous)</summary>
          <div className="mt-3">
            <TcgTradeLogPanel load={api.tradeLog} />
          </div>
        </details>
      </Card>

      <Card delay={110}>
        <CardTitle
          icon={<Paintbrush size={16} />}
          aside={
            <ActionButton size="sm" icon={<Paintbrush size={13} />} onClick={onOpenStyles}>
              Ouvrir l’éditeur
            </ActionButton>
          }
        >
          Overlays CSS
        </CardTitle>
        <p className="text-sm text-white/60">
          Dessine le cadre en CSS, avec l’aperçu de la vraie carte à chaque frappe. {workshop.styles.length ? `${workshop.styles.length} style(s) enregistré(s).` : 'Aucun style enregistré pour l’instant.'}
        </p>
      </Card>

      <Card delay={120}>
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-white/85">Overlays perso (PNG transparents par rareté)</summary>
          <div className="mt-3">
            <TcgOverlaysPanel api={api} workshop={workshop} currentSet={set} notify={notify} onSaved={setWorkshop} />
          </div>
        </details>
      </Card>

      <Card delay={160}>
        <CardTitle icon={<ArrowRightLeft size={16} />}>Bascule Peak Hunters → TCG</CardTitle>
        <TcgTransitionPanel preview={transition} busy={busy === 'transition'} onActivate={requestActivate} />
      </Card>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
