import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder } from 'discord.js';
import { StoredTournament, TournamentSlot } from '../rocket-league.types';
import { rlHarness } from '../testing/rl-fakes';
import { slotKey } from './schedule.rules';
import { tournamentComponents } from './rl-views';

const NOW = 1_797_400_000;
const MIN = 60;

function slot(title: string, startTime: number, secondChance: boolean): TournamentSlot {
  const mode = title.replace(/^\dv\d /, '');
  return { key: slotKey(startTime, mode, 2), startTime, title, mode, teamSize: 2, secondChanceTime: secondChance ? startTime + 15 * MIN : null };
}

function render(tournament: StoredTournament) {
  const json = (tournamentComponents(tournament)[0] as ContainerBuilder).toJSON() as {
    components: { content?: string; components?: { custom_id: string; label: string }[] }[];
  };
  return {
    text: json.components.map((component) => component.content ?? '').join('\n'),
    buttons: json.components.flatMap((component) => component.components ?? []),
  };
}

test('l annonce de test copie le prochain tournoi en [TEST] sans toucher au vrai', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN, true)]);
  const [real] = h.tournaments.docs;

  const result = await h.services.tests.announce();
  assert.deepEqual(result, { outcome: 'posted', title: '[TEST] 2v2 Soccar', basedOn: '2v2 Soccar', fictiveSecondChance: false });

  const [posted] = h.discord.posts;
  assert.equal(posted.channelId, 'tournaments-channel');
  assert.equal(posted.tournament.test, true);
  assert.deepEqual([posted.tournament.startTime, posted.tournament.secondChanceTime], [real.startTime, real.secondChanceTime]);
  const { text, buttons } = render(posted.tournament);
  assert.match(text, /\[TEST\] 2v2 Soccar/);
  assert.match(text, /Message de test/);
  assert.match(text, /<@&rl-role>/);
  assert.match(text, /rôle est affiché mais pas notifié/);
  assert.doesNotMatch(text, /fictive/);
  assert.deepEqual(buttons.map((button) => [button.label, button.custom_id]), [
    ['Je participe', `rl:tournament:join:test-${posted.tournament.id}`],
    ['Seconde chance', `rl:tournament:second:test-${posted.tournament.id}`],
    ['Me désinscrire', `rl:tournament:leave:test-${posted.tournament.id}`],
  ]);

  assert.equal(h.tournaments.docs.length, 1);
  assert.equal(real.announcedAt, null);
  h.clock.nowS = real.startTime - 30 * MIN;
  assert.deepEqual(await h.services.tournaments.tick(), { announced: 1 });
  assert.equal(h.discord.posts[1].tournament.title, '2v2 Soccar');
});

test('sans seconde chance réelle, la copie de test en ajoute une fictive', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('1v1 Hoops', NOW + 60 * MIN, false)]);
  const result = await h.services.tests.announce();
  assert.ok(result.outcome === 'posted' && result.fictiveSecondChance);
  const [{ tournament }] = h.discord.posts;
  assert.equal(tournament.secondChanceTime, tournament.startTime + 15 * MIN);
  assert.match(render(tournament).text, /Seconde chance \*\*fictive\*\*/);
  assert.equal(render(tournament).buttons.length, 3);
});

test('sans tournoi en base, un tournoi factice marqué TEST', async () => {
  const h = rlHarness({ nowS: NOW });
  const result = await h.services.tests.announce();
  assert.deepEqual(result, { outcome: 'posted', title: '[TEST] 2v2 Soccar', basedOn: null, fictiveSecondChance: true });
  assert.equal(h.discord.posts[0].tournament.startTime, NOW + 60 * MIN);
});

test('les inscriptions de test restent à part et une nouvelle annonce de test les purge', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN, true)]);
  const [real] = h.tournaments.docs;
  await h.services.tests.announce();
  const testId = h.discord.posts[0].tournament.id;

  const joined = await h.services.tournaments.register(`test-${testId}`, 'alice', 'join');
  assert.ok('tournament' in joined && joined.tournament.test);
  await h.services.tournaments.register(`test-${testId}`, 'bob', 'second');
  assert.deepEqual(real.participants, []);
  assert.deepEqual(real.secondChanceParticipants, []);
  assert.deepEqual(h.testTournaments.docs[0].participants, ['alice']);

  await h.services.tests.announce();
  const fresh = h.testTournaments.docs;
  assert.equal(fresh.length, 1);
  assert.deepEqual([fresh[0].participants, fresh[0].secondChanceParticipants], [[], []]);
});

test('sans salon des annonces, rien n est posté', async () => {
  const h = rlHarness({ nowS: NOW, settings: { channelId: null } });
  assert.deepEqual(await h.services.tests.announce(), { outcome: 'no-channel' });
  assert.equal(h.discord.posts.length, 0);
});
