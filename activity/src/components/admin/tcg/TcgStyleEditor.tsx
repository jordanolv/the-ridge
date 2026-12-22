import { ArrowLeft, Paintbrush, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { resolveTcgFrame, scopeTcgStyle, type TcgStyleScope, type TcgStyleView } from '../../../../../src/features/tcg/tcg-style';
import {
  TCG_CARD_MODES,
  TCG_RARITIES,
  TCG_RARITY_LABELS,
  type TcgCardMode,
  type TcgCardView,
  type TcgRarity,
  type TcgSetView,
  type TcgWorkshopView,
} from '../../../../../src/features/tcg/tcg.types';
import { errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { tcgAdminApi } from '../../../lib/tcg-admin-api';
import { tcgCardFace, tcgCardLook, tcgCardSet } from '../../../lib/tcg-display';
import { TcgCard } from '../../tcg/TcgCard';
import { TCG_DEFAULT_CSS } from '../../tcg/tcg-style-presets';
import { Card, LoadFailure, Segmented, Skeleton } from '../../ui';
import { ActionButton, Field, NoticeBanner, Select, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../shared/AdminDialogs';
import { TcgStyleCodeField } from './TcgStyleCodeField';

const MODE_LABELS: Record<TcgCardMode, string> = { classic: 'Classique', fullArt: 'Full art' };
const SCOPE_LABELS: Record<TcgStyleScope, string> = { global: 'Global', set: 'Série', card: 'Carte' };

interface Slot {
  scope: TcgStyleScope;
  ownerId: string | null;
  rarity: TcgRarity | null;
  mode: TcgCardMode | null;
}

const slotKey = (slot: Slot) => [slot.scope, slot.ownerId, slot.rarity, slot.mode].join(':');

const sameSlot = (style: TcgStyleView, slot: Slot) =>
  style.scope === slot.scope && style.ownerId === slot.ownerId && style.rarity === slot.rarity && style.mode === slot.mode;

const PLACEHOLDER_CARD: TcgCardView = {
  id: '',
  setId: '',
  number: 1,
  title: 'Carte d’exemple',
  subtitle: 'aperçu',
  categoryLabel: 'PORTRAIT',
  rarity: 'rare',
  fullArt: false,
  flavorText: 'Crée une carte avec une illustration pour voir le cadre sur une vraie image.',
  quote: null,
  accentColor: null,
  artistCredit: null,
  imageAssetId: null,
  imageUrl: null,
  imageFocusY: 20,
  customOverlayAssetId: null,
  customOverlayHidesText: false,
  createdAt: '',
  updatedAt: '',
};

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-white/65">
      <span>{label}</span>
      {children}
    </div>
  );
}

const cardLabel = (card: TcgCardView) => `#${String(card.number).padStart(3, '0')} ${card.title} · ${TCG_RARITY_LABELS[card.rarity]}${card.imageUrl ? '' : ' (sans illustration)'}`;

function shadowNotice(frame: ReturnType<typeof resolveTcgFrame>, slot: Slot): string | null {
  if (frame.overlay) return 'Un overlay PNG passe avant ce style pour cette carte : le jeu affiche le PNG. Retire-le dans « Overlays perso » pour utiliser le CSS.';
  if (frame.style && !sameSlot(frame.style, slot)) {
    return `Un style de portée ${SCOPE_LABELS[frame.style.scope].toLowerCase()} passe avant celui-ci pour cette carte : le rendu du jeu suit l’autre style.`;
  }
  return null;
}

export function TcgStyleEditor({ session, onBack }: { session: Session; onBack: () => void }) {
  const api = useMemo(() => tcgAdminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [workshop, setWorkshop] = useState<TcgWorkshopView | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [setId, setSetId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ setId: string; cards: TcgCardView[] } | null>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [scope, setScope] = useState<TcgStyleScope>('global');
  const [rarity, setRarity] = useState<TcgRarity>('rare');
  const [mode, setMode] = useState<TcgCardMode>('classic');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const lastValid = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const data = await api.workshop();
      setWorkshop(data);
      setSetId(current => current ?? data.sets[0]?.id ?? null);
      setStatus('ready');
    } catch (error) {
      setStatus(current => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!setId) return;
    let live = true;
    api
      .setCards(setId)
      .then(({ cards }) => {
        if (!live) return;
        setLoaded({ setId, cards });
        setCardId(current => (cards.some(card => card.id === current) ? current : (cards.find(card => card.imageUrl) ?? cards[0])?.id ?? null));
      })
      .catch(error => {
        if (live) notify('error', errorText(error));
      });
    return () => {
      live = false;
    };
  }, [api, setId, notify]);

  if (status === 'loading') return <Skeleton className="h-96" />;
  if (status === 'error' || !workshop) return <LoadFailure onRetry={() => void load()} />;

  const set: TcgSetView | null = workshop.sets.find(candidate => candidate.id === setId) ?? null;
  const cardsReady = !set || loaded?.setId === set.id;
  const cards = cardsReady ? (loaded?.cards ?? []) : [];
  const picked = cards.find(card => card.id === cardId) ?? null;
  const effectiveScope: TcgStyleScope = (scope === 'set' && !set) || (scope === 'card' && !picked) ? 'global' : scope;
  const slotRarity = effectiveScope === 'card' && picked ? picked.rarity : rarity;
  const slotMode: TcgCardMode = effectiveScope === 'card' && picked ? (picked.fullArt ? 'fullArt' : 'classic') : mode;
  const slot: Slot =
    effectiveScope === 'card'
      ? { scope: 'card', ownerId: picked?.id ?? null, rarity: null, mode: null }
      : { scope: effectiveScope, ownerId: effectiveScope === 'set' ? set?.id ?? null : null, rarity: slotRarity, mode: slotMode };
  const key = slotKey(slot);
  const saved = workshop.styles.find(style => sameSlot(style, slot)) ?? null;
  const draft = drafts[key] ?? saved?.css ?? TCG_DEFAULT_CSS[slotMode];
  const check = scopeTcgStyle(draft, 'apercu');
  if (check.ok) lastValid.current[key] = draft;
  const previewCss = check.ok ? draft : lastValid.current[key] ?? saved?.css ?? null;
  const baseline = saved?.css ?? TCG_DEFAULT_CSS[slotMode];
  const unsaved = Object.keys(drafts).length;

  const baseCard = picked ?? { ...PLACEHOLDER_CARD, setId: set?.id ?? '' };
  const previewCard: TcgCardView = { ...baseCard, rarity: slotRarity, fullArt: slotMode === 'fullArt' };
  const face = tcgCardFace(previewCard);
  const cardSet = set ? tcgCardSet(set) : undefined;
  const frame = resolveTcgFrame(previewCard, set?.overlays, workshop.config.overlays, workshop.styles);
  const shadow = shadowNotice(frame, slot);

  const dropDraft = () =>
    setDrafts(current => {
      const { [key]: _dropped, ...rest } = current;
      return rest;
    });
  const editDraft = (css: string) => (css === baseline ? dropDraft() : setDrafts(current => ({ ...current, [key]: css })));

  const write = async (css: string | null, success: string) => {
    setBusy(true);
    try {
      setWorkshop(await api.saveStyle({ ...slot, css }));
      dropDraft();
      notify('success', success);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const slotName = effectiveScope === 'card' ? `carte « ${picked?.title} »` : `${TCG_RARITY_LABELS[slotRarity]} · ${MODE_LABELS[slotMode]} (${effectiveScope === 'set' ? `série ${set?.code}` : 'global'})`;

  const requestRemove = () =>
    setConfirm({
      title: 'Retirer ce style CSS ?',
      message: `Le style ${slotName} est supprimé. Les cartes concernées reprennent l’overlay PNG ou le style de la portée suivante, sinon le cadre par défaut.`,
      confirmLabel: 'Retirer',
      tone: 'danger',
      onConfirm: () => write(null, `Style ${slotName} retiré.`),
    });

  const requestBack = () => {
    if (!unsaved) return onBack();
    setConfirm({
      title: 'Quitter sans enregistrer ?',
      message: `${unsaved} brouillon(s) non enregistré(s) seront perdus.`,
      confirmLabel: 'Quitter',
      tone: 'danger',
      onConfirm: onBack,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <div className="flex flex-wrap items-center gap-3">
        <ActionButton variant="ghost" size="sm" icon={<ArrowLeft size={14} />} onClick={requestBack}>
          Atelier TCG
        </ActionButton>
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Paintbrush size={18} className="text-glow-cyan" />
          Éditeur d’overlays CSS
        </h2>
      </div>

      <Card delay={20}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(2,minmax(0,1fr))_auto_auto_auto]">
          <Field label="Série">
            <Select value={setId ?? ''} onChange={event => setSetId(event.target.value || null)} disabled={!workshop.sets.length}>
              {!workshop.sets.length && <option value="">Aucune série</option>}
              {workshop.sets.map(candidate => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.code} · {candidate.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Carte de l’aperçu">
            <Select value={cardId ?? ''} onChange={event => setCardId(event.target.value || null)} disabled={!cards.length}>
              {!cards.length && <option value="">Carte d’exemple</option>}
              {cards.map(card => (
                <option key={card.id} value={card.id}>
                  {cardLabel(card)}
                </option>
              ))}
            </Select>
          </Field>
          <Group label="Portée">
            <Segmented
              value={effectiveScope}
              onChange={setScope}
              options={(['global', 'set', 'card'] as const).filter(id => id === 'global' || (id === 'set' ? !!set : !!picked)).map(id => ({ id, label: SCOPE_LABELS[id] }))}
            />
          </Group>
          <Field label="Rareté">
            <Select value={slotRarity} onChange={event => setRarity(event.target.value as TcgRarity)} disabled={effectiveScope === 'card'}>
              {TCG_RARITIES.map(candidate => (
                <option key={candidate} value={candidate}>
                  {TCG_RARITY_LABELS[candidate]}
                </option>
              ))}
            </Select>
          </Field>
          <Group label="Mode">
            {effectiveScope === 'card' ? (
              <div className="py-2 text-sm text-white/70">{MODE_LABELS[slotMode]}</div>
            ) : (
              <Segmented value={slotMode} onChange={setMode} options={TCG_CARD_MODES.map(id => ({ id, label: MODE_LABELS[id] }))} />
            )}
          </Group>
        </div>
        <p className="mt-3 text-xs text-white/55">
          Ordre appliqué au jeu : carte, puis série, puis global, pour la rareté et le mode de la carte. À portée égale, un overlay PNG passe avant le CSS.
          {effectiveScope === 'card' && ' Le style d’une carte suit sa rareté et son mode.'}
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="order-first grid grid-cols-2 gap-3 lg:order-none lg:col-start-2 lg:row-start-1 lg:sticky lg:top-4 lg:self-start">
          <figure className="flex min-w-0 flex-col items-center justify-end gap-2" data-testid="tcg-style-draft">
            <figcaption className="text-center text-[11px] font-semibold uppercase tracking-wider text-glow-cyan/80">Brouillon (en direct)</figcaption>
            <TcgCard card={face} set={cardSet} customCss={previewCss} size="lg" />
          </figure>
          <figure className="flex min-w-0 flex-col items-center justify-end gap-2" data-testid="tcg-style-saved">
            <figcaption className="text-center text-[11px] font-semibold uppercase tracking-wider text-white/45">Enregistré (rendu du jeu)</figcaption>
            <TcgCard card={face} set={cardSet} {...tcgCardLook(previewCard, set, workshop.config, workshop.styles)} size="lg" />
          </figure>
          {shadow && <p className="col-span-2 rounded-xl border border-amber-300/30 bg-amber-300/10 p-2.5 text-xs text-amber-100">{shadow}</p>}
        </div>

        <Card delay={60} className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{slotName}</span>
            <span className="text-xs text-white/50">{saved ? `enregistré le ${new Date(saved.updatedAt).toLocaleString('fr-FR')}` : 'aucun style enregistré : départ du cadre actuel'}</span>
          </div>
          <TcgStyleCodeField value={draft} check={check} mode={slotMode} disabled={busy} onChange={editDraft} />
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton busy={busy} disabled={!cardsReady || !check.ok || draft === saved?.css} icon={<Save size={15} />} onClick={() => void write(draft, `Style ${slotName} enregistré.`)}>
              Enregistrer
            </ActionButton>
            <ActionButton variant="ghost" disabled={busy || drafts[key] === undefined} icon={<Undo2 size={15} />} onClick={dropDraft}>
              Annuler les modifications
            </ActionButton>
            <ActionButton variant="ghost" disabled={busy || draft === TCG_DEFAULT_CSS[slotMode]} icon={<RotateCcw size={15} />} onClick={() => editDraft(TCG_DEFAULT_CSS[slotMode])}>
              Restaurer le défaut
            </ActionButton>
            {saved && (
              <ActionButton variant="danger" disabled={busy || !cardsReady} icon={<Trash2 size={15} />} onClick={requestRemove} className="ml-auto">
                Retirer le style
              </ActionButton>
            )}
          </div>
        </Card>
      </div>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
