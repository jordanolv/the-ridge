import {
  COLOR_ROLE_ITEM_ID,
  PROFILE_THEME_ITEM_ID,
  claimDailyWith,
  computeDailyStatus,
  formatHex,
  parseColorVariant,
  type DailyClaimDeps,
  type MemberPeakHuntersStock,
  type MemberRentalSnapshot,
  type ProfileTheme,
  type ShopVariant,
} from '../../../shared/inventory/member-inventory';
import type { ActivityInventoryDeps } from '../services/activity-inventory';

export interface FakeInventoryAccount {
  money: number;
  exp: number;
  totalDailies: number;
  dailyStreak: number;
  lastDailyClaimDate: Date | null;
  cardTheme: string | null;
  ownedCardThemes?: string[];
  packs?: { sentier: number; falaise: number; sommet: number };
  expeditions?: { sentier: number; falaise: number; sommet: number };
  fragments?: number;
}

export interface FakeRental {
  userId: string;
  itemId: string;
  variantId?: string;
  expiresAt: Date;
}

export const FAKE_THEMES: ProfileTheme[] = [
  {
    id: 'classique',
    label: '2027',
    background: '/fake/classique.svg',
    look: '2027',
    style: { panelColor: '#1e2837', panelOpacity: 0.55, blur: 14, accent: '#6EA9C3' },
  },
  {
    id: 'crepuscule',
    label: 'Crépuscule',
    background: '/fake/crepuscule.png',
    look: '2027',
    style: { panelColor: '#2b1d3a', panelOpacity: 0.5, blur: 14, accent: '#f5a623' },
  },
  {
    id: 'aurore',
    label: 'Aurore',
    background: '/fake/aurore.png',
    look: '2027',
    style: { panelColor: '#162c32', panelOpacity: 0.52, blur: 14, accent: '#36e0be' },
  },
];

export const FAKE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function fakeInventoryFixture(options: {
  now?: Date;
  accounts?: Record<string, FakeInventoryAccount>;
  rentals?: FakeRental[];
  members?: string[];
  canManageColorRole?: boolean;
  supportsGradient?: boolean;
  failDiscordApply?: boolean;
  expireRoleDuringApply?: boolean;
  expireThemeDuringWrite?: boolean;
  replaceThemeDuringWrite?: string;
} = {}) {
  const nowRef = { current: options.now ?? new Date('2026-05-10T10:00:00Z') };
  const accounts = new Map<string, FakeInventoryAccount>(
    Object.entries(options.accounts ?? {}).map(([id, account]) => [id, { ...account }]),
  );
  const rentals: FakeRental[] = (options.rentals ?? []).map(rental => ({ ...rental }));
  const members = new Set<string>(options.members ?? [...accounts.keys()]);
  const economyLogs: { userId: string; money: number }[] = [];
  const appliedRoles: { userId: string; variant: ShopVariant }[] = [];
  const revokedRoles: string[] = [];
  const previewCalls: { userId: string; themeId: string }[] = [];
  const bagLayouts = new Map<string, (string | null)[]>();

  const dailyDeps: DailyClaimDeps = {
    now: () => nowRef.current,
    rollMoney: () => 6,
    rollXp: () => 45,
    rollExpeditions: () => 1,
    async tryAtomicClaim(userId, todayMidnight, claimedAt, reward) {
      const account = accounts.get(userId);
      if (!account) return null;
      if (account.lastDailyClaimDate && account.lastDailyClaimDate.getTime() >= todayMidnight.getTime()) return null;
      account.money += reward.money;
      account.exp += reward.xp;
      account.totalDailies += 1;
      account.lastDailyClaimDate = claimedAt;
      return {
        money: account.money,
        account: {
          lastDailyClaimDate: account.lastDailyClaimDate,
          totalDailies: account.totalDailies,
          dailyStreak: account.dailyStreak,
        },
      };
    },
    async findAccount(userId) {
      const account = accounts.get(userId);
      if (!account) return null;
      return {
        lastDailyClaimDate: account.lastDailyClaimDate,
        totalDailies: account.totalDailies,
        dailyStreak: account.dailyStreak,
      };
    },
    async logEconomy(userId, money) {
      economyLogs.push({ userId, money });
    },
    async awardExpeditions(_userId, count) {
      return { tiers: Array.from({ length: count }, () => 'falaise' as const), summary: '⛰️'.repeat(count) };
    },
    async logExpeditions() {},
    async dropMountain() {
      return {
        mountainId: 'Mont_Blanc',
        rarity: 'epic',
        mountainLabel: 'Mont Blanc',
        rarityEmoji: '🟪',
        rarityLabel: 'Épique',
        image: 'https://res.cloudinary.com/demo/image/upload/mont-blanc.jpg',
        isDuplicate: false,
        fragmentsGained: 0,
        expeditionsAwarded: 0,
        expeditionsSummary: '',
      };
    },
    async generateStory() {
      return 'Une marmotte t’a cédé son sac à dos.';
    },
  };

  function toRentalSnapshot(rental: FakeRental): MemberRentalSnapshot {
    if (rental.itemId === COLOR_ROLE_ITEM_ID) {
      const parsed = rental.variantId ? parseColorVariant(rental.variantId) : undefined;
      const swatch = parsed
        ? parsed.secondaryColor === undefined
          ? formatHex(parsed.color)
          : `linear-gradient(90deg, ${formatHex(parsed.color)}, ${formatHex(parsed.secondaryColor)})`
        : null;
      return {
        itemId: rental.itemId,
        variantId: rental.variantId,
        expiresAt: rental.expiresAt,
        label: 'Rôle coloré',
        emoji: '🎨',
        variantLabel: parsed?.label ?? null,
        swatch,
      };
    }
    const theme = FAKE_THEMES.find(candidate => candidate.id === rental.variantId);
    return {
      itemId: rental.itemId,
      variantId: rental.variantId,
      expiresAt: rental.expiresAt,
      label: 'Design de carte',
      emoji: '🪪',
      variantLabel: theme?.label ?? null,
      swatch: null,
    };
  }

  const deps: ActivityInventoryDeps = {
    now: () => nowRef.current,
    async isMember(userId) {
      return members.has(userId);
    },
    supportsGradient: () => options.supportsGradient ?? true,
    async canManageColorRole() {
      return options.canManageColorRole ?? true;
    },
    async readDailyStatus(userId, now) {
      const account = accounts.get(userId);
      return computeDailyStatus(
        account
          ? {
              lastDailyClaimDate: account.lastDailyClaimDate,
              totalDailies: account.totalDailies,
              dailyStreak: account.dailyStreak,
            }
          : null,
        now,
      );
    },
    claimDaily: (userId, displayName) => claimDailyWith(userId, displayName, dailyDeps),
    async readStock(userId): Promise<MemberPeakHuntersStock> {
      const account = accounts.get(userId);
      return {
        packs: account?.packs ?? { sentier: 0, falaise: 0, sommet: 0 },
        expeditions: account?.expeditions ?? { sentier: 0, falaise: 0, sommet: 0 },
        fragments: account?.fragments ?? 0,
        fragmentsPerExpedition: 100,
      };
    },
    async readRentals(userId, now) {
      return rentals
        .filter(rental => rental.userId === userId && rental.expiresAt.getTime() > now.getTime())
        .map(toRentalSnapshot);
    },
    async findActiveRental(userId, itemId, now) {
      const match = rentals.find(
        rental => rental.userId === userId && rental.itemId === itemId && rental.expiresAt.getTime() > now.getTime(),
      );
      return match ? { variantId: match.variantId, expiresAt: match.expiresAt } : null;
    },
    async updateRentalVariant(userId, itemId, variantId, now) {
      const match = rentals.find(
        rental => rental.userId === userId && rental.itemId === itemId && rental.expiresAt.getTime() > now.getTime(),
      );
      if (!match) return false;
      match.variantId = variantId;
      return true;
    },
    async readBalance(userId) {
      return accounts.get(userId)?.money ?? 0;
    },
    async readCardTheme(userId) {
      const account = accounts.get(userId);
      return account ? { hasAccount: true, cardTheme: account.cardTheme } : { hasAccount: false, cardTheme: null };
    },
    async readOwnedCardThemes(userId) {
      return accounts.get(userId)?.ownedCardThemes ?? [];
    },
    async writeCardTheme(userId, themeId) {
      const account = accounts.get(userId);
      if (!account) return false;
      if (options.expireThemeDuringWrite) {
        for (const rental of rentals) {
          if (rental.userId === userId && rental.itemId === PROFILE_THEME_ITEM_ID) {
            rental.expiresAt = new Date(nowRef.current.getTime() - 1000);
          }
        }
      }
      if (options.replaceThemeDuringWrite) {
        for (const rental of rentals) {
          if (rental.userId === userId && rental.itemId === PROFILE_THEME_ITEM_ID) {
            rental.variantId = options.replaceThemeDuringWrite;
          }
        }
      }
      account.cardTheme = themeId;
      return true;
    },
    async replaceCardThemeIf(userId, expectedThemeId, nextThemeId) {
      const account = accounts.get(userId);
      if (account && account.cardTheme === expectedThemeId) account.cardTheme = nextThemeId;
    },
    listThemes: () => FAKE_THEMES,
    defaultThemeId: () => 'classique',
    async renderThemePreview(user, theme) {
      previewCalls.push({ userId: user.id, themeId: theme.id });
      return FAKE_PNG;
    },
    async applyColorRole(userId, variant) {
      if (options.failDiscordApply) throw new Error('Discord 50013');
      appliedRoles.push({ userId, variant });
      if (options.expireRoleDuringApply) {
        for (const rental of rentals) {
          if (rental.userId === userId && rental.itemId === COLOR_ROLE_ITEM_ID) {
            rental.expiresAt = new Date(nowRef.current.getTime() - 1000);
          }
        }
      }
    },
    async revokeColorRole(userId) {
      revokedRoles.push(userId);
    },
    async readBagLayout(userId) {
      return [...(bagLayouts.get(userId) ?? [])];
    },
    async writeBagLayout(userId, slots) {
      bagLayouts.set(userId, [...slots]);
    },
  };

  return { nowRef, accounts, rentals, members, economyLogs, appliedRoles, revokedRoles, previewCalls, bagLayouts, deps };
}

export { COLOR_ROLE_ITEM_ID, PROFILE_THEME_ITEM_ID };
