import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import TcgIllustrationFileModel from '../models/tcg-illustration-file.model';
import TcgIllustrationItemModel from '../models/tcg-illustration-item.model';
import TcgIllustrationLotModel from '../models/tcg-illustration-lot.model';
import TcgIllustrationStudioModel from '../models/tcg-illustration-studio.model';
import TcgIllustrationSubjectModel from '../models/tcg-illustration-subject.model';
import TcgIllustrationSubmissionModel from '../models/tcg-illustration-submission.model';
import { TcgIllustrationBatchesService, TCG_ILLUSTRATION_POLL_MS } from '../services/tcg-illustration-batches.service';
import { TcgIllustrationStudioService } from '../services/tcg-illustration-studio.service';
import { TCG_ILLUSTRATION_CONSENT_VERSION } from '../tcg-illustration.types';
import { FakeIllustrationProvider, FAKE_PHOTO, fakeIllustrationImages, MemoryIllustrationCards } from '../testing/tcg-illustration-fakes';
import { TcgIllustrationRepository } from './tcg-illustration.repository';

const MONGO_URI = process.env.MONGODB_TEST_URI;
const GUILD = 'guilde-fictive';
const MEMBER = '200000000000000002';
const MODELS = [TcgIllustrationFileModel, TcgIllustrationItemModel, TcgIllustrationLotModel, TcgIllustrationStudioModel, TcgIllustrationSubjectModel, TcgIllustrationSubmissionModel];

function world() {
  let now = Date.now();
  const clock = () => new Date(now);
  const provider = new FakeIllustrationProvider();
  const studio = new TcgIllustrationStudioService({ store: TcgIllustrationRepository, provider, images: fakeIllustrationImages, cards: new MemoryIllustrationCards(), now: clock, warn: async () => undefined });
  const batches = new TcgIllustrationBatchesService({
    store: TcgIllustrationRepository,
    provider,
    images: fakeIllustrationImages,
    newId: () => new Types.ObjectId().toHexString(),
    now: clock,
    warn: async () => undefined,
  });
  return { provider, studio, batches, advance: (ms: number) => (now += ms) };
}

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (result.ok === false) assert.fail(result.error);
  return result.data;
};

describe('atelier d’illustrations sur une vraie Mongo', { skip: MONGO_URI ? false : 'MONGODB_TEST_URI absent' }, () => {
  before(async () => {
    await mongoose.connect(MONGO_URI!, { dbName: `the-ridge-test-tcg-illustrations-${process.pid}` });
    await Promise.all(MODELS.map(model => model.init()));
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all(MODELS.map(model => model.deleteMany({})));
  });

  test('photos plafonnées en base, lot unique par clé, envoi et relevé sans doublon après une réponse perdue', async () => {
    const w = world();
    unwrap(await w.studio.saveSubject(GUILD, 'admin', { memberId: MEMBER, displayName: 'Membre fictif', consent: true, consentVersion: TCG_ILLUSTRATION_CONSENT_VERSION }));
    const uploads = await Promise.all([1, 2, 3, 4, 5, 6].map(() => w.studio.addPhoto(GUILD, MEMBER, FAKE_PHOTO)));
    assert.equal(uploads.filter(upload => upload.ok).length, 4);
    assert.equal((await TcgIllustrationSubjectModel.findOne({ guildId: GUILD, memberId: MEMBER }).lean())!.photoIds.length, 4);
    assert.equal(await TcgIllustrationFileModel.countDocuments({ kind: 'photo' }), 4, 'les photos refusées ne restent pas en base');

    const plan = { kind: 'full', memberIds: [MEMBER], sceneIds: ['camp-de-base'], rarities: ['legendary', 'epic'], framings: ['fullArt'], variants: 1 };
    const estimate = unwrap(await w.studio.estimate(GUILD, plan));
    const input = { requestId: 'demande-mongo-1', plan, confirm: true, expectedTotalUsd: estimate.totalUsd };
    const [first, second] = await Promise.all([w.studio.createLot(GUILD, 'admin', input), w.studio.createLot(GUILD, 'admin', input)]);
    assert.equal(unwrap(first).lot.id, unwrap(second).lot.id);
    assert.equal(await TcgIllustrationLotModel.countDocuments(), 1);
    assert.equal(await TcgIllustrationItemModel.countDocuments(), 2);

    const sentKeys = () => w.provider.created.flatMap(batch => batch.requests.map(request => request.key));
    w.provider.loseNextCreateResponse = true;
    await Promise.all([w.batches.tick(), w.batches.tick()]);
    assert.equal(sentKeys().length, 2, 'deux passages simultanés : chaque image envoyée une fois');
    assert.equal(new Set(sentKeys()).size, 2);
    w.advance(TCG_ILLUSTRATION_POLL_MS);
    await w.batches.tick();
    assert.equal(sentKeys().length, 2, 'la création perdue est retrouvée par son nom');
    for (const name of w.provider.batches.keys()) w.provider.finish(name);
    w.advance(TCG_ILLUSTRATION_POLL_MS);
    await Promise.all([w.batches.tick(), w.batches.tick()]);

    const lot = unwrap(await w.studio.lot(GUILD, unwrap(first).lot.id));
    assert.deepEqual(lot.items.map(item => item.status), ['ready', 'ready']);
    assert.equal(await TcgIllustrationFileModel.countDocuments({ kind: 'candidate' }), 2);
    assert.ok((await TcgIllustrationSubmissionModel.find().lean()).every(submission => submission.state === 'collected'));

    const removed = unwrap(await w.studio.removeSubject(GUILD, MEMBER));
    assert.equal(removed.photosDeleted, 4);
    assert.equal(await TcgIllustrationFileModel.countDocuments(), 0);
  });
});
