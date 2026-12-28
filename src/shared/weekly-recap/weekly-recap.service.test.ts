import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { lastWeekContainer, type LastWeekRecap } from './weekly-recap.service';

const RECAP: LastWeekRecap = {
  guildName: 'The Ridge',
  lastMonday: new Date('2026-12-21T00:00:00Z'),
  lastSunday: new Date('2026-12-27T00:00:00Z'),
  activityLines: ['🥇 <@1> — **12 000** pts'],
  championLines: ['🥇 <@2> — **3** victoires · 🎯🎯💰'],
  wins: 5,
  banner: null,
};

test('la bannière des champions ouvre le premier bloc du récap, une seule fois', () => {
  const json = lastWeekContainer({ ...RECAP, banner: { name: 'champions-abc.jpg', data: Buffer.from('jpg') } }).toJSON();
  const [banner, title] = json.components;
  assert.ok(banner.type === ComponentType.MediaGallery && banner.items[0].media.url === 'attachment://champions-abc.jpg');
  assert.ok(title.type === ComponentType.TextDisplay && title.content.startsWith('# 🗞️ La semaine passée sur The Ridge'));
  assert.equal(json.components.filter(component => component.type === ComponentType.MediaGallery).length, 1);
});

test('sans bannière (fichiers refusés ou image illisible), le récap reste identique', () => {
  const json = lastWeekContainer(RECAP).toJSON();
  assert.ok(!json.components.some(component => component.type === ComponentType.MediaGallery));
  assert.match(JSON.stringify(json), /Champions des jeux[\s\S]*5 parties remportées/);
});
