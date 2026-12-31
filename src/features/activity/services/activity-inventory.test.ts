import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInventorySummary,
  claimActivityDaily,
  equipInventoryTheme,
  renderInventoryThemePreview,
  saveInventoryBagLayout,
  updateInventoryColorRole,
} from './activity-inventory';
import { COLOR_ROLE_ITEM_ID, FAKE_PNG, PROFILE_THEME_ITEM_ID, fakeInventoryFixture } from '../testing/inventory-fakes';

const ALICE = { id: 'alice', username: 'alice', displayName: 'Alice' };

test('buildInventorySummary renvoie stocks, thèmes possédés, rôle coloré et retombe sur classique si la location a expiré', async () => {
  const now = new Date('2026-05-10T10:00:00Z');
  const activeExpiry = new Date('2026-06-09T10:00:00Z');
  const expired = new Date('2026-05-09T10:00:00Z');

  const { deps } = fakeInventoryFixture({
    now,
    accounts: {
      alice: {
        money: 240,
        exp: 100,
        totalDailies: 12,
        dailyStreak: 4,
        lastDailyClaimDate: null,
        cardTheme: 'crepuscule',
        packs: { sentier: 2, falaise: 1, sommet: 0 },
        expeditions: { sentier: 3, falaise: 0, sommet: 1 },
        fragments: 42,
      },
    },
    rentals: [
      { userId: 'alice', itemId: PROFILE_THEME_ITEM_ID, variantId: 'crepuscule', expiresAt: expired },
      { userId: 'alice', itemId: COLOR_ROLE_ITEM_ID, variantId: 'ff8800-3498db', expiresAt: activeExpiry },
    ],
  });

  const summary = await buildInventorySummary('alice', deps);
  assert.equal(summary.balance, 240);
  assert.deepEqual(summary.peakHunters.packs, { sentier: 2, falaise: 1, sommet: 0 });
  assert.deepEqual(summary.peakHunters.expeditions, { sentier: 3, falaise: 0, sommet: 1 });
  assert.equal(summary.peakHunters.fragments, 42);
  assert.equal(summary.themes.activeId, 'classique');
  assert.equal(summary.themes.hasOwnedPaidThemes, false);
  assert.equal(summary.themes.items.find(t => t.id === 'crepuscule')?.owned, false);
  assert.equal(summary.colorRole.active, true);
  assert.equal(summary.colorRole.canEdit, true);
  assert.equal(summary.colorRole.primaryHex, '#FF8800');
  assert.equal(summary.colorRole.secondaryHex, '#3498DB');
  assert.equal(summary.colorRole.expiresAt, activeExpiry.getTime());
});

test('équiper un thème possédé met à jour profil.cardTheme immédiatement ; un thème non possédé ou expiré est refusé', async () => {
  const now = new Date('2026-05-10T10:00:00Z');
  const { accounts, deps } = fakeInventoryFixture({
    now,
    accounts: {
      alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null },
    },
    rentals: [
      { userId: 'alice', itemId: PROFILE_THEME_ITEM_ID, variantId: 'crepuscule', expiresAt: new Date('2026-06-09T10:00:00Z') },
    ],
  });

  const denied = await equipInventoryTheme('alice', 'aurore', deps);
  assert.deepEqual(denied, { ok: false, reason: 'not-owned' });
  assert.equal(accounts.get('alice')?.cardTheme, null);

  const equipped = await equipInventoryTheme('alice', 'crepuscule', deps);
  assert.deepEqual(equipped, { ok: true, activeThemeId: 'crepuscule' });
  assert.equal(accounts.get('alice')?.cardTheme, 'crepuscule');

  const backToDefault = await equipInventoryTheme('alice', 'classique', deps);
  assert.deepEqual(backToDefault, { ok: true, activeThemeId: 'classique' });
  assert.equal(accounts.get('alice')?.cardTheme, null);

  const unknown = await equipInventoryTheme('alice', 'inexistant', deps);
  assert.deepEqual(unknown, { ok: false, reason: 'unknown-theme' });
});

test('équiper un thème : si la location expire ou change pendant l’écriture, la carte repasse au design gratuit', async () => {
  const expiresAt = new Date('2026-06-09T10:00:00Z');
  const expired = fakeInventoryFixture({
    accounts: {
      alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null },
    },
    rentals: [{ userId: 'alice', itemId: PROFILE_THEME_ITEM_ID, variantId: 'crepuscule', expiresAt }],
    expireThemeDuringWrite: true,
  });

  const expiredResult = await equipInventoryTheme('alice', 'crepuscule', expired.deps);
  assert.deepEqual(expiredResult, { ok: false, reason: 'not-owned' });
  assert.equal(expired.accounts.get('alice')?.cardTheme, null);

  const replaced = fakeInventoryFixture({
    accounts: {
      alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null },
    },
    rentals: [{ userId: 'alice', itemId: PROFILE_THEME_ITEM_ID, variantId: 'crepuscule', expiresAt }],
    replaceThemeDuringWrite: 'aurore',
  });

  const replacedResult = await equipInventoryTheme('alice', 'crepuscule', replaced.deps);
  assert.deepEqual(replacedResult, { ok: false, reason: 'not-owned' });
  assert.equal(replaced.accounts.get('alice')?.cardTheme, null);
});

test('l’aperçu /me n’est rendu que pour un thème possédé ou le thème classique', async () => {
  const { deps, previewCalls } = fakeInventoryFixture({
    accounts: {
      alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null },
    },
    rentals: [
      { userId: 'alice', itemId: PROFILE_THEME_ITEM_ID, variantId: 'crepuscule', expiresAt: new Date('2026-06-09T10:00:00Z') },
    ],
  });

  const okDefault = await renderInventoryThemePreview(ALICE, 'classique', deps);
  assert.equal(okDefault.ok, true);
  assert.deepEqual(okDefault.png, FAKE_PNG);

  const okOwned = await renderInventoryThemePreview(ALICE, 'crepuscule', deps);
  assert.equal(okOwned.ok, true);

  const denied = await renderInventoryThemePreview(ALICE, 'aurore', deps);
  assert.deepEqual(denied, { ok: false, reason: 'not-owned' });

  const missing = await renderInventoryThemePreview(ALICE, 'inconnu', deps);
  assert.deepEqual(missing, { ok: false, reason: 'unknown-theme' });
  assert.equal(previewCalls.length, 2);
});

test('rôle coloré : applique couleur/dégradé, garde la date d’expiration intacte et n’altère jamais le solde', async () => {
  const expiresAt = new Date('2026-06-09T10:00:00Z');
  const { accounts, rentals, appliedRoles, economyLogs, deps } = fakeInventoryFixture({
    accounts: {
      alice: { money: 120, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null },
    },
    rentals: [{ userId: 'alice', itemId: COLOR_ROLE_ITEM_ID, variantId: 'e74c3c', expiresAt }],
  });

  const black = await updateInventoryColorRole('alice', { primary: '#000000' }, deps);
  assert.equal(black.ok, true);
  assert.equal(black.colorRole.primaryHex, '#010101');
  assert.equal(black.colorRole.secondaryHex, null);
  assert.equal(black.colorRole.expiresAt, expiresAt.getTime());
  assert.equal(rentals[0].variantId, '010101');
  assert.equal(rentals[0].expiresAt.getTime(), expiresAt.getTime());

  const gradient = await updateInventoryColorRole('alice', { primary: '#f80', secondary: '#3498db' }, deps);
  assert.equal(gradient.ok, true);
  assert.equal(gradient.colorRole.primaryHex, '#FF8800');
  assert.equal(gradient.colorRole.secondaryHex, '#3498DB');
  assert.equal(rentals[0].variantId, 'ff8800-3498db');
  assert.equal(accounts.get('alice')?.money, 120);
  assert.deepEqual(economyLogs, []);
  assert.equal(appliedRoles.length, 2);
});

test('rôle coloré : refuse sans location, sans permission, hors serveur, sans dégradé ou couleur invalide', async () => {
  const expiresAt = new Date('2026-06-09T10:00:00Z');

  const noRental = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null } },
  });
  assert.deepEqual(await updateInventoryColorRole('alice', { primary: '#ff8800' }, noRental.deps), { ok: false, reason: 'no-rental' });
  assert.equal(noRental.appliedRoles.length, 0);

  const noPerm = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null } },
    rentals: [{ userId: 'alice', itemId: COLOR_ROLE_ITEM_ID, variantId: 'e74c3c', expiresAt }],
    canManageColorRole: false,
  });
  assert.deepEqual(await updateInventoryColorRole('alice', { primary: '#ff8800' }, noPerm.deps), { ok: false, reason: 'missing-permission' });
  assert.equal(noPerm.appliedRoles.length, 0);

  const noGradient = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null } },
    rentals: [{ userId: 'alice', itemId: COLOR_ROLE_ITEM_ID, variantId: 'e74c3c', expiresAt }],
    supportsGradient: false,
  });
  assert.deepEqual(await updateInventoryColorRole('alice', { primary: '#ff8800', secondary: '#3498db' }, noGradient.deps), {
    ok: false,
    reason: 'gradient-unavailable',
  });
  assert.deepEqual(await updateInventoryColorRole('alice', { primary: 'pas-une-couleur' }, noGradient.deps), {
    ok: false,
    reason: 'invalid-color',
  });

  const notMember = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null } },
    rentals: [{ userId: 'alice', itemId: COLOR_ROLE_ITEM_ID, variantId: 'e74c3c', expiresAt }],
    members: [],
  });
  assert.deepEqual(await updateInventoryColorRole('alice', { primary: '#ff8800' }, notMember.deps), { ok: false, reason: 'not-member' });
});

test('rôle coloré : si la location expire pendant l’appel Discord, le rôle est révoqué', async () => {
  const { revokedRoles, deps } = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null } },
    rentals: [{ userId: 'alice', itemId: COLOR_ROLE_ITEM_ID, variantId: 'e74c3c', expiresAt: new Date('2026-06-09T10:00:00Z') }],
    expireRoleDuringApply: true,
  });

  const result = await updateInventoryColorRole('alice', { primary: '#ff8800' }, deps);
  assert.deepEqual(result, { ok: false, reason: 'no-rental' });
  assert.deepEqual(revokedRoles, ['alice']);
});

test('claimActivityDaily refuse un ancien membre et évite tout double gain sur double clic', async () => {
  const notMember = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null } },
    members: [],
  });
  const denied = await claimActivityDaily(ALICE, notMember.deps);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'not-member');
  assert.equal(notMember.accounts.get('alice')?.money, 100);
  assert.deepEqual(notMember.economyLogs, []);

  const member = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 3, lastDailyClaimDate: null, cardTheme: null } },
  });
  const [a, b] = await Promise.all([claimActivityDaily(ALICE, member.deps), claimActivityDaily(ALICE, member.deps)]);
  assert.equal([a, b].filter(r => r.ok).length, 1);
  assert.equal(member.accounts.get('alice')?.money, 106);
  assert.deepEqual(member.economyLogs, [{ userId: 'alice', money: 6 }]);
});

test('claimActivityDaily publie l’écho public une seule fois sur succès et reste non bloquant en cas d’erreur', async () => {
  const echoed: string[] = [];
  const member = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 3, lastDailyClaimDate: null, cardTheme: null } },
  });
  member.deps.publishDailyEcho = async userId => {
    echoed.push(userId);
  };

  const [a, b] = await Promise.all([claimActivityDaily(ALICE, member.deps), claimActivityDaily(ALICE, member.deps)]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal([a, b].filter(r => r.ok).length, 1);
  assert.deepEqual(echoed, ['alice']);

  const broken = fakeInventoryFixture({
    accounts: { alice: { money: 100, exp: 0, totalDailies: 0, dailyStreak: 3, lastDailyClaimDate: null, cardTheme: null } },
  });
  broken.deps.publishDailyEcho = async () => {
    throw new Error('Discord indisponible');
  };
  const resilient = await claimActivityDaily(ALICE, broken.deps);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resilient.ok, true);
});

test('un design acheté à vie s’équipe, se retire et se rééquipe sans location, et l’inventaire le montre sans échéance', async () => {
  const { accounts, deps } = fakeInventoryFixture({
    accounts: {
      alice: { money: 0, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null, ownedCardThemes: ['crepuscule'] },
    },
  });

  const summary = await buildInventorySummary('alice', deps);
  const crepuscule = summary.themes.items.find(theme => theme.id === 'crepuscule');
  assert.deepEqual({ owned: crepuscule?.owned, forever: crepuscule?.forever, expiresAt: crepuscule?.expiresAt }, { owned: true, forever: true, expiresAt: null });
  assert.equal(summary.themes.activeId, 'classique');
  assert.equal(summary.themes.items.find(theme => theme.id === 'aurore')?.owned, false);

  assert.deepEqual(await equipInventoryTheme('alice', 'crepuscule', deps), { ok: true, activeThemeId: 'crepuscule' });
  assert.equal(accounts.get('alice')?.cardTheme, 'crepuscule');
  assert.deepEqual(await equipInventoryTheme('alice', 'classique', deps), { ok: true, activeThemeId: 'classique' });
  assert.equal(accounts.get('alice')?.cardTheme, null);
  assert.deepEqual(await equipInventoryTheme('alice', 'crepuscule', deps), { ok: true, activeThemeId: 'crepuscule' });
  assert.equal((await renderInventoryThemePreview(ALICE, 'crepuscule', deps)).ok, true);
  assert.deepEqual(await equipInventoryTheme('alice', 'aurore', deps), { ok: false, reason: 'not-owned' });
  assert.equal(accounts.get('alice')?.money, 0, 'rééquiper ne coûte rien');
});

test('un design acheté à vie reste équipé quand une location change ou expire pendant l’écriture', async () => {
  const expiresAt = new Date('2026-06-09T10:00:00Z');
  for (const option of [{ expireThemeDuringWrite: true }, { replaceThemeDuringWrite: 'aurore' }]) {
    const { accounts, deps } = fakeInventoryFixture({
      accounts: {
        alice: { money: 0, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null, ownedCardThemes: ['crepuscule'] },
      },
      rentals: [{ userId: 'alice', itemId: PROFILE_THEME_ITEM_ID, variantId: 'crepuscule', expiresAt }],
      ...option,
    });

    assert.deepEqual(await equipInventoryTheme('alice', 'crepuscule', deps), { ok: true, activeThemeId: 'crepuscule' });
    assert.equal(accounts.get('alice')?.cardTheme, 'crepuscule');
  }
});

const BAG_ACCOUNT = { money: 0, exp: 0, totalDailies: 0, dailyStreak: 0, lastDailyClaimDate: null, cardTheme: null };

test('la disposition du sac est enregistrée par membre et relue avec l’inventaire', async () => {
  const { bagLayouts, deps } = fakeInventoryFixture({ accounts: { alice: { ...BAG_ACCOUNT }, bob: { ...BAG_ACCOUNT } } });

  assert.deepEqual((await buildInventorySummary('alice', deps)).bagLayout, []);

  const saved = await saveInventoryBagLayout('alice', [null, 'theme:aurore', null, 'pack:sentier', null, null], deps);
  assert.deepEqual(saved, { ok: true, bagLayout: [null, 'theme:aurore', null, 'pack:sentier'] });
  assert.deepEqual((await buildInventorySummary('alice', deps)).bagLayout, [null, 'theme:aurore', null, 'pack:sentier']);
  assert.deepEqual((await buildInventorySummary('bob', deps)).bagLayout, []);
  assert.equal(bagLayouts.has('bob'), false);
});

test('une disposition illisible, dupliquée ou trop longue est refusée sans rien écraser', async () => {
  const { bagLayouts, deps } = fakeInventoryFixture({ accounts: { alice: { ...BAG_ACCOUNT } } });
  await saveInventoryBagLayout('alice', ['ticket:falaise'], deps);

  for (const input of [
    undefined,
    'pack:sentier',
    ['pack:sentier', 'pack:sentier'],
    ['pack:everest'],
    ['currency'],
    ['color-role'],
    [42],
    ['theme:../../etc'],
    Array.from({ length: 201 }, () => null),
  ]) {
    assert.deepEqual(await saveInventoryBagLayout('alice', input, deps), { ok: false, reason: 'invalid-layout' }, JSON.stringify(input));
  }
  assert.deepEqual(bagLayouts.get('alice'), ['ticket:falaise']);
});

test('seul un membre du serveur peut ranger son sac', async () => {
  const { bagLayouts, deps } = fakeInventoryFixture({ accounts: { alice: { ...BAG_ACCOUNT } }, members: [] });
  assert.deepEqual(await saveInventoryBagLayout('alice', ['pack:sentier'], deps), { ok: false, reason: 'not-member' });
  assert.equal(bagLayouts.has('alice'), false);
});

test('une disposition stockée corrompue est ignorée à la lecture', async () => {
  const { bagLayouts, deps } = fakeInventoryFixture({ accounts: { alice: { ...BAG_ACCOUNT } } });
  bagLayouts.set('alice', ['pack:sentier', 'pack:sentier']);
  assert.deepEqual((await buildInventorySummary('alice', deps)).bagLayout, []);
});
