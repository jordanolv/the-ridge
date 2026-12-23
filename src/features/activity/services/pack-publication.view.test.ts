import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { activityViews } from '../activity-view-catalog';
import { parseLaunchButtonId } from '../activity-views';
import { reservedRecord, type PackOpeningRecord } from './pack-opening.store';
import { isPublicationOf, packPublication, publicationFileName, publicationTag } from './pack-publication.view';

const opening: PackOpeningRecord = {
  ...reservedRecord({ openingId: '0123456789abcdef01234567', userId: '444444444444444444', guildId: 'g', requestId: 'r-1', tier: 'falaise', createdAt: new Date(1_000) }),
  state: 'opened',
  cards: [
    { mountainId: 'V%C3%A9suve', rarity: 'common', isDuplicate: true, fragmentsGained: 2, expeditionsAwarded: 0 },
    { mountainId: 'Mont_Fuji', rarity: 'rare', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 },
    { mountainId: 'Everest', rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 1 },
  ],
};

interface Json {
  type: number;
  content?: string;
  custom_id?: string;
  label?: string;
  components?: Json[];
  items?: { media: { url: string } }[];
}

const flatten = (node: Json): Json[] => [node, ...(node.components ?? []).flatMap(flatten)];

test('la publication nomme le membre, le pack et chaque carte avec sa rareté et son statut', () => {
  const json = packPublication(opening, true).toJSON() as Json;
  const nodes = flatten(json);
  const text = nodes.flatMap(node => (node.content ? [node.content] : [])).join('\n');

  assert.match(text, /<@444444444444444444>/);
  assert.match(text, /Pack Falaise/);
  assert.match(text, /\*\*Vésuve\*\*.* · Commune · 🔁 Doublon · \+2 🧩/);
  assert.match(text, /\*\*Mont Fuji\*\*.* · Rare · ✨ Nouvelle/);
  assert.match(text, /\*\*Everest\*\*.* · Légendaire · ✨ Nouvelle · 🗺️ \+1 expédition/);
  assert.match(text, /2 nouvelles sur 3/);

  const gallery = nodes.find(node => node.type === ComponentType.MediaGallery);
  assert.equal(gallery?.items?.[0].media.url, `attachment://${publicationFileName(opening)}`);
});

test('deux boutons persistants : mes packs pour qui clique, la collection du membre qui a ouvert', () => {
  const buttons = flatten(packPublication(opening, false).toJSON() as Json).filter(node => node.type === ComponentType.Button);

  assert.deepEqual(
    buttons.map(button => [button.label, parseLaunchButtonId(button.custom_id!, activityViews())]),
    [
      ['Ouvrir mes packs', { view: 'peak-hunters', params: { section: 'packs' } }],
      ['Voir sa collection', { view: 'peak-hunters', params: { section: 'collection', user: '444444444444444444' } }],
    ],
  );
  assert.deepEqual(
    buttons.map(button => button.custom_id),
    ['activity:open:packs', 'activity:open:collection?user=444444444444444444'],
    'les identifiants courts restent : le Refuge s’en sert pour ne pas doubler ces boutons',
  );
  assert.ok(!flatten(packPublication(opening, false).toJSON() as Json).some(node => node.type === ComponentType.MediaGallery));
});

test('un message déjà posté se reconnaît à son image, ou à défaut à son repère d’ouverture', () => {
  const text = flatten(packPublication(opening, false).toJSON() as Json)
    .flatMap(node => (node.content ? [node.content] : []))
    .join('\n');
  const posted = { authorId: 'bot', createdAt: 2_000, attachmentNames: [publicationFileName(opening)], text: '' };

  assert.equal(isPublicationOf(posted, opening, 'bot'), true);
  assert.equal(isPublicationOf({ ...posted, attachmentNames: [], text }, opening, 'bot'), true);
  assert.equal(isPublicationOf({ ...posted, attachmentNames: [], text: text.replace(publicationTag(opening), '') }, opening, 'bot'), false);
  assert.equal(isPublicationOf({ ...posted, attachmentNames: ['pack-autre.webp'], text }, opening, 'bot'), false);
  assert.equal(isPublicationOf({ ...posted, authorId: 'quelqu-un' }, opening, 'bot'), false);
  assert.equal(isPublicationOf({ ...posted, createdAt: 500 }, opening, 'bot'), false);
  assert.equal(isPublicationOf({ ...posted, attachmentNames: ['pack-autre.webp'], text: text.replace('Everest', 'K2') }, opening, 'bot'), false);
});

test('repli sans image : deux packs identiques du même joueur ouverts avant publication restent distincts', () => {
  const first: PackOpeningRecord = { ...opening, openingId: 'o1', createdAt: new Date(1_000) };
  const second: PackOpeningRecord = { ...opening, openingId: 'o10', createdAt: new Date(1_500) };

  const textOf = (record: PackOpeningRecord) =>
    flatten(packPublication(record, false).toJSON() as Json)
      .flatMap(node => (node.content ? [node.content] : []))
      .join('\n');

  const firstMessage = { authorId: 'bot', createdAt: 2_000, attachmentNames: [], text: textOf(first) };
  const secondMessage = { authorId: 'bot', createdAt: 2_100, attachmentNames: [], text: textOf(second) };

  assert.equal(isPublicationOf(firstMessage, first, 'bot'), true);
  assert.equal(isPublicationOf(firstMessage, second, 'bot'), false);
  assert.equal(isPublicationOf(secondMessage, second, 'bot'), true);
  assert.equal(isPublicationOf(secondMessage, first, 'bot'), false);
});
