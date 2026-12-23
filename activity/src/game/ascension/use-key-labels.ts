import { useCallback, useEffect, useState } from 'react';
import { detectLayout, KEY_LABELS, layoutFromLanguages, type KeyboardLayout, type KeyLabels, type LayoutChoice } from './keyboard-layout';

const STORE = 'the-ridge:ascension:layout';

function remembered(): KeyboardLayout | null {
  try {
    const value = localStorage.getItem(STORE);
    return value === 'azerty' || value === 'qwerty' ? value : null;
  } catch {
    return null;
  }
}

let known = remembered();

function remember(layout: KeyboardLayout): void {
  known = layout;
  try {
    localStorage.setItem(STORE, layout);
  } catch {
    /* stockage indisponible dans certaines iframes : la disposition vaut pour la session */
  }
}

/** En « Auto », la disposition vient du clavier puis de chaque frappe ; un choix fixe des options l'emporte. */
export function useKeyLabels(choice: LayoutChoice): { labels: KeyLabels; layout: KeyboardLayout; learn: (layout: KeyboardLayout) => void } {
  const [detected, setDetected] = useState<KeyboardLayout>(() => known ?? layoutFromLanguages(navigator.languages ?? [navigator.language]));

  useEffect(() => {
    if (choice !== 'auto' || known) return;
    let cancelled = false;
    void detectLayout().then(layout => !cancelled && setDetected(layout));
    return () => {
      cancelled = true;
    };
  }, [choice]);

  const learn = useCallback((layout: KeyboardLayout) => {
    if (known !== layout) remember(layout);
    setDetected(layout);
  }, []);

  const layout = choice === 'auto' ? detected : choice;
  return { labels: KEY_LABELS[layout], layout, learn };
}
