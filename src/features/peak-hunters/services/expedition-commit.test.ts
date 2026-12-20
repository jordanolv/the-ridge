import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MountainService } from './mountain.service';
import {
  buildExpeditionCommitFilter,
  buildExpeditionCommitUpdate,
  commitExpeditionWith,
  MAX_EXPEDITION_RECEIPTS,
  planExpeditionCommit,
  type ExpeditionCommitOps,
  type ExpeditionCommitUserDoc,
} from './expedition-commit';
import { launchExpeditionWith } from './expedition.service';
import type { ExpeditionLaunchReceipt } from '../models/user-mountains.model';
import type { ExpeditionTier } from '../types/peak-hunters.types';

const everest = MountainService.getById('Everest')!;
const fuji = MountainService.getById('Mont_Fuji')!;
const vesuve = MountainService.getById('V%C3%A9suve')!;

function memoryExpeditionDb(initial: ExpeditionCommitUserDoc) {
  const state: Required<Pick<ExpeditionCommitUserDoc, 'sentierTickets' | 'falaiseTickets' | 'sommetTickets' | 'sentierOpened' | 'falaiseOpened' | 'sommetOpened' | 'fragments'>> & {
    unlockedMountains: { mountainId: string; unlockedAt?: Date; rarity?: string }[];
    expeditionLaunches: ExpeditionLaunchReceipt[];
  } = {
    sentierTickets: initial.sentierTickets ?? 0,
    falaiseTickets: initial.falaiseTickets ?? 0,
    sommetTickets: initial.sommetTickets ?? 0,
    sentierOpened: initial.sentierOpened ?? 0,
    falaiseOpened: initial.falaiseOpened ?? 0,
    sommetOpened: initial.sommetOpened ?? 0,
    fragments: initial.fragments ?? 0,
    unlockedMountains: structuredClone(initial.unlockedMountains ?? []),
    expeditionLaunches: structuredClone(initial.expeditionLaunches ?? []),
  };

  function matchesFilter(filter: Record<string, unknown>): boolean {
    for (const [key, cond] of Object.entries(filter)) {
      if (key === 'userId') continue;
      if (key === '$and') {
        for (const sub of cond as Record<string, unknown>[]) {
          if (!matchesFilter(sub)) return false;
        }
        continue;
      }
      if (key === '$or') {
        const list = cond as Record<string, unknown>[];
        if (!list.some(sub => matchesFilter(sub))) return false;
        continue;
      }
      if (key === 'unlockedMountains') {
        const c = cond as { $size?: number; $exists?: boolean };
        if (c.$size !== undefined && state.unlockedMountains.length !== c.$size) return false;
        if (c.$exists === false && state.unlockedMountains.length > 0) return false;
        continue;
      }
      if (key === 'unlockedMountains.mountainId') {
        const ids = new Set(state.unlockedMountains.map(m => m.mountainId));
        const c = cond as { $nin?: string[]; $all?: string[] };
        if (c.$nin && c.$nin.some(id => ids.has(id))) return false;
        if (c.$all && c.$all.some(id => !ids.has(id))) return false;
        continue;
      }
      if (key === 'expeditionLaunches.requestId') {
        const c = cond as { $ne?: string };
        if (c.$ne !== undefined && state.expeditionLaunches.some(e => e.requestId === c.$ne)) return false;
        continue;
      }
      if (key === 'fragments') {
        if (typeof cond === 'number' && state.fragments !== cond) return false;
        if (typeof cond === 'object' && cond !== null && '$in' in cond) {
          const allowed = (cond as { $in: unknown[] }).$in;
          if (!allowed.includes(state.fragments)) return false;
        }
        continue;
      }
      const field = key as keyof typeof state;
      if (typeof cond === 'object' && cond !== null && '$gte' in cond) {
        if ((state[field] as number) < (cond as { $gte: number }).$gte) return false;
      }
    }
    return true;
  }

  const ops: ExpeditionCommitOps = {
    async findUser() {
      await new Promise(resolve => setImmediate(resolve));
      return structuredClone(state);
    },
    async updateUser(filter, update) {
      if (!matchesFilter(filter)) return false;
      const inc = (update.$inc ?? {}) as Record<string, number>;
      for (const [field, delta] of Object.entries(inc)) {
        (state as unknown as Record<string, number>)[field] = ((state as unknown as Record<string, number>)[field] ?? 0) + delta;
      }
      const set = (update.$set ?? {}) as Record<string, unknown>;
      if (typeof set.fragments === 'number') state.fragments = set.fragments;
      const push = (update.$push ?? {}) as Record<string, { $each?: unknown[]; $slice?: number }>;
      if (push.unlockedMountains?.$each) {
        state.unlockedMountains.push(...(push.unlockedMountains.$each as typeof state.unlockedMountains));
      }
      if (push.expeditionLaunches?.$each) {
        state.expeditionLaunches.push(...(push.expeditionLaunches.$each as ExpeditionLaunchReceipt[]));
        if (push.expeditionLaunches.$slice) {
          state.expeditionLaunches = state.expeditionLaunches.slice(push.expeditionLaunches.$slice);
        }
      }
      return true;
    },
  };

  return { state, ops };
}

test('commit atomique expédition : débite le ticket, incrémente opened, gère doublon/bonus et reçu en une écriture', async () => {
  const { state, ops } = memoryExpeditionDb({
    sentierTickets: 1,
    unlockedMountains: [{ mountainId: everest.id }],
    fragments: 5,
  });

  const now = new Date('2026-12-18T14:00:00Z');
  const result = await commitExpeditionWith(ops, {
    userId: 'alice',
    tier: 'sentier',
    count: 1,
    rolled: [{ mountain: everest, rarity: 'legendary' }],
    requestId: 'exp-req-1',
    now: () => now,
    rollTier: () => 'sentier',
  });

  assert.equal(result.ok, true);
  if (!result.ok || result.alreadyCommitted) return;
  assert.equal(result.cards[0].isDuplicate, true);
  assert.equal(result.cards[0].fragmentsGained, 20);
  assert.equal(result.cards[0].expeditionsAwarded, 1);
  assert.equal(state.sentierTickets, 1, '1 dépensé + 1 bonus Sentier = 1 ticket net');
  assert.equal(state.sentierOpened, 1);
  assert.equal(state.fragments, 5);
  assert.equal(state.expeditionLaunches.length, 1);
  assert.equal(state.expeditionLaunches[0].requestId, 'exp-req-1');
});

test('document legacy sans fragments/unlockedMountains : filtre compatible et slice borné', () => {
  const legacy: ExpeditionCommitUserDoc = { falaiseTickets: 2 };
  const plan = planExpeditionCommit(legacy, [{ mountain: fuji, rarity: 'rare' }], new Date(1_000));
  const filter = buildExpeditionCommitFilter('alice', 'falaise', 1, legacy, plan, 'req-legacy');
  const update = buildExpeditionCommitUpdate('falaise', 1, plan, {
    requestId: 'req-legacy',
    tier: 'falaise',
    cards: plan.receiptCards,
    launchedAt: new Date(1_000),
  });

  assert.deepEqual(filter.fragments, { $in: [0, null] });
  assert.equal((update.$inc as Record<string, number>).falaiseTickets, -1);
  assert.equal((update.$inc as Record<string, number>).falaiseOpened, 1);
  assert.equal(
    (update.$push as { expeditionLaunches: { $slice: number } }).expeditionLaunches.$slice,
    -MAX_EXPEDITION_RECEIPTS,
  );
});

test('concurrence stricte : 2 lancements simultanés sur 1 seul ticket → exactement 1 passe, 0 solde négatif', async () => {
  const { state, ops } = memoryExpeditionDb({ sentierTickets: 1, fragments: 0, unlockedMountains: [] });

  const [r1, r2] = await Promise.all([
    commitExpeditionWith(ops, {
      userId: 'alice',
      tier: 'sentier',
      count: 1,
      rolled: [{ mountain: fuji, rarity: 'rare' }],
      requestId: 'req-a',
    }),
    commitExpeditionWith(ops, {
      userId: 'alice',
      tier: 'sentier',
      count: 1,
      rolled: [{ mountain: vesuve, rarity: 'common' }],
      requestId: 'req-b',
    }),
  ]);

  const successes = [r1, r2].filter(r => r.ok);
  const failures = [r1, r2].filter(r => !r.ok);
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 1);
  assert.deepEqual(failures[0], { ok: false, reason: 'no-ticket' });
  assert.equal(state.sentierTickets, 0);
  assert.equal(state.sentierOpened, 1);
  assert.equal(state.unlockedMountains.length, 1);
});

test('double-clic concurrent avec la même clé requestId : 1 seul ticket dépensé et même résultat renvoyé', async () => {
  const { state, ops } = memoryExpeditionDb({ falaiseTickets: 2, fragments: 0, unlockedMountains: [] });

  const [first, second] = await Promise.all([
    commitExpeditionWith(ops, {
      userId: 'alice',
      tier: 'falaise',
      count: 1,
      rolled: [{ mountain: everest, rarity: 'legendary' }],
      requestId: 'same-key-01',
    }),
    commitExpeditionWith(ops, {
      userId: 'alice',
      tier: 'falaise',
      count: 1,
      rolled: [{ mountain: everest, rarity: 'legendary' }],
      requestId: 'same-key-01',
    }),
  ]);

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(state.falaiseTickets, 1);
  assert.equal(state.falaiseOpened, 1);
  assert.equal(state.unlockedMountains.length, 1);
  const replayedCount = [first, second].filter(r => r.ok && r.alreadyCommitted).length;
  assert.equal(replayedCount, 1);
});

test('parité Discord et Activity via launchExpeditionWith : même moteur, pas de double log sur replay', async () => {
  const { state, ops } = memoryExpeditionDb({ sommetTickets: 2, fragments: 0, unlockedMountains: [] });
  const logs: string[] = [];

  const deps = {
    rollCards: (_tier: ExpeditionTier, count: number) =>
      Array.from({ length: count }, () => ({ mountain: everest, rarity: 'legendary' as const })),
    commit: (userId: string, tier: ExpeditionTier, count: number, rolled: { mountain: typeof everest; rarity: 'legendary' }[], requestId: string | null) =>
      commitExpeditionWith(ops, { userId, tier, count, rolled, requestId, rollTier: () => 'sentier' }),
    readStock: async () => ({
      tickets: { sentier: state.sentierTickets, falaise: state.falaiseTickets, sommet: state.sommetTickets },
      fragments: state.fragments,
      totalUnlocked: state.unlockedMountains.length,
    }),
    resolveCard: (id: string) => MountainService.getById(id),
    logLaunch: async (_userId: string, tier: ExpeditionTier) => {
      logs.push(tier);
    },
  };

  const fromDiscord = await launchExpeditionWith(deps, 'alice', 'sommet', { count: 1, origin: 'discord' });
  assert.equal(fromDiscord.ok, true);
  if (!fromDiscord.ok) return;
  assert.equal(fromDiscord.cards[0].isDuplicate, false);
  assert.equal(fromDiscord.stock.tickets.sommet, 1);

  const fromActivity = await launchExpeditionWith(deps, 'alice', 'sommet', {
    count: 1,
    origin: 'activity',
    requestId: 'act-launch-1',
  });
  assert.equal(fromActivity.ok, true);
  if (!fromActivity.ok) return;
  assert.equal(fromActivity.cards[0].isDuplicate, true);
  assert.equal(fromActivity.stock.tickets.sommet, 0);

  const replayActivity = await launchExpeditionWith(deps, 'alice', 'sommet', {
    count: 1,
    origin: 'activity',
    requestId: 'act-launch-1',
  });
  assert.equal(replayActivity.ok, true);
  if (!replayActivity.ok) return;
  assert.equal(replayActivity.alreadyCommitted, true);
  assert.equal(replayActivity.cards[0].mountain.id, everest.id);
  assert.equal(logs.length, 2, 'un replay ne doit jamais réécrire un log');
});

test('lot de 5 expéditions : une seule écriture débite 5 tickets, un lot plus grand que le stock ne débite rien, le rejeu ne redébite pas', async () => {
  const { state, ops } = memoryExpeditionDb({ sentierTickets: 7, fragments: 0, unlockedMountains: [] });
  const fiveRolls = MountainService.getAll().slice(0, 5).map(mountain => ({ mountain, rarity: MountainService.getRarity(mountain) }));
  const batch = { userId: 'alice', tier: 'sentier' as const, count: 5, rolled: fiveRolls, requestId: 'lot-cinq-01' };

  const first = await commitExpeditionWith(ops, batch);
  assert.equal(first.ok && !first.alreadyCommitted && first.cards.length, 5);
  assert.equal(state.sentierTickets, 2);
  assert.equal(state.sentierOpened, 5);
  assert.equal(state.unlockedMountains.length, 5);

  const replay = await commitExpeditionWith(ops, batch);
  assert.equal(replay.ok && replay.alreadyCommitted && replay.receipt.cards.length, 5);
  assert.equal(state.sentierTickets, 2);

  const tooMany = await commitExpeditionWith(ops, { ...batch, requestId: 'lot-cinq-02' });
  assert.deepEqual(tooMany, { ok: false, reason: 'no-ticket' });
  assert.equal(state.sentierTickets, 2);
  assert.equal(state.sentierOpened, 5);
});
