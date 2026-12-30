import { normalizeBagLayout } from '../../../src/features/activity/inventory-bag';
import type {
  BagSlot,
  ColorRoleState,
  DailyClaimResult,
  DailyStatus,
  EquipThemeResult,
  InventorySummary,
  SaveBagLayoutResult,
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

const SAMPLE_BALANCE = SAMPLE_HOME.profile?.money ?? 2480;

let previewDaily: DailyStatus = {
  hasAccount: true,
  canClaim: true,
  nextAvailableAt: null,
  lastClaimedAt: Date.now() - DAY,
  totalDailies: 24,
  streak: SAMPLE_HOME.profile?.streak ?? 12,
};

let previewState: InventorySummary = {
  balance: SAMPLE_BALANCE,
  peakHunters: {
    packs: { ...SAMPLE_HOME.peakHunters.packs },
    expeditions: { ...SAMPLE_HOME.peakHunters.expeditions },
    fragments: SAMPLE_HOME.peakHunters.fragments,
    fragmentsPerExpedition: SAMPLE_HOME.peakHunters.fragmentsPerExpedition,
  },
  themes: {
    activeId: '2026',
    hasOwnedPaidThemes: true,
    items: [
      {
        id: 'classique',
        label: '2027',
        isDefault: true,
        owned: true,
        equipped: false,
        expiresAt: null,
        forever: false,
        style: { panelColor: '#1e2837', panelOpacity: 0.55, accent: '#6EA9C3' },
      },
      {
        id: '2026',
        label: '2026',
        isDefault: false,
        owned: true,
        equipped: true,
        expiresAt: null,
        forever: true,
        style: { panelColor: '#343b47', panelOpacity: 0.6, accent: '#6EA9C3' },
      },
      {
        id: 'aurore',
        label: 'Aurore',
        isDefault: false,
        owned: true,
        equipped: false,
        expiresAt: Date.now() + 9 * DAY,
        forever: false,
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
  bagLayout: [],
};

const EMPTY_TIERS = { sentier: 0, falaise: 0, sommet: 0 };

const EMPTY_LOCKER: InventorySummary = {
  balance: 0,
  peakHunters: { packs: EMPTY_TIERS, expeditions: EMPTY_TIERS, fragments: 0, fragmentsPerExpedition: 20 },
  themes: {
    activeId: 'classique',
    hasOwnedPaidThemes: false,
    items: previewState.themes.items.map(theme => ({
      ...theme,
      owned: theme.isDefault,
      equipped: theme.isDefault,
      expiresAt: null,
    })),
  },
  colorRole: {
    ...previewState.colorRole,
    active: false,
    canEdit: false,
    blockedReason: 'no-rental',
    primaryHex: null,
    secondaryHex: null,
    label: null,
    expiresAt: null,
  },
  bagLayout: [],
};

/** `#inventaire-vide` montre en aperçu le casier d'un nouveau membre. */
const isEmptyLockerPreview = () => window.location.hash === '#inventaire-vide';
/** `#inventaire-hors-ligne` fait échouer l'enregistrement du rangement, pour voir le retour en arrière. */
const isOfflineLockerPreview = () => window.location.hash === '#inventaire-hors-ligne';

/** L'aperçu garde rangement et design équipé d'un rechargement à l'autre, comme le ferait le serveur. */
const PREVIEW_STORAGE_KEY = 'apercu-inventaire';

function restorePreview() {
  try {
    const saved = JSON.parse(localStorage.getItem(PREVIEW_STORAGE_KEY) ?? 'null') as { activeId?: unknown; bagLayout?: unknown } | null;
    if (!saved) return;
    const active = previewState.themes.items.find(theme => theme.owned && theme.id === saved.activeId);
    if (active) equipPreviewTheme(active.id);
    previewState = { ...previewState, bagLayout: normalizeBagLayout(saved.bagLayout) ?? [] };
  } catch {
    localStorage.removeItem(PREVIEW_STORAGE_KEY);
  }
}

function persistPreview() {
  try {
    localStorage.setItem(PREVIEW_STORAGE_KEY, JSON.stringify({ activeId: previewState.themes.activeId, bagLayout: previewState.bagLayout }));
  } catch {
    return;
  }
}

function equipPreviewTheme(themeId: string) {
  previewState = {
    ...previewState,
    themes: {
      ...previewState.themes,
      activeId: themeId,
      items: previewState.themes.items.map(item => ({ ...item, equipped: item.id === themeId })),
    },
  };
}

let restored = false;

export function sampleInventory(): InventorySummary {
  if (!restored) {
    restored = true;
    restorePreview();
  }
  return structuredClone(isEmptyLockerPreview() ? EMPTY_LOCKER : previewState);
}

export async function sampleSaveBagLayout(slots: BagSlot[]): Promise<SaveBagLayoutResult> {
  await new Promise(resolve => setTimeout(resolve, 120));
  if (isOfflineLockerPreview()) throw new Error('Aperçu hors ligne');
  const bagLayout = normalizeBagLayout(slots);
  if (!bagLayout) return { ok: false, reason: 'invalid-layout' };
  previewState = { ...previewState, bagLayout };
  persistPreview();
  return { ok: true, bagLayout };
}

export function sampleDailyStatus(): DailyStatus {
  return { ...previewDaily };
}

export function sampleClaimDaily(): DailyClaimResult {
  if (!previewDaily.canClaim) {
    return { ok: false, reason: 'already-claimed', daily: { ...previewDaily } };
  }
  previewDaily = {
    ...previewDaily,
    canClaim: false,
    lastClaimedAt: Date.now(),
    nextAvailableAt: nextLocalMidnight(),
    totalDailies: previewDaily.totalDailies + 1,
    streak: previewDaily.streak + 1,
  };
  previewState = {
    ...previewState,
    balance: previewState.balance + 8,
    peakHunters: {
      ...previewState.peakHunters,
      expeditions: { ...previewState.peakHunters.expeditions, falaise: previewState.peakHunters.expeditions.falaise + 1 },
    },
  };
  return {
    ok: true,
    balance: previewState.balance,
    daily: { ...previewDaily },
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
  equipPreviewTheme(themeId);
  persistPreview();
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
  previewState = {
    ...previewState,
    colorRole,
  };
  return { ok: true, colorRole: { ...colorRole } };
}
