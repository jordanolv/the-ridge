import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAME_HOURS, weekDays, weekScheduleFooter, weekScheduleLines } from './arcade-schedule.service';

const MONDAY = weekDays(new Date('2026-12-21T12:00:00Z'));

test('planning du lundi : aucun lien vers les anciens fils, le salon des jeux en pied', () => {
  const lines = weekScheduleLines(MONDAY, { [MONDAY[0]]: 'bingo', [MONDAY[1]]: 'enigme' }, MONDAY[0]);
  const footer = weekScheduleFooter('123456789012345678');

  assert.equal(lines[0], `**Lundi**  ·  **🎯 Bingo**  ·  ${GAME_HOURS.bingo}`);
  assert.ok(lines.every(line => !line.includes('<#')));
  assert.equal(footer, 'Un jeu par jour, rendez-vous dans <#123456789012345678>');
  assert.ok(!footer.includes('forum'));
});

test('sans salon des jeux, le pied ne mentionne aucun salon', () => {
  assert.equal(weekScheduleFooter(null), 'Un jeu par jour');
});
