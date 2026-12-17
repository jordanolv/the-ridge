import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RlRankSettings } from '../rl-ranks.types';
import { rankSettingsPatch } from './rank-settings.rules';

const CURRENT: RlRankSettings = {
  podiumEnabled: false, podiumChannelId: null, podiumMinWins: 5,
  podiumRewards: { wins: [15, 10, 5], mmr: [30, 20, 10], mvp: [30, 20, 10] },
  rankRolesEnabled: false, rankRoles: [],
};

test('le dashboard ne peut enregistrer que des réglages bornés et des rôles valides', () => {
  const patch = rankSettingsPatch({
    podiumEnabled: true,
    podiumChannelId: '123456789012345678',
    podiumMinWins: 500,
    podiumRewards: { wins: [99, 1, 2], mmr: [1, 2, 3], mvp: [4, 5, 6] },
    rankRoles: [
      { group: 'gold', roleId: '111111111111111111' },
      { group: 'inconnu', roleId: '222222222222222222' },
      { group: 'diamond', roleId: '@everyone' },
      { group: 'bronze', roleId: '333333333333333333' },
    ],
  }, CURRENT);
  assert.deepEqual(patch, {
    podiumEnabled: true,
    podiumChannelId: '123456789012345678',
    podiumMinWins: 50,
    podiumRewards: { wins: [50, 1, 2], mmr: [1, 2, 3], mvp: [4, 5, 6] },
    rankRoles: [{ group: 'bronze', roleId: '333333333333333333' }, { group: 'gold', roleId: '111111111111111111' }],
  });
});

test('un champ absent ne change rien', () => {
  assert.deepEqual(rankSettingsPatch({ enabled: true }, CURRENT), {});
  assert.deepEqual(rankSettingsPatch({ podiumChannelId: '' }, CURRENT), { podiumChannelId: null });
});
