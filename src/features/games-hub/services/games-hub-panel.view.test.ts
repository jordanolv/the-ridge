import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { buttonsOf, samplePanelData, textsOf } from '../testing/games-hub-fakes';
import { parseGamesHubButtonId } from '../games-hub-ids';
import { gamesHubPanel, todayLines, weekProgramLines } from './games-hub-panel.view';

test('le programme barre les jours passés, met en avant le jour même et affiche les jours de repos', () => {
  const lines = weekProgramLines(samplePanelData());
  assert.equal(lines.length, 7);
  assert.equal(lines[0], '-# ~~Lundi~~');
  assert.equal(lines[1], '-# ~~Mardi~~');
  assert.equal(lines[2], "▶️ **Mercredi — aujourd'hui** · 💰 Juste Prix · 12h");
  assert.equal(lines[3], "**Jeudi** · 🏔️ L'Avalanche · inscriptions jusqu'à 13h");
  assert.equal(lines[5], '**Samedi** · *repos*');
});

test('la section du jour donne le jeu du midi et le créneau du quiz', () => {
  assert.deepEqual(todayLines(samplePanelData()), ['💰 Juste Prix · 12h', '❓ Quiz du jour · 13h, réponses à 22h']);
  assert.deepEqual(todayLines(samplePanelData({ today: '2026-12-19', quiz: { enabled: false, postHour: 13, revealHour: 22 } })), [
    '😴 Pas de jeu du midi aujourd’hui',
  ]);
});

test('le panneau tient sur une ligne de 4 boutons éphémères, sans bouton Activity', () => {
  const panel = gamesHubPanel(samplePanelData());
  const json = panel.toJSON();
  const rows = json.components.filter(component => component.type === ComponentType.ActionRow);
  assert.equal(rows.length, 1);
  const buttons = buttonsOf(panel);
  assert.deepEqual(buttons.map(button => button.label), ['Gagnants', 'Réponses du quiz', 'FAQ / Règles', 'Notifications']);
  assert.ok(buttons.length <= 5);
  for (const button of buttons) {
    assert.ok(button.custom_id.length <= 100);
    assert.ok(parseGamesHubButtonId(button.custom_id), `${button.custom_id} doit être un bouton du salon des jeux`);
  }
  assert.ok(!buttons.some(button => button.custom_id.startsWith('activity:')));
});

test('le panneau affiche le vrai planning de la semaine', () => {
  const text = textsOf(gamesHubPanel(samplePanelData()));
  assert.match(text, /Les Jeux du Refuge/);
  assert.match(text, /Programme de la semaine/);
  assert.match(text, /Vendredi\*\* · 🎯 Bingo · 12h/);
  assert.match(text, /Dimanche\*\* · 🧩 Énigme · 12h/);
});

test('les identifiants de boutons inconnus sont ignorés', () => {
  assert.equal(parseGamesHubButtonId('games-hub:winners'), 'winners');
  assert.equal(parseGamesHubButtonId('games-hub:quiz'), 'quiz');
  assert.equal(parseGamesHubButtonId('games-hub:inconnu'), null);
  assert.equal(parseGamesHubButtonId('refuge:action:daily'), null);
});

test('avec la bannière, elle ouvre le panneau, une seule fois, avant le titre', () => {
  const json = gamesHubPanel(samplePanelData(), { name: 'jeux-abc.jpg', data: Buffer.from('jpg') }).toJSON();
  const [banner, title] = json.components;
  assert.ok(banner.type === ComponentType.MediaGallery);
  assert.equal(banner.items.length, 1);
  assert.equal(banner.items[0].media.url, 'attachment://jeux-abc.jpg');
  assert.ok(banner.items[0].description);
  assert.ok(title.type === ComponentType.TextDisplay && title.content.startsWith('## 🕹️'));
  assert.equal(json.components.filter(component => component.type === ComponentType.MediaGallery).length, 1);
  assert.ok(!gamesHubPanel(samplePanelData()).toJSON().components.some(component => component.type === ComponentType.MediaGallery));
});
