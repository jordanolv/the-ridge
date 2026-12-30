import type { InventoryTheme } from '../../../../src/features/activity/inventory.types';
import { bagTheme, type BagCell } from './locker.ts';

export type DragSpot = { zone: 'bag'; index: number } | { zone: 'equipped-theme' };

export type DropPlan =
  | { kind: 'none' }
  | { kind: 'refuse'; message: string }
  | { kind: 'arrange'; cells: BagCell[] }
  | { kind: 'equip'; themeId: string; cells: BagCell[]; message: string };

export interface EquippedTheme {
  theme: InventoryTheme | null;
  defaultThemeId: string;
}

const NOTHING: DropPlan = { kind: 'none' };

export const sameSpot = (a: DragSpot, b: DragSpot) =>
  a.zone === b.zone && (a.zone === 'equipped-theme' || (b.zone === 'bag' && a.index === b.index));

export function canUnequip(equipped: EquippedTheme): boolean {
  return equipped.theme !== null && !equipped.theme.isDefault;
}

export function canDragFrom(cells: readonly BagCell[], equipped: EquippedTheme, source: DragSpot): boolean {
  return source.zone === 'bag' ? Boolean(cells[source.index]) : canUnequip(equipped);
}

export function planDrop(cells: readonly BagCell[], equipped: EquippedTheme, source: DragSpot, target: DragSpot): DropPlan {
  if (sameSpot(source, target) || !canDragFrom(cells, equipped, source)) return NOTHING;

  if (source.zone === 'bag' && target.zone === 'bag') {
    const next = [...cells];
    [next[source.index], next[target.index]] = [next[target.index], next[source.index]];
    return { kind: 'arrange', cells: next };
  }

  if (source.zone === 'bag' && target.zone === 'equipped-theme') {
    const item = cells[source.index];
    if (item?.kind !== 'theme') return { kind: 'refuse', message: 'Seul un design de carte s’équipe dans cette case.' };
    const next = [...cells];
    next[source.index] = canUnequip(equipped) && equipped.theme ? bagTheme(equipped.theme) : null;
    return { kind: 'equip', themeId: item.theme.id, cells: next, message: `« ${item.theme.label} » équipé sur /me et /rl.` };
  }

  if (source.zone !== 'equipped-theme' || target.zone !== 'bag' || !equipped.theme) return NOTHING;
  const occupant = cells[target.index];
  if (occupant && occupant.kind !== 'theme') {
    return { kind: 'refuse', message: 'Case occupée : dépose le design dans une case libre ou sur un autre design.' };
  }
  const next = [...cells];
  next[target.index] = bagTheme(equipped.theme);
  return occupant?.kind === 'theme'
    ? { kind: 'equip', themeId: occupant.theme.id, cells: next, message: `« ${occupant.theme.label} » équipé sur /me et /rl.` }
    : { kind: 'equip', themeId: equipped.defaultThemeId, cells: next, message: `« ${equipped.theme.label} » rangé dans le sac.` };
}
