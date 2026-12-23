import { createHash } from 'crypto';
import { ChallengeConfig, ChallengeMutable, ChallengeRecord, ChallengeStore } from '../challenge.types';
import { initialState } from './relay.rules';

const MUTABLE_KEYS: (keyof ChallengeMutable)[] = [
  'title', 'rules', 'unit', 'firstTarget', 'finalTarget', 'increment', 'resetAfterMissedDays', 'playerCooldownDays',
  'proofKinds', 'recapTime', 'rewardAmount', 'allowSelfValidation', 'validatorRoleId', 'milestones', 'proofOnlyThread',
  'status', 'state', 'contributions', 'milestoneAwards', 'recap', 'voidedLocks', 'publishLeaseUntil', 'publishedAt', 'closedAt',
];

export function toMutable(record: ChallengeMutable): ChallengeMutable {
  const out = {} as Record<keyof ChallengeMutable, unknown>;
  for (const key of MUTABLE_KEYS) out[key] = record[key];
  return out as ChallengeMutable;
}

export function newDraft(config: ChallengeConfig): ChallengeMutable {
  return {
    ...config,
    status: 'draft',
    state: initialState(config),
    contributions: [],
    milestoneAwards: [],
    recap: { day: null, status: null, claimedAt: null, messageId: null, final: false },
    voidedLocks: [],
    publishLeaseUntil: null,
    publishedAt: null,
    closedAt: null,
  };
}

/**
 * Lecture → calcul → écriture conditionnelle sur `revision`, rejouée tant qu'une autre
 * écriture passe entre les deux. `change` rend `null` quand il n'y a rien à écrire ;
 * il peut être rappelé, il ne doit donc pas avoir d'effet de bord hors de ses variables.
 */
export async function mutateChallenge(
  store: ChallengeStore,
  id: string,
  change: (current: ChallengeRecord) => ChallengeMutable | null,
  attempts = 10,
): Promise<ChallengeRecord | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const current = await store.get(id);
    if (!current) return null;
    const next = change(current);
    if (!next) return current;
    const saved = await store.replace(id, current.revision, next);
    if (saved) return saved;
  }
  throw new Error(`Écritures concurrentes sur le challenge ${id} : abandon après ${attempts} essais`);
}

/** Discord n'accepte que 25 caractères ; le même `key` donne toujours le même nonce. */
export function discordNonce(key: string): string {
  return createHash('sha1').update(key).digest('hex').slice(0, 25);
}
