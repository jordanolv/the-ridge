import {
  defaultTcgBoosterSlots,
  type TcgBuyResult,
  type TcgOpenResult,
  type TcgPlayerSummary,
  type TcgRecycleView,
  type TcgRevealedCard,
  type TcgShopBooster,
  type TcgWeeklyResult,
} from '../../../src/features/tcg/tcg.types';
import { SAMPLE_TCG_CARDS, SAMPLE_TCG_SET } from './tcg-sample';

const BOOSTER: TcgShopBooster = {
  id: '64d000000000000000000001',
  name: 'Booster Première ascension',
  description: 'Cinq cartes de la série de lancement, dont une Rare garantie.',
  icon: '⛰️',
  accentColor: '#F5C451',
  kind: 'standard',
  featured: true,
  forSale: true,
  openable: true,
  freeChoice: true,
  price: 25,
  slots: defaultTcgBoosterSlots(),
  sets: [{ code: SAMPLE_TCG_SET.code, name: SAMPLE_TCG_SET.name }],
  owned: 2,
};

const GALA: TcgShopBooster = {
  ...BOOSTER,
  id: '64d000000000000000000002',
  name: 'Booster de gala',
  description: 'Édition exceptionnelle : une Ultra Rare garantie dans le dernier emplacement.',
  icon: '🎆',
  accentColor: '#C084FC',
  kind: 'exceptional',
  freeChoice: false,
  featured: false,
  price: 60,
  slots: [...defaultTcgBoosterSlots().slice(0, 4), { weights: [{ rarity: 'epic', weight: 70 }, { rarity: 'illustration', weight: 25 }, { rarity: 'legendary', weight: 5 }] }],
  owned: 0,
};

let state: TcgPlayerSummary = {
  enabled: true,
  shopOpen: true,
  balance: 140,
  weeklyLimit: null,
  boughtThisWeek: 0,
  maxQuantity: 10,
  boosters: [BOOSTER, GALA],
  transitionBoosters: 1,
  fragments: 12,
  fragmentsPerBooster: 20,
  weekly: { boosters: 1, claimable: true },
  duplicates: { cards: 4, fragments: 9 },
  collection: { owned: 3, total: SAMPLE_TCG_CARDS.length },
};

const snapshot = () => structuredClone(state);

export const sampleTcgSummary = (): TcgPlayerSummary => snapshot();

export function sampleBuyTcgBooster(input: { boosterId: string; quantity: number }): TcgBuyResult {
  const booster = state.boosters.find(candidate => candidate.id === input.boosterId);
  const total = (booster?.price ?? 0) * input.quantity;
  if (!booster) return { ok: false, reason: 'booster', summary: snapshot() };
  if (state.balance < total) return { ok: false, reason: 'funds', summary: snapshot() };
  state = {
    ...state,
    balance: state.balance - total,
    boosters: state.boosters.map(candidate => (candidate.id === booster.id ? { ...candidate, owned: candidate.owned + input.quantity } : candidate)),
  };
  return { ok: true, replayed: false, quantity: input.quantity, total, summary: snapshot() };
}

const COMMONS = [0, 4, 0, 1];

export function sampleOpenTcgBooster(input: { boosterId: string; source: 'stock' | 'transition' }): TcgOpenResult {
  const booster = state.boosters.find(candidate => candidate.id === input.boosterId) ?? BOOSTER;
  if (input.source === 'transition' ? state.transitionBoosters < 1 : booster.owned < 1) return { ok: false, reason: 'no-booster', summary: snapshot() };
  const lucky = 2 + Math.floor(Math.random() * (SAMPLE_TCG_CARDS.length - 2));
  const cards: TcgRevealedCard[] = [...COMMONS, lucky].map((index, position) => ({
    card: SAMPLE_TCG_CARDS[index],
    set: { code: SAMPLE_TCG_SET.code, name: SAMPLE_TCG_SET.name, icon: SAMPLE_TCG_SET.icon, printedTotal: SAMPLE_TCG_SET.printedTotal },
    overlay: null,
    css: null,
    isNew: position !== 2,
  }));
  state = {
    ...state,
    transitionBoosters: state.transitionBoosters - (input.source === 'transition' ? 1 : 0),
    boosters: state.boosters.map(candidate => (input.source === 'stock' && candidate.id === booster.id ? { ...candidate, owned: candidate.owned - 1 } : candidate)),
  };
  return {
    ok: true,
    opening: { openingId: crypto.randomUUID().replace(/-/g, '').slice(0, 24), replayed: false, booster: { name: booster.name, icon: booster.icon, accentColor: booster.accentColor }, cards },
    summary: snapshot(),
  };
}

export function sampleClaimTcgWeekly(): TcgWeeklyResult {
  if (!state.weekly.claimable) return { ok: false, reason: 'already', summary: snapshot() };
  state = { ...state, transitionBoosters: state.transitionBoosters + state.weekly.boosters, weekly: { ...state.weekly, claimable: false } };
  return { ok: true, boosters: state.weekly.boosters, summary: snapshot() };
}

export function sampleAddTcgFragments(amount: number): { boostersGained: number; summary: TcgPlayerSummary } {
  const total = state.fragments + amount;
  const boostersGained = Math.floor(total / state.fragmentsPerBooster);
  state = { ...state, fragments: total % state.fragmentsPerBooster, transitionBoosters: state.transitionBoosters + boostersGained };
  return { boostersGained, summary: snapshot() };
}

export function sampleRecycleTcgDuplicates(): TcgRecycleView {
  const { cards, fragments } = state.duplicates;
  const total = state.fragments + fragments;
  const boostersGained = Math.floor(total / state.fragmentsPerBooster);
  state = {
    ...state,
    fragments: total % state.fragmentsPerBooster,
    transitionBoosters: state.transitionBoosters + boostersGained,
    duplicates: { cards: 0, fragments: 0 },
  };
  return { ok: true, cards, fragmentsGained: fragments, boostersGained, summary: snapshot() };
}
