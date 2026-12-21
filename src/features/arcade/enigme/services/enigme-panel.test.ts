import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakePanelMessages, fakeLivePanel, panelText } from '../../../../shared/discord/testing/fake-panel-messages';
import type { Riddle, Solver } from '../models/enigme-state.model';
import { buildEnigmePanel, chronosButtonId, hiddenChronos, type EnigmeFinishedView } from './enigme-panel';
import { ENIGME_REVEAL_BUTTON_ID } from '../constants/enigme.constants';

const STARTED = new Date('2026-12-21T11:00:00Z');
const ENDS = new Date('2026-12-21T20:00:00Z');
const riddle: Riddle = { type: 'devinette', question: 'Plus j’en ai, moins je pèse ?', answers: ['Trous'], hint: 'Gruyère' };
const solver = (userId: string, seconds: number, usedHint = false): Solver => ({
  userId,
  at: new Date(STARTED.getTime() + seconds * 1000),
  durationMs: seconds * 1000,
  usedHint,
});
const snowflake = (i: number) => `${348000000000000000n + BigInt(i)}`;

test('solveurs en direct sans spoiler puis révélation dans le même conteneur', async () => {
  const messages = new FakePanelMessages();
  const spawnId = await messages.post('jeux', buildEnigmePanel({ phase: 'open', riddle, endsAt: ENDS, startedAt: STARTED, solvers: [] }));
  const panel = fakeLivePanel(messages, spawnId);

  const solvers: Solver[] = [];
  for (const s of [solver('aaa', 300), solver('bbb', 40, true), solver('ccc', 90), solver('ddd', 60), solver('eee', 500)]) {
    solvers.push(s);
    await panel.refresh(async () => buildEnigmePanel({ phase: 'open', riddle, endsAt: ENDS, startedAt: STARTED, solvers: [...solvers] }));
  }

  const live = panelText(messages.edits.at(-1)!.panel);
  assert.match(live, /Ont trouvé \(5\)/);
  assert.match(live, /🥇 <@ddd>\\n🥈 <@ccc>\\n🥉 <@aaa>\\n💡 <@bbb> · 🧠 <@eee>/);
  assert.ok(!live.includes('Trous'), 'la réponse fuite avant la révélation');
  assert.ok(!live.includes(riddle.question), 'la question reste scellée');
  assert.ok(!/\d+ (min|s)\b/.test(live), 'les chronos restent secrets');
  assert.ok(live.includes(ENIGME_REVEAL_BUTTON_ID));

  const view: EnigmeFinishedView = { phase: 'finished', riddle, startedAt: STARTED, solvers, triedCount: 7, podiumRewardSummaries: ['🎒', '', ''] };
  await panel.finish(async () => buildEnigmePanel(view));

  assert.equal(messages.posts.length, 1, 'aucun message public en plus du panneau');
  assert.ok(messages.edits.every((e) => e.messageId === spawnId));
  const final = panelText(messages.edits.at(-1)!.panel);
  assert.match(final, /ÉNIGME — TERMINÉE/);
  assert.match(final, /La réponse était : \*\*Trous\*\*/);
  assert.match(final, /🥇 <@ddd> · 1 min 00 s · \+40/);
  assert.match(final, /2 autres ont trouvé/);
  assert.ok(!final.includes(ENIGME_REVEAL_BUTTON_ID));
  assert.ok(!final.includes('enigme:chronos:'), 'pas de bouton chronos quand tout tient dans le message');

  const crowd = Array.from({ length: 500 }, (_, i) => solver(snowflake(i), 30 + i, i % 5 === 0));
  const crowded: EnigmeFinishedView = { ...view, solvers: crowd, triedCount: 600, chronosKey: '42' };
  const crowdedText = panelText(buildEnigmePanel(crowded));
  assert.ok(hiddenChronos(crowded).length > 0);
  assert.ok(crowdedText.includes(chronosButtonId('42')));
  const texts = buildEnigmePanel(crowded).toJSON().components
    .filter((c) => 'content' in c)
    .map((c) => (c as { content: string }).content);
  assert.ok(texts.join('').length <= 4000, `${texts.join('').length} caractères`);
});
