import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Guild, MessageCreateOptions } from 'discord.js';
import { ASTRONAUT_SKIN, IRON_MAN_SKIN } from '../../../shared/ascension/skins';
import { SHOP_ITEMS } from '../catalog';
import { ShopAnnouncement } from '../models/shop-announcement.model';
import { INITIAL_KEYS } from '../repositories/shop-announcement.repository';
import { renderSkinDuoPreview, renderSkinPreview } from './shop-announcement.renderer';
import { ShopAnnouncementService } from './shop-announcement.service';
import { announcementView } from './shop-announcement.view';

const now = new Date('2026-01-01T00:00:00Z');
const iron = SHOP_ITEMS.find(item => item.ascensionSkin === 'iron-man')!;
const astronaut = SHOP_ITEMS.find(item => item.ascensionSkin === 'astronaute')!;

function fixture(options?: { record?: (message: ShopAnnouncement) => Promise<void> }) {
  const known = new Set(INITIAL_KEYS);
  const records: ShopAnnouncement[] = [];
  const sent: MessageCreateOptions[] = [];
  const warnings: string[] = [];
  const removed: string[] = [];
  let locked = false;
  const channel = {
    guildId: 'guild', isSendable: () => true,
    async send(payload: MessageCreateOptions) {
      sent.push(payload);
      return { id: String(sent.length) };
    },
  };
  const rest = { async delete(path: string) { removed.push(path); } };
  const guild = { id: 'guild', channels: { fetch: async () => channel }, client: { rest } } as unknown as Guild;
  const service = new ShopAnnouncementService({
    async claim() {
      if (locked) return null;
      locked = true;
      return [...known];
    },
    async record(message) {
      if (options?.record) return options.record(message);
      records.push(message);
    },
    async finish(_, __, keys) { keys.forEach(key => known.add(key)); locked = false; },
  }, message => warnings.push(message), 0);
  const publish = (channelId: string | null = 'panel', items = SHOP_ITEMS) => service.publish(guild, channelId, items, now);
  return { service, publish, known, sent, records, warnings, channel, rest, removed };
}

test('premier lancement concurrent puis redémarrage : les deux skins, une fois', async () => {
  const { publish, records, sent } = fixture();
  await Promise.all([publish(), publish()]);
  await publish();
  assert.equal(sent.length, 1);
  assert.deepEqual(records[0].itemKeys, ['ascension-skin:iron-man', 'ascension-skin:astronaute']);
  assert.deepEqual(sent[0].allowedMentions, { parse: [] });
  assert.equal(sent[0].flags, undefined);
  assert.equal(sent[0].content, undefined);
  assert.equal(sent[0].files?.length, 1);
  assert.equal(sent[0].embeds?.length, 1);
  assert.equal(sent[0].embeds?.[0].data.image?.url, 'attachment://skins-iron-man-astronaute.png');
  assert.equal(sent[0].embeds?.[0].data.title, '🛒 Nouveautés en boutique');
  assert.ok(JSON.stringify(sent[0].components).includes('activity:open:shop'));
});

test('Iron Man déjà annoncé : seul l’Astronaute est annoncé', async () => {
  const { publish, known, records, sent } = fixture();
  known.add('ascension-skin:iron-man');
  await publish();
  assert.deepEqual(records[0].itemKeys, ['ascension-skin:astronaute']);
  assert.equal(sent[0].files?.length, 1);
  assert.equal(sent[0].embeds?.[0].data.image?.url, 'attachment://skin-astronaute.png');
  assert.equal(sent[0].embeds?.[0].data.title, '🛒 Nouveauté en boutique');
});

test('nouveau skin avec le même id et location regroupés, article à venir ignoré', async () => {
  const { publish, records, sent } = fixture();
  await publish();
  const next = [...SHOP_ITEMS, { ...iron, ascensionSkin: 'glace' },
    { ...SHOP_ITEMS[0], id: 'location' }, { ...iron, ascensionSkin: 'feu', soon: true }];
  await publish('panel', next);
  await publish('panel', next);
  assert.equal(sent.length, 2);
  assert.deepEqual(records[1].itemKeys, ['ascension-skin:glace', 'location']);
  assert.equal(sent[1].content, undefined);
  assert.equal(sent[1].embeds?.length, 0);
});

test('salon absent ou envoi refusé : réessai possible', async () => {
  const { publish, channel, known, warnings } = fixture();
  await publish(null);
  const send = channel.send;
  channel.send = async () => { throw new Error('Missing Permissions'); };
  await publish();
  assert.equal(warnings.length, 2);
  assert.deepEqual([...known], INITIAL_KEYS);
  channel.send = send;
  await publish();
  assert.ok(known.has('ascension-skin:iron-man'));
});

test('annonce jamais supprimée automatiquement, pas d’échéance enregistrée', async () => {
  const { service, publish, records, removed } = fixture();
  await publish();
  assert.equal('expire' in service, false);
  assert.equal('expiresAt' in records[0], false);
  assert.deepEqual(removed, []);
});

for (const [skin, item] of [[IRON_MAN_SKIN, iron], [ASTRONAUT_SKIN, astronaut]] as const) {
  test(`aperçu PNG ${skin.name} 1080 × 540`, () => {
    const png = renderSkinPreview(skin, item.price);
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 540);
    assert.ok(png.length > 10_000);
  });
}

test('aperçu PNG duo Iron Man + Astronaute 1080 × 540, différent de chaque aperçu seul', () => {
  const duo = renderSkinDuoPreview([{ skin: IRON_MAN_SKIN, price: iron.price }, { skin: ASTRONAUT_SKIN, price: astronaut.price }]);
  assert.equal(duo.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(duo.readUInt32BE(16), 1080);
  assert.equal(duo.readUInt32BE(20), 540);
  assert.ok(!duo.equals(renderSkinPreview(IRON_MAN_SKIN, iron.price)));
  assert.ok(!duo.equals(renderSkinPreview(ASTRONAUT_SKIN, astronaut.price)));
});

test('titre « Nouveauté(s) en boutique » sur le premier embed uniquement, deux skins par image', () => {
  const single = announcementView([iron]);
  assert.equal(single.embeds?.length, 1);
  assert.equal(single.embeds?.[0].data.title, '🛒 Nouveauté en boutique');

  const duo = announcementView([iron, astronaut]);
  assert.equal(duo.embeds?.length, 1);
  assert.equal(duo.files?.length, 1);
  assert.equal(duo.embeds?.[0].data.title, '🛒 Nouveautés en boutique');

  const trio = announcementView([iron, astronaut, { ...iron, id: 'skin-3' }]);
  assert.deepEqual(trio.embeds?.map(embed => embed.data.image?.url), ['attachment://skins-iron-man-astronaute.png', 'attachment://skin-iron-man.png']);
  assert.equal(trio.embeds?.[0].data.title, '🛒 Nouveautés en boutique');
  assert.equal(trio.embeds?.[1].data.title, undefined);
});

test('record transitoire retenté puis succès', async () => {
  let attempts = 0;
  const saved: ShopAnnouncement[] = [];
  const { publish, known, warnings } = fixture({
    async record(message) {
      attempts++;
      if (attempts < 3) throw new Error('mongo blip');
      saved.push(message);
    },
  });
  await publish();
  assert.equal(attempts, 3);
  assert.equal(saved.length, 1);
  assert.equal(warnings.length, 0);
  assert.ok(known.has('ascension-skin:iron-man'));
});

test('record en échec persistant journalise messageId et salon', async () => {
  let attempts = 0;
  const { publish, known, warnings } = fixture({
    async record() {
      attempts++;
      throw new Error('mongo down');
    },
  });
  await publish();
  assert.equal(attempts, 3);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /salon panel/);
  assert.match(warnings[0], /annonce boutique 1 envoyée mais non enregistrée/);
  assert.ok(!known.has('ascension-skin:iron-man'));
});
