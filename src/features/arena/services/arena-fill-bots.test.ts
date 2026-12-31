import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLaunchDefaults } from '../arena-settings';
import { fitFormat, FORMAT_PRESETS, validateFormat } from '../formats/format.rules';
import type { FormatConfig } from '../formats/format.types';
import { planFormat, podiumSize } from '../formats/phases';
import { disciplineHarness } from '../testing/arena-fakes';
import { duelDiscipline } from '../testing/duel.module';
import { ArenaAdminService } from './arena-admin.service';
import { awardsMessage, drawMessage, trackerMessage } from './arena-channel.views';
import { awardsOf } from './arena-lifecycle.service';
import { calendarMessages, matchDays } from './arena-matchday.views';
import { rewardsLine } from './arena.views';
import { allMatchViews, editionView, leaderboards } from './arena-view';

const preset = (id: string) => FORMAT_PRESETS.find(candidate => candidate.id === id)!.format;
const single: FormatConfig = { ...preset('groups-single'), phases: preset('groups-single').phases.slice(1) };
const viewer = { userId: '1', antiSpoiler: false, revealed: new Set<string>() };
const harness = () => disciplineHarness({ discipline: duelDiscipline });

test('remplissage activé par défaut, y compris pour un ancien lancement', async () => {
  const h = harness();
  const admin = new ArenaAdminService({ ...h, now: () => new Date('2026-12-24') });
  const { fillBots, ...input } = h.settings.settings.defaults;
  assert.equal(fillBots, true);
  assert.equal(readLaunchDefaults(input, duelDiscipline, h.settings.settings.defaults).fillBots, true);
  assert.equal(readLaunchDefaults({ ...input, fillBots: false }, duelDiscipline, h.settings.settings.defaults).fillBots, false);
  assert.equal((await admin.launch({ ...input, fillBots: 'false' })).ok, false);
  const launched = await admin.launch(input);
  assert.ok(launched.ok && launched.edition.fillBots);
  const member = { id: '1', displayName: 'Un' };
  await h.player.saveProfile(member, { power: 5 });
  await h.player.register(member, 'join');
  assert.equal(await h.lifecycle.forceNext(), 'draw');
  const drawn = (await h.editions.latest())!;
  assert.equal(drawn.entrants.filter(e => e.isBot).length, input.size - 1);
});

async function draw(count: number, format: FormatConfig) {
  const h = harness();
  const admin = new ArenaAdminService({ ...h, now: () => new Date('2026-12-24') });
  const launched = await admin.launch({ ...h.settings.settings.defaults, size: 16, format, fillBots: false });
  assert.ok(launched.ok && !launched.edition.fillBots);
  const open = (await h.editions.latest())!;
  assert.doesNotMatch(JSON.stringify(trackerMessage(open, duelDiscipline, false)), /complétés par des bots/);
  for (let i = 1; i <= count; i++) {
    const member = { id: String(i), displayName: `Joueur ${i}` };
    await h.player.saveProfile(member, { power: 5 });
    assert.ok((await h.player.register(member, 'join')).ok);
  }
  assert.equal(await h.lifecycle.forceNext(), count < 2 ? 'cancelled' : 'draw');
  return { ...h, admin, edition: (await h.editions.latest())! };
}

for (const count of [0, 1]) {
  test(`sans bots, ${count} inscrit : annulation sans versement`, async () => {
    const { edition, announcer, prizes, lifecycle } = await draw(count, single);
    assert.equal(edition.status, 'cancelled');
    assert.ok(edition.finishedAt);
    assert.equal(edition.rewardsPaidAt, null);
    assert.equal(announcer.calls.at(-1)?.kind, 'cancelled');
    assert.equal(await lifecycle.forceNext(), 'idle');
    assert.deepEqual(prizes.awards, []);
  });
}

const cases: [number, FormatConfig, number?][] = [
  [4, preset('league-playoffs'), 2], [5, preset('swiss-double'), 3],
  [13, preset('swiss-double')], [13, preset('groups-single')], [13, single], [13, preset('league')],
  [9, preset('groups-single')], [5, preset('groups-single')], [4, preset('groups-double')],
  [3, preset('groups-single')], [3, preset('swiss-double')], [2, preset('groups-single')], [2, preset('swiss-double')],
];

for (const [count, format, places = Math.min(count, 4)] of cases) {
  test(`sans bots, ${count}/16 en ${format.phases.map(p => p.kind).join(' → ')} jusqu’au palmarès`, async () => {
    const { edition, admin, settings, lifecycle, editions, prizes } = await draw(count, format);
    assert.equal(settings.settings.defaults.size, 16);
    assert.equal(settings.settings.defaults.fillBots, false);
    assert.equal(edition.entrants.length, count);
    assert.ok(edition.entrants.every(e => !e.isBot));
    assert.equal(validateFormat(edition.format, count).ok, true);
    assert.deepEqual(edition.format.tiebreaks, format.tiebreaks);
    if (count === 13) assert.deepEqual(edition.format, format);
    if (count === 9) assert.deepEqual(edition.format, fitFormat(format, count));
    if (count === 3) assert.deepEqual(edition.format.phases, format.phases.slice(-1));
    if (count === 2) {
      assert.equal(edition.matches.length, 1);
      assert.equal(edition.matches[0].bestOf, 5);
    }
    const board = editionView(edition, duelDiscipline, viewer);
    const current = (await admin.view()).current!;
    assert.equal(board.fillBots, false);
    assert.equal(board.size, count);
    assert.equal(current.size, count);
    assert.equal(podiumSize(board), places);
    assert.equal(podiumSize(current), places);
    const rewards = rewardsLine(edition);
    if (places === 2) assert.doesNotMatch(rewards, /🥉|15/);
    if (places === 3) {
      assert.match(rewards, /🥉 3e [*]{2}15/);
      assert.doesNotMatch(rewards, /4e/);
    }
    assert.deepEqual(current.schedule, board.schedule);
    assert.deepEqual(board.schedule.map(s => s.name), planFormat(edition.format, count).flatMap(p => p.stepNames));
    if (count === 13 && format === single) assert.equal(edition.matches.length, 12);
    if (count === 13 && format === preset('league')) assert.equal(board.schedule.length, 13);
    if (count === 13 && format === preset('swiss-double')) {
      assert.match(JSON.stringify(drawMessage(edition, duelDiscipline)), /exempté/);
      const day = calendarMessages(edition, duelDiscipline, matchDays(edition)[0], viewer);
      assert.equal(JSON.stringify(day).match(/ contre /g)?.length, 6);
      assert.ok(allMatchViews(board).some(m => m.bye && !m.watchable));
    }
    for (const step of board.schedule) assert.equal(await lifecycle.forceNext(), 'round', step.name);
    assert.equal(await lifecycle.forceNext(), 'awards');
    const finished = (await editions.latest())!;
    assert.equal(finished.status, 'finished');
    assert.deepEqual(prizes.awards, awardsOf(finished, duelDiscipline));
    assert.deepEqual(prizes.awards.map(a => a.money), [50, 30, 15, 15].slice(0, places));
    assert.equal(new Set(prizes.awards.map(a => a.userId)).size, prizes.awards.length);
    const { podium } = leaderboards(finished, duelDiscipline, [], viewer);
    const visible = [podium.champion, podium.finalist, podium.third, podium.fourth].slice(0, podiumSize(board));
    assert.deepEqual(visible.map(e => e?.id), prizes.awards.map(a => a.userId));
    if (places < 4) assert.doesNotMatch(JSON.stringify(awardsMessage(finished, duelDiscipline, null)), /4e/);
  });
}
