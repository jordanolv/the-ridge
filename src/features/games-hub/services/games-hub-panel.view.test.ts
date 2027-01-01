import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { buttonsOf, samplePanelData, textsOf } from '../testing/games-hub-fakes';
import { parseGamesHubButtonId } from '../games-hub-ids';
import type { HubResult } from '../games-hub.types';
import { gamesHubPanel, todayLines, weekProgramLines, withWeekWinners } from './games-hub-panel.view';

test('le programme barre les jours passés, met en avant le jour même et affiche les jours de repos', () => {
  const lines = weekProgramLines(samplePanelData());
  assert.equal(lines.length, 7);
  assert.equal(lines[0], '-# ~~Lundi~~');
  assert.equal(lines[1], '-# ~~Mardi~~');
  assert.equal(lines[2], "▶️ **Mercredi — aujourd'hui** · 💰 Juste Prix · 12h");
  assert.equal(lines[3], "**Jeudi** · 🏔️ L'Avalanche · inscriptions jusqu'à 13h");
  assert.equal(lines[5], '**Samedi** · *repos*');
});

const NOW = new Date('2026-12-16T18:00:00Z');
const win = (game: HubResult['game'], userId: string, at: string, rank = 1): HubResult => ({ game, userId, rank, at: new Date(at) });

const ids = (day: { winners?: { userId: string; rank: number }[] }) => (day.winners ?? []).map(winner => `${winner.rank}:${winner.userId}`);

test('chaque jour prend les gagnants de son jeu, et seulement eux', () => {
  const week = withWeekWinners(
    samplePanelData().week,
    [
      win('bingo', 'ada', '2026-12-14T11:20:00Z'),
      win('bingo', 'eve', '2026-12-07T11:20:00Z'),
      win('enigme', 'cid', '2026-12-15T11:07:00Z', 2),
      win('enigme', 'bob', '2026-12-15T11:05:00Z'),
      win('enigme', 'fay', '2026-12-15T11:09:00Z', 3),
      win('bingo', 'dan', '2026-12-15T11:30:00Z'),
      win('justePrix', 'eve', '2026-12-16T11:40:00Z'),
    ],
    [],
    NOW,
  );
  assert.deepEqual(week.map(ids), [['1:ada'], ['1:bob', '2:cid', '3:fay'], ['1:eve'], [], [], [], []]);
});

test('un même gagnant n’apparaît qu’une fois, à sa meilleure place', () => {
  const [monday, tuesday] = withWeekWinners(
    samplePanelData().week,
    [
      win('bingo', 'ada', '2026-12-14T11:20:00Z'),
      win('bingo', 'ada', '2026-12-14T11:20:00Z'),
      win('bingo', 'bob', '2026-12-14T15:00:00Z'),
      win('enigme', 'cid', '2026-12-15T11:07:00Z', 2),
      win('enigme', 'cid', '2026-12-15T16:00:00Z', 1),
    ],
    [],
    NOW,
  );
  assert.deepEqual(ids(monday), ['1:ada', '1:bob']);
  assert.deepEqual(ids(tuesday), ['1:cid']);
});

test('les gagnants du jour restent cachés tant que la partie n’est pas terminée', () => {
  const results = [win('justePrix', 'eve', '2026-12-16T11:40:00Z')];
  const running = withWeekWinners(samplePanelData().week, results, [{ game: 'justePrix', startedAt: new Date('2026-12-15T23:00:00Z') }], NOW);
  assert.deepEqual(ids(running[2]), []);
  assert.deepEqual(ids(withWeekWinners(samplePanelData().week, results, [], NOW)[2]), ['1:eve']);
});

test('un jour passé nomme ses gagnants hors du texte barré, un jour sans gagnant reste inchangé', () => {
  const data = samplePanelData();
  data.week[0].winners = [{ userId: 'ada', rank: 1 }, { userId: 'bob', rank: 1 }];
  data.week[1].winners = [{ userId: 'bob', rank: 1 }, { userId: 'cid', rank: 2 }, { userId: 'fay', rank: 3 }];
  const lines = weekProgramLines(data);
  assert.equal(lines[0], '-# ~~Lundi~~ · 🎯 Bingo · 🏆 <@ada>, <@bob>');
  assert.equal(lines[1], '-# ~~Mardi~~ · 🧩 Énigme · 🥇 <@bob> · 🥈 <@cid> · 🥉 <@fay>');
  for (const line of lines.slice(0, 2)) assert.doesNotMatch(line.split('~~')[1], /<@/);
  assert.equal(weekProgramLines(samplePanelData())[1], '-# ~~Mardi~~');
});

test('le jour même ne montre que le vainqueur, les jours à venir restent inchangés', () => {
  const data = samplePanelData();
  data.week[2].winners = [{ userId: 'eve', rank: 1 }];
  data.week[5].winners = [{ userId: 'bob', rank: 1 }];
  const lines = weekProgramLines(data);
  assert.equal(lines[2], "▶️ **Mercredi — aujourd'hui** · 💰 Juste Prix · 12h · 🏆 <@eve>");
  assert.equal(lines[3], "**Jeudi** · 🏔️ L'Avalanche · inscriptions jusqu'à 13h");
  assert.equal(lines[5], '**Samedi** · *repos*');
  const podium = samplePanelData({ today: '2026-12-15' });
  podium.week[1].winners = [{ userId: 'bob', rank: 1 }, { userId: 'cid', rank: 2 }];
  assert.equal(weekProgramLines(podium)[1], "▶️ **Mardi — aujourd'hui** · 🧩 Énigme · 12h · 🏆 <@bob>");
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
