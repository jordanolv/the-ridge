import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakePanelMessages, fakeLivePanel, panelText } from '../../../../shared/discord/testing/fake-panel-messages';
import { buildJustePrixPanel, participantsInOrder, rankGuesses } from './juste-prix-panel';

const ENDS = new Date('2026-12-21T20:00:00Z');
const snowflake = (i: number) => `${348000000000000000n + BigInt(i)}`;
const guessAt = (value: number, minute: number) => ({ value, at: new Date(Date.UTC(2026, 11, 21, 12, minute)) });

test('participations puis révélation : un seul message édité en place, propositions secrètes jusqu’au résultat', async () => {
  const messages = new FakePanelMessages();
  const spawnId = await messages.post('jeux', buildJustePrixPanel({ phase: 'open', endsAt: ENDS, participants: [] }));
  const panel = fakeLivePanel(messages, spawnId);

  const guesses: Record<string, { value: number; at: Date }> = {};
  const plays: [string, number][] = [['111', 742], ['222', 500], ['333', 690]];
  for (const [i, [userId, value]] of plays.entries()) {
    guesses[userId] = guessAt(value, i);
    await panel.refresh(async () => buildJustePrixPanel({ phase: 'open', endsAt: ENDS, participants: participantsInOrder(guesses) }));
  }

  const live = panelText(messages.edits.at(-1)!.panel);
  assert.match(live, /Participants \(3\)/);
  assert.match(live, /<@111> · <@222> · <@333>/);
  for (const [, value] of plays) assert.ok(!live.includes(`**${value}**`), `la proposition ${value} fuite avant la révélation`);

  await panel.finish(async () => buildJustePrixPanel({ phase: 'finished', target: 700, ranking: rankGuesses(guesses, 700), rewardSummary: '🎒' }));

  assert.equal(messages.posts.length, 1, 'aucun message public en plus du panneau');
  assert.ok(messages.edits.every((e) => e.messageId === spawnId));
  const final = panelText(messages.edits.at(-1)!.panel);
  assert.match(final, /JUSTE PRIX — RÉSULTAT/);
  assert.match(final, /Le nombre mystère était \*\*700\*\*/);
  assert.match(final, /🥇 <@333> — \*\*690\*\* \(à 10 près\)/);
  assert.match(final, /2 autres participants repartent/);

  const crowd = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [snowflake(i), guessAt(i + 1, i % 60)]));
  const crowded = panelText(buildJustePrixPanel({ phase: 'open', endsAt: ENDS, participants: participantsInOrder(crowd) }));
  assert.match(crowded, /Participants \(400\)/);
  assert.match(crowded, /… et \*\*340\*\* autres/);
  assert.ok(crowded.length < 4000);
});
