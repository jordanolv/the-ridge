import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, utimesSync } from 'node:fs';
import path from 'node:path';
import type { MemberPhotosRepository } from '../repositories/member-photos.repository';
import { acceptingSanitizer, ADA, ALICE, BOB, JORDAN, memberPhotosHarness, TEST_GUILD } from '../testing/member-photos-harness';
import { sweepOrphanPhotos } from './photo-sweep';

const photo = (label: string) => Buffer.from(`photo-${label}`);
const foldersOf = (root: string, userId: string) => readdirSync(root).filter(name => name.endsWith(`__${userId}`));
const filesOf = (root: string, userId: string) => foldersOf(root, userId).flatMap(folder => readdirSync(path.join(root, folder)));
const seenByJordan = async (repository: MemberPhotosRepository, revision: number) => ({
  generation: (await repository.find(TEST_GUILD, ALICE))?.generation ?? '',
  revision,
});

async function withHarness(run: (harness: ReturnType<typeof memberPhotosHarness>) => Promise<void>, options?: Parameters<typeof memberPhotosHarness>[0]) {
  const harness = memberPhotosHarness(options);
  try {
    await run(harness);
  } finally {
    harness.cleanup();
  }
}

test('trois emplacements, une photo par emplacement, privée par défaut', () =>
  withHarness(async ({ service, root }) => {
    const empty = await service.view(ALICE);
    assert.equal(empty.storage, 'ready');
    assert.equal(empty.status, 'empty');
    assert.equal(empty.reviewer, false);
    assert.deepEqual(empty.slots.map(slot => slot.photo), [null, null, null]);

    const first = await service.upload(ALICE, '0', photo('alice-0'));
    assert.equal(first.ok === true && first.data.status, 'incomplete');
    const second = await service.upload(ALICE, '2', photo('alice-2'));
    assert.equal(second.ok === true && second.data.status, 'pending');
    assert.deepEqual(second.ok === true && second.data.slots.map(slot => Boolean(slot.photo)), [true, false, true]);
    assert.equal(filesOf(root!, ALICE).length, 2);

    for (const slot of ['3', '-1', 'x', '1.5', undefined]) assert.equal((await service.upload(ALICE, slot, photo('a'))).ok, false, String(slot));
    const refused = await service.upload(ALICE, '1', Buffer.from('pas une photo'));
    assert.equal(refused.ok === false && refused.status, 422);
    assert.equal(filesOf(root!, ALICE).length, 2);
  }));

test('isolation : un membre ne lit que ses propres photos', () =>
  withHarness(async ({ service, repository }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    await service.upload(BOB, '0', photo('bob-0'));
    assert.equal((await service.ownFile(ALICE, '0'))?.toString(), 'photo-alice-0');
    assert.equal((await service.ownFile(BOB, '0'))?.toString(), 'photo-bob-0');
    assert.equal(await service.ownFile(BOB, '1'), null);
    assert.equal((await service.view(BOB)).status, 'incomplete');

    for (const userId of [ALICE, BOB, ADA]) {
      assert.equal((await service.reviewList(userId)).ok, false);
      assert.equal((await service.reviewDetail(userId, ALICE)).ok, false);
      assert.equal(await service.reviewFile(userId, ALICE, '0', 'any'), null);
      assert.equal((await service.decide(userId, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 1)) })).ok, false);
    }
  }));

test('seul le compte de validation configuré consulte et décide ; non configuré, personne', async () => {
  await withHarness(async ({ service }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    assert.equal((await service.view(JORDAN)).reviewer, true);
    const list = await service.reviewList(JORDAN);
    assert.equal(list.ok === true && list.data.members[0].displayName, 'Alice');
    const detail = await service.reviewDetail(JORDAN, ALICE);
    const version = detail.ok === true ? detail.data.slots[0].photo!.version : '';
    assert.equal((await service.reviewFile(JORDAN, ALICE, '0', version))?.toString(), 'photo-alice-0');
  });

  await withHarness(
    async ({ service }) => {
      await service.upload(ALICE, '0', photo('alice-0'));
      assert.equal((await service.view(JORDAN)).reviewer, false);
      const list = await service.reviewList(JORDAN);
      assert.equal(list.ok === false && list.status, 403);
      assert.equal(await service.reviewFile(JORDAN, ALICE, '0', 'any'), null);
    },
    { reviewerId: undefined },
  );
});

test('validation : 2 photos au moins, révision vue exigée, refus possible', () =>
  withHarness(async ({ service, repository, logs }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    const alone = await service.decide(JORDAN, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 1)) });
    assert.equal(alone.ok === false && alone.status, 422);

    await service.upload(ALICE, '1', photo('alice-1'));
    const stale = await service.decide(JORDAN, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 1)) });
    assert.equal(stale.ok === false && stale.status, 409);
    assert.equal((await service.decide(JORDAN, ALICE, { decision: 'peut-être', ...(await seenByJordan(repository, 2)) })).ok, false);

    const approved = await service.decide(JORDAN, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 2)) });
    assert.equal(approved.ok === true && approved.data.status, 'approved');
    assert.equal((await service.view(ALICE)).status, 'approved');

    const rejected = await service.decide(JORDAN, ALICE, { decision: 'reject', ...(await seenByJordan(repository, 2)) });
    assert.equal(rejected.ok === true && rejected.data.status, 'rejected');
    assert.equal((await service.view(ALICE)).status, 'rejected');
    assert.ok(logs.some(entry => entry.includes('refusées')));
  }));

test('un dossier d’une seule photo refusé affiche le refus, pas « incomplet »', () =>
  withHarness(async ({ service, repository }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    assert.equal((await service.view(ALICE)).status, 'incomplete');
    const rejected = await service.decide(JORDAN, ALICE, { decision: 'reject', ...(await seenByJordan(repository, 1)) });
    assert.equal(rejected.ok === true && rejected.data.status, 'rejected');
    assert.equal((await service.view(ALICE)).status, 'rejected');
    await service.upload(ALICE, '1', photo('alice-1'));
    assert.equal((await service.view(ALICE)).status, 'pending');
  }));

test('remplacer une photo efface l’ancien fichier et annule la validation', () =>
  withHarness(async ({ service, repository, root }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    await service.upload(ALICE, '1', photo('alice-1'));
    await service.decide(JORDAN, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 2)) });
    const before = filesOf(root!, ALICE);

    const replaced = await service.upload(ALICE, '1', photo('alice-1-bis'));
    assert.equal(replaced.ok === true && replaced.data.status, 'pending');
    const after = filesOf(root!, ALICE);
    assert.equal(after.length, 2);
    assert.equal(after.filter(name => !before.includes(name)).length, 1);
    assert.equal((await service.ownFile(ALICE, '1'))?.toString(), 'photo-alice-1-bis');

    const detail = await service.reviewDetail(JORDAN, ALICE);
    assert.equal(detail.ok === true && detail.data.status, 'pending');
    assert.equal(detail.ok === true && detail.data.reviewedAt, null);
    const oldApproval = await service.decide(JORDAN, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 2)) });
    assert.equal(oldApproval.ok === false && oldApproval.status, 409);
  }));

test('validation : seule la version affichée est servie, une photo remplacée ne sort plus sous l’ancienne version', () =>
  withHarness(async ({ service }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    const before = await service.reviewDetail(JORDAN, ALICE);
    const oldVersion = before.ok === true ? before.data.slots[0].photo!.version : '';
    await service.upload(ALICE, '0', photo('alice-0-bis'));
    const after = await service.reviewDetail(JORDAN, ALICE);
    const newVersion = after.ok === true ? after.data.slots[0].photo!.version : '';

    assert.notEqual(newVersion, oldVersion);
    assert.equal(await service.reviewFile(JORDAN, ALICE, '0', oldVersion), null);
    assert.equal(await service.reviewFile(JORDAN, ALICE, '0', undefined), null);
    assert.equal((await service.reviewFile(JORDAN, ALICE, '0', newVersion))?.toString(), 'photo-alice-0-bis');
  }));

test('« Supprimer mes photos » efface fichiers, fiche et validation, sans toucher aux autres', () =>
  withHarness(async ({ service, repository, root, logs }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    await service.upload(ALICE, '1', photo('alice-1'));
    await service.upload(BOB, '0', photo('bob-0'));
    await service.decide(JORDAN, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 2)) });

    const removed = await service.removeAll(ALICE);
    assert.equal(removed.ok === true && removed.data.status, 'empty');
    assert.deepEqual(filesOf(root!, ALICE), []);
    assert.deepEqual(foldersOf(root!, ALICE), []);
    assert.equal(await repository.find(TEST_GUILD, ALICE), null);
    assert.equal(await service.ownFile(ALICE, '0'), null);
    const list = await service.reviewList(JORDAN);
    assert.deepEqual(list.ok === true && list.data.members.map(member => member.userId), [BOB]);
    assert.equal(filesOf(root!, BOB).length, 1);
    assert.ok(logs.some(entry => entry.includes('a supprimé ses photos (2)')));
    assert.equal((await service.removeAll(ALICE)).ok, true);
  }));

test('stockage non configuré : dépôt fermé avec un message clair, rien n’est écrit', () =>
  withHarness(
    async ({ service, repository }) => {
      const view = await service.view(ALICE);
      assert.equal(view.storage, 'unavailable');
      const upload = await service.upload(ALICE, '0', photo('alice-0'));
      assert.equal(upload.ok === false && upload.status, 503);
      assert.match(upload.ok === false ? upload.error : '', /pas encore ouvert/);
      assert.equal(await repository.find(TEST_GUILD, ALICE), null);
    },
    { root: null },
  ));

test('dépôt et validation sans aucune date de naissance ni condition d’âge', () =>
  withHarness(async ({ service, repository }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    await service.upload(ALICE, '1', photo('alice-1'));
    const approved = await service.decide(JORDAN, ALICE, { decision: 'approve', ...(await seenByJordan(repository, 2)) });
    assert.equal(approved.ok === true && approved.data.status, 'approved');
    const stored = JSON.stringify(await repository.find(TEST_GUILD, ALICE));
    assert.doesNotMatch(stored, /birth|minor|naissance|âge/i);
    assert.doesNotMatch(JSON.stringify(approved), /birth|minor|naissance|âge/i);
  }));

test('dossier au pseudo Discord : homonymes séparés, renommage sans doublon, photos toujours gérables', () =>
  withHarness(
    async ({ service, root, pseudos }) => {
      await service.upload(ALICE, '0', photo('alice-0'));
      await service.upload(BOB, '0', photo('bob-0'));
      assert.deepEqual(readdirSync(root!).sort(), [`eloise-l__${ALICE}`, `eloise-l__${BOB}`]);

      pseudos[ALICE] = 'Zoé 🧗 / Sommet';
      assert.equal((await service.ownFile(ALICE, '0'))?.toString(), 'photo-alice-0');
      await service.upload(ALICE, '1', photo('alice-1'));
      assert.deepEqual(foldersOf(root!, ALICE), [`zoe-sommet__${ALICE}`]);
      assert.equal((await service.ownFile(ALICE, '0'))?.toString(), 'photo-alice-0');

      await service.upload(ALICE, '0', photo('alice-0-bis'));
      assert.equal(filesOf(root!, ALICE).length, 2);
      const list = await service.reviewList(JORDAN);
      assert.deepEqual(list.ok === true && list.data.members.map(member => member.displayName).sort(), ['Zoé 🧗 / Sommet', 'Éloïse L.']);

      await service.removeAll(ALICE);
      assert.deepEqual(foldersOf(root!, ALICE), []);
      assert.equal(filesOf(root!, BOB).length, 1);
    },
    { pseudos: { [ALICE]: 'Éloïse L.', [BOB]: 'Éloïse L.' } },
  ));

test('deux envois simultanés du même membre : le second est refusé', () =>
  withHarness(async ({ service }) => {
    const [first, second] = await Promise.all([service.upload(ALICE, '0', photo('alice-0')), service.upload(ALICE, '1', photo('alice-1'))]);
    assert.equal(first.ok, true);
    assert.equal(second.ok === false && second.status, 429);
  }));

test('une fiche recréée après suppression n’hérite pas d’une décision prise sur l’ancienne', () =>
  withHarness(async ({ service, repository }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    await service.upload(ALICE, '1', photo('alice-1'));
    const shown = await seenByJordan(repository, 2);

    await service.removeAll(ALICE);
    await service.upload(ALICE, '0', photo('alice-0-bis'));
    await service.upload(ALICE, '1', photo('alice-1-bis'));
    assert.equal((await repository.find(TEST_GUILD, ALICE))?.revision, 2);

    const stale = await service.decide(JORDAN, ALICE, { decision: 'approve', ...shown });
    assert.equal(stale.ok === false && stale.status, 409);
    assert.equal((await service.view(ALICE)).status, 'pending');
    const missing = await service.decide(JORDAN, ALICE, { decision: 'approve', revision: 2 });
    assert.equal(missing.ok === false && missing.status, 400);
  }));

test('« Supprimer mes photos » est refusé tant qu’un envoi est en cours : la photo envoyée ne réapparaît pas après coup', async () => {
  let release!: () => void;
  const decoding = new Promise<void>(resolve => (release = resolve));
  await withHarness(
    async ({ service, repository }) => {
      const upload = service.upload(ALICE, '0', photo('alice-0'));
      await new Promise(resolve => setImmediate(resolve));
      const removed = await service.removeAll(ALICE);
      assert.equal(removed.ok === false && removed.status, 429);

      release();
      assert.equal((await upload).ok, true);
      assert.equal((await service.removeAll(ALICE)).ok, true);
      assert.equal(await repository.find(TEST_GUILD, ALICE), null);
      assert.equal(await service.ownFile(ALICE, '0'), null);
    },
    { sanitize: async data => decoding.then(() => acceptingSanitizer(data)) },
  );
});

test('ménage : un fichier écrit sans fiche (crash) est effacé après le délai de grâce', () =>
  withHarness(async ({ service, repository, storage, root }) => {
    await service.upload(ALICE, '0', photo('alice-0'));
    const orphan = await storage.write(ALICE, 'Alice', Buffer.from('photo-crash'));
    assert.equal(await sweepOrphanPhotos(repository, storage, new Date()), 0);

    const old = new Date(Date.now() - 3_600_000);
    utimesSync(path.join(root!, `alice__${ALICE}`, `${orphan}.jpg`), old, old);
    assert.equal(await sweepOrphanPhotos(repository, storage, new Date()), 1);
    assert.equal(filesOf(root!, ALICE).length, 1);
    assert.equal((await service.ownFile(ALICE, '0'))?.toString(), 'photo-alice-0');
  }));
