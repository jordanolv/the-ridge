import type {
  ColorRoleState,
  DailyClaimResult,
  EquipThemeResult,
  InventorySummary,
  UpdateColorRoleResult,
} from '../../../src/features/activity/inventory.types';
import { SAMPLE_HOME } from './sample';

const DAY = 86_400_000;

const PRESETS = [
  { label: 'Écarlate', hex: '#E74C3C' },
  { label: 'Ambre', hex: '#F39C12' },
  { label: 'Soleil', hex: '#F1C40F' },
  { label: 'Émeraude', hex: '#2ECC71' },
  { label: 'Océan', hex: '#3498DB' },
  { label: 'Améthyste', hex: '#9B59B6' },
  { label: 'Rose', hex: '#FF6FB5' },
  { label: 'Neige', hex: '#F5F6FA' },
];

function nextLocalMidnight(): number {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  return tomorrow.getTime();
}

function normalizeSampleHex(input: string): string | null {
  const hex = input.trim().replace(/^#/, '');
  const full = /^[0-9a-f]{3}$/i.test(hex) ? [...hex].map(c => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  const value = parseInt(full, 16) || 0x010101;
  return `#${value.toString(16).padStart(6, '0').toUpperCase()}`;
}

let previewState: InventorySummary = {
  daily: {
    hasAccount: true,
    canClaim: true,
    nextAvailableAt: null,
    lastClaimedAt: Date.now() - DAY,
    totalDailies: 24,
    streak: SAMPLE_HOME.profile?.streak ?? 12,
  },
  peakHunters: {
    packs: { ...SAMPLE_HOME.peakHunters.packs },
    expeditions: { ...SAMPLE_HOME.peakHunters.expeditions },
    fragments: SAMPLE_HOME.peakHunters.fragments,
    fragmentsPerExpedition: SAMPLE_HOME.peakHunters.fragmentsPerExpedition,
  },
  themes: {
    activeId: 'crepuscule',
    hasOwnedPaidThemes: true,
    items: [
      {
        id: 'classique',
        label: 'Classique',
        isDefault: true,
        owned: true,
        equipped: false,
        expiresAt: null,
        style: { panelColor: '#1e2837', panelOpacity: 0.55, accent: '#6EA9C3' },
      },
      {
        id: 'crepuscule',
        label: 'Crépuscule',
        isDefault: false,
        owned: true,
        equipped: true,
        expiresAt: Date.now() + 19 * DAY,
        style: { panelColor: '#2b1d3a', panelOpacity: 0.5, accent: '#f5a623' },
      },
      {
        id: 'aurore',
        label: 'Aurore',
        isDefault: false,
        owned: false,
        equipped: false,
        expiresAt: null,
        style: { panelColor: '#162c32', panelOpacity: 0.52, accent: '#36e0be' },
      },
    ],
  },
  colorRole: {
    active: true,
    canEdit: true,
    blockedReason: null,
    supportsGradient: true,
    primaryHex: '#67E8F9',
    secondaryHex: '#A78BFA',
    label: '#67E8F9 → #A78BFA',
    expiresAt: Date.now() + 14 * DAY,
    presets: PRESETS,
  },
  rentals: [
    {
      itemId: 'role-color',
      label: 'Rôle coloré',
      emoji: '🎨',
      variantLabel: '#67E8F9 → #A78BFA',
      swatch: 'linear-gradient(90deg, #67E8F9, #A78BFA)',
      expiresAt: Date.now() + 14 * DAY,
    },
    {
      itemId: 'profile-theme',
      label: 'Design de carte',
      emoji: '🪪',
      variantLabel: 'Crépuscule',
      swatch: null,
      expiresAt: Date.now() + 19 * DAY,
    },
  ],
};

export function sampleInventory(): InventorySummary {
  return structuredClone(previewState);
}

export function sampleClaimDaily(): DailyClaimResult {
  if (!previewState.daily.canClaim) {
    return { ok: false, reason: 'already-claimed', daily: { ...previewState.daily } };
  }
  const now = Date.now();
  const nextAvailableAt = nextLocalMidnight();
  previewState = {
    ...previewState,
    daily: {
      ...previewState.daily,
      canClaim: false,
      lastClaimedAt: now,
      nextAvailableAt,
      totalDailies: previewState.daily.totalDailies + 1,
    },
    peakHunters: {
      ...previewState.peakHunters,
      expeditions: { ...previewState.peakHunters.expeditions, falaise: previewState.peakHunters.expeditions.falaise + 1 },
    },
  };
  return {
    ok: true,
    balance: (SAMPLE_HOME.profile?.money ?? 2480) + 8,
    daily: { ...previewState.daily },
    reward: {
      money: 8,
      xp: 74,
      expeditions: { count: 1, tiers: ['falaise'] },
      mountain: {
        id: 'Mont_Blanc',
        label: 'Mont Blanc',
        rarity: 'epic',
        rarityLabel: 'Épique',
        color: '#9b59b6',
        image: '',
        isDuplicate: false,
        fragmentsGained: 0,
        expeditionsAwarded: 0,
      },
      story: 'Une marmotte en doudoune a échangé huit pièces contre ton thermos tiède.',
    },
  };
}

export function sampleEquipTheme(themeId: string): EquipThemeResult {
  const theme = previewState.themes.items.find(item => item.id === themeId);
  if (!theme) return { ok: false, reason: 'unknown-theme' };
  if (!theme.owned) return { ok: false, reason: 'not-owned' };
  previewState = {
    ...previewState,
    themes: {
      ...previewState.themes,
      activeId: themeId,
      items: previewState.themes.items.map(item => ({ ...item, equipped: item.id === themeId })),
    },
  };
  return { ok: true, activeThemeId: themeId };
}

export function sampleUpdateColorRole(input: { primary: string; secondary?: string | null }): UpdateColorRoleResult {
  if (!previewState.colorRole.active) return { ok: false, reason: 'no-rental' };
  const primaryHex = normalizeSampleHex(input.primary);
  if (!primaryHex) return { ok: false, reason: 'invalid-color' };
  const rawSecondary = input.secondary?.trim() ? input.secondary : null;
  const secondaryHex = rawSecondary ? normalizeSampleHex(rawSecondary) : null;
  if (rawSecondary && !secondaryHex) return { ok: false, reason: 'invalid-color' };

  const preset = !secondaryHex ? PRESETS.find(p => p.hex === primaryHex) : undefined;
  const label = preset?.label ?? (secondaryHex ? `${primaryHex} → ${secondaryHex}` : primaryHex);
  const colorRole: ColorRoleState = {
    ...previewState.colorRole,
    primaryHex,
    secondaryHex,
    label,
  };
  const swatch = secondaryHex ? `linear-gradient(90deg, ${primaryHex}, ${secondaryHex})` : primaryHex;
  previewState = {
    ...previewState,
    colorRole,
    rentals: previewState.rentals.map(rental =>
      rental.itemId === 'role-color' ? { ...rental, variantLabel: label, swatch } : rental,
    ),
  };
  return { ok: true, colorRole: { ...colorRole } };
}
