import { test } from 'node:test';
import assert from 'node:assert/strict';
import { highlightContainer } from './highlight-discord.publisher';

const announcement = {
  kind: 'daily-streak' as const,
  channelId: '444444444444444444',
  accentColor: 0xe74c3c,
  lines: ['## 🔥 Série en feu', '<@u1> atteint **7 jours** de série !'],
};

test('les boutons rapides portent les customId standard du Refuge', () => {
  const json = JSON.stringify(highlightContainer({ ...announcement, buttons: [{ action: 'daily', label: 'Daily', emoji: '🎁' }] }).toJSON());
  assert.match(json, /"custom_id":"refuge:action:daily"/);
});

test('sans bouton, aucune rangée d’actions', () => {
  const json = highlightContainer({ ...announcement, buttons: [] }).toJSON();
  assert.equal(json.components.length, 1);
});
