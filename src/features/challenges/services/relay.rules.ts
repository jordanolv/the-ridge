import { PARIS_TZ, toParisDayYMD } from '../../../shared/time/day-split';
import type {
  MilestoneAward,
  ProofStatus,
  RelayContribution,
  RelaySettings,
  RelayState,
} from '../challenge.types';

const DAY_MS = 86_400_000;

export const parisDay = (date: Date): string => toParisDayYMD(date);

const parisClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: PARIS_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function parisMinuteOfDay(date: Date): number {
  const [h, m] = parisClock.format(date).split(':').map(Number);
  return h * 60 + m;
}

function dayIndex(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function dayDiff(later: string, earlier: string): number {
  return dayIndex(later) - dayIndex(earlier);
}

export function addDays(day: string, days: number): string {
  return new Date((dayIndex(day) + days) * DAY_MS).toISOString().slice(0, 10);
}

export function targetForStreak(settings: RelaySettings, streak: number): number {
  const target = settings.firstTarget + streak * settings.increment;
  const finalTarget = settings.finalTarget ?? null;
  return finalTarget === null ? target : Math.min(target, finalTarget);
}

export interface FinalPlan {
  tiers: number;
  lastStep: number;
}

export function finalPlan(settings: RelaySettings): FinalPlan | null {
  const finalTarget = settings.finalTarget ?? null;
  if (finalTarget === null) return null;
  const span = finalTarget - settings.firstTarget;
  const steps = Math.ceil(span / settings.increment);
  return { tiers: steps + 1, lastStep: steps === 0 ? 0 : span - (steps - 1) * settings.increment };
}

export const isCompleted = (state: RelayState): boolean => Boolean(state.completedDay);

export function initialState(settings: RelaySettings): RelayState {
  return {
    currentTarget: settings.firstTarget,
    streak: 0,
    recordTarget: null,
    recordStreak: 0,
    recordDay: null,
    lastValidatedDay: null,
    lastResetDay: null,
    completedDay: null,
    resetUndo: null,
    missedDaysFrom: null,
  };
}

/**
 * Une preuve d'un jour manqué arrivée après la remise à zéro (message livré ou enregistré en
 * retard) aurait pu la retenir : tant qu'aucun palier n'a été validé depuis, la remise à zéro s'annule.
 */
export function revertibleReset(state: RelayState, day: string): boolean {
  if (!state.resetUndo || !state.lastResetDay || day >= state.lastResetDay) return false;
  return !state.lastValidatedDay || day > state.lastValidatedDay;
}

export function undoReset(state: RelayState): RelayState {
  const { streak, currentTarget, lastResetDay } = state.resetUndo!;
  return { ...state, streak, currentTarget, lastResetDay, resetUndo: null };
}

export type Closure =
  | { status: 'superseded'; reason: 'completed' | 'day-done' | 'reset' }
  | { status: 'ineligible'; reason: 'cooldown'; eligibleFrom: string };

export function closureFor(
  settings: RelaySettings,
  state: RelayState,
  contributions: RelayContribution[],
  proof: { userId: string; day: string },
): Closure | null {
  if (isCompleted(state)) return { status: 'superseded', reason: 'completed' };
  if (state.lastValidatedDay && proof.day <= state.lastValidatedDay) {
    return { status: 'superseded', reason: 'day-done' };
  }
  if (state.lastResetDay && proof.day < state.lastResetDay && !revertibleReset(state, proof.day)) {
    return { status: 'superseded', reason: 'reset' };
  }
  const lastPlayerDay = contributions
    .filter(c => c.userId === proof.userId)
    .reduce<string | null>((last, c) => (!last || c.day > last ? c.day : last), null);
  if (lastPlayerDay && dayDiff(proof.day, lastPlayerDay) < settings.playerCooldownDays) {
    return { status: 'ineligible', reason: 'cooldown', eligibleFrom: addDays(lastPlayerDay, settings.playerCooldownDays) };
  }
  return null;
}

interface Ordered {
  postedAt: Date;
  messageId: string;
}

/** Ordre de publication Discord : l'horodatage, puis le snowflake pour départager. */
export function publicationOrder(a: Ordered, b: Ordered): number {
  const byTime = a.postedAt.getTime() - b.postedAt.getTime();
  if (byTime !== 0) return byTime;
  const x = BigInt(a.messageId);
  const y = BigInt(b.messageId);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function reviewQueue<T extends Ordered & { status: ProofStatus }>(proofs: T[]): T[] {
  return proofs
    .filter(p => p.status === 'pending' || p.status === 'validating')
    .sort(publicationOrder);
}

function missedDaysSince(from: string, day: string): number {
  return dayDiff(day, from) - 1;
}

const missedDaysStart = (state: RelayState, lastValidatedDay: string): string =>
  state.missedDaysFrom ?? lastValidatedDay;

/** Dernier jour où un palier validé garde la série ; `null` quand aucune remise à zéro ne menace. */
export function lastSafeDay(settings: RelaySettings, state: RelayState): string | null {
  if (isCompleted(state) || state.streak === 0 || !state.lastValidatedDay) return null;
  return addDays(missedDaysStart(state, state.lastValidatedDay), settings.resetAfterMissedDays);
}

const clampDay = (day: string, min: string, max: string) => (day < min ? min : day > max ? max : day);

/**
 * Nouvelle échéance quand la remise à zéro passe de `previousDays` à `settings.resetAfterMissedDays`.
 * Hausse : jamais plus tôt qu'avant. Baisse : celle que donnerait la nouvelle valeur depuis le
 * dernier palier validé, sans tomber avant N jours pleins après `today` (rien de rétroactif) ni
 * après l'échéance d'avant (baisser ne rallonge jamais).
 */
export function rescheduleReset(settings: RelaySettings, state: RelayState, previousDays: number, today: string): RelayState {
  const days = settings.resetAfterMissedDays;
  const previousSafeDay = lastSafeDay({ ...settings, resetAfterMissedDays: previousDays }, state);
  if (days === previousDays || !previousSafeDay || !state.lastValidatedDay) return state;
  const fromLastValidated = addDays(state.lastValidatedDay, days);
  const safeDay = days > previousDays
    ? (fromLastValidated > previousSafeDay ? fromLastValidated : previousSafeDay)
    : clampDay(addDays(today, days), fromLastValidated, previousSafeDay);
  const from = addDays(safeDay, -days);
  return { ...state, missedDaysFrom: from === state.lastValidatedDay ? null : from };
}

function resetState(settings: RelaySettings, state: RelayState, day: string): RelayState {
  return { ...state, streak: 0, currentTarget: settings.firstTarget, lastResetDay: day };
}

/**
 * La série repart de zéro quand N jours entiers se sont écoulés sans palier validé,
 * mais seulement une fois ces jours examinés : une preuve en attente peut encore la sauver.
 */
export function resetDue(
  settings: RelaySettings,
  state: RelayState,
  today: string,
  pendingDays: string[],
): boolean {
  if (isCompleted(state) || state.streak === 0 || !state.lastValidatedDay) return false;
  if (missedDaysSince(missedDaysStart(state, state.lastValidatedDay), today) < settings.resetAfterMissedDays) return false;
  const last = state.lastValidatedDay;
  return !pendingDays.some(day => day > last && day < today);
}

export function applyReset(settings: RelaySettings, state: RelayState, today: string): RelayState {
  return {
    ...resetState(settings, state, today),
    resetUndo: { streak: state.streak, currentTarget: state.currentTarget, lastResetDay: state.lastResetDay },
  };
}

export interface ValidationOutcome {
  state: RelayState;
  target: number;
  resetBefore: boolean;
}

/** Valide le palier ouvert pour le jour de la preuve. L'éligibilité est vérifiée avant. */
export function applyValidation(settings: RelaySettings, current: RelayState, proofDay: string): ValidationOutcome {
  const state = revertibleReset(current, proofDay) ? undoReset(current) : current;
  const resetBefore = state.streak > 0
    && state.lastValidatedDay !== null
    && missedDaysSince(missedDaysStart(state, state.lastValidatedDay), proofDay) >= settings.resetAfterMissedDays;
  const base = resetBefore ? resetState(settings, state, proofDay) : state;

  const target = base.currentTarget;
  const streak = base.streak + 1;
  const finalTarget = settings.finalTarget ?? null;
  const completed = finalTarget !== null && target >= finalTarget;
  const beatsRecord = base.recordTarget === null || target > base.recordTarget;

  return {
    target,
    resetBefore,
    state: {
      ...base,
      streak,
      currentTarget: targetForStreak(settings, streak),
      lastValidatedDay: proofDay,
      recordTarget: beatsRecord ? target : base.recordTarget,
      recordStreak: beatsRecord ? streak : base.recordStreak,
      recordDay: beatsRecord ? proofDay : base.recordDay,
      completedDay: completed ? proofDay : null,
      resetUndo: null,
      missedDaysFrom: null,
    },
  };
}

export function missedDays(state: RelayState, today: string): number {
  if (isCompleted(state) || !state.lastValidatedDay || state.streak === 0) return 0;
  return Math.max(0, missedDaysSince(missedDaysStart(state, state.lastValidatedDay), today));
}

export interface MemberTotal {
  userId: string;
  tiers: number;
  earned: number;
}

export function memberTotals(contributions: RelayContribution[], awards: MilestoneAward[] = []): MemberTotal[] {
  const totals = new Map<string, MemberTotal & { first: string }>();
  for (const c of contributions) {
    const entry = totals.get(c.userId) ?? { userId: c.userId, tiers: 0, earned: 0, first: c.day };
    entry.tiers += 1;
    if (c.reward.status === 'paid') entry.earned += c.reward.amount;
    if (c.day < entry.first) entry.first = c.day;
    totals.set(c.userId, entry);
  }
  for (const payout of awards.flatMap(a => a.payouts)) {
    const entry = totals.get(payout.userId);
    if (entry && payout.reward.status === 'paid') entry.earned += payout.reward.amount;
  }
  return [...totals.values()]
    .sort((a, b) => b.tiers - a.tiers || a.first.localeCompare(b.first))
    .map(({ userId, tiers, earned }) => ({ userId, tiers, earned }));
}
