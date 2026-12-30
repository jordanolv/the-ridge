import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPrivateImage, privateImageOf, type LoadedPrivateImage, type PrivateImageIo } from './private-image-load.ts';
import { reviewReadiness } from './photo-review-readiness.ts';

function deferredIo() {
  const pending = new Map<string, { resolve: (blob: Blob | null) => void; reject: (error: Error) => void }>();
  const revoked: string[] = [];
  const io: PrivateImageIo = {
    fetchBlob: url => new Promise((resolve, reject) => pending.set(url, { resolve, reject })),
    toObjectUrl: blob => `blob:${(blob as Blob & { tag: string }).tag}`,
    revoke: objectUrl => void revoked.push(objectUrl),
  };
  const blob = (tag: string) => Object.assign(new Blob(['x']), { tag });
  return { io, pending, revoked, blob };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('réponse tardive de l’ancienne version : ignorée, la nouvelle URL reste en chargement puis affiche sa propre photo', async () => {
  const { io, pending, revoked, blob } = deferredIo();
  let loaded: LoadedPrivateImage | null = null;
  const v1 = '/review/alice/files/0?v=aaaa';
  const v2 = '/review/alice/files/0?v=bbbb';

  const cancelV1 = loadPrivateImage(io, v1, next => (loaded = next));
  cancelV1();
  loadPrivateImage(io, v2, next => (loaded = next));
  assert.deepEqual(privateImageOf(v2, loaded), { status: 'loading' });

  pending.get(v1)!.resolve(blob('ancienne'));
  await tick();
  assert.equal(loaded, null, 'la réponse de v1 arrivée après coup n’est pas retenue');
  assert.deepEqual(revoked, []);

  pending.get(v2)!.resolve(blob('nouvelle'));
  await tick();
  assert.deepEqual(privateImageOf(v2, loaded), { status: 'ready', src: 'blob:nouvelle' });
});

test('changement d’URL : l’image chargée pour l’ancienne version disparaît dès le rendu suivant, sans attendre le réseau', () => {
  const loaded = { url: '/files/0?v=aaaa', src: 'blob:ancienne' };
  assert.deepEqual(privateImageOf('/files/0?v=aaaa', loaded), { status: 'ready', src: 'blob:ancienne' });
  assert.deepEqual(privateImageOf('/files/0?v=bbbb', loaded), { status: 'loading' });
  assert.deepEqual(privateImageOf(null, loaded), { status: 'empty' });
});

test('échec réseau ou réponse refusée (version périmée) : erreur affichée, jamais l’ancienne image', async () => {
  const { io, pending } = deferredIo();
  let loaded: LoadedPrivateImage | null = { url: '/files/0?v=aaaa', src: 'blob:ancienne' };
  loadPrivateImage(io, '/files/0?v=bbbb', next => (loaded = next));
  loadPrivateImage(io, '/files/1?v=cccc', next => (loaded = next));
  pending.get('/files/0?v=bbbb')!.resolve(null);
  await tick();
  assert.deepEqual(privateImageOf('/files/0?v=bbbb', loaded), { status: 'error' });
  pending.get('/files/1?v=cccc')!.reject(new Error('réseau coupé'));
  await tick();
  assert.deepEqual(privateImageOf('/files/1?v=cccc', loaded), { status: 'error' });
});

test('annulation après réception : l’URL blob est libérée', async () => {
  const { io, pending, revoked, blob } = deferredIo();
  const cancel = loadPrivateImage(io, '/files/0?v=aaaa', () => undefined);
  pending.get('/files/0?v=aaaa')!.resolve(blob('photo'));
  await tick();
  cancel();
  assert.deepEqual(revoked, ['blob:photo']);
});

test('décision : seulement quand toutes les photos de la révision affichée sont à l’écran', () => {
  const v2 = ['/files/0?v=bbbb', '/files/1?v=cccc'];
  assert.equal(reviewReadiness(v2, { '/files/0?v=aaaa': 'shown', '/files/1?v=cccc': 'shown' }), 'loading', 'la photo vue est celle de la révision précédente');
  assert.equal(reviewReadiness(v2, { '/files/0?v=bbbb': 'shown', '/files/1?v=cccc': 'loading' }), 'loading');
  assert.equal(reviewReadiness(v2, { '/files/0?v=bbbb': 'shown', '/files/1?v=cccc': 'error' }), 'broken');
  assert.equal(reviewReadiness(v2, { '/files/0?v=bbbb': 'shown', '/files/1?v=cccc': 'shown' }), 'ready');
});
