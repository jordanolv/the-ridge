import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BIO_MAX_LENGTH, normalizeBio } from './profile-bio';

test('une bio vide ou faite d’espaces retire la bio', () => {
  assert.deepEqual(normalizeBio(''), { ok: true, bio: null });
  assert.deepEqual(normalizeBio('   \n '), { ok: true, bio: null });
  assert.deepEqual(normalizeBio(null), { ok: true, bio: null });
});

test('la bio est rognée et bornée comme dans la modale de /profil', () => {
  assert.deepEqual(normalizeBio('  Grimpeur du dimanche  '), { ok: true, bio: 'Grimpeur du dimanche' });
  assert.deepEqual(normalizeBio('a'.repeat(BIO_MAX_LENGTH)), { ok: true, bio: 'a'.repeat(BIO_MAX_LENGTH) });
  assert.deepEqual(normalizeBio('a'.repeat(BIO_MAX_LENGTH + 1)), { ok: false, reason: 'too-long' });
  assert.deepEqual(normalizeBio(42), { ok: false, reason: 'invalid' });
});
