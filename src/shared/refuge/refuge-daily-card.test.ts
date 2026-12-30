import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RefugeSettings } from '../../features/refuge/refuge.types';
import { defaultRefugeSettings } from '../../features/refuge/services/refuge-config.rules';
import { dailyCardContextOf } from './refuge-daily-card';

const settingsWith = (patch: (settings: RefugeSettings) => void = () => {}): RefugeSettings => {
  const settings = defaultRefugeSettings();
  patch(settings);
  return settings;
};

test('carte du daily : boutons d Activity hors fil, aucun dans un fil', () => {
  assert.deepEqual(dailyCardContextOf(settingsWith(), false).buttons, ['home', 'inventory', 'shop']);
  assert.deepEqual(dailyCardContextOf(settingsWith(), true).buttons, []);
});

test('carte du daily : boutons coupés au dashboard, boutique retirée du panneau', () => {
  assert.deepEqual(dailyCardContextOf(settingsWith(s => { s.contextualButtonsEnabled = false; }), false).buttons, []);
  assert.deepEqual(dailyCardContextOf(settingsWith(s => { s.activityButtons.shop = false; }), false).buttons, ['home', 'inventory']);
});

test('carte du daily : paliers seulement si la Vie du serveur annonce les séries', () => {
  const milestones = (patch: (settings: RefugeSettings) => void) => dailyCardContextOf(settingsWith(patch), false).streakMilestones;
  assert.deepEqual(milestones(s => { s.highlights = { ...s.highlights, enabled: true, dailyStreakEnabled: true, dailyStreakMilestones: [7, 30] }; }), [7, 30]);
  assert.deepEqual(milestones(s => { s.highlights = { ...s.highlights, enabled: true, dailyStreakEnabled: false, dailyStreakMilestones: [7, 30] }; }), []);
  assert.deepEqual(milestones(s => { s.highlights = { ...s.highlights, enabled: false, dailyStreakEnabled: true, dailyStreakMilestones: [7, 30] }; }), []);
});

test('config illisible : ni palier ni bouton', () => {
  assert.deepEqual(dailyCardContextOf(null, false), { streakMilestones: [], buttons: [] });
});
