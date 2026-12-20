import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { DEFAULT_BRANDING, getBranding, getCurrencyEmojiName, getOwnerDiscordId } from './branding';
import { getInstanceFeatures, isActivityHost, isRocketLeagueEnabled, parseFeatureFlag } from './features';
import { customEmoji, loadCustomEmojis, resetCustomEmojis } from '../discord/custom-emojis';
import { emojis } from '../../utils/emojis';
import { EXPEDITION_TIER_CONFIG, RARITY_CONFIG } from '../../features/peak-hunters/constants/peak-hunters.constants';
import { SHOP_ITEMS } from '../../features/shop/catalog';

afterEach(() => {
  resetCustomEmojis();
});

test('getBranding renvoie exactement les valeurs par défaut de The Ridge sans surcharge .env', () => {
  assert.deepEqual(getBranding({}), DEFAULT_BRANDING);
  assert.deepEqual(getBranding({ BOT_BRAND_NAME: '   ', CURRENCY_SYMBOL: '' }), DEFAULT_BRANDING);
  assert.equal(getCurrencyEmojiName({}), 'ridgecoin');
});

test('getBranding applique les surcharges .env et trim les espaces', () => {
  const branding = getBranding({
    BOT_BRAND_NAME: '  Camp Alpha  ',
    BOT_DISPLAY_NAME: 'Alphy',
    REFUGE_DEFAULT_NAME: 'Le Campement',
    CURRENCY_NAME: 'Étoiles',
    CURRENCY_SYMBOL: 'ET',
    CURRENCY_EMOJI_NAME: 'starcoin',
  });

  assert.deepEqual(branding, {
    brandName: 'Camp Alpha',
    displayName: 'Alphy',
    refugeDefaultName: 'Le Campement',
    currencyName: 'Étoiles',
    currencySymbol: 'ET',
  });
  assert.equal(getCurrencyEmojiName({ CURRENCY_EMOJI_NAME: ' starcoin ' }), 'starcoin');
});

test('getOwnerDiscordId accepte OWNER_DISCORD_ID et OWNER_ID', () => {
  assert.equal(getOwnerDiscordId({}), undefined);
  assert.equal(getOwnerDiscordId({ OWNER_ID: '12345' }), '12345');
  assert.equal(getOwnerDiscordId({ OWNER_DISCORD_ID: '67890' }), '67890');
  assert.equal(getOwnerDiscordId({ OWNER_DISCORD_ID: '67890', OWNER_ID: '12345' }), '67890');
});

test('FEATURE_ROCKET_LEAGUE vaut true par défaut et se désactive sur false / 0 / off / no', () => {
  assert.equal(isRocketLeagueEnabled({}), true);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: '' }), true);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: 'true' }), true);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: '1' }), true);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: 'false' }), false);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: 'FALSE' }), false);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: '0' }), false);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: 'off' }), false);
  assert.equal(isRocketLeagueEnabled({ FEATURE_ROCKET_LEAGUE: 'no' }), false);
  assert.equal(parseFeatureFlag('invalide', true), true);
  assert.deepEqual(getInstanceFeatures({ FEATURE_ROCKET_LEAGUE: 'false' }), { rocketLeague: false });
});

test('isActivityHost reconnaît activity* par défaut et ACTIVITY_HOST configuré', () => {
  assert.equal(isActivityHost('activity.theridge.fr', {}), true);
  assert.equal(isActivityHost('activity-staging.theridge.fr', {}), true);
  assert.equal(isActivityHost('theridge.fr', {}), false);
  assert.equal(isActivityHost('camp.exemple.fr', { ACTIVITY_HOST: 'camp.exemple.fr' }), true);
  assert.equal(isActivityHost('CAMP.EXEMPLE.FR', { ACTIVITY_HOST: 'hub.test.fr, camp.exemple.fr' }), true);
  assert.equal(isActivityHost('admin.exemple.fr', { ACTIVITY_HOST: 'camp.exemple.fr' }), false);
});

test('loadCustomEmojis résout les émotes d’application et de guilde avec repli Unicode propre', async () => {
  assert.equal(emojis.levelUp, '⬆️');
  assert.equal(RARITY_CONFIG.common.emoji, '⬜');
  assert.equal(EXPEDITION_TIER_CONFIG.sentier.emoji, '🥾');
  assert.equal(SHOP_ITEMS.find(item => item.id === 'pack-sentier')?.emoji, '🥾');

  const fakeClient = {
    guilds: {
      cache: new Map([
        [
          'guild-1',
          {
            emojis: {
              cache: new Map([['e1', { name: 'lvlUp', toString: () => '<a:lvlUp:9001>' }]]),
            },
          },
        ],
      ]),
    },
    application: {
      emojis: {
        fetch: async () =>
          new Map([
            ['a1', { name: 'iconcommon', toString: () => '<:iconcommon:9002>' }],
            ['a2', { name: 'sentierTier', toString: () => '<:sentierTier:9003>' }],
          ]),
      },
    },
  };

  const savedGuildId = process.env.GUILD_ID;
  process.env.GUILD_ID = 'guild-1';
  try {
    await loadCustomEmojis(fakeClient as any);
  } finally {
    if (savedGuildId === undefined) delete process.env.GUILD_ID;
    else process.env.GUILD_ID = savedGuildId;
  }

  assert.equal(customEmoji('lvlUp', '⬆️'), '<a:lvlUp:9001>');
  assert.equal(emojis.levelUp, '<a:lvlUp:9001>');
  assert.equal(RARITY_CONFIG.common.emoji, '<:iconcommon:9002>');
  assert.equal(EXPEDITION_TIER_CONFIG.sentier.emoji, '<:sentierTier:9003>');
  assert.equal(SHOP_ITEMS.find(item => item.id === 'pack-sentier')?.emoji, '<:sentierTier:9003>');
  assert.equal(RARITY_CONFIG.rare.emoji, '🟦');
});
