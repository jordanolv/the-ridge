import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EmbedBuilder } from 'discord.js';
import infos from '../data/infos.json';
import { bannerFile } from '../../../shared/discord/banners';
import { sectionBanner, sectionMessage, separateImageMessage } from './send-embeds';

type Section = (typeof infos.embeds)[number] & { bannerId?: string };
const sections = infos.embeds as Section[];

test('quatre sections ouvrent sur leur bannière, les soirées restent sans visuel', () => {
  assert.deepEqual(
    sections.map(section => section.bannerId ?? null),
    ['bienvenue', 'reglement', 'roles', 'gaming', null],
  );
});

test('la bannière part dans un embed image séparé, en pièce jointe, avant le texte de la section', () => {
  const [welcome] = sections;
  const banner = sectionBanner(welcome, true);
  assert.equal(banner?.name, bannerFile('bienvenue').name);
  const message = separateImageMessage(welcome, banner)!;
  const [embed] = message.embeds as EmbedBuilder[];
  assert.equal(embed.data.image?.url, `attachment://${banner!.name}`);
  assert.equal(embed.data.color, 0x8ad3f4);
  assert.deepEqual(message.files?.map(file => (file as { name: string }).name), [banner!.name]);
});

test('sans « Joindre des fichiers » ou sans bannière, rien n’est envoyé avant le texte', () => {
  for (const section of sections) {
    assert.equal(sectionBanner(section, false), null);
    assert.equal(separateImageMessage(section, sectionBanner(section, false)), null);
  }
  assert.equal(sectionBanner({ ...sections[4], bannerId: 'inconnue' }, true), null);
});

test('une image par URL garde son embed séparé, comme avant', () => {
  const message = separateImageMessage({ ...sections[4], image: 'https://exemple.test/a.png', imageColor: '#ffffff' }, null)!;
  assert.equal((message.embeds as EmbedBuilder[])[0].data.image?.url, 'https://exemple.test/a.png');
  assert.equal(message.files, undefined);
});

test('le texte de chaque section reste celui d’avant : titre et description marqués, couleur, sans bannière', () => {
  const message = sectionMessage(sections[0], 'The Ridge');
  const [embed] = message.embeds as EmbedBuilder[];
  assert.equal(embed.data.title, '🌄 The Ridge');
  assert.match(embed.data.description ?? '', /^Bienvenue dans notre communauté/);
  assert.equal(embed.data.color, 0x8ad3f4);
  assert.equal(message.files, undefined);
});
