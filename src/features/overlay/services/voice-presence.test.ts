import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVoicePresence, type VoiceRoomSource } from './voice-presence';

const member = (id: string, name: string, bot = false) => ({ id, name, avatarUrl: `https://cdn/${id}.png`, bot });
const room = (id: string, order: [number, number], members: VoiceRoomSource['members'], visibleToEveryone = true): VoiceRoomSource =>
  ({ id, name: `Salon ${id}`, order, visibleToEveryone, members });

const NOW = new Date('2026-12-17T20:00:00Z');

test('liste les salons occupés dans l\'ordre Discord, membres triés par pseudo', () => {
  const presence = buildVoicePresence([
    room('duo', [1, 0], [member('4', 'Max')]),
    room('chill', [0, 2], [member('2', 'nox'), member('1', 'Joon'), member('3', 'Léo')]),
    room('vide', [0, 1], []),
  ], NOW);

  assert.deepEqual(presence.channels.map(c => c.id), ['chill', 'duo']);
  assert.deepEqual(presence.channels[0].members.map(m => m.name), ['Joon', 'Léo', 'nox']);
  assert.equal(presence.total, 4);
  assert.equal(presence.updatedAt, NOW.toISOString());
});

test('ignore les bots et les salons privés, sans fuite du champ bot', () => {
  const presence = buildVoicePresence([
    room('public', [0, 0], [member('1', 'Joon'), member('99', 'The Ridge', true)]),
    room('staff', [0, 1], [member('5', 'Modo')], false),
    room('musique', [0, 2], [member('98', 'Jukebox', true)]),
  ], NOW);

  assert.equal(presence.total, 1);
  assert.deepEqual(presence.channels, [
    { id: 'public', name: 'Salon public', members: [{ id: '1', name: 'Joon', avatarUrl: 'https://cdn/1.png' }] },
  ]);
});

test('personne en vocal : total à zéro, aucun salon', () => {
  assert.deepEqual(buildVoicePresence([room('a', [0, 0], [])], NOW), { total: 0, channels: [], updatedAt: NOW.toISOString() });
});
