import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicCampfire, type VoiceChannelFacts } from './refuge-campfire.discord';
import { MAX_CAMPFIRE_CHANNELS, veilleeText } from './refuge-veillee.view';

const voice = (id: string, humans: number, extra: Partial<VoiceChannelFacts> = {}): VoiceChannelFacts => ({ id, open: true, afk: false, humans, ...extra });

test('seuls les salons publics occupés comptent : ni privés, ni AFK, ni vides', () => {
  const campfire = publicCampfire([voice('1', 2), voice('2', 5, { open: false }), voice('3', 4, { afk: true }), voice('4', 0), voice('5', 3)]);
  assert.deepEqual(campfire.channels, [
    { id: '5', humans: 3 },
    { id: '1', humans: 2 },
  ]);
  const text = veilleeText(campfire);
  assert.match(text, /\*\*5 membres\*\* autour du feu, dans 2 salons vocaux/);
  assert.doesNotMatch(text, /<#2>|<#3>/);
});

test('un seul membre : accords au singulier', () => {
  const text = veilleeText(publicCampfire([voice('1', 1)]));
  assert.match(text, /\*\*1 membre\*\* autour du feu, dans 1 salon vocal/);
  assert.match(text, /🔊 <#1> · 1 membre$/);
});

test('personne en vocal : état vide', () => {
  const text = veilleeText(publicCampfire([voice('1', 0), voice('2', 4, { open: false })]));
  assert.match(text, /personne n’est en vocal/);
  assert.doesNotMatch(text, /<#/);
});

test('beaucoup de salons animés : les plus fréquentés, le reste résumé', () => {
  const channels = Array.from({ length: MAX_CAMPFIRE_CHANNELS + 2 }, (_, index) => voice(String(index + 1), index + 1));
  const text = veilleeText(publicCampfire(channels));
  assert.equal((text.match(/🔊/g) ?? []).length, MAX_CAMPFIRE_CHANNELS);
  assert.match(text, /<#6> · 6 membres/);
  assert.doesNotMatch(text, /<#1>/);
  assert.match(text, /\+ 2 autres salons animés/);
});
