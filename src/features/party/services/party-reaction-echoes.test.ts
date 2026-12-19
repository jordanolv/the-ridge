import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ReactionEchoes } from './party-reaction-echoes';

test('le retrait fait par le bot est ignoré une seule fois, pour ce membre et ce message', () => {
  const echoes = new ReactionEchoes();
  echoes.expect('annonce', 'alice');
  assert.equal(echoes.consume('annonce', 'bob'), false);
  assert.equal(echoes.consume('autre', 'alice'), false);
  assert.equal(echoes.consume('annonce', 'alice'), true);
  assert.equal(echoes.consume('annonce', 'alice'), false);
});

test('retrait échoué ou 🎉 remis par le membre : son retrait suivant compte', () => {
  const echoes = new ReactionEchoes();
  const cancel = echoes.expect('annonce', 'alice');
  cancel();
  assert.equal(echoes.consume('annonce', 'alice'), false);

  echoes.expect('annonce', 'alice');
  echoes.forget('annonce', 'alice');
  assert.equal(echoes.consume('annonce', 'alice'), false);
});

test('un écho jamais arrivé ne bloque pas un retrait bien plus tard', () => {
  let now = 0;
  const echoes = new ReactionEchoes(() => now);
  echoes.expect('annonce', 'alice');
  now = 61_000;
  assert.equal(echoes.consume('annonce', 'alice'), false);
});
