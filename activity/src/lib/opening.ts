import { useSyncExternalStore } from 'react';
import type { ExpeditionTierName, OpenPackResult, PackShow, PackTierInfo } from '../../../src/features/activity/activity.types';
import { openPack, revealPack } from './api';
import { HttpError } from './http';
import { addShow } from './live';
import type { Session } from './session';

export interface OpeningState {
  opening: ExpeditionTierName | null;
  failure: string | null;
  packs: PackTierInfo[];
  /** Augmente à chaque ouverture réussie, d'où qu'elle vienne : la page Packs s'y recharge. */
  opened: number;
}

const FAILURES = {
  'no-pack': "Tu n'as plus de pack de ce type : passe par la boutique (/shop).",
  'draw-failed': "Le tirage a échoué, ton pack t'a été rendu.",
  interrupted: "L'ouverture a été interrompue. Regarde ta collection avant de réessayer.",
  busy: "L'ouverture prend plus de temps que prévu. Réessaie dans un instant.",
};

const RETRIES = 3;
const RETRY_DELAY_MS = 800;

let state: OpeningState = { opening: null, failure: null, packs: [], opened: 0 };
const listeners = new Set<() => void>();
const revealed = new Set<string>();

function update(patch: Partial<OpeningState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const isRetryable = (error: unknown) => !(error instanceof HttpError) || error.status >= 500;

/** Réseau coupé, erreur serveur ou tirage encore en cours : on renvoie la même demande, jamais une nouvelle. */
async function openOnce(session: Session, tier: ExpeditionTierName): Promise<OpenPackResult> {
  const requestId = crypto.randomUUID();
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await openPack(session, tier, requestId);
      if (result.ok || result.reason !== 'busy' || attempt >= RETRIES) return result;
    } catch (error) {
      if (attempt >= RETRIES || !isRetryable(error)) throw error;
    }
    await wait(RETRY_DELAY_MS * (attempt + 1));
  }
}

export async function openAndPlay(session: Session, tier: ExpeditionTierName): Promise<void> {
  if (state.opening) return;
  update({ opening: tier, failure: null });
  try {
    const result = await openOnce(session, tier);
    if (result.ok) {
      addShow(result.show);
      update({ packs: result.packs, opened: state.opened + 1 });
    } else {
      const packs = result.reason === 'no-pack' ? state.packs.map(p => (p.id === tier ? { ...p, owned: 0 } : p)) : state.packs;
      update({ failure: FAILURES[result.reason], packs });
    }
  } catch {
    update({ failure: "L'ouverture a échoué. Réessaie dans un instant." });
  } finally {
    update({ opening: null });
  }
}

export function signalRevealed(session: Session, show: PackShow): void {
  if (revealed.has(show.id)) return;
  revealed.add(show.id);
  void revealPack(session, show.id).catch(() => revealed.delete(show.id));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useOpening = () => useSyncExternalStore(subscribe, () => state);
