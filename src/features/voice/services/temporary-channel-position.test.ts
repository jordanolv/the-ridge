import { test } from 'node:test';
import assert from 'node:assert/strict';
import { temporaryChannelIndex } from './temporary-channel-position';

const temporary = (ids: string[]) => (id: string) => ids.includes(id);

test('le premier salon temporaire se place entre le déclencheur et les salons fixes', () => {
  assert.equal(temporaryChannelIndex(['join', 'bivouac'], 'join', temporary([])), 1);
});

test('un salon temporaire suit ceux déjà ouverts sous le déclencheur, avant les salons fixes', () => {
  assert.equal(temporaryChannelIndex(['join', 'temp1', 'bivouac'], 'join', temporary(['temp1'])), 2);
});

test('sans salon fixe dessous, fin de catégorie ; déclencheur absent, aucune position', () => {
  assert.equal(temporaryChannelIndex(['join', 'temp1'], 'join', temporary(['temp1'])), 2);
  assert.equal(temporaryChannelIndex([], 'join', temporary([])), null);
});
