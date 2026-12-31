import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applySettingsPatch,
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
  assert.ok(!('title' in settings) && !('description' in settings));
  assert.equal(settings.panelChannelId, null);
  assert.deepEqual(settings.sections.map(s => s.id), [...REFUGE_SECTION_IDS]);
  assert.ok(settings.sections.every(s => s.enabled));
  assert.deepEqual(
    Object.fromEntries(Object.entries(settings.actions).map(([key, rule]) => [key, rule.publicEcho])),
    { profile: 'always', balance: 'always', daily: 'milestone_only', roles: 'off', expedition: 'off', leaderboard: 'always', 'rl-rank': 'always', 'rl-leaderboard': 'always', 'rl-tournaments': 'off' },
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
  const next = valueOf({ actions: { daily: { cooldownSeconds: 0 } }, rocketLeagueChannelId: CHANNEL_RL });
  assert.equal(next.actions.daily.cooldownSeconds, 0);
  assert.equal(next.actions.daily.publicEcho, 'milestone_only');
  assert.equal(next.rocketLeagueChannelId, CHANNEL_RL);
  assert.equal(next.panelChannelId, null);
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

test('titre et description ont quitté le panneau : refusés en écriture, ignorés à la relecture', () => {
  assert.match(errorsOf({ title: 'Camp' }).join(), /title : champ inconnu/);
  assert.match(errorsOf({ description: 'Texte' }).join(), /description : champ inconnu/);
  const settings = normalizeStoredSettings({ title: 'Ancien titre', description: 'Ancienne description', panelChannelId: CHANNEL_A });
  assert.equal(settings.panelChannelId, CHANNEL_A);
  assert.ok(!('title' in settings) && !('description' in settings));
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
  const order = ['ascension', 'rocket-league', 'arena', 'my-space', 'collection', 'essentials', 'progression'] as const;
  const reordered = valueOf({ sections: order.map(id => ({ id, enabled: id !== 'my-space' })) });
  assert.deepEqual(reordered.sections.map(s => s.id), [...order]);
  assert.equal(reordered.sections[3].enabled, false);

  assert.match(errorsOf({ sections: [...REFUGE_SECTION_IDS, 'my-space'].map(id => ({ id, enabled: true })) }).join(), /doit apparaître une fois au plus/);
  assert.match(errorsOf({ sections: [{ id: 'arcade', enabled: true }] }).join(), /sections\[0\]\.id/);
});

test('sections enregistrées avant le menu des univers : les nouvelles prennent leur place, l’ordre et les choix restent', () => {
  const stored = [
    { id: 'rocket-league', enabled: false },
    { id: 'my-space', enabled: true },
    { id: 'collection', enabled: true },
    { id: 'progression', enabled: false },
  ];
  const settings = normalizeStoredSettings({ sections: stored });
  assert.deepEqual(settings.sections, [
    { id: 'essentials', enabled: true },
    { id: 'rocket-league', enabled: false },
    { id: 'my-space', enabled: true },
    { id: 'collection', enabled: true },
    { id: 'arena', enabled: true },
    { id: 'ascension', enabled: true },
    { id: 'progression', enabled: false },
  ]);
  assert.deepEqual(valueOf({ sections: [{ id: 'my-space', enabled: false }] }).sections.find(s => s.id === 'my-space'), { id: 'my-space', enabled: false });
});

test('boutons Activity enregistrés avant les univers : les nouveaux sont affichés, les choix existants restent', () => {
  const settings = normalizeStoredSettings({ activityButtons: { inventory: false, shop: true, cards: true, boosters: false, home: true } });
  assert.deepEqual(settings.activityButtons, { inventory: false, shop: true, cards: true, boosters: false, home: true, tcg: true, arena: true, ascension: true });
});

test('un patch invalide n’applique rien', () => {
  const result = applySettingsPatch(defaultRefugeSettings(), { contextualButtonsEnabled: false, panelChannelId: 'bad' });
  assert.equal(result.ok, false);
});

test('relecture : un document partiel ou abîmé retombe sur les défauts champ par champ', () => {
  const settings = normalizeStoredSettings({ panelChannelId: CHANNEL_A, contextualButtonsEnabled: 42, actions: { daily: { cooldownSeconds: 60 } } });
  assert.equal(settings.panelChannelId, CHANNEL_A);
  assert.equal(settings.contextualButtonsEnabled, true);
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
