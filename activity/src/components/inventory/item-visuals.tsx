import { Coins, Gem, IdCard, Mountain, Palette, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ColorRoleState, InventoryTheme } from '../../../../src/features/activity/inventory.types';
import { formatCompact, formatNumber } from '../../lib/format';
import { CURRENCY_TINT, EQUIPPED_THEME_KEY, FRAGMENT_TINT, TIERS, rentalWear, type LockerItem } from './locker';
import type { SlotMeter } from './Slot';

const ICON = 'h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]';

export function roleGradient(colorRole: Pick<ColorRoleState, 'primaryHex' | 'secondaryHex'>): string {
  const primary = colorRole.primaryHex ?? '#ffffff';
  return colorRole.secondaryHex ? `linear-gradient(135deg, ${primary}, ${colorRole.secondaryHex})` : primary;
}

function PackArt({ tint }: { tint: string }) {
  return (
    <span
      className="grid h-[92%] w-[68%] place-items-center rounded-[18%] shadow-[0_6px_14px_rgba(0,0,0,0.5)]"
      style={{
        background: `linear-gradient(160deg, color-mix(in srgb, ${tint} 85%, white 15%), color-mix(in srgb, ${tint} 55%, #070814) 75%)`,
        boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.3), 0 6px 14px rgba(0,0,0,0.5)',
      }}
    >
      <Mountain className="h-1/2 w-1/2 text-white/90" strokeWidth={2.2} />
    </span>
  );
}

function ThemeArt({ theme }: { theme: InventoryTheme }) {
  const { panelColor, accent } = theme.style;
  return (
    <span
      className="flex h-[70%] w-full flex-col justify-between rounded-[12%] border border-white/20 p-[9%] shadow-[0_6px_14px_rgba(0,0,0,0.5)]"
      style={{ background: `radial-gradient(circle at 25% 20%, ${accent}66, transparent 60%), linear-gradient(135deg, ${panelColor}, #070814)` }}
    >
      <span className="block h-[18%] w-[60%] rounded-full" style={{ backgroundColor: accent }} />
      <span className="flex gap-[8%]">
        {[0, 1, 2].map(index => (
          <span key={index} className="block h-[0.3rem] flex-1 rounded-full bg-white/35" />
        ))}
      </span>
    </span>
  );
}

function RoleArt({ colorRole }: { colorRole: ColorRoleState }) {
  const background = roleGradient(colorRole);
  return (
    <span className="relative grid h-[78%] w-[78%] place-items-center">
      <span className="absolute inset-0 rounded-full opacity-60 blur-md" style={{ background }} />
      <span className="relative h-[78%] w-[78%] rounded-full border-2 border-white/40 shadow-[0_6px_14px_rgba(0,0,0,0.5)]" style={{ background }} />
    </span>
  );
}

export interface ItemVisual {
  name: string;
  kindLabel: string;
  tint?: string;
  art: ReactNode;
  caption?: string;
  count?: string;
  badge?: string;
  meter?: SlotMeter;
}

export function itemVisual(item: LockerItem, currency: { currencyName: string; currencySymbol: string }): ItemVisual {
  switch (item.kind) {
    case 'pack': {
      const tier = TIERS[item.tier];
      return {
        name: `Pack ${tier.label}`,
        kindLabel: 'Pack Peak Hunters',
        tint: tier.tint,
        art: <PackArt tint={tier.tint} />,
        caption: tier.label,
        count: `×${formatNumber(item.count)}`,
      };
    }
    case 'ticket': {
      const tier = TIERS[item.tier];
      return {
        name: `Ticket ${tier.label}`,
        kindLabel: "Ticket d'expédition",
        tint: tier.tint,
        art: <Ticket className={ICON} style={{ color: `color-mix(in srgb, ${tier.tint} 55%, white)` }} strokeWidth={1.6} />,
        caption: tier.label,
        count: `×${formatNumber(item.count)}`,
      };
    }
    case 'theme': {
      const { theme } = item;
      if (theme.isDefault) {
        return {
          name: 'Thème standard',
          kindLabel: 'Thème /me',
          art: <IdCard className={`${ICON} text-white/20`} strokeWidth={1.3} />,
          caption: 'Standard',
        };
      }
      return {
        name: theme.label,
        kindLabel: 'Thème /me',
        tint: theme.style.accent,
        art: <ThemeArt theme={theme} />,
        caption: theme.label,
        badge: theme.equipped && item.key !== EQUIPPED_THEME_KEY ? 'Équipé' : undefined,
        meter: theme.expiresAt ? { value: rentalWear(theme.expiresAt), color: theme.style.accent } : undefined,
      };
    }
    case 'color-role': {
      const { colorRole } = item;
      if (!colorRole.active) {
        return {
          name: 'Aucun rôle',
          kindLabel: 'Rôle coloré',
          art: <Palette className={`${ICON} text-white/20`} strokeWidth={1.3} />,
          caption: 'Vide',
        };
      }
      const color = colorRole.primaryHex ?? '#ffffff';
      return {
        name: colorRole.label ?? 'Rôle coloré',
        kindLabel: 'Rôle coloré',
        tint: color,
        art: <RoleArt colorRole={colorRole} />,
        caption: 'Rôle',
        meter: { value: rentalWear(colorRole.expiresAt), color },
      };
    }
    case 'currency':
      return {
        name: currency.currencyName,
        kindLabel: 'Pochette',
        tint: CURRENCY_TINT,
        art: <Coins className={ICON} style={{ color: CURRENCY_TINT }} strokeWidth={1.6} />,
        count: `${item.balance >= 100_000 ? formatCompact(item.balance) : formatNumber(item.balance)} ${currency.currencySymbol}`,
      };
    case 'fragments':
      return {
        name: "Fragments d'expédition",
        kindLabel: 'Pochette',
        tint: FRAGMENT_TINT,
        art: <Gem className={ICON} style={{ color: FRAGMENT_TINT }} strokeWidth={1.6} />,
        count: `${formatNumber(item.fragments)}/${formatNumber(item.perTicket)}`,
        meter: { value: item.perTicket > 0 ? Math.min(1, item.fragments / item.perTicket) : 0, color: FRAGMENT_TINT },
      };
  }
}
