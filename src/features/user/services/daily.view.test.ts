import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DailyClaimOutcome, DailyStatusSnapshot } from './daily.service';
import { dailyRefusalMessage, dailyRewardEmbed } from './daily.view';

const status: DailyStatusSnapshot = { hasAccount: true, canClaim: false, nextAvailableAt: 1_766_185_200_000, lastClaimedAt: null, totalDailies: 4, streak: 4 };

test('refus du daily : compte absent, ou temps restant avant le prochain', () => {
  assert.match(dailyRefusalMessage({ ok: false, reason: 'no-account', status }), /non trouvé/);
  assert.match(dailyRefusalMessage({ ok: false, reason: 'already-claimed', status }), /<t:1766185200:R>/);
});

test('récompense du daily : argent, XP, expéditions et montagne', () => {
  const outcome: DailyClaimOutcome = {
    ok: true,
    money: 7,
    xp: 60,
    expeditions: { count: 2, tiers: [], summary: '🥾🥾' },
    mountain: {
      mountainId: 'Everest',
      rarity: 'legendary',
      mountainLabel: 'Everest',
      rarityEmoji: '🟡',
      rarityLabel: 'Légendaire',
      image: 'https://res.cloudinary.com/everest.jpg',
      isDuplicate: true,
      fragmentsGained: 3,
      expeditionsAwarded: 0,
      expeditionsSummary: '',
    },
    story: null,
    balance: 120,
    status,
    streakHighlight: null,
  };
  const embed = dailyRewardEmbed(outcome, 'https://cdn/avatar.png').data;
  assert.deepEqual(embed.fields?.map(field => field.name), ['💰 Argent', '⭐ Expérience', '🗺️ Expéditions', '⛰️ Montagne']);
  assert.match(embed.fields?.[2].value ?? '', /\+2 expéditions 🥾🥾/);
  assert.match(embed.fields?.[3].value ?? '', /\+3 fragments 🧩/);
  assert.equal(embed.image?.url, 'https://res.cloudinary.com/everest.jpg');
  assert.equal(embed.footer?.icon_url, 'https://cdn/avatar.png');
});
