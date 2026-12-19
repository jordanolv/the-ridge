import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimDailyWith, computeDailyStatus, streakReached, type DailyClaimDeps } from './daily.service';

interface FakeUser {
  money: number;
  exp: number;
  totalDailies: number;
  dailyStreak: number;
  lastDailyClaimDate: Date | null;
  lastActivityDate?: Date | null;
}

function fakeDailyHarness(initial: Record<string, FakeUser>, nowRef: { current: Date }) {
  const users = new Map<string, FakeUser>(Object.entries(initial).map(([id, user]) => [id, { ...user }]));
  const economyLogs: { userId: string; money: number }[] = [];
  const expeditionAwards: { userId: string; count: number }[] = [];
  const mountainDrops: string[] = [];

  const deps: DailyClaimDeps = {
    now: () => nowRef.current,
    rollMoney: () => 7,
    rollXp: () => 65,
    rollExpeditions: () => 2,
    async tryAtomicClaim(userId, todayMidnight, claimedAt, reward) {
      const user = users.get(userId);
      if (!user) return null;
      if (user.lastDailyClaimDate && user.lastDailyClaimDate.getTime() >= todayMidnight.getTime()) return null;
      user.money += reward.money;
      user.exp += reward.xp;
      user.totalDailies += 1;
      user.lastDailyClaimDate = claimedAt;
      return {
        money: user.money,
        account: {
          lastDailyClaimDate: user.lastDailyClaimDate,
          totalDailies: user.totalDailies,
          dailyStreak: user.dailyStreak,
          lastActivityDate: user.lastActivityDate ?? null,
        },
      };
    },
    async findAccount(userId) {
      const user = users.get(userId);
      if (!user) return null;
      return {
        lastDailyClaimDate: user.lastDailyClaimDate,
        totalDailies: user.totalDailies,
        dailyStreak: user.dailyStreak,
      };
    },
    async logEconomy(userId, money) {
      economyLogs.push({ userId, money });
    },
    async awardExpeditions(userId, count) {
      expeditionAwards.push({ userId, count });
      return { tiers: Array.from({ length: count }, () => 'sentier' as const), summary: '🌲'.repeat(count) };
    },
    async logExpeditions() {},
    async dropMountain(userId) {
      mountainDrops.push(userId);
      return {
        mountainId: 'Everest',
        rarity: 'legendary',
        mountainLabel: 'Everest',
        rarityEmoji: '🟨',
        rarityLabel: 'Légendaire',
        image: 'https://res.cloudinary.com/demo/image/upload/everest.jpg',
        isDuplicate: false,
        fragmentsGained: 0,
        expeditionsAwarded: 0,
        expeditionsSummary: '',
      };
    },
    async generateStory() {
      return 'Tu as trouvé sept pièces sous un caillou gelé.';
    },
  };

  return { users, deps, economyLogs, expeditionAwards, mountainDrops };
}

test('deux réclamations simultanées (ex. Discord + Activity) ne créditent qu’une seule fois', async () => {
  const now = { current: new Date('2026-05-10T10:00:00Z') };
  const { users, deps, economyLogs, expeditionAwards, mountainDrops } = fakeDailyHarness(
    { alice: { money: 100, exp: 20, totalDailies: 3, dailyStreak: 5, lastDailyClaimDate: null } },
    now,
  );

  const [first, second] = await Promise.all([claimDailyWith('alice', 'Alice', deps), claimDailyWith('alice', 'Alice', deps)]);
  const ok = [first, second].filter(result => result.ok);
  const rejected = [first, second].filter(result => !result.ok);

  assert.equal(ok.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason, 'already-claimed');
  assert.equal(users.get('alice')?.money, 107);
  assert.equal(users.get('alice')?.exp, 85);
  assert.equal(users.get('alice')?.totalDailies, 4);
  assert.deepEqual(economyLogs, [{ userId: 'alice', money: 7 }]);
  assert.deepEqual(expeditionAwards, [{ userId: 'alice', count: 2 }]);
  assert.deepEqual(mountainDrops, ['alice']);
});

test('minuit heure de Paris réouvre le daily exactement au changement de jour', async () => {
  const now = { current: new Date('2026-05-10T21:59:30Z') };
  const { deps } = fakeDailyHarness(
    { alice: { money: 50, exp: 0, totalDailies: 0, dailyStreak: 1, lastDailyClaimDate: null } },
    now,
  );

  const first = await claimDailyWith('alice', 'Alice', deps);
  assert.equal(first.ok, true);
  assert.equal(first.status.canClaim, false);
  assert.equal(first.status.nextAvailableAt, new Date('2026-05-10T22:00:00Z').getTime());

  now.current = new Date('2026-05-10T21:59:59Z');
  const stillSameDay = await claimDailyWith('alice', 'Alice', deps);
  assert.equal(stillSameDay.ok, false);
  assert.equal(stillSameDay.reason, 'already-claimed');

  now.current = new Date('2026-05-10T22:00:01Z');
  const nextDay = await claimDailyWith('alice', 'Alice', deps);
  assert.equal(nextDay.ok, true);
});

test('compte absent : refus propre sans aucun crédit ni log', async () => {
  const now = { current: new Date('2026-05-10T10:00:00Z') };
  const { deps, economyLogs, expeditionAwards, mountainDrops } = fakeDailyHarness({}, now);

  const result = await claimDailyWith('inconnu', 'Inconnu', deps);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no-account');
  assert.equal(result.status.hasAccount, false);
  assert.equal(result.status.canClaim, false);
  assert.deepEqual(economyLogs, []);
  assert.deepEqual(expeditionAwards, []);
  assert.deepEqual(mountainDrops, []);
});

test('computeDailyStatus calcule le statut et le prochain minuit de Paris', () => {
  const now = new Date('2026-01-15T12:00:00Z');
  const available = computeDailyStatus({ lastDailyClaimDate: new Date('2026-01-14T22:59:00Z'), totalDailies: 2, dailyStreak: 4 }, now);
  assert.equal(available.canClaim, true);
  assert.equal(available.nextAvailableAt, null);

  const claimed = computeDailyStatus({ lastDailyClaimDate: new Date('2026-01-14T23:05:00Z'), totalDailies: 3, dailyStreak: 4 }, now);
  assert.equal(claimed.canClaim, false);
  assert.equal(claimed.nextAvailableAt, new Date('2026-01-15T23:00:00Z').getTime());
});

test('palier de série : le daily transmet la série et sa date de départ, et expose le résultat', async () => {
  const now = { current: new Date('2026-05-10T10:00:00Z') };
  const { deps } = fakeDailyHarness(
    { alice: { money: 0, exp: 0, totalDailies: 6, dailyStreak: 7, lastDailyClaimDate: null, lastActivityDate: new Date('2026-05-10T08:00:00Z') } },
    now,
  );
  const seen: unknown[] = [];
  deps.announceStreak = async event => {
    seen.push(event);
    return { milestone: 7, status: 'published' };
  };

  const result = await claimDailyWith('alice', 'Alice', deps);
  assert.equal(result.ok, true);
  assert.deepEqual(result.ok && result.streakHighlight, { milestone: 7, status: 'published' });
  assert.deepEqual(seen, [{ userId: 'alice', streak: 7, seriesStartDay: '2026-05-04' }]);
});

test('palier de série : une annonce en échec ne bloque jamais le daily', async () => {
  const now = { current: new Date('2026-05-10T10:00:00Z') };
  const { deps, users } = fakeDailyHarness(
    { alice: { money: 0, exp: 0, totalDailies: 0, dailyStreak: 7, lastDailyClaimDate: null, lastActivityDate: new Date('2026-05-10T08:00:00Z') } },
    now,
  );
  deps.announceStreak = async () => { throw new Error('Discord down'); };

  const result = await claimDailyWith('alice', 'Alice', deps);
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.streakHighlight, null);
  assert.equal(users.get('alice')?.money, 7);
});

test('palier de série : sans annonceur branché, le résultat ne porte aucun palier', async () => {
  const now = { current: new Date('2026-05-10T10:00:00Z') };
  const { deps } = fakeDailyHarness(
    { alice: { money: 0, exp: 0, totalDailies: 0, dailyStreak: 7, lastDailyClaimDate: null } },
    now,
  );
  const result = await claimDailyWith('alice', 'Alice', deps);
  assert.equal(result.ok && result.streakHighlight, null);
});

test('départ de série : calculé depuis le dernier jour d’activité, stable tant que la série tient', () => {
  const account = { totalDailies: 0, dailyStreak: 7, lastActivityDate: new Date('2026-05-09T21:30:00Z') };
  const expected = { userId: 'alice', streak: 7, seriesStartDay: '2026-05-03' };
  assert.deepEqual(streakReached('alice', account, new Date('2026-05-10T10:00:00Z')), expected);
  assert.deepEqual(streakReached('alice', account, new Date('2026-05-09T23:30:00Z')), expected);
  assert.equal(streakReached('alice', { ...account, dailyStreak: 0 }, new Date()), null);
});

test('série interrompue : un /daily après plusieurs jours d’absence n’annonce pas l’ancienne série', async () => {
  const now = { current: new Date('2026-05-10T10:00:00Z') };
  const { deps } = fakeDailyHarness(
    { alice: { money: 0, exp: 0, totalDailies: 6, dailyStreak: 7, lastDailyClaimDate: null, lastActivityDate: new Date('2026-05-07T18:00:00Z') } },
    now,
  );
  const seen: unknown[] = [];
  deps.announceStreak = async event => {
    seen.push(event);
    return { milestone: 7, status: 'published' };
  };

  const result = await claimDailyWith('alice', 'Alice', deps);
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.streakHighlight, null);
  assert.deepEqual(seen, []);
});

test('validité de la série : actif hier ou aujourd’hui (heure de Paris) seulement', () => {
  const now = new Date('2026-05-10T10:00:00Z');
  const account = (lastActivityDate: Date | null) => ({ totalDailies: 0, dailyStreak: 7, lastActivityDate });
  assert.notEqual(streakReached('alice', account(new Date('2026-05-10T06:00:00Z')), now), null);
  assert.notEqual(streakReached('alice', account(new Date('2026-05-08T22:30:00Z')), now), null);
  assert.equal(streakReached('alice', account(new Date('2026-05-08T21:30:00Z')), now), null);
  assert.equal(streakReached('alice', account(null), now), null);
});
