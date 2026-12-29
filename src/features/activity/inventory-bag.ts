import type { BagSlot } from './inventory.types';

export const BAG_LAYOUT_MAX_SLOTS = 200;

const BAG_ITEM_KEY = /^(?:(?:pack|ticket):(?:sentier|falaise|sommet)|theme:[A-Za-z0-9_-]{1,64})$/;

export const isBagItemKey = (value: unknown): value is string => typeof value === 'string' && BAG_ITEM_KEY.test(value);

/** Case vide = `null` ; les vides de fin sont retirées. `null` si la liste est illisible ou contient un doublon. */
export function normalizeBagLayout(input: unknown): BagSlot[] | null {
  if (!Array.isArray(input) || input.length > BAG_LAYOUT_MAX_SLOTS) return null;
  const seen = new Set<string>();
  const slots: BagSlot[] = [];
  for (const entry of input) {
    if (entry === null || entry === '') {
      slots.push(null);
      continue;
    }
    if (!isBagItemKey(entry) || seen.has(entry)) return null;
    seen.add(entry);
    slots.push(entry);
  }
  while (slots.length > 0 && slots[slots.length - 1] === null) slots.pop();
  return slots;
}
