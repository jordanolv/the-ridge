import { AlertTriangle, Clock, Coins, Lock, Package, ShoppingBag, Sparkles, Star } from 'lucide-react';
import { useState } from 'react';
import type { RlShopInfo, RlShopItemCard, RlShopSectionInfo } from '../../../../src/features/activity/rocket-league.types';
import { Badge, Card } from '../ui';

const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDateTime(timestamp: number): string {
  return dateTimeFormat.format(timestamp);
}

function ShopThumbnail({ item, className }: { item: RlShopItemCard; className: string }) {
  const [failed, setFailed] = useState(false);

  if (!item.image || failed) {
    return (
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 ${className}`}
        style={{
          background: `radial-gradient(circle at 30% 20%, ${item.rarityColor}33, rgba(12, 15, 36, 0.9) 75%)`,
        }}
      >
        <div className="flex flex-col items-center gap-1 px-2 text-center">
          {item.extraItems > 0 ? (
            <Package size={22} style={{ color: item.rarityColor }} />
          ) : (
            <Sparkles size={20} style={{ color: item.rarityColor }} />
          )}
          <span className="text-[10px] font-semibold uppercase tracking-wide text-white/45">
            {item.kind ?? 'Objet'}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl border border-white/10 bg-night-900 ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 45%, ${item.rarityColor}26, rgba(12, 15, 36, 0.92) 78%)`,
      }}
    >
      <img
        src={item.image}
        alt={item.name}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain p-1.5"
      />
    </div>
  );
}

function ShopItem({ item, expired }: { item: RlShopItemCard; expired: boolean }) {
  const itemExpired = expired || (item.endsAt !== null && item.durationLabel === null);

  return (
    <article
      className={`flex flex-row gap-3.5 rounded-2xl border bg-white/[0.03] p-3.5 sm:flex-col sm:gap-3 ${
        item.featured ? 'border-glow-cyan/35 shadow-[inset_0_0_0_1px_rgba(103,232,249,0.14)]' : 'border-white/10'
      } ${itemExpired ? 'opacity-75' : ''}`}
    >
      <ShopThumbnail item={item} className="h-20 w-20 sm:h-36 sm:w-full" />

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {item.featured && (
              <span className="inline-flex items-center gap-1 rounded-full bg-glow-cyan/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-glow-cyan">
                <Star size={10} /> À la une
              </span>
            )}
            {item.extraItems > 0 && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white/75">
                +{item.extraItems} objet{item.extraItems > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <h4 className="mt-1 break-words text-sm font-bold leading-snug text-white sm:text-base">{item.name}</h4>
          {item.unknownNameNote && <p className="mt-0.5 text-[11px] text-white/45">{item.unknownNameNote}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/60">
          {item.kind && <span>{item.kind}</span>}
          {item.rarityLabel && (
            <span className="inline-flex items-center gap-1 font-medium text-white/80">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.rarityColor }} />
              {item.rarityLabel}
            </span>
          )}
          {item.paint && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-[11px] text-white/80">
              {item.paintHex && <span className="h-2 w-2 rounded-full border border-white/25" style={{ backgroundColor: item.paintHex }} />}
              {item.paint}
            </span>
          )}
        </div>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
          <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums text-white sm:text-sm">
            <Coins size={13} className="text-amber-300" />
            {item.inCredits ? `${item.priceText} crédits` : item.priceText}
          </span>

          {itemExpired ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
              <Clock size={11} /> Expiré
            </span>
          ) : item.durationLabel ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 text-[11px] font-medium text-white/75">
              <Clock size={11} className="text-glow-cyan" /> Expire : {item.durationLabel}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function SectionMeta({ section, expired }: { section: RlShopSectionInfo; expired: boolean }) {
  if (!section.priceRange && section.expirations.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
      {section.priceRange && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold uppercase tracking-wider text-white/50">Fourchette de prix</span>
          <span className="font-semibold tabular-nums text-white">{section.priceRange}</span>
        </div>
      )}
      {section.expirations.map((group) => (
        <div key={group.label} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2">
          <span className="flex items-center gap-1.5 font-medium text-white/70">
            <Clock size={13} className={expired ? 'text-amber-300' : 'text-glow-cyan'} />
            {group.label}
          </span>
          <span className={`font-semibold tabular-nums ${expired ? 'text-amber-200' : 'text-white'}`}>
            {formatDateTime(group.endsAt)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ShopSection({ shop }: { shop: RlShopInfo }) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (shop.status === 'restricted') {
    return (
      <Card delay={60} className="flex flex-col items-center gap-2 py-12 text-center">
        <Lock size={30} className="text-white/40" />
        <p className="text-base font-semibold">Boutique non accessible</p>
        <p className="max-w-sm text-sm text-white/55">
          Le salon de la boutique Rocket League n'est pas visible avec tes permissions actuelles.
        </p>
      </Card>
    );
  }

  if (shop.status === 'empty' || shop.sections.length === 0) {
    return (
      <Card delay={60} className="flex flex-col items-center gap-2 py-12 text-center">
        <ShoppingBag size={32} className="text-glow-cyan/60" />
        <p className="text-base font-semibold">Aucune boutique disponible</p>
        <p className="max-w-sm text-sm text-white/55">
          La vitrine Rocket League apparaît ici dès la prochaine synchronisation Prime.
        </p>
      </Card>
    );
  }

  const section = shop.sections[selectedIndex] ?? shop.sections[0];

  return (
    <div className="flex flex-col gap-4">
      {shop.expired && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3.5 text-sm text-amber-100">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-300" />
          <div className="min-w-0">
            <p className="font-semibold">Boutique expirée</p>
            <p className="mt-0.5 text-xs text-amber-100/80">
              Ce relevé date du {shop.takenAt ? formatDateTime(shop.takenAt) : shop.day}. La nouvelle rotation s'affichera après la prochaine synchronisation Prime.
            </p>
          </div>
        </div>
      )}

      <Card delay={60} className="min-w-0 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight">{section.title}</h2>
            {shop.takenAt && (
              <p className="text-xs text-white/50">Relevé du {formatDateTime(shop.takenAt)}</p>
            )}
          </div>
          {shop.day && <Badge className="text-white/75">{shop.day}</Badge>}
        </div>

        {shop.sections.length > 1 && (
          <div className="flex max-w-full gap-1.5 overflow-x-auto pb-1">
            {shop.sections.map((candidate, index) => {
              const active = index === section.index;
              return (
                <button
                  key={`${candidate.index}-${candidate.title}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedIndex(index)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white/14 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16)]'
                      : 'bg-white/[0.04] text-white/60 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {candidate.title}
                </button>
              );
            })}
          </div>
        )}

        <SectionMeta section={section} expired={shop.expired} />

        {section.items.length === 0 ? (
          <p className="py-6 text-center text-sm text-white/55">Aucun objet dans cette vitrine.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {section.items.map((item) => (
              <ShopItem key={`${section.index}-${item.index}`} item={item} expired={shop.expired} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
