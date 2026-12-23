import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import ChristmasGiftClaimModel from '../models/christmas-gift-claim.model';
import { ChristmasGiftClaimRepository } from './christmas-gift.repository';

const originals = { create: ChristmasGiftClaimModel.create, findOne: ChristmasGiftClaimModel.findOne };
after(() => Object.assign(ChristmasGiftClaimModel, originals));

test('la réservation repose sur un index unique serveur + membre + année', () => {
  const unique = ChristmasGiftClaimModel.schema.indexes().find(([, options]) => options?.unique);
  assert.deepEqual(unique?.[0], { guildId: 1, userId: 1, year: 1 });
});

test('un doublon refusé par l’index rend la réservation existante, sans en créer une seconde', async () => {
  const existing = {
    _id: 'abc',
    guildId: 'g',
    userId: 'ada',
    year: 2026,
    tier: 'genereux',
    rewards: { money: 150, packs: { falaise: 2, sommet: 1 }, tickets: { falaise: 2, sommet: 1 } },
    claimedAt: new Date('2026-12-25T08:00:00Z'),
    grantedSteps: ['money'],
    settledAt: null,
    announcedAt: null,
  };
  Object.assign(ChristmasGiftClaimModel, {
    create: async () => {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    },
    findOne: () => ({ lean: async () => existing }),
  });

  const { created, claim } = await ChristmasGiftClaimRepository.reserve({
    guildId: 'g',
    userId: 'ada',
    year: 2026,
    tier: 'jackpot',
    rewards: { money: 1000, packs: { falaise: 3, sommet: 6 }, tickets: { falaise: 5, sommet: 6 } },
    claimedAt: new Date(),
  });
  assert.equal(created, false);
  assert.equal(claim.id, 'abc');
  assert.equal(claim.tier, 'genereux');
  assert.deepEqual(claim.grantedSteps, ['money']);
});
