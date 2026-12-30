import type {
  BagSlot,
  EquipThemeResult,
  InventorySummary,
  SaveBagLayoutResult,
  UpdateColorRoleResult,
} from '../../../src/features/activity/inventory.types';
import { getJson, postJson } from './http';
import { sampleEquipTheme, sampleInventory, sampleSaveBagLayout, sampleUpdateColorRole } from './inventory-sample';
import type { Session } from './session';

export async function fetchInventory(session: Session): Promise<InventorySummary> {
  if (session.mode === 'preview') return sampleInventory();
  return getJson<InventorySummary>('/api/activity/inventory', session.accessToken);
}

export async function equipTheme(session: Session, themeId: string): Promise<EquipThemeResult> {
  if (session.mode === 'preview') return sampleEquipTheme(themeId);
  return postJson<EquipThemeResult>('/api/activity/inventory/theme', { themeId }, session.accessToken);
}

export async function saveBagLayout(session: Session, slots: BagSlot[]): Promise<SaveBagLayoutResult> {
  if (session.mode === 'preview') return sampleSaveBagLayout(slots);
  return postJson<SaveBagLayoutResult>('/api/activity/inventory/layout', { slots }, session.accessToken);
}

export async function updateColorRole(
  session: Session,
  input: { primary: string; secondary?: string | null },
): Promise<UpdateColorRoleResult> {
  if (session.mode === 'preview') return sampleUpdateColorRole(input);
  return postJson<UpdateColorRoleResult>('/api/activity/inventory/color-role', input, session.accessToken);
}

export async function fetchThemePreviewBlobUrl(session: Session, themeId: string, signal?: AbortSignal): Promise<string | null> {
  if (session.mode === 'preview') return null;
  const response = await fetch(`/api/activity/inventory/themes/${encodeURIComponent(themeId)}/preview`, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
    signal,
  });
  if (!response.ok) throw new Error(`Aperçu indisponible (${response.status})`);
  return URL.createObjectURL(await response.blob());
}
