import {
  AlertTriangle,
  Backpack,
  CheckCircle2,
  Coins,
  Layers,
  Minus,
  Package,
  Palette,
  Plus,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type {
  ActivityShopCategoryId,
  ActivityUser,
  ExpeditionTierName,
  ShopBuyFailureReason,
  ShopBuyResult,
  ShopItemInfo,
  ShopSummary,
  ShopVariantInfo,
} from '../../../src/features/activity/activity.types';
import { SKINS } from '../../../src/shared/ascension/skins';
import { ClimberPreview } from '../game/ascension/render/ClimberPreview';
import { Logo } from '../components/Logo';
import { CardThemePreview } from '../components/shop/CardThemePreview';
import { partitionCosmetics, type CardThemeGroup } from '../components/shop/card-theme-shop';
import { Badge, Card, CardTitle, LoadFailure, PageHeader, ProgressBar, Skeleton } from '../components/ui';
import { buyShopItem, fetchShop } from '../lib/api';
import { useBranding } from '../lib/branding';
import { useDaily } from '../lib/daily';
import { formatDate, formatNumber, timeUntil } from '../lib/format';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import { VIEWS } from '../views/registry';
import type { Navigate } from '../views/view';
import { PEAK_HUNTERS_VIEW_ID } from '../../../src/features/activity/views/peak-hunters.view';
import tcgView from '../../../src/features/activity/views/tcg.view';

const PACK_TIER_COLORS: Record<ExpeditionTierName, string> = {
  sentier: '#e67e22',
  falaise: '#3498db',
  sommet: '#9b59b6',
};

const HEX_6 = /^#?([0-9a-f]{6})$/i;
const HEX_3 = /^#?([0-9a-f]{3})$/i;

function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const short = HEX_3.exec(trimmed);
  if (short) {
    const expanded = [...short[1]].map(c => c + c).join('').toLowerCase();
    return expanded === '000000' ? '010101' : expanded;
  }
  const long = HEX_6.exec(trimmed);
  if (!long) return null;
  const lowered = long[1].toLowerCase();
  return lowered === '000000' ? '010101' : lowered;
}

function quantityText(item: ShopItemInfo, qty: number): string {
  if (!item.durationDays) return `×${qty}`;
  const months = Math.round((item.durationDays * qty) / 30);
  return months <= 1 ? '1 mois' : `${months} mois`;
}

function failureMessage(reason: ShopBuyFailureReason, packLimit: number, currencySymbol: string): string {
  switch (reason) {
    case 'closed':
      return 'La boutique est momentanément fermée, reviens dans quelques instants.';
    case 'soon':
      return 'Cet article n’est pas encore disponible.';
    case 'variant':
      return 'Choisis une variante ou une couleur valide avant d’acheter.';
    case 'limit':
      return `Cet achat dépasse ta limite hebdomadaire de ${formatNumber(packLimit)} ${currencySymbol} en packs.`;
    case 'funds':
      return 'Solde insuffisant pour finaliser cet achat.';
    case 'grant':
      return 'La livraison a échoué — ton solde n’a pas été débité (ou a été remboursé).';
    case 'busy':
      return 'Cet achat est déjà en cours de traitement. Patiente un instant puis réessaie.';
    case 'owned':
      return 'Cet article est déjà à toi, rien n’a été débité.';
    default:
      return 'Article introuvable.';
  }
}

interface PendingPurchase {
  item: ShopItemInfo;
  quantity: number;
  variantId?: string;
  variantLabel?: string;
  previewColor?: string;
  previewSecondaryColor?: string;
  requestId: string;
}

type SuccessfulBuy = Extract<ShopBuyResult, { ok: true }>;

function PackBudgetCard({ shop }: { shop: ShopSummary }) {
  const { currencySymbol } = useBranding();
  const { spent, remaining, limit, resetAt } = shop.wallet.packBudget;
  const ratio = limit > 0 ? spent / limit : 0;
  const exhausted = remaining <= 0;
  const barClass = exhausted
    ? 'from-rose-400 to-amber-400'
    : ratio >= 0.75
      ? 'from-amber-400 to-orange-400'
      : 'from-glow-cyan to-glow-violet';

  return (
    <Card delay={60}>
      <CardTitle
        icon={<Package size={16} />}
        aside={
          <Badge className={exhausted ? 'border-rose-400/30 bg-rose-400/10 text-rose-200' : 'text-glow-cyan'}>
            {exhausted ? 'Limite atteinte' : `${formatNumber(remaining)} ${currencySymbol} restants`}
          </Badge>
        }
      >
        Budget packs hebdomadaire
      </CardTitle>
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <p className="font-semibold">
            {formatNumber(spent)} / {formatNumber(limit)} {currencySymbol} dépensés cette semaine
          </p>
          <p className="text-xs text-white/50">
            Reset le {formatDate(resetAt)} ({timeUntil(resetAt)})
          </p>
        </div>
        <ProgressBar value={spent} max={limit} className={barClass} />
      </div>
    </Card>
  );
}

function QuantityControl({
  value,
  max,
  label,
  onChange,
}: {
  value: number;
  max: number;
  label: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-1">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, value - 1))}
        disabled={value <= 1}
        aria-label="Diminuer la quantité"
        className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 text-white/80 transition enabled:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
      >
        <Minus size={14} />
      </button>
      <span className="min-w-16 text-center text-sm font-semibold">{label}</span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Augmenter la quantité"
        className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 text-white/80 transition enabled:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

function PackItemCard({
  item,
  shop,
  delay,
  onRequestBuy,
}: {
  item: ShopItemInfo;
  shop: ShopSummary;
  delay: number;
  onRequestBuy: (pending: PendingPurchase) => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const tier = item.packTier ?? 'sentier';
  const tint = PACK_TIER_COLORS[tier];
  const total = item.price * quantity;
  const overBudget = total > shop.wallet.packBudget.remaining;
  const { currencySymbol } = useBranding();
  const insufficientFunds = total > shop.wallet.balance;
  const unavailable = !shop.open || item.soon || overBudget || insufficientFunds;

  const disabledLabel = !shop.open
    ? 'Boutique fermée'
    : item.soon
      ? 'Bientôt disponible'
      : overBudget
        ? 'Limite hebdo atteinte'
        : insufficientFunds
          ? `Manque ${formatNumber(total - shop.wallet.balance)} ${currencySymbol}`
          : null;

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <div className="relative shrink-0" style={{ '--tint': tint } as CSSProperties}>
          <div className="pack grid h-24 w-18 place-items-center rounded-xl">
            <Logo size={26} />
          </div>
          {(item.ownedPacks ?? 0) > 0 && (
            <span className="absolute -right-2 -top-2 grid h-6 min-w-6 place-items-center rounded-full bg-white px-1.5 text-xs font-black text-night-950 shadow">
              {formatNumber(item.ownedPacks ?? 0)}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-black tracking-tight">{item.label}</h3>
            {item.packCards !== null && (
              <Badge className="text-white/70">
                <Layers size={11} /> {item.packCards} cartes
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-white/55">{item.description}</p>
          <p className="mt-2 text-xs font-semibold text-white/50">
            {formatNumber(item.price)} {currencySymbol} / pack · {formatNumber(item.ownedPacks ?? 0)} en stock
          </p>
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-3">
        <QuantityControl
          value={quantity}
          max={shop.maxQuantity}
          label={quantityText(item, quantity)}
          onChange={setQuantity}
        />

        <button
          type="button"
          disabled={unavailable}
          onClick={() =>
            onRequestBuy({
              item,
              quantity,
              previewColor: tint,
              requestId: crypto.randomUUID(),
            })
          }
          className="w-full rounded-xl py-2.5 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/40"
          style={unavailable ? undefined : { background: `linear-gradient(90deg, ${tint}, #67e8f9)` }}
        >
          {disabledLabel ?? `Acheter — ${formatNumber(total)} ${currencySymbol}`}
        </button>
      </div>
    </Card>
  );
}

function ColorRoleCard({
  item,
  shop,
  user,
  delay,
  onRequestBuy,
}: {
  item: ShopItemInfo;
  shop: ShopSummary;
  user: ActivityUser;
  delay: number;
  onRequestBuy: (pending: PendingPurchase) => void;
}) {
  const { currencySymbol } = useBranding();
  const initialPrimary = item.activeRental?.variantId?.split('-')[0] ?? shop.colorPresets[0]?.id ?? '3498db';
  const initialSecondary = item.activeRental?.variantId?.split('-')[1] ?? '';

  const [primaryHex, setPrimaryHex] = useState(`#${initialPrimary.toUpperCase()}`);
  const [useGradient, setUseGradient] = useState(Boolean(initialSecondary) && shop.supportsGradient);
  const [secondaryHex, setSecondaryHex] = useState(initialSecondary ? `#${initialSecondary.toUpperCase()}` : '#9B59B6');
  const [quantity, setQuantity] = useState(1);

  const normalizedPrimary = normalizeHex(primaryHex);
  const normalizedSecondary = useGradient && shop.supportsGradient ? normalizeHex(secondaryHex) : null;
  const colorValid = normalizedPrimary !== null && (!useGradient || !shop.supportsGradient || normalizedSecondary !== null);

  const variantId = normalizedPrimary
    ? normalizedSecondary
      ? `${normalizedPrimary}-${normalizedSecondary}`
      : normalizedPrimary
    : undefined;

  const presetMatch =
    normalizedPrimary && !normalizedSecondary
      ? shop.colorPresets.find(preset => preset.id.toLowerCase() === normalizedPrimary)
      : undefined;

  const variantLabel = presetMatch
    ? presetMatch.label
    : normalizedPrimary
      ? normalizedSecondary
        ? `#${normalizedPrimary.toUpperCase()} → #${normalizedSecondary.toUpperCase()}`
        : `#${normalizedPrimary.toUpperCase()}`
      : undefined;

  const total = item.price * quantity;
  const insufficientFunds = total > shop.wallet.balance;
  const unavailable = !shop.open || item.soon || !colorValid || insufficientFunds;

  const previewStyle: CSSProperties = normalizedPrimary
    ? normalizedSecondary
      ? {
          backgroundImage: `linear-gradient(90deg, #${normalizedPrimary}, #${normalizedSecondary})`,
          WebkitBackgroundClip: 'text',
          color: 'transparent',
        }
      : { color: `#${normalizedPrimary}` }
    : {};

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-lg font-black tracking-tight">
              <Palette size={18} className="text-glow-pink" />
              {item.label}
            </h3>
            {item.activeRental && (
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">
                Actif · jusqu’au {formatDate(item.activeRental.expiresAt)}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-white/55">{item.description}</p>
        </div>
        <Badge className="shrink-0 text-white/80">
          {formatNumber(item.price)} {currencySymbol} / {item.durationDays} j
        </Badge>
      </div>

      <div className="rounded-xl border border-white/10 bg-night-950/60 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Aperçu sur le serveur</p>
        <p className="mt-1 truncate text-base font-bold" style={previewStyle}>
          {user.displayName}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {shop.colorPresets.map(preset => {
          const active = !useGradient && normalizedPrimary === preset.id.toLowerCase();
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setPrimaryHex(preset.color.toUpperCase());
                setUseGradient(false);
              }}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                active ? 'border-white bg-white/15 text-white' : 'border-white/10 bg-white/[0.04] text-white/70 hover:border-white/25'
              }`}
            >
              <span className="h-3 w-3 rounded-full border border-white/30" style={{ backgroundColor: preset.color }} />
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-white/60">
          Couleur principale (hex)
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
            <input
              type="color"
              value={normalizedPrimary ? `#${normalizedPrimary}` : '#3498db'}
              onChange={event => setPrimaryHex(event.target.value.toUpperCase())}
              className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              aria-label="Sélecteur de couleur principale"
            />
            <input
              type="text"
              value={primaryHex}
              onChange={event => setPrimaryHex(event.target.value)}
              placeholder="#FF8800"
              maxLength={7}
              className="w-full bg-transparent font-mono text-sm text-white outline-none"
            />
          </div>
        </label>

        {shop.supportsGradient && (
          <div className="flex flex-col gap-1 text-xs text-white/60">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={useGradient}
                onChange={event => setUseGradient(event.target.checked)}
                className="accent-glow-violet"
              />
              Dégradé (2e couleur)
            </label>
            {useGradient && (
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
                <input
                  type="color"
                  value={normalizedSecondary ? `#${normalizedSecondary}` : '#9b59b6'}
                  onChange={event => setSecondaryHex(event.target.value.toUpperCase())}
                  className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
                  aria-label="Sélecteur de seconde couleur"
                />
                <input
                  type="text"
                  value={secondaryHex}
                  onChange={event => setSecondaryHex(event.target.value)}
                  placeholder="#9B59B6"
                  maxLength={7}
                  className="w-full bg-transparent font-mono text-sm text-white outline-none"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {!colorValid && <p className="text-xs text-rose-300">Code hexadécimal attendu (ex. #FF8800 ou #F80).</p>}

      <div className="mt-auto flex flex-col gap-3">
        <QuantityControl
          value={quantity}
          max={shop.maxQuantity}
          label={quantityText(item, quantity)}
          onChange={setQuantity}
        />

        <button
          type="button"
          disabled={unavailable}
          onClick={() =>
            onRequestBuy({
              item,
              quantity,
              variantId,
              variantLabel,
              previewColor: normalizedPrimary ? `#${normalizedPrimary}` : undefined,
              previewSecondaryColor: normalizedSecondary ? `#${normalizedSecondary}` : undefined,
              requestId: crypto.randomUUID(),
            })
          }
          className="w-full rounded-xl bg-gradient-to-r from-glow-violet to-glow-pink py-2.5 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:bg-white/10 disabled:bg-none disabled:text-white/40"
        >
          {!shop.open
            ? 'Boutique fermée'
            : insufficientFunds
              ? `Manque ${formatNumber(total - shop.wallet.balance)} ${currencySymbol}`
              : `Acheter (${quantityText(item, quantity)}) — ${formatNumber(total)} ${currencySymbol}`}
        </button>
      </div>
    </Card>
  );
}

function AscensionSkinCard({ item, shop, navigate, onRequestBuy }: {
  item: ShopItemInfo;
  shop: ShopSummary;
  navigate: Navigate;
  onRequestBuy: (pending: PendingPurchase) => void;
}) {
  const { currencySymbol } = useBranding();
  const owned = item.ascensionSkin?.owned;
  const skin = SKINS.find(entry => entry.id === item.ascensionSkin?.id);
  const missing = item.price - shop.wallet.balance;
  const label = owned ? 'Ouvrir Ascension' : item.soon ? 'Bientôt disponible' : !shop.open ? 'Boutique fermée'
    : missing > 0 ? `Manque ${formatNumber(missing)} ${currencySymbol}` : `Acheter · ${formatNumber(item.price)} ${currencySymbol}`;
  return (
    <Card className="flex flex-col gap-4">
      <div data-testid="ascension-skin" className="flex flex-1 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-black tracking-tight">{item.label}</h3>
          {owned && <Badge className="shrink-0 border-amber-300/25 bg-amber-300/10 text-amber-200">Possédé</Badge>}
        </div>
        {skin && (
          <div className="flex flex-1 items-center justify-center rounded-xl"
            style={{ backgroundImage: `radial-gradient(circle, ${skin.look.jacket}26, color-mix(in oklab, var(--color-night-950) 60%, transparent))` }}>
            <ClimberPreview look={skin.look} size={172} />
          </div>
        )}
        <p className="text-sm text-white/70">{item.description}</p>
        <button type="button" disabled={!owned && (item.soon || !shop.open || missing > 0)}
          onClick={() => owned ? navigate('ascension') : onRequestBuy({ item, quantity: 1, requestId: crypto.randomUUID() })}
          className="w-full rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet py-2.5 text-sm font-bold text-night-950 disabled:bg-white/10 disabled:bg-none disabled:text-white/65">
          {label}
        </button>
      </div>
    </Card>
  );
}

function VariantCosmeticCard({
  item,
  shop,
  delay,
  onRequestBuy,
}: {
  item: ShopItemInfo;
  shop: ShopSummary;
  delay: number;
  onRequestBuy: (pending: PendingPurchase) => void;
}) {
  const { currencySymbol } = useBranding();
  const [selectedId, setSelectedId] = useState<string>(
    item.activeRental?.variantId ?? item.variants[0]?.id ?? '',
  );
  const [quantity, setQuantity] = useState(1);

  const selected: ShopVariantInfo | undefined = item.variants.find(v => v.id === selectedId);
  const total = item.price * quantity;
  const insufficientFunds = total > shop.wallet.balance;
  const unavailable = !shop.open || item.soon || !selected || insufficientFunds;

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-lg font-black tracking-tight">
              <Sparkles size={18} className="text-glow-cyan" />
              {item.label}
            </h3>
            {item.soon && <Badge className="text-amber-200">Bientôt disponible</Badge>}
            {item.activeRental && (
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">
                Actif · jusqu’au {formatDate(item.activeRental.expiresAt)}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-white/55">{item.description}</p>
        </div>
        <Badge className="shrink-0 text-white/80">
          {formatNumber(item.price)} {currencySymbol}{item.durationDays ? ` / ${item.durationDays} j` : ''}
        </Badge>
      </div>

      {item.variants.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {item.variants.map(variant => {
            const active = variant.id === selectedId;
            return (
              <button
                key={variant.id}
                type="button"
                onClick={() => setSelectedId(variant.id)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'border-white/50 bg-white/15 text-white'
                    : 'border-white/10 bg-white/[0.04] text-white/65 hover:border-white/25 hover:text-white'
                }`}
              >
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: variant.color }} />
                {variant.label}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-white/50">
          Aucun design payant n’est encore configuré sur ce serveur.
        </p>
      )}

      <div className="mt-auto flex flex-col gap-3">
        {!item.soon && (
          <QuantityControl
            value={quantity}
            max={shop.maxQuantity}
            label={quantityText(item, quantity)}
            onChange={setQuantity}
          />
        )}

        <button
          type="button"
          disabled={unavailable}
          onClick={() =>
            selected &&
            onRequestBuy({
              item,
              quantity,
              variantId: selected.id,
              variantLabel: selected.label,
              previewColor: selected.color,
              requestId: crypto.randomUUID(),
            })
          }
          className="w-full rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet py-2.5 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:bg-white/10 disabled:bg-none disabled:text-white/40"
        >
          {item.soon
            ? 'Bientôt disponible'
            : !shop.open
              ? 'Boutique fermée'
              : insufficientFunds
                ? `Manque ${formatNumber(total - shop.wallet.balance)} ${currencySymbol}`
                : `Acheter (${quantityText(item, quantity)}) — ${formatNumber(total)} ${currencySymbol}`}
        </button>
      </div>
    </Card>
  );
}

function CardThemeCard({
  group,
  shop,
  user,
  delay,
  navigate,
  onRequestBuy,
}: {
  group: CardThemeGroup;
  shop: ShopSummary;
  user: ActivityUser;
  delay: number;
  navigate: Navigate;
  onRequestBuy: (pending: PendingPurchase) => void;
}) {
  const { currencySymbol } = useBranding();
  const [selectedKey, setSelectedKey] = useState<string>(group.offers[0]?.key ?? '');
  const [quantity, setQuantity] = useState(1);

  const selected = group.offers.find(offer => offer.key === selectedKey) ?? group.offers[0] ?? null;

  if (!selected) {
    const fallback = group.fallbackItem;
    return (
      <Card delay={delay} className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex items-center gap-2 text-lg font-black tracking-tight">
                <Sparkles size={18} className="text-glow-cyan" />
                {group.title}
              </h3>
              <Badge className="text-amber-200">Bientôt disponible</Badge>
            </div>
            {fallback && <p className="mt-1 text-sm text-white/55">{fallback.description}</p>}
          </div>
          {fallback && (
            <Badge className="shrink-0 text-white/80">
              {formatNumber(fallback.price)} {currencySymbol}
              {fallback.durationDays ? ` / ${fallback.durationDays} j` : ''}
            </Badge>
          )}
        </div>

        <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-white/50">
          Aucun design payant n’est encore configuré sur ce serveur.
        </p>

        <div className="mt-auto">
          <button
            type="button"
            disabled
            className="w-full rounded-xl bg-white/10 py-2.5 text-sm font-semibold text-white/40 disabled:cursor-not-allowed"
          >
            Bientôt disponible
          </button>
        </div>
      </Card>
    );
  }

  const total = selected.kind === 'forever' ? selected.price : selected.price * quantity;
  const insufficientFunds = total > shop.wallet.balance;

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-lg font-black tracking-tight">
              <Sparkles size={18} className="text-glow-cyan" />
              {group.title}
            </h3>
            {selected.kind === 'forever' && selected.owned && (
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">Possédé</Badge>
            )}
            {selected.kind === 'rental' && selected.activeExpiresAt && (
              <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">
                Actif · jusqu’au {formatDate(selected.activeExpiresAt)}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-white/55">{selected.description}</p>
        </div>
        <Badge className="shrink-0 text-white/80">
          {selected.kind === 'forever'
            ? `${formatNumber(selected.price)} ${currencySymbol}`
            : `${formatNumber(selected.price)} ${currencySymbol} / ${selected.durationDays} j`}
        </Badge>
      </div>

      <CardThemePreview offer={selected} user={user} />

      <div className="flex flex-wrap gap-2">
        {group.offers.map(offer => {
          const active = offer.key === selected.key;
          const ownedOrActive = offer.kind === 'forever' ? offer.owned : offer.activeExpiresAt !== null;
          return (
            <button
              key={offer.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setSelectedKey(offer.key);
                setQuantity(1);
              }}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'border-white bg-white/15 text-white'
                  : 'border-white/10 bg-white/[0.04] text-white/70 hover:border-white/25 hover:text-white'
              }`}
            >
              <span className="h-3 w-3 rounded-full border border-white/30" style={{ backgroundColor: offer.color }} />
              <span>{offer.label}</span>
              {offer.kind === 'rental' && <span className="text-[11px] font-medium text-white/55">{offer.durationDays} j</span>}
              {ownedOrActive && <CheckCircle2 size={13} className="text-emerald-300" />}
            </button>
          );
        })}
      </div>

      <div className="mt-auto flex flex-col gap-3">
        {selected.kind === 'rental' && (
          <QuantityControl
            value={quantity}
            max={shop.maxQuantity}
            label={quantityText(selected.item, quantity)}
            onChange={setQuantity}
          />
        )}

        {selected.kind === 'forever' && selected.owned ? (
          <button
            type="button"
            onClick={() => navigate('inventory')}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 py-2.5 text-sm font-semibold text-white transition hover:bg-white/15"
          >
            <Backpack size={16} />
            Équiper ou retirer dans l’inventaire
          </button>
        ) : (
          <button
            type="button"
            disabled={!shop.open || insufficientFunds}
            onClick={() =>
              selected.kind === 'forever'
                ? onRequestBuy({ item: selected.item, quantity: 1, requestId: crypto.randomUUID() })
                : onRequestBuy({
                    item: selected.item,
                    quantity,
                    variantId: selected.variant.id,
                    variantLabel: selected.variant.label,
                    previewColor: selected.variant.color,
                    requestId: crypto.randomUUID(),
                  })
            }
            className="w-full rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet py-2.5 text-sm font-semibold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:bg-white/10 disabled:bg-none disabled:text-white/40"
          >
            {!shop.open
              ? 'Boutique fermée'
              : insufficientFunds
                ? `Manque ${formatNumber(total - shop.wallet.balance)} ${currencySymbol}`
                : selected.kind === 'forever'
                  ? `Acheter — ${formatNumber(selected.price)} ${currencySymbol}`
                  : `Acheter (${quantityText(selected.item, quantity)}) — ${formatNumber(total)} ${currencySymbol}`}
          </button>
        )}
      </div>
    </Card>
  );
}

function ConfirmPurchaseModal({
  pending,
  shop,
  submitting,
  onCancel,
  onConfirm,
}: {
  pending: PendingPurchase;
  shop: ShopSummary;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { currencySymbol } = useBranding();
  const total = pending.item.price * pending.quantity;
  const balanceAfter = Math.max(0, shop.wallet.balance - total);
  const budgetAfter = pending.item.packTier ? Math.max(0, shop.wallet.packBudget.remaining - total) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-purchase-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={() => !submitting && onCancel()}
    >
      <div className="glass-blur w-full max-w-md p-6" onClick={event => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-glow-cyan">Confirmer l’achat</p>
            <h2 id="confirm-purchase-title" className="mt-1 text-2xl font-black tracking-tight">
              {pending.item.label}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            aria-label="Fermer"
            className="rounded-lg p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        <dl className="mt-4 flex flex-col gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
          {pending.variantLabel && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-white/55">Variante</dt>
              <dd className="flex items-center gap-2 font-semibold">
                {pending.previewColor && (
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/30"
                    style={{
                      background: pending.previewSecondaryColor
                        ? `linear-gradient(90deg, ${pending.previewColor}, ${pending.previewSecondaryColor})`
                        : pending.previewColor,
                    }}
                  />
                )}
                {pending.variantLabel}
              </dd>
            </div>
          )}
          {!pending.item.forever && !pending.item.ascensionSkin && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-white/55">{pending.item.durationDays ? 'Durée' : 'Quantité'}</dt>
              <dd className="font-semibold">{quantityText(pending.item, pending.quantity)}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-white/10 not-first:border-t not-first:pt-2.5">
            <dt className="text-white/55">Coût total</dt>
            <dd className="text-base font-black text-amber-300">{formatNumber(total)} {currencySymbol}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-white/60">
            <dt>Solde après achat</dt>
            <dd className="font-semibold text-white">
              {formatNumber(shop.wallet.balance)} → {formatNumber(balanceAfter)} {currencySymbol}
            </dd>
          </div>
          {budgetAfter !== null && (
            <div className="flex items-center justify-between gap-2 text-xs text-white/60">
              <dt>Budget packs restant</dt>
              <dd className="font-semibold text-white">
                {formatNumber(shop.wallet.packBudget.remaining)} → {formatNumber(budgetAfter)} {currencySymbol}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-white/75 transition hover:bg-white/5 disabled:opacity-40"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-5 py-2.5 text-sm font-bold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? 'Achat en cours…' : `Confirmer (${formatNumber(total)} ${currencySymbol})`}
          </button>
        </div>
      </div>
    </div>
  );
}

function PurchaseReceiptBanner({
  receipt,
  navigate,
  onDismiss,
}: {
  receipt: SuccessfulBuy;
  navigate: Navigate;
  onDismiss: () => void;
}) {
  const { currencySymbol } = useBranding();
  const hasInventoryView = useMemo(() => VIEWS.some(view => view.id === 'inventory'), []);
  const isPack = receipt.packTier !== null;
  const isSkin = Boolean(receipt.ascensionSkin);
  const isCardTheme = receipt.itemId === 'profile-theme' || (receipt.forever && !isSkin);

  return (
    <Card className="border-emerald-400/30 bg-emerald-400/[0.08]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-300" />
          <div>
            <p className="font-bold text-emerald-100">
              Achat confirmé : {receipt.itemLabel}
              {receipt.variantLabel ? ` — ${receipt.variantLabel}` : ''}
              {receipt.quantity > 1 && isPack ? ` (×${receipt.quantity})` : ''}
            </p>
            <p className="mt-1 text-sm text-emerald-200/80">
              {formatNumber(receipt.total)} {currencySymbol} débités · Solde actuel : {formatNumber(receipt.wallet.balance)} {currencySymbol}
              {receipt.expiresAt ? ` · Actif jusqu’au ${formatDate(receipt.expiresAt)}` : ''}
            </p>
            {isCardTheme && (
              <p className="mt-1 text-xs text-white/60">
                Pas encore équipé : choisis-le dans ton inventaire pour habiller <span className="font-mono">/me</span> et{' '}
                <span className="font-mono">/rl</span>.
              </p>
            )}
            {isSkin && <p className="mt-1 text-xs text-white/60">Équipe ton skin dans Ascension → Personnage.</p>}
            {!isPack && !isSkin && !isCardTheme && !hasInventoryView && (
              <p className="mt-1 text-xs text-white/60">
                Retrouve tes cosmétiques actifs dans <span className="font-mono">/me</span> (onglet Inventaire).
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPack ? (
            <button
              type="button"
              onClick={() => navigate(PEAK_HUNTERS_VIEW_ID, { section: 'packs' })}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-4 py-2 text-sm font-bold text-night-950 transition hover:brightness-110"
            >
              <Package size={16} />
              Ouvrir mes packs
            </button>
          ) : isSkin || hasInventoryView ? (
            <button
              type="button"
              onClick={() => navigate(isSkin ? 'ascension' : 'inventory')}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-4 py-2 text-sm font-bold text-night-950 transition hover:brightness-110"
            >
              <Backpack size={16} />
              {isSkin ? 'Ouvrir Ascension' : isCardTheme ? 'Équiper dans l’inventaire' : 'Voir mon inventaire'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('home')}
              className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/15"
            >
              <Backpack size={16} />
              Retour au camp
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fermer la confirmation"
            className="rounded-xl p-2 text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </Card>
  );
}

const SHOP_SECTIONS: Record<ActivityShopCategoryId, { icon: LucideIcon; title: string; subtitle: string; accent: string; tint: string }> = {
  packs: {
    icon: Package,
    title: 'Packs Peak Hunters',
    subtitle: 'Des cartes de sommets à collectionner, dans la limite de ton budget hebdomadaire.',
    accent: 'from-glow-cyan/25',
    tint: 'text-glow-cyan',
  },
  cosmetics: {
    icon: Palette,
    title: 'Cosmétiques & Rôle coloré',
    subtitle: 'Thèmes de profil /me et couleur de pseudo sur le serveur.',
    accent: 'from-glow-pink/25',
    tint: 'text-glow-pink',
  },
};

const shopSectionAnchor = (category: ActivityShopCategoryId) => `shop-${category}`;

function requestedSection(params: Record<string, string>): ActivityShopCategoryId | null {
  const requested = params.section ?? params.tab;
  return requested && Object.hasOwn(SHOP_SECTIONS, requested) ? (requested as ActivityShopCategoryId) : null;
}

function TcgBoostersCard({ navigate }: { navigate: Navigate }) {
  return (
    <Card delay={60} className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-black tracking-tight sm:text-xl">
          <Layers size={18} className="shrink-0 text-glow-cyan" />
          Boosters du Ridge TCG
        </h2>
        <p className="mt-1 text-sm text-white/60">Ils remplacent les packs Peak Hunters : achat et ouverture dans l’onglet Ridge TCG.</p>
      </div>
      <button
        type="button"
        onClick={() => navigate(tcgView.id, { section: 'boosters' })}
        className="shrink-0 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-5 py-2.5 text-sm font-semibold text-night-950 transition hover:brightness-110"
      >
        Voir les boosters
      </button>
    </Card>
  );
}

function ShopSection({ category, children }: { category: ActivityShopCategoryId; children: ReactNode }) {
  const { icon: Icon, title, subtitle, accent, tint } = SHOP_SECTIONS[category];
  const headingId = `${shopSectionAnchor(category)}-title`;

  return (
    <section id={shopSectionAnchor(category)} aria-labelledby={headingId} className="flex scroll-mt-4 flex-col gap-4">
      <header className={`animate-rise flex items-center gap-3 rounded-2xl border border-white/10 bg-gradient-to-r ${accent} to-transparent px-4 py-3`}>
        <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 ${tint}`}>
          <Icon size={20} />
        </span>
        <div className="min-w-0">
          <h2 id={headingId} className="text-lg font-black tracking-tight sm:text-xl">
            {title}
          </h2>
          <p className="text-sm text-white/60">{subtitle}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

export function Shop({
  session,
  user,
  params,
  navigate,
}: {
  session: Session;
  user: ActivityUser;
  params: Record<string, string>;
  navigate: Navigate;
}) {
  const { claimedThisSession } = useDaily();
  const loader = useCallback(() => fetchShop(session), [session, claimedThisSession]);
  const { resource, reload } = useResource(loader);
  const [shop, setShop] = useState<ShopSummary | null>(null);
  const { currencyName, currencySymbol } = useBranding();
  const [pending, setPending] = useState<PendingPurchase | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SuccessfulBuy | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resource.status === 'ready') {
      setShop(resource.data);
    }
  }, [resource]);

  const focusedSection = requestedSection(params);
  const shopLoaded = shop !== null;
  useEffect(() => {
    if (!shopLoaded || !focusedSection) return;
    document.getElementById(shopSectionAnchor(focusedSection))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [shopLoaded, focusedSection]);

  const confirmPurchase = async () => {
    if (!pending || !shop || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const result = await buyShopItem(session, {
        itemId: pending.item.id,
        variantId: pending.variantId,
        quantity: pending.quantity,
        requestId: pending.requestId,
      });

      if (!result.ok) {
        setError(failureMessage(result.reason, shop.wallet.packBudget.limit, currencySymbol));
        if (result.wallet) {
          setShop(current => (current ? { ...current, wallet: result.wallet! } : current));
        }
        if (result.reason !== 'busy') setPending(null);
        return;
      }

      setReceipt(result);
      setPending(null);
      setShop(current => {
        if (!current) return current;
        return {
          ...current,
          wallet: result.wallet,
          packStock: result.packStock,
          items: current.items.map(item => {
            if (item.packTier) {
              return { ...item, ownedPacks: result.packStock[item.packTier] };
            }
            if (item.id === result.itemId && item.ascensionSkin) {
              return { ...item, ascensionSkin: { ...item.ascensionSkin, owned: true } };
            }
            if (item.id === result.itemId && item.forever) {
              return { ...item, forever: { ...item.forever, owned: true } };
            }
            if (item.id === result.itemId && result.expiresAt) {
              return {
                ...item,
                activeRental: {
                  variantId: result.variantId,
                  variantLabel: result.variantLabel,
                  expiresAt: result.expiresAt,
                },
              };
            }
            return item;
          }),
        };
      });
    } catch {
      setError('Impossible de finaliser l’achat. Vérifie ta connexion et réessaie.');
    } finally {
      setSubmitting(false);
    }
  };

  if (resource.status === 'error') {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Boutique" subtitle="Cosmétiques et thèmes du serveur." />
        <LoadFailure onRetry={reload} />
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Boutique" subtitle="Cosmétiques et thèmes du serveur." />
        <Skeleton className="h-28" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  const itemsOf = (category: ActivityShopCategoryId) => shop.items.filter(item => item.category === category);
  const packs = itemsOf('packs');
  const cosmetics = partitionCosmetics(itemsOf('cosmetics'));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Boutique"
        subtitle={
          shop.packsReplacedByTcg
            ? `Échange tes ${currencyName} contre des cosmétiques et des boosters du Ridge TCG.`
            : packs.length > 0
              ? `Échange tes ${currencyName} contre des packs Peak Hunters et des cosmétiques.`
              : `Échange tes ${currencyName} contre des cosmétiques.`
        }
        aside={
          <Badge className="border-amber-300/30 bg-amber-300/10 px-3.5 py-1.5 text-sm text-amber-200">
            <Coins size={15} />
            <span>{formatNumber(shop.wallet.balance)} {currencySymbol}</span>
          </Badge>
        }
      />

      {!shop.open && (
        <Card className="border-amber-400/30 bg-amber-400/10">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-100">
            <AlertTriangle size={18} className="shrink-0 text-amber-300" />
            La boutique est temporairement fermée pendant la maintenance économique.
          </p>
        </Card>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Fermer l’erreur" className="text-rose-200/70 hover:text-white">
            <X size={16} />
          </button>
        </div>
      )}

      {receipt && <PurchaseReceiptBanner receipt={receipt} navigate={navigate} onDismiss={() => setReceipt(null)} />}

      {shop.packsReplacedByTcg ? (
        <TcgBoostersCard navigate={navigate} />
      ) : packs.length > 0 && (
        <ShopSection category="packs">
          <PackBudgetCard shop={shop} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {packs.map((item, index) => (
              <PackItemCard key={item.id} item={item} shop={shop} delay={100 + index * 50} onRequestBuy={setPending} />
            ))}
          </div>
        </ShopSection>
      )}

      <ShopSection category="cosmetics">
        <div className="grid gap-4 lg:grid-cols-2">
          {cosmetics.map((entry, index) =>
            entry.kind === 'card-themes' ? (
              <CardThemeCard
                key="card-themes"
                group={entry.group}
                shop={shop}
                user={user}
                delay={100 + index * 60}
                navigate={navigate}
                onRequestBuy={setPending}
              />
            ) : entry.item.ascensionSkin ? (
              <AscensionSkinCard key={entry.item.id} item={entry.item} shop={shop} navigate={navigate} onRequestBuy={setPending} />
            ) : entry.item.colorPicker ? (
              <ColorRoleCard key={entry.item.id} item={entry.item} shop={shop} user={user} delay={100 + index * 60} onRequestBuy={setPending} />
            ) : (
              <VariantCosmeticCard key={entry.item.id} item={entry.item} shop={shop} delay={100 + index * 60} onRequestBuy={setPending} />
            ),
          )}
        </div>
      </ShopSection>

      {pending && (
        <ConfirmPurchaseModal
          pending={pending}
          shop={shop}
          submitting={submitting}
          onCancel={() => setPending(null)}
          onConfirm={() => void confirmPurchase()}
        />
      )}
    </div>
  );
}
