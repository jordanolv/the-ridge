import { CalendarCheck, Coins, Gift, Layers, Minus, Plus, Puzzle, Recycle, ShoppingBag, Sparkles } from 'lucide-react';
import { useCallback, useRef, useState, type CSSProperties } from 'react';
import {
  TCG_BOOSTER_KIND_LABELS,
  TCG_RARITY_LABELS,
  TCG_RARITY_SYMBOLS,
  tcgSlotOdds,
  type TcgBoosterSlot,
  type TcgOpenFailure,
  type TcgOpeningView,
  type TcgPlayerSummary,
  type TcgPurchaseFailure,
  type TcgRarity,
  type TcgShopBooster,
} from '../../../src/features/tcg/tcg.types';
import { tcgShopOffer, type TcgShopBlocker } from '../../../src/features/tcg/tcg-shop-offer';
import { SectionTabs, type SectionTab } from '../components/SectionTabs';
import { BoosterReveal } from '../components/tcg/BoosterReveal';
import { TcgComingSoon } from '../components/tcg/TcgComingSoon';
import { Badge, Card, CardTitle, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { useBranding } from '../lib/branding';
import { formatNumber, plural } from '../lib/format';
import type { Session } from '../lib/session';
import { buyTcgBooster, claimTcgWeekly, fetchTcg, fetchTcgPendingTrades, openTcgBooster, recycleTcgDuplicates, revealTcgOpening, type TcgBoosterSource } from '../lib/tcg-api';
import { useResource } from '../lib/use-resource';
import { MY_PROFILE_VIEW_ID } from '../../../src/features/activity/views/me.view';
import tcgView from '../../../src/features/activity/views/tcg.view';
import { TCG_PEAK_HUNTERS_SECTION } from '../lib/view-redirects';
import type { Navigate } from '../views/view';
import { PeakHunters } from './PeakHunters';
import { TcgAlbum } from './TcgAlbum';
import { TcgTrades } from './TcgTrades';

const PURCHASE_ERRORS: Record<TcgPurchaseFailure, string> = {
  disabled: 'Le TCG n’est pas encore ouvert.',
  closed: 'La boutique est fermée pour le moment.',
  booster: 'Ce booster n’est plus en vente.',
  quantity: 'Quantité invalide.',
  limit: 'Limite d’achats de la semaine atteinte.',
  funds: 'Solde insuffisant.',
  conflict: 'Cet achat a déjà été envoyé avec d’autres réglages.',
  busy: 'Ton achat est en cours et sera finalisé : réessaie dans un instant pour voir le résultat, sans payer deux fois.',
};

const SHOP_BLOCKER_LABELS: Record<TcgShopBlocker, string> = {
  disabled: 'Bientôt disponible',
  closed: 'Boutique fermée',
  limit: 'Limite atteinte',
  funds: 'Solde insuffisant',
};

const SHOP_CLOSED_REASON = 'Les soldes passent à la nouvelle échelle : les achats rouvrent dès la fin de la conversion. Tes boosters, le booster de la semaine et le recyclage restent disponibles.';

function shopBlockerReason(blocker: TcgShopBlocker, summary: TcgPlayerSummary, missing: number, currencySymbol: string): string | null {
  if (blocker === 'limit') return `Tu as acheté tes ${plural(summary.weeklyLimit ?? 0, 'booster')} de la semaine : la limite repart lundi.`;
  if (blocker === 'funds') return `Il te manque ${formatNumber(missing)} ${currencySymbol} pour ce booster (solde : ${formatNumber(summary.balance)} ${currencySymbol}).`;
  return null;
}

const OPEN_ERRORS: Record<TcgOpenFailure, string> = {
  disabled: 'Le TCG n’est pas encore ouvert.',
  booster: 'Ce booster ne peut pas être ouvert.',
  'no-booster': 'Tu n’as plus de booster de ce type.',
  expired: 'Cette ouverture n’a pas pu être terminée à temps : préviens un admin.',
  conflict: 'Cette ouverture a déjà été envoyée pour un autre booster.',
  busy: 'Ouverture en cours de traitement, réessaie dans un instant.',
};

const REWARD_ERRORS: Record<string, string> = {
  disabled: 'Le TCG n’est pas encore ouvert.',
  off: 'Le booster de la semaine est désactivé.',
  already: 'Booster de la semaine déjà récupéré : le prochain arrive lundi.',
  busy: 'Action interrompue, réessaie dans un instant.',
};

function Rewards({ summary, busy, onClaimWeekly, onRecycle }: { summary: TcgPlayerSummary; busy: string | null; onClaimWeekly: () => void; onRecycle: () => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="flex flex-col gap-2">
        <CardTitle icon={<CalendarCheck size={16} />}>Booster de la semaine</CardTitle>
        <p className="text-sm text-white/55">
          {summary.weekly.boosters > 0 ? `${plural(summary.weekly.boosters, 'booster')} offert${summary.weekly.boosters > 1 ? 's' : ''} chaque lundi, à ouvrir dans le booster de ton choix.` : 'Pas de booster offert cette saison.'}
        </p>
        <button
          onClick={onClaimWeekly}
          disabled={!summary.weekly.claimable || busy !== null}
          className="self-start rounded-xl bg-white px-5 py-2 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:bg-white/10 disabled:text-white/40"
        >
          {busy === 'weekly' ? 'Récupération…' : summary.weekly.claimable ? 'Récupérer' : 'Déjà récupéré cette semaine'}
        </button>
      </Card>
      <Card className="flex flex-col gap-2">
        <CardTitle icon={<Recycle size={16} />}>Recycler les doubles</CardTitle>
        <p className="text-sm text-white/55">
          Garde un exemplaire de chaque carte, le reste devient des fragments : {formatNumber(summary.fragmentsPerBooster)} fragments = 1 booster au choix. Le vocal en rapporte aussi.
        </p>
        <button
          onClick={onRecycle}
          disabled={summary.duplicates.cards === 0 || busy !== null}
          className="self-start rounded-xl border border-white/15 px-5 py-2 text-sm font-semibold text-white/85 transition enabled:hover:bg-white/5 disabled:opacity-40"
        >
          {busy === 'recycle'
            ? 'Recyclage…'
            : summary.duplicates.cards > 0
              ? `Recycler ${plural(summary.duplicates.cards, 'double')} · +${formatNumber(summary.duplicates.fragments)} 🧩`
              : 'Aucun double à recycler'}
        </button>
      </Card>
    </div>
  );
}

const percent = (value: number) => (value >= 0.1 ? `${Math.round(value * 100)} %` : value >= 0.01 ? `${(value * 100).toFixed(1)} %` : `${(value * 100).toFixed(2)} %`);

function SlotOdds({ slots }: { slots: TcgBoosterSlot[] }) {
  return (
    <ol className="flex flex-col gap-1.5 text-xs text-white/70">
      {slots.map((slot, index) => {
        const odds = Object.entries(tcgSlotOdds(slot)) as [TcgRarity, number][];
        return (
          <li key={index} className="flex flex-wrap gap-x-3 gap-y-0.5">
            <span className="font-semibold text-white/45">Carte {index + 1}</span>
            {odds.length === 1 ? (
              <span>
                {TCG_RARITY_SYMBOLS[odds[0][0]]} {TCG_RARITY_LABELS[odds[0][0]]} garantie
              </span>
            ) : (
              odds.map(([rarity, chance]) => (
                <span key={rarity}>
                  {TCG_RARITY_SYMBOLS[rarity]} {TCG_RARITY_LABELS[rarity]} {percent(chance)}
                </span>
              ))
            )}
          </li>
        );
      })}
    </ol>
  );
}

function BoosterArt({ booster, owned }: { booster: TcgShopBooster; owned?: number }) {
  return (
    <div className="relative" style={{ '--tint': booster.accentColor } as CSSProperties}>
      <div className="pack grid h-32 w-24 place-items-center rounded-2xl">
        <span className="text-4xl">{booster.icon || '🃏'}</span>
      </div>
      {owned !== undefined && owned > 0 && (
        <span className="absolute -right-3 -top-3 grid h-8 min-w-8 place-items-center rounded-full bg-white px-2 text-sm font-black text-night-950 shadow-lg">{formatNumber(owned)}</span>
      )}
    </div>
  );
}

function ShopBooster({
  booster,
  summary,
  busy,
  onBuy,
}: {
  booster: TcgShopBooster;
  summary: TcgPlayerSummary;
  busy: boolean;
  onBuy: (quantity: number) => void;
}) {
  const { currencySymbol } = useBranding();
  const [wanted, setQuantity] = useState(1);
  const [showOdds, setShowOdds] = useState(false);
  const offer = tcgShopOffer(summary, booster.price ?? 0);
  const quantity = Math.max(1, Math.min(wanted, offer.maxQuantity));
  const total = (booster.price ?? 0) * quantity;
  const disabled = busy || offer.blocker !== null;
  const reason = offer.blocker ? shopBlockerReason(offer.blocker, summary, offer.missing, currencySymbol) : null;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex gap-4">
        <BoosterArt booster={booster} />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap gap-1.5">
            {booster.featured && <Badge className="text-amber-300">À la une</Badge>}
            {booster.kind !== 'standard' && <Badge className="text-white/70">{TCG_BOOSTER_KIND_LABELS[booster.kind]}</Badge>}
          </div>
          <p className="text-lg font-black tracking-tight">{booster.name}</p>
          {booster.description && <p className="text-sm text-white/55">{booster.description}</p>}
          <p className="text-xs text-white/40">{booster.sets.map(set => `${set.code} · ${set.name}`).join('  ·  ')}</p>
        </div>
      </div>
      <button onClick={() => setShowOdds(value => !value)} className="self-start text-xs font-semibold text-white/55 underline-offset-2 hover:underline">
        <Layers size={12} className="mr-1 inline" />
        {plural(booster.slots.length, 'carte')} · {showOdds ? 'masquer les taux' : 'voir les taux'}
      </button>
      {showOdds && <SlotOdds slots={booster.slots} />}
      <div className="mt-auto flex items-center gap-3">
        <div className="flex items-center rounded-xl border border-white/10">
          <button aria-label="Un de moins" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)} className="p-2 text-white/70 disabled:opacity-30">
            <Minus size={14} />
          </button>
          <span className="w-6 text-center font-semibold">{quantity}</span>
          <button aria-label="Un de plus" disabled={quantity >= offer.maxQuantity} onClick={() => setQuantity(quantity + 1)} className="p-2 text-white/70 disabled:opacity-30">
            <Plus size={14} />
          </button>
        </div>
        <button
          onClick={() => onBuy(quantity)}
          disabled={disabled}
          className="flex-1 rounded-xl py-2.5 font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
          style={disabled ? undefined : { background: `linear-gradient(90deg, ${booster.accentColor}, #67e8f9)` }}
        >
          {busy ? 'Achat…' : offer.blocker ? SHOP_BLOCKER_LABELS[offer.blocker] : `Acheter · ${formatNumber(total)} ${currencySymbol}`}
        </button>
      </div>
      {reason && (
        <p role="note" className="text-sm text-amber-200/85">
          {reason}
        </p>
      )}
    </Card>
  );
}

function OwnedBoosters({
  summary,
  busy,
  onOpen,
}: {
  summary: TcgPlayerSummary;
  busy: boolean;
  onOpen: (booster: TcgShopBooster, source: TcgBoosterSource) => void;
}) {
  const owned = summary.boosters.filter(booster => booster.owned > 0);
  const openable = summary.boosters.filter(booster => booster.freeChoice);
  if (owned.length === 0 && summary.transitionBoosters === 0) {
    return <p className="text-sm text-white/50">Aucun booster pour l’instant : la boutique est juste en dessous.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-6">
        {owned.map(booster => (
          <div key={booster.id} className="flex flex-col items-center gap-3">
            <BoosterArt booster={booster} owned={booster.owned} />
            <p className="max-w-32 text-center text-sm font-semibold">{booster.name}</p>
            <button
              onClick={() => onOpen(booster, 'stock')}
              disabled={busy || !booster.openable}
              className="rounded-xl bg-white px-5 py-2 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:opacity-40"
            >
              {busy ? 'Ouverture…' : 'Ouvrir'}
            </button>
            {!booster.openable && <p className="max-w-32 text-center text-xs text-white/45">Aucune carte à tirer pour l’instant</p>}
          </div>
        ))}
      </div>
      {summary.transitionBoosters > 0 && openable.length > 0 && (
        <div className="rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-4">
          <p className="flex items-center gap-2 font-semibold">
            <Gift size={16} className="text-amber-300" /> {plural(summary.transitionBoosters, 'booster')} au choix
          </p>
          <p className="mb-3 text-sm text-white/55">Gagné en vocal, aux jeux, chaque lundi ou à la bascule : choisis le booster à ouvrir.</p>
          <div className="flex flex-wrap gap-2">
            {openable.map(booster => (
              <button
                key={booster.id}
                onClick={() => onOpen(booster, 'transition')}
                disabled={busy}
                className="rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white/85 transition enabled:hover:bg-white/5 disabled:opacity-40"
              >
                {booster.icon || '🃏'} {booster.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {summary.transitionBoosters > 0 && openable.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-white/55">
          <Gift size={16} className="shrink-0 text-amber-300" />
          {plural(summary.transitionBoosters, 'booster')} au choix en réserve, à ouvrir dès qu’un booster sera en vente.
        </p>
      )}
    </div>
  );
}

function TcgBoosters({ session }: { session: Session }) {
  const { currencySymbol } = useBranding();
  const load = useCallback(() => fetchTcg(session), [session]);
  const { resource, reload } = useResource(load);
  const [override, setOverride] = useState<TcgPlayerSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [opening, setOpening] = useState<TcgOpeningView | null>(null);

  const pendingRequests = useRef(new Map<string, { requestId: string; quantity: number }>());

  const summary = override ?? (resource.status === 'ready' ? resource.data : null);

  const pendingFor = (key: string, quantity = 1) => {
    const existing = pendingRequests.current.get(key);
    if (existing) return existing;
    const created = { requestId: crypto.randomUUID(), quantity };
    pendingRequests.current.set(key, created);
    return created;
  };

  const settle = (key: string, result: { ok: boolean; summary: TcgPlayerSummary | null; reason?: string }) => {
    if (result.ok || result.reason !== 'busy') pendingRequests.current.delete(key);
    if (result.summary) setOverride(result.summary);
    else if (result.ok) {
      setOverride(null);
      reload();
    }
  };

  const buy = async (booster: TcgShopBooster, quantity: number) => {
    setBusy(`buy:${booster.id}`);
    setNotice(null);
    try {
      const key = `buy:${booster.id}`;
      const pending = pendingFor(key, quantity);
      const result = await buyTcgBooster(session, { boosterId: booster.id, quantity: pending.quantity, requestId: pending.requestId });
      settle(key, result);
      setNotice(
        result.ok
          ? { tone: 'success', text: `${plural(result.quantity, 'booster')} ${booster.name} ajouté${result.quantity > 1 ? 's' : ''} · −${formatNumber(result.total)} ${currencySymbol}` }
          : { tone: 'error', text: PURCHASE_ERRORS[result.reason] },
      );
    } catch {
      setNotice({ tone: 'error', text: PURCHASE_ERRORS.busy });
    } finally {
      setBusy(null);
    }
  };

  const open = async (booster: TcgShopBooster, source: TcgBoosterSource) => {
    setBusy(`open:${booster.id}`);
    setNotice(null);
    try {
      const key = `open:${booster.id}:${source}`;
      const result = await openTcgBooster(session, { boosterId: booster.id, source, requestId: pendingFor(key).requestId });
      settle(key, result);
      if (result.ok) setOpening(result.opening);
      else setNotice({ tone: 'error', text: OPEN_ERRORS[result.reason] });
    } catch {
      setNotice({ tone: 'error', text: OPEN_ERRORS.busy });
    } finally {
      setBusy(null);
    }
  };

  const run = async <T extends { ok: boolean; summary: TcgPlayerSummary | null }>(action: string, call: () => Promise<T>, success: (result: Extract<T, { ok: true }>) => string) => {
    setBusy(action);
    setNotice(null);
    try {
      const result = await call();
      settle(action, result);
      if (result.ok) setNotice({ tone: 'success', text: success(result as Extract<T, { ok: true }>) });
      else setNotice({ tone: 'error', text: REWARD_ERRORS[(result as { reason?: string }).reason ?? 'busy'] ?? REWARD_ERRORS.busy });
    } catch {
      setNotice({ tone: 'error', text: REWARD_ERRORS.busy });
    } finally {
      setBusy(null);
    }
  };

  const revealed = useCallback(() => {
    if (opening) void revealTcgOpening(session, opening.openingId).catch(() => undefined);
  }, [opening, session]);

  if (!summary) {
    if (resource.status === 'error') return <LoadFailure onRetry={reload} />;
    return <Skeleton className="h-72" />;
  }

  const forSale = summary.boosters.filter(booster => booster.forSale);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <Badge className="text-amber-200">
          <Coins size={12} /> {formatNumber(summary.balance)} {currencySymbol}
        </Badge>
        <Badge className="text-cyan-200">
          <Puzzle size={12} /> {formatNumber(summary.fragments)}/{formatNumber(summary.fragmentsPerBooster)} fragments
        </Badge>
        <Badge className="text-white/75">
          <Sparkles size={12} /> {formatNumber(summary.collection.owned)}/{formatNumber(summary.collection.total)} cartes
        </Badge>
      </div>

      {!summary.enabled && (
        <Card>
          <p className="font-semibold">Les cartes arrivent bientôt.</p>
          <p className="text-sm text-white/55">Les boosters s’achètent et s’ouvrent dès l’ouverture du TCG. D’ici là, tes fragments et boosters gagnés en Expédition t’attendent.</p>
        </Card>
      )}

      {notice && (
        <p role="status" className={`rounded-xl px-4 py-2 text-sm ${notice.tone === 'error' ? 'bg-rose-500/15 text-rose-200' : 'bg-emerald-500/15 text-emerald-200'}`}>
          {notice.text}
        </p>
      )}

      {summary.enabled && (
        <Rewards
          summary={summary}
          busy={busy}
          onClaimWeekly={() => void run('weekly', () => claimTcgWeekly(session), result => `${plural(result.boosters, 'booster')} de la semaine ajouté${result.boosters > 1 ? 's' : ''} : choisis-le dans Mes boosters.`)}
          onRecycle={() =>
            void run('recycle', () => recycleTcgDuplicates(session), result =>
              `${plural(result.cards, 'double')} recyclé${result.cards > 1 ? 's' : ''} · +${plural(result.fragmentsGained, 'fragment')}${result.boostersGained > 0 ? ` · ${plural(result.boostersGained, 'booster')} au choix` : ''}`,
            )
          }
        />
      )}

      <Card>
        <CardTitle icon={<Gift size={16} />}>Mes boosters</CardTitle>
        <OwnedBoosters summary={summary} busy={busy?.startsWith('open:') ?? false} onOpen={(booster, source) => void open(booster, source)} />
      </Card>

      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-lg font-black tracking-tight">
          <ShoppingBag size={18} /> Boutique
          {summary.weeklyLimit !== null && (
            <span className="text-sm font-normal text-white/50">
              · {formatNumber(Math.max(0, summary.weeklyLimit - summary.boughtThisWeek))} achat{summary.weeklyLimit - summary.boughtThisWeek > 1 ? 's' : ''} restant{summary.weeklyLimit - summary.boughtThisWeek > 1 ? 's' : ''} cette semaine
            </span>
          )}
        </h2>
        {summary.enabled && !summary.shopOpen && (
          <div role="status" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3">
            <p className="font-semibold text-amber-100">Boutique fermée</p>
            <p className="text-sm text-amber-100/70">{SHOP_CLOSED_REASON}</p>
          </div>
        )}
        {forSale.length === 0 ? (
          <p className="text-sm text-white/50">Aucun booster en vente pour le moment.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {forSale.map(booster => (
              <ShopBooster key={booster.id} booster={booster} summary={summary} busy={busy === `buy:${booster.id}`} onBuy={quantity => void buy(booster, quantity)} />
            ))}
          </div>
        )}
      </section>

      {opening && <BoosterReveal opening={opening} onRevealed={revealed} onClose={() => setOpening(null)} />}
    </div>
  );
}

type TcgSection = 'boosters' | 'album' | 'trades' | typeof TCG_PEAK_HUNTERS_SECTION;

const SECTIONS: readonly SectionTab<TcgSection>[] = [
  { id: 'boosters', emoji: '🎁', label: 'Boosters' },
  { id: 'album', emoji: '📖', label: 'Album' },
  { id: 'trades', emoji: '🔁', label: 'Échanges' },
  { id: TCG_PEAK_HUNTERS_SECTION, emoji: '🏔️', label: 'Expédition' },
];

const CLOSED_SECTIONS: readonly SectionTab<TcgSection>[] = [
  { id: 'boosters', emoji: '🃏', label: 'Ridge TCG' },
  { id: TCG_PEAK_HUNTERS_SECTION, emoji: '🏔️', label: 'Expédition' },
];

function usePendingTrades(session: Session, refreshKey: string, enabled: boolean): number {
  const load = useCallback(() => (enabled ? fetchTcgPendingTrades(session) : Promise.resolve({ incoming: 0 })), [session, refreshKey, enabled]);
  const { resource } = useResource(load);
  return resource.status === 'ready' ? resource.data.incoming : 0;
}

const tcgSection = (sections: readonly SectionTab<TcgSection>[], value: string | undefined): TcgSection => sections.find(section => section.id === value)?.id ?? 'boosters';

export function Tcg({ session, myId, params, navigate, tcgOpen }: { session: Session; myId: string; params: Record<string, string>; navigate: Navigate; tcgOpen: boolean }) {
  const sections = tcgOpen ? SECTIONS : CLOSED_SECTIONS;
  const section = tcgSection(sections, params.section);
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const pendingTrades = usePendingTrades(session, notice?.text ?? '', tcgOpen);
  const tabs = sections.map(tab =>
    tab.id === 'trades' ? { ...tab, badge: pendingTrades, badgeLabel: `${plural(pendingTrades, 'offre')} en attente` } : tab,
  );
  const go = (next: TcgSection, extra: Record<string, string> = {}) => {
    setNotice(null);
    navigate(tcgView.id, { section: next, ...extra });
  };
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Ridge TCG"
        subtitle={
          tcgOpen
            ? 'Ouvre des boosters, complète tes séries, échange tes doubles et retrouve ta collection Expédition.'
            : 'Les cartes à collectionner arrivent bientôt. En attendant, retrouve ta collection Expédition.'
        }
      />
      <SectionTabs label="Ridge TCG" tabs={tabs} active={section} onSelect={next => go(next)} />
      {notice && (
        <p role="status" className={`rounded-xl px-4 py-2 text-sm ${notice.tone === 'error' ? 'bg-rose-500/15 text-rose-200' : 'bg-emerald-500/15 text-emerald-200'}`}>
          {notice.text}
        </p>
      )}
      <div key={`${section}:${params.tab ?? ''}:${params.user ?? ''}`} className="animate-fade-in">
        {section === 'boosters' && (tcgOpen ? <TcgBoosters session={session} /> : <TcgComingSoon onUploadPhotos={() => navigate(MY_PROFILE_VIEW_ID, { section: 'photos' })} />)}
        {section === 'album' && (
          <TcgAlbum
            session={session}
            myId={myId}
            userId={params.user}
            onSelectMember={userId => go('album', userId === myId ? {} : { user: userId })}
            onNotice={(tone, text) => setNotice({ tone, text })}
          />
        )}
        {section === 'trades' && <TcgTrades session={session} myId={myId} onNotice={(tone, text) => setNotice({ tone, text })} />}
        {section === TCG_PEAK_HUNTERS_SECTION && (
          <PeakHunters session={session} params={{ section: params.tab, user: params.user }} navigate={navigate} retired onOpenBoosters={tcgOpen ? () => go('boosters') : undefined} />
        )}
      </div>
    </div>
  );
}
