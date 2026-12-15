import { ChallengeConfig, ChallengeStatus, PROOF_KINDS, ProofKind, RelayMilestone } from '../challenge.types';

export const MAX_REWARD = 50;
export const MAX_MILESTONES = 5;
export const MAX_MILESTONE_MONEY = 100;
/** Somme des paliers de récompense qu'un même membre peut toucher sur un défi : une paie hebdomadaire médiane. */
export const MAX_MILESTONES_TOTAL = 250;

export const DEFAULT_CONFIG: ChallengeConfig = {
  title: 'Relais quotidien',
  rules: '',
  unit: 'km/h',
  firstTarget: 80,
  finalTarget: null,
  increment: 1,
  resetAfterMissedDays: 2,
  playerCooldownDays: 3,
  proofKinds: ['video', 'image'],
  recapTime: '21:00',
  rewardAmount: 25,
  allowSelfValidation: false,
  validatorRoleId: null,
  milestones: [],
  proofOnlyThread: true,
};

/** Figés à la publication : les changer réécrirait la série et le record. */
export const LOCKED_AFTER_PUBLISH: (keyof ChallengeConfig)[] = [
  'unit', 'firstTarget', 'finalTarget', 'increment', 'resetAfterMissedDays', 'playerCooldownDays', 'allowSelfValidation', 'milestones',
];

const MAX_TARGET = 1_000_000;

export type ConfigResult = { ok: true; config: ChallengeConfig } | { ok: false; errors: string[] };

function integer(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

/** Champ vide = sans plafond ; absent = valeur actuelle. */
function optionalInteger(raw: unknown, fallback: number | null | undefined): number | null {
  if (raw === undefined) return fallback ?? null;
  if (raw === null || String(raw).trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

function flag(raw: unknown, fallback: boolean | undefined): boolean {
  if (raw === undefined) return fallback ?? false;
  return raw === true || raw === 'true' || raw === 'on';
}

function roleId(raw: unknown, fallback: string | null | undefined): string | null {
  if (raw === undefined) return fallback ?? null;
  return raw === null || String(raw).trim() === '' ? null : String(raw).trim();
}

function milestoneList(raw: unknown, fallback: RelayMilestone[] | undefined): RelayMilestone[] {
  if (raw === undefined) return fallback ?? [];
  if (!Array.isArray(raw)) return [{ target: NaN, reward: { money: NaN } }];
  return raw.map(entry => {
    const item = (entry ?? {}) as { target?: unknown; reward?: { money?: unknown } };
    return { target: integer(item.target, NaN), reward: { money: integer(item.reward?.money, NaN) } };
  }).sort((a, b) => a.target - b.target);
}

function inRange(errors: string[], label: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    errors.push(`${label} : entier entre ${min} et ${max}`);
  }
}

export function parseConfig(input: Record<string, unknown>, base: ChallengeConfig = DEFAULT_CONFIG): ConfigResult {
  const errors: string[] = [];
  const text = (key: keyof ChallengeConfig, max: number) =>
    String(input[key] ?? base[key] ?? '').trim().slice(0, max);

  const config: ChallengeConfig = {
    title: text('title', 80),
    rules: text('rules', 1500),
    unit: text('unit', 16),
    firstTarget: integer(input.firstTarget, base.firstTarget),
    finalTarget: optionalInteger(input.finalTarget, base.finalTarget),
    increment: integer(input.increment, base.increment),
    resetAfterMissedDays: integer(input.resetAfterMissedDays, base.resetAfterMissedDays),
    playerCooldownDays: integer(input.playerCooldownDays, base.playerCooldownDays),
    proofKinds: Array.isArray(input.proofKinds)
      ? [...new Set(input.proofKinds.map(String))].filter((k): k is ProofKind => PROOF_KINDS.includes(k as ProofKind))
      : base.proofKinds,
    recapTime: text('recapTime', 5),
    rewardAmount: integer(input.rewardAmount, base.rewardAmount),
    allowSelfValidation: flag(input.allowSelfValidation, base.allowSelfValidation),
    validatorRoleId: roleId(input.validatorRoleId, base.validatorRoleId),
    milestones: milestoneList(input.milestones, base.milestones),
    proofOnlyThread: flag(input.proofOnlyThread, base.proofOnlyThread),
  };

  if (!config.title) errors.push('Intitulé requis');
  inRange(errors, 'Première cible', config.firstTarget, 0, MAX_TARGET);
  if (config.finalTarget !== null) {
    inRange(errors, 'Cible finale', config.finalTarget, 0, MAX_TARGET);
    if (config.finalTarget < config.firstTarget) errors.push('Cible finale : au moins égale à la première cible');
  }
  inRange(errors, 'Incrément', config.increment, 1, 10_000);
  inRange(errors, 'Remise à zéro', config.resetAfterMissedDays, 1, 30);
  inRange(errors, 'Délai par joueur', config.playerCooldownDays, 1, 30);
  inRange(errors, 'Récompense', config.rewardAmount, 0, MAX_REWARD);
  if (config.proofKinds.length === 0) errors.push('Au moins un type de preuve');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(config.recapTime)) errors.push('Heure du récap au format HH:MM');
  if (config.validatorRoleId !== null && !/^\d{17,20}$/.test(config.validatorRoleId)) errors.push('Rôle validateur invalide');
  checkMilestones(errors, config);

  return errors.length ? { ok: false, errors } : { ok: true, config };
}

function checkMilestones(errors: string[], config: ChallengeConfig): void {
  const { milestones } = config;
  if (milestones.length > MAX_MILESTONES) {
    errors.push(`Paliers de récompense : ${MAX_MILESTONES} au maximum`);
    return;
  }
  milestones.forEach((milestone, i) => {
    const label = `Palier de récompense ${i + 1}`;
    inRange(errors, `${label}, cible`, milestone.target, config.firstTarget + 1, config.finalTarget ?? MAX_TARGET);
    inRange(errors, `${label}, récompense`, milestone.reward.money, 1, MAX_MILESTONE_MONEY);
    if (i > 0 && milestone.target === milestones[i - 1].target) errors.push(`${label} : cible déjà utilisée`);
  });
  const total = milestones.reduce((sum, m) => sum + m.reward.money, 0);
  if (total > MAX_MILESTONES_TOTAL) errors.push(`Paliers de récompense : ${MAX_MILESTONES_TOTAL} au total au maximum`);
}

const comparable = (config: ChallengeConfig, key: keyof ChallengeConfig) =>
  JSON.stringify(key === 'milestones'
    ? (config.milestones ?? []).map(m => [m.target, m.reward.money])
    : config[key] ?? DEFAULT_CONFIG[key]);

export function lockedChanges(status: ChallengeStatus, current: ChallengeConfig, next: ChallengeConfig): string[] {
  if (status === 'draft') return [];
  return LOCKED_AFTER_PUBLISH.filter(key => comparable(current, key) !== comparable(next, key));
}

export function recapMinutes(recapTime: string): number {
  const [h, m] = recapTime.split(':').map(Number);
  return h * 60 + m;
}
