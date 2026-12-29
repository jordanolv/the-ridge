import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { temporaryPhotosRoot } from '../testing/photo-samples';
import { diskPhotoStorage, folderPseudo, memberFolderName, photoRefKey } from './photo-storage';

const ALICE = '444444444444444444';
const BOB = '888888888888888888';

async function withRoot(run: (root: string) => Promise<void>) {
  const root = temporaryPhotosRoot();
  try {
    await run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('pseudo du dossier : lisible, sans accent ni caractère dangereux, jamais vide', () => {
  assert.equal(folderPseudo('Éloïse'), 'eloise');
  assert.equal(folderPseudo('Jean Pierre_42'), 'jean-pierre-42');
  assert.equal(folderPseudo('../../etc/passwd'), 'etc-passwd');
  assert.equal(folderPseudo('..'), 'membre');
  assert.equal(folderPseudo('🎮🔥'), 'membre');
  assert.equal(folderPseudo('名前'), 'membre');
  assert.equal(folderPseudo(''), 'membre');
  assert.equal(folderPseudo(null), 'membre');
  assert.equal(folderPseudo('a\u0000b\u202Ec\nd'), 'a-b-c-d');
  assert.equal(folderPseudo('x'.repeat(80)).length, 32);
  assert.equal(folderPseudo(`${'a'.repeat(31)} b`), 'a'.repeat(31));
  assert.equal(memberFolderName(ALICE, 'Ålice ✨'), `alice__${ALICE}`);
});

test('dépôt fermé si PHOTOS_DIR est absent, relatif, manquant ou en lecture seule, sans jamais créer le dossier', () =>
  withRoot(async root => {
    const missing = path.join(root, 'absent');
    for (const candidate of [undefined, '', 'photos', missing]) {
      const storage = diskPhotoStorage(candidate);
      assert.equal(await storage.status(), 'unavailable', String(candidate));
      await assert.rejects(storage.write(ALICE, 'Alice', Buffer.from('x')));
    }
    assert.equal(existsSync(missing), false);

    const readOnly = path.join(root, 'lecture-seule');
    mkdirSync(readOnly);
    chmodSync(readOnly, 0o500);
    if (process.getuid?.() !== 0) assert.equal(await diskPhotoStorage(readOnly).status(), 'unavailable');
    chmodSync(readOnly, 0o700);
  }));

test('dossier pseudo__ID privé (0700, fichiers 0600), relu par l’ID puis effacé avec son dossier', () =>
  withRoot(async root => {
    const storage = diskPhotoStorage(root);
    assert.equal(await storage.status(), 'ready');
    const fileId = await storage.write(ALICE, 'Alice', Buffer.from('photo-alice'));
    const file = path.join(root, `alice__${ALICE}`, `${fileId}.jpg`);
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(statSync(path.dirname(file)).mode & 0o777, 0o700);
    assert.equal((await storage.read({ userId: ALICE, fileId }))?.toString(), 'photo-alice');
    assert.equal(await storage.read({ userId: BOB, fileId }), null);

    await storage.remove([{ userId: ALICE, fileId }]);
    assert.equal(existsSync(file), false);
    assert.deepEqual(readdirSync(root), []);
  }));

test('homonymes : même pseudo, deux dossiers distincts par leur ID', () =>
  withRoot(async root => {
    const storage = diskPhotoStorage(root);
    const alice = await storage.write(ALICE, 'Sam', Buffer.from('photo-a'));
    const bob = await storage.write(BOB, 'Sam', Buffer.from('photo-b'));
    assert.deepEqual(readdirSync(root).sort(), [`sam__${ALICE}`, `sam__${BOB}`]);
    assert.equal((await storage.read({ userId: ALICE, fileId: alice }))?.toString(), 'photo-a');
    assert.equal((await storage.read({ userId: BOB, fileId: bob }))?.toString(), 'photo-b');
    assert.equal(await storage.read({ userId: ALICE, fileId: bob }), null);
  }));

test('changement de pseudo : le dossier est renommé au dépôt suivant, sans doublon, anciennes photos intactes', () =>
  withRoot(async root => {
    const storage = diskPhotoStorage(root);
    const before = await storage.write(ALICE, 'Alice', Buffer.from('photo-avant'));
    assert.equal((await storage.read({ userId: ALICE, fileId: before }))?.toString(), 'photo-avant');

    const after = await storage.write(ALICE, 'Alice la Grimpeuse', Buffer.from('photo-apres'));
    assert.deepEqual(readdirSync(root), [`alice-la-grimpeuse__${ALICE}`]);
    assert.equal((await storage.read({ userId: ALICE, fileId: before }))?.toString(), 'photo-avant');
    assert.equal((await storage.read({ userId: ALICE, fileId: after }))?.toString(), 'photo-apres');

    await storage.remove([{ userId: ALICE, fileId: before }, { userId: ALICE, fileId: after }]);
    assert.deepEqual(readdirSync(root), []);
  }));

test('aucun chemin hors du dossier : identifiants invalides ignorés, dossiers étrangers jamais lus', () =>
  withRoot(async root => {
    const storage = diskPhotoStorage(root);
    writeFileSync(path.join(root, 'secret.jpg'), 'ne pas toucher');
    mkdirSync(path.join(root, `autre-chose-${ALICE}`));
    assert.equal(await storage.read({ userId: ALICE, fileId: '../../secret' }), null);
    assert.equal(await storage.read({ userId: '..', fileId: 'secret' }), null);
    await storage.remove([{ userId: '.', fileId: 'secret' }]);
    await assert.rejects(storage.write('..', 'Alice', Buffer.from('x')));
    const fileId = await storage.write(ALICE, '../../etc', Buffer.from('photo'));
    assert.ok(existsSync(path.join(root, `etc__${ALICE}`, `${fileId}.jpg`)));
    assert.equal(existsSync(path.join(root, 'secret.jpg')), true);
    assert.equal(existsSync(path.join(root, `autre-chose-${ALICE}`)), true);
  }));

test('ménage : orphelins anciens et envois interrompus effacés, fichiers référencés, récents ou étrangers gardés', () =>
  withRoot(async root => {
    const storage = diskPhotoStorage(root);
    const kept = await storage.write(ALICE, 'Alice', Buffer.from('gardée'));
    await storage.write(ALICE, 'Alice', Buffer.from('orpheline'));
    const fresh = await storage.write(BOB, 'Bob', Buffer.from('en cours'));
    const directory = path.join(root, `alice__${ALICE}`);
    writeFileSync(path.join(directory, '.tmp-0b0c8a5e-1d2f-4c3b-9a8e-7f6d5c4b3a21'), 'interrompu');
    writeFileSync(path.join(root, 'README.txt'), 'note de l’hôte');
    const old = new Date(Date.now() - 3_600_000);
    for (const name of readdirSync(directory)) utimesSync(path.join(directory, name), old, old);

    const referenced = new Set([photoRefKey({ userId: ALICE, fileId: kept })]);
    assert.equal(await storage.sweep(referenced, new Date(Date.now() - 60_000)), 2);
    assert.deepEqual(readdirSync(directory), [`${kept}.jpg`]);
    assert.equal(existsSync(path.join(root, `bob__${BOB}`, `${fresh}.jpg`)), true);
    assert.equal(existsSync(path.join(root, 'README.txt')), true);
  }));
