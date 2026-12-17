import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlaylistRank } from '../rl-ranks.types';
import { freshestRanks, rankRoleFor, rankRolePlan, roleChanges, serverStandings } from './ranking.rules';

const rank = (playlist: PlaylistRank['playlist'], tier: number, mmr: number, division = 0): PlaylistRank => ({ playlist, tier, division, mmr, matches: 0, winStreak: 0 });
const BINDINGS = [{ group: 'gold' as const, roleId: 'r-gold' }, { group: 'diamond' as const, roleId: 'r-diamond' }];

test('le classement garde les classés de chaque mode, du plus haut rank au plus bas', () => {
  const standings = serverStandings([
    { discordId: '1', epicName: 'A', ranks: [rank('duel', 10, 650), rank('doubles', 0, 900)] },
    { discordId: '2', epicName: 'B', ranks: [rank('duel', 10, 660, 1), rank('doubles', 14, 1000)] },
    { discordId: '3', epicName: 'C', ranks: [rank('duel', 22, 1900)] },
  ], 2);
  assert.deepEqual(standings.map((s) => [s.playlist, s.rows.map((r) => r.discordId)]), [['duel', ['3', '2']], ['doubles', ['2']], ['standard', []]]);
});

test('le rôle suit le meilleur rank des trois modes, et rien sans rôle associé', () => {
  assert.equal(rankRoleFor([rank('duel', 8, 500), rank('doubles', 14, 1000)], BINDINGS), 'r-diamond');
  assert.equal(rankRoleFor([rank('duel', 11, 700)], BINDINGS), null);
  assert.equal(rankRoleFor([rank('duel', 0, 700)], BINDINGS), null);
  assert.deepEqual([...rankRolePlan([{ discordId: '1', epicName: 'A', ranks: [rank('duel', 7, 500)] }], BINDINGS)], [['1', ['r-gold']]]);
});

test('les changements de rôle ne touchent que les rôles de rank gérés', () => {
  assert.deepEqual(roleChanges(['other', 'r-gold'], ['r-diamond'], ['r-gold', 'r-diamond']), { add: ['r-diamond'], remove: ['r-gold'] });
  assert.deepEqual(roleChanges(['other', 'r-gold'], ['r-gold'], ['r-gold', 'r-diamond']), { add: [], remove: [] });
  assert.deepEqual(roleChanges(['other', 'r-gold'], [], ['r-gold', 'r-diamond']), { add: [], remove: ['r-gold'] });
});

test('les ranks connus retiennent le relevé le plus récent, base ou cache', () => {
  const old = { takenAt: 100, wins: 1, mvps: 1, ranks: [] };
  const fresh = { takenAt: 200, ranks: [] };
  assert.equal(freshestRanks(null, undefined), null);
  assert.deepEqual(freshestRanks(old, undefined), { takenAt: 100, ranks: [] });
  assert.equal(freshestRanks(old, fresh), fresh);
  assert.deepEqual(freshestRanks({ ...old, takenAt: 300 }, fresh), { takenAt: 300, ranks: [] });
});
