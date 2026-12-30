import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStoredSettings } from '../../features/refuge/services/refuge-config.rules';
import { EMPTY_PANEL_STATE, type RefugeSettings } from '../../features/refuge/refuge.types';
import { activityTargetResolver, peakHuntersTargetResolver } from './peak-hunters-channel';

const PANEL = 'salon-le-refuge';

function resolver(
  overrides: Partial<RefugeSettings> = {},
  fallbacks: { collection?: string | null; activity?: string | null } = {},
  panelChannelId: string | null = null,
) {
  const settings = { ...normalizeStoredSettings(undefined), panelChannelId: PANEL, ...overrides };
  return peakHuntersTargetResolver({
    load: async () => ({ settings, panel: { ...EMPTY_PANEL_STATE, channelId: panelChannelId } }),
    fallbacks: {
      collectionChannelId: async () => fallbacks.collection ?? null,
      activityChannelId: async () => fallbacks.activity ?? null,
    },
  })('g');
}

test('le salon collection du Refuge passe en premier', async () => {
  const target = await resolver({ collectionChannelId: 'salon-collection', activityChannelId: 'salon-activite' });
  assert.equal(target.channelId, 'salon-collection');
});

test('sans salon collection, Peak Hunters publie dans le salon activité du Refuge', async () => {
  const target = await resolver({ collectionChannelId: null, activityChannelId: 'salon-activite' });
  assert.equal(target.channelId, 'salon-activite');
});

test('le salon des packs déjà réglé côté Peak Hunters reste prioritaire sur le salon activité', async () => {
  const target = await resolver({ collectionChannelId: null, activityChannelId: 'salon-activite' }, { collection: 'salon-packs' });
  assert.equal(target.channelId, 'salon-packs');
});

test('le salon du panneau du Refuge est sauté même configuré comme salon collection', async () => {
  const target = await resolver({ collectionChannelId: PANEL, activityChannelId: 'salon-activite' });
  assert.equal(target.channelId, 'salon-activite');
});

test('le salon où le panneau est réellement posté est aussi exclu', async () => {
  const target = await resolver({ panelChannelId: null, collectionChannelId: 'panneau-poste', activityChannelId: 'salon-activite' }, {}, 'panneau-poste');
  assert.equal(target.channelId, 'salon-activite');
});

test('si tous les salons candidats sont celui du Refuge, rien n’est publié', async () => {
  const target = await resolver({ collectionChannelId: PANEL, activityChannelId: PANEL }, { collection: PANEL, activity: PANEL });
  assert.equal(target.channelId, null);
});

test('le salon de repli général sert en dernier recours, sauf s’il héberge le panneau', async () => {
  assert.equal((await resolver({}, { activity: 'salon-commandes' })).channelId, 'salon-commandes');
  assert.equal((await resolver({}, { activity: PANEL })).channelId, null);
});

test('le réglage des boutons contextuels accompagne le salon résolu', async () => {
  assert.equal((await resolver({ contextualButtonsEnabled: true })).contextualButtonsEnabled, true);
  assert.equal((await resolver({ contextualButtonsEnabled: false })).contextualButtonsEnabled, false);
});

test('une erreur de lecture d’un repli remonte au lieu de rabattre la publication sur un autre salon', async () => {
  const settings = normalizeStoredSettings(undefined);
  const resolve = peakHuntersTargetResolver({
    load: async () => ({ settings, panel: EMPTY_PANEL_STATE }),
    fallbacks: {
      collectionChannelId: async () => {
        throw new Error('Mongo indisponible');
      },
      activityChannelId: async () => 'salon-activite',
    },
  });
  await assert.rejects(resolve('g'), /Mongo indisponible/);
});

function activityResolver(overrides: Partial<RefugeSettings> = {}, fallback: string | null = null) {
  const settings = { ...normalizeStoredSettings(undefined), panelChannelId: PANEL, ...overrides };
  return activityTargetResolver({
    load: async () => ({ settings, panel: { ...EMPTY_PANEL_STATE, channelId: null } }),
    fallbacks: { collectionChannelId: async () => 'salon-collection', activityChannelId: async () => fallback },
  })('g');
}

test('les ouvertures TCG vont dans le salon activité, jamais dans le salon collection', async () => {
  assert.equal(await activityResolver({ collectionChannelId: 'salon-collection', activityChannelId: 'salon-activite' }), 'salon-activite');
});

test('sans salon activité, le TCG prend le repli, et jamais le salon du panneau', async () => {
  assert.equal(await activityResolver({ activityChannelId: null }, 'commandes'), 'commandes');
  assert.equal(await activityResolver({ activityChannelId: PANEL }, PANEL), null);
});
