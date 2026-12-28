import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applySettingsPatch,
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  defaultRefugeSettings,
  MAX_COOLDOWN_SECONDS,
  normalizeStoredSettings,
} from './refuge-config.rules';
import { REFUGE_SECTION_IDS } from '../refuge.types';
import { CHANNEL_A, CHANNEL_RL } from '../testing/refuge-fakes';

const errorsOf = (patch: unknown) => {
  const result = applySettingsPatch(defaultRefugeSettings(), patch);
  assert.equal(result.ok, false, 'le patch aurait dû être refusé');
  return result.ok ? [] : result.errors;
};

const valueOf = (patch: unknown) => {
  const result = applySettingsPatch(defaultRefugeSettings(), patch);
  assert.ok(result.ok, result.ok ? '' : result.errors.join('\n'));
  return result.value;
};

test('valeurs par défaut du ticket', () => {
  const settings = defaultRefugeSettings();
  assert.equal(settings.title, DEFAULT_TITLE);
  assert.equal(settings.description, DEFAULT_DESCRIPTION);
  assert.equal(settings.panelChannelId, null);
  assert.deepEqual(settings.sections.map(s => s.id), [...REFUGE_SECTION_IDS]);
  assert.ok(settings.sections.every(s => s.enabled));
  assert.deepEqual(
    Object.fromEntries(Object.entries(settings.actions).map(([key, rule]) => [key, rule.publicEcho])),
    { profile: 'always', balance: 'off', daily: 'milestone_only', roles: 'off', leaderboard: 'always', 'rl-rank': 'always', 'rl-leaderboard': 'always', 'rl-tournaments': 'off' },
  );
  assert.ok(Object.values(settings.actions).every(rule => rule.cooldownSeconds === 300));
  assert.deepEqual(
    Object.entries(settings.actions).filter(([, rule]) => !rule.enabled).map(([key]) => key),
    ['rl-tournaments'],
  );
  assert.equal(settings.contextualButtonsEnabled, true);
  assert.equal(settings.ascensionRecordsEnabled, true);
  assert.deepEqual(settings.highlights, {
    enabled: true,
    rlRankUpEnabled: true,
    leaderboardLeaderEnabled: true,
    dailyStreakEnabled: true,
    dailyStreakMilestones: [7, 14, 30, 60, 100],
    highlightCooldownSeconds: 3600,
  });
});

test('un patch partiel ne touche que ce qu’il nomme', () => {
  const next = valueOf({ title: '  Camp  ', actions: { daily: { cooldownSeconds: 0 } }, rocketLeagueChannelId: CHANNEL_RL });
  assert.equal(next.title, 'Camp');
  assert.equal(next.actions.daily.cooldownSeconds, 0);
  assert.equal(next.actions.daily.publicEcho, 'milestone_only');
  assert.equal(next.rocketLeagueChannelId, CHANNEL_RL);
  assert.equal(next.description, DEFAULT_DESCRIPTION);
});

test('un salon vide ou null efface la surcharge', () => {
  assert.equal(valueOf({ panelChannelId: '' }).panelChannelId, null);
  assert.equal(valueOf({ activityChannelId: null }).activityChannelId, null);
});

test('salons, modes d’écho et cooldowns invalides sont refusés', () => {
  assert.match(errorsOf({ panelChannelId: 'general' }).join(), /panelChannelId.*salon Discord invalide/);
  assert.match(errorsOf({ collectionChannelId: 42 }).join(), /collectionChannelId/);
  assert.match(errorsOf({ actions: { profile: { publicEcho: 'sometimes' } } }).join(), /actions\.profile\.publicEcho/);
  assert.match(errorsOf({ actions: { balance: { cooldownSeconds: -1 } } }).join(), /entre 0 et/);
  assert.match(errorsOf({ actions: { balance: { cooldownSeconds: 1.5 } } }).join(), /entier/);
  assert.match(errorsOf({ actions: { balance: { cooldownSeconds: MAX_COOLDOWN_SECONDS + 1 } } }).join(), /entre 0 et/);
  assert.match(errorsOf({ actions: { balance: { enabled: 'yes' } } }).join(), /booléen/);
});

test('champs et actions inconnus sont refusés', () => {
  assert.match(errorsOf({ panelMessageId: '1' }).join(), /panelMessageId : champ inconnu/);
  assert.match(errorsOf({ actions: { shop: { enabled: true } } }).join(), /actions\.shop : champ inconnu/);
  assert.match(errorsOf({ highlights: { weekly: true } }).join(), /highlights\.weekly/);
  assert.match(errorsOf('nope').join(), /objet attendu/);
});

test('titre requis et longueurs bornées', () => {
  assert.match(errorsOf({ title: '   ' }).join(), /title : ne peut pas être vide/);
  assert.match(errorsOf({ title: 'x'.repeat(81) }).join(), /80 caractères/);
  assert.match(errorsOf({ description: 'x'.repeat(1001) }).join(), /1000 caractères/);
  assert.equal(valueOf({ description: '' }).description, '');
});

test('paliers Daily : entiers positifs, triés et dédoublonnés', () => {
  assert.deepEqual(valueOf({ highlights: { dailyStreakMilestones: [30, 7, 14, 7] } }).highlights.dailyStreakMilestones, [7, 14, 30]);
  assert.match(errorsOf({ highlights: { dailyStreakMilestones: [0, 7] } }).join(), /dailyStreakMilestones\[0\]/);
  assert.match(errorsOf({ highlights: { dailyStreakMilestones: [7.5] } }).join(), /entier/);
  assert.match(errorsOf({ highlights: { dailyStreakMilestones: '7,14' } }).join(), /liste attendue/);
  assert.match(errorsOf({ highlights: { dailyStreakMilestones: Array.from({ length: 21 }, (_, i) => i + 1) } }).join(), /20 paliers/);
  assert.match(errorsOf({ highlights: { highlightCooldownSeconds: -5 } }).join(), /highlightCooldownSeconds/);
});

test('sections : réordonnables, chacune une seule fois', () => {
  const reordered = valueOf({ sections: [
    { id: 'rocket-league', enabled: true },
    { id: 'my-space', enabled: false },
    { id: 'collection', enabled: true },
    { id: 'progression', enabled: true },
  ] });
  assert.deepEqual(reordered.sections.map(s => s.id), ['rocket-league', 'my-space', 'collection', 'progression']);
  assert.equal(reordered.sections[1].enabled, false);

  assert.match(errorsOf({ sections: [{ id: 'my-space', enabled: true }] }).join(), /doit apparaître une fois/);
  assert.match(errorsOf({ sections: [...REFUGE_SECTION_IDS, 'my-space'].map(id => ({ id, enabled: true })) }).join(), /doit apparaître une fois/);
  assert.match(errorsOf({ sections: [{ id: 'arcade', enabled: true }] }).join(), /sections\[0\]\.id/);
});

test('un patch invalide n’applique rien', () => {
  const result = applySettingsPatch(defaultRefugeSettings(), { title: 'Nouveau', panelChannelId: 'bad' });
  assert.equal(result.ok, false);
});

test('relecture : un document partiel ou abîmé retombe sur les défauts champ par champ', () => {
  const settings = normalizeStoredSettings({ title: 'Camp', panelChannelId: CHANNEL_A, description: 42, actions: { daily: { cooldownSeconds: 60 } } });
  assert.equal(settings.title, 'Camp');
  assert.equal(settings.panelChannelId, CHANNEL_A);
  assert.equal(settings.description, DEFAULT_DESCRIPTION);
  assert.equal(settings.actions.daily.cooldownSeconds, 60);
  assert.deepEqual(normalizeStoredSettings(undefined), defaultRefugeSettings());
});

test('bloc Records Ascension : interrupteur booléen', () => {
  const off = applySettingsPatch(defaultRefugeSettings(), { ascensionRecordsEnabled: false });
  assert.ok(off.ok && off.value.ascensionRecordsEnabled === false);
  const invalid = applySettingsPatch(defaultRefugeSettings(), { ascensionRecordsEnabled: 'non' });
  assert.ok(!invalid.ok && invalid.errors.some(error => error.startsWith('ascensionRecordsEnabled')));
  assert.equal(normalizeStoredSettings({ ascensionRecordsEnabled: false }).ascensionRecordsEnabled, false);
  assert.equal(normalizeStoredSettings({}).ascensionRecordsEnabled, true);
});
