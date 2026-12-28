import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TakumiRankImages } from './rl-rank.renderer';
import {
  emptyLeaderboard, emptyPodium, emptyRankCard, longLeaderboard, longPodium, longRankCard, sampleLeaderboard, samplePodium, sampleRankCard,
} from '../testing/rl-rank-samples';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('la carte de rank, le classement et le podium se rendent en PNG, noms longs et états vides compris', async () => {
  const empty = { ...sampleRankCard(), ranks: [], totals: { wins: null, mvps: null } };
  const images = await Promise.all([
    TakumiRankImages.rankCard(sampleRankCard()),
    TakumiRankImages.rankCard(empty),
    TakumiRankImages.leaderboard(sampleLeaderboard()),
    TakumiRankImages.leaderboard({ linkedCount: 0, playlists: sampleLeaderboard().playlists.map((p) => ({ ...p, rows: [] })) }),
    TakumiRankImages.podium(samplePodium()),
    TakumiRankImages.podium(samplePodium(true)),
    TakumiRankImages.rankCard(longRankCard()),
    TakumiRankImages.rankCard(emptyRankCard()),
    TakumiRankImages.leaderboard(longLeaderboard()),
    TakumiRankImages.leaderboard(emptyLeaderboard()),
    TakumiRankImages.podium(longPodium()),
    TakumiRankImages.podium(emptyPodium()),
  ]);
  for (const png of images) assert.deepEqual(png.subarray(0, 8), PNG_SIGNATURE);
});
