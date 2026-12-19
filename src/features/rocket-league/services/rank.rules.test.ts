import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestRank, displayedMmr, divisionLabel, observedRanks, playlistRanks, rankLabel, tierInfo } from './rank.rules';

test('les tiers Prime donnent le bon rank, valeurs inattendues comprises', () => {
  assert.equal(tierInfo(0).label, 'Non classé');
  assert.equal(tierInfo(1).label, 'Bronze I');
  assert.equal(tierInfo(3).label, 'Bronze III');
  assert.equal(tierInfo(4).label, 'Argent I');
  assert.equal(tierInfo(8).label, 'Or II');
  assert.equal(tierInfo(10).label, 'Platine I');
  assert.equal(tierInfo(15).label, 'Diamant III');
  assert.equal(tierInfo(16).label, 'Champion I');
  assert.equal(tierInfo(21).label, 'Grand Champion III');
  assert.equal(tierInfo(22).label, 'Supersonic Legend');
  assert.equal(tierInfo(22).group?.id, 'supersonic-legend');
  assert.equal(tierInfo(23).label, 'Rang inconnu (23)');
  assert.equal(tierInfo(23).group, null);
  assert.equal(tierInfo(-1).group, null);
});

test('les divisions brutes 0 à 3 deviennent I à IV, sans division pour Non classé et SSL', () => {
  assert.equal(divisionLabel({ tier: 8, division: 0 }), 'Division I');
  assert.equal(divisionLabel({ tier: 8, division: 3 }), 'Division IV');
  assert.equal(divisionLabel({ tier: 8, division: 7 }), 'Division (7)');
  assert.equal(divisionLabel({ tier: 0, division: 0 }), null);
  assert.equal(divisionLabel({ tier: 22, division: 0 }), null);
  assert.equal(rankLabel({ tier: 8, division: 1 }), 'Or II · Div. II');
});

test('le MMR affiché se déduit du Mu renvoyé par Prime', () => {
  assert.equal(displayedMmr(30.1461), 703);
  assert.equal(displayedMmr(27.2965), 646);
});

test('seuls Duel, Doubles et Standard sont gardés, un mode absent reste absent', () => {
  const ranks = playlistRanks([
    { Playlist: 0, Tier: 0, Division: 0, MMR: 31 },
    { Playlist: 11, Tier: 10, Division: 3, MMR: 30.1461, MatchesPlayed: 0, WinStreak: -1 },
    { Playlist: 13, Tier: 9, Division: 3, MMR: 27.1177 },
    { Playlist: 27, Tier: 7, Division: 2, MMR: 20 },
  ]);
  assert.deepEqual(ranks.map((r) => r.playlist), ['doubles', 'standard']);
  assert.deepEqual(ranks[0], { playlist: 'doubles', tier: 10, division: 3, mmr: 703, matches: 0, winStreak: -1 });
  assert.deepEqual(playlistRanks(null), []);
});

test('le meilleur rank compare tier, division puis MMR, et ignore les non classés', () => {
  const rank = (playlist: 'duel' | 'doubles' | 'standard', tier: number, division: number, mmr: number) => ({ playlist, tier, division, mmr, matches: 0, winStreak: 0 });
  assert.equal(bestRank([rank('duel', 10, 1, 646), rank('doubles', 10, 3, 703), rank('standard', 9, 3, 642)])?.playlist, 'doubles');
  assert.equal(bestRank([rank('duel', 0, 0, 900), rank('doubles', 2, 0, 250)])?.playlist, 'doubles');
  assert.equal(bestRank([rank('duel', 0, 0, 900)]), null);
  assert.equal(bestRank([rank('duel', 23, 0, 2000), rank('doubles', 5, 0, 400)])?.playlist, 'doubles');
});

test('les ranks transmis à la Vie du serveur ignorent la division et les playlists non classées', () => {
  const rank = (playlist: 'duel' | 'doubles' | 'standard', tier: number, division: number) => ({ playlist, tier, division, mmr: 1000, matches: 0, winStreak: 0 });
  assert.deepEqual(observedRanks([rank('doubles', 16, 0), rank('duel', 0, 0), rank('standard', 15, 3)]), [
    { playlist: 'doubles', playlistLabel: 'Doubles', tier: 16, label: 'Champion I', color: '#a463f5' },
    { playlist: 'standard', playlistLabel: 'Standard', tier: 15, label: 'Diamant III', color: '#4b8ef7' },
  ]);
  assert.deepEqual(observedRanks([rank('doubles', 16, 3)]), observedRanks([rank('doubles', 16, 0)]));
});
