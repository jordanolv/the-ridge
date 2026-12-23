import type { HoldKey } from '../../../../src/features/ascension/game/keys';

export type KeyboardLayout = 'azerty' | 'qwerty';
export type LayoutChoice = 'auto' | KeyboardLayout;

/** Espace n'a pas de lettre : la prise de jeté dessine sa barre. */
export type KeyLabels = Record<Exclude<HoldKey, 'Space'>, string>;

export const KEY_LABELS: Record<KeyboardLayout, KeyLabels> = {
  azerty: { KeyW: 'Z', KeyA: 'Q', KeyS: 'S', KeyD: 'D' },
  qwerty: { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D' },
};

/** Ce qu'une frappe révèle de la disposition : la touche physique `KeyW` écrit z en AZERTY, w en QWERTY. */
export function layoutFromKey(code: string, key: string): KeyboardLayout | null {
  const typed = key.toLowerCase();
  if (code === 'KeyW') return typed === 'z' ? 'azerty' : typed === 'w' ? 'qwerty' : null;
  if (code === 'KeyA') return typed === 'q' ? 'azerty' : typed === 'a' ? 'qwerty' : null;
  return null;
}

export const layoutFromLanguages = (languages: readonly string[]): KeyboardLayout => (languages.some(language => /^fr\b/i.test(language)) ? 'azerty' : 'qwerty');

interface KeyboardWithLayout {
  getLayoutMap?: () => Promise<Map<string, string>>;
}

/**
 * Discord bureau tourne sous Chromium, qui expose la disposition ; ailleurs (ou si l'iframe le
 * refuse), la langue du navigateur sert de premier choix, corrigé à la première frappe.
 */
export async function detectLayout(): Promise<KeyboardLayout> {
  const fallback = layoutFromLanguages(navigator.languages ?? [navigator.language]);
  try {
    const keyboard = (navigator as Navigator & { keyboard?: KeyboardWithLayout }).keyboard;
    const map = await keyboard?.getLayoutMap?.();
    const typed = map?.get('KeyW');
    return typed ? (layoutFromKey('KeyW', typed) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}
