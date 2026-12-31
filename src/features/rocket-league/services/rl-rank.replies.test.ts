import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from 'discord.js';
import { rankHarness } from '../testing/rl-rank-fakes';
import type { StoredTournament } from '../rocket-league.types';
import { RlRankCards } from './rl-rank.replies';
import { NO_UPCOMING_TOURNAMENT, UPCOMING_SHOWN_MAX, upcomingTournamentsCard, upcomingTournamentsEmbed } from './rl-views';
import { isFollowedTournament } from './schedule.rules';

const NOW = 1_797_400_000;
const lookup = { guild: null, client: { users: { fetch: async () => ({ displayName: 'Alice' }) } } as unknown as Client };

function tournament(overrides: Partial<StoredTournament> = {}): StoredTournament {
  return {
    id: '675f00000000000000000001',
    key: 'k',
    startTime: NOW + 1800,
    title: '2v2 Soccar',
    mode: 'Soccar',
    teamSize: 2,
    secondChanceTime: null,
    estimated: false,
    participants: [],
    secondChanceParticipants: [],
    announcementChannelId: null,
    announcementMessageId: null,
    announcementRoleId: null,
    announcedAt: null,
    ...overrides,
  };
}

test('carte de rank : membre non lié, désactivé, ou carte prête pour une réponse privée et un écho', async () => {
  const h = rankHarness();
  h.prime.player('acc-alice', 'AliceRL', 45, 210, 88, 14);
  h.links.add('alice', 'acc-alice', null);
  const cards = new RlRankCards(h.services);

  assert.deepEqual(await cards.rank(lookup, 'bob', 'bob'), { status: 'not-linked' });

  const result = await cards.rank(lookup, 'alice', 'alice');
  assert.equal(result.status, 'ok');
  if (result.status !== 'ok') return;
  assert.equal(result.render(true).components?.length, 1);
  assert.equal(result.render(false).components, undefined);
  assert.match(result.render(false).embeds[0].data.title ?? '', /Alice/);

  const disabled = new RlRankCards(rankHarness({ token: null }).services);
  assert.equal((await disabled.rank(lookup, 'alice', 'alice')).status, 'unavailable');
  assert.equal((await disabled.leaderboard('alice')).status, 'unavailable');
});

test('carte du classement RL : rendue sans passer par une commande slash', async () => {
  const h = rankHarness();
  h.prime.player('acc-alice', 'AliceRL', 45, 210, 88, 14);
  h.links.add('alice', 'acc-alice', null);
  const result = await new RlRankCards(h.services).leaderboard('alice');
  assert.equal(result.status, 'ok');
  if (result.status !== 'ok') return;
  const embed = result.render(false).embeds[0].data;
  assert.equal(embed.title, 'Classement Rocket League du serveur');
  assert.match(embed.fields?.find(field => field.value !== 'Personne')?.value ?? '', /^<@alice>\n\*\*[^*]+\*\*\n(Division [IV]+\n)?[\d  ]+ MMR$/, 'rank en gras, division et MMR sur leurs lignes');
});

test('cartes RL : la DA vient du design de carte de celui qui demande, pas du profil affiché', async () => {
  const h = rankHarness();
  h.prime.player('acc-alice', 'AliceRL', 45, 210, 88, 14);
  h.links.add('alice', 'acc-alice', null);
  h.looks.set('bob', '2026');
  const cards = new RlRankCards(h.services);
  const imageOf = (result: Awaited<ReturnType<RlRankCards['rank']>>) =>
    result.status === 'ok' ? result.render(false).files[0]?.attachment?.toString() : null;

  assert.equal(imageOf(await cards.rank(lookup, 'alice', 'bob')), 'rank:2026');
  assert.equal(imageOf(await cards.rank(lookup, 'alice', 'alice')), 'rank:2027');
  assert.equal(imageOf(await cards.leaderboard('bob')), 'leaderboard:2026');
  assert.equal(imageOf(await cards.leaderboard('lecture-impossible')), 'leaderboard:2027');
});

test('tournois suivis : ceux des filtres, plus ceux où des membres sont inscrits', () => {
  const filters = { modes: ['Soccar'], teamSizes: [2] };
  assert.equal(isFollowedTournament(tournament(), filters), true);
  assert.equal(isFollowedTournament(tournament({ mode: 'Hoops' }), filters), false);
  assert.equal(isFollowedTournament(tournament({ mode: 'Hoops', secondChanceParticipants: ['bob'] }), filters), true);
});

test('prochains tournois : inscrits et lien vers l annonce, au plus 5, message clair s il n y en a pas', () => {
  const announced = tournament({ participants: ['alice'], announcementChannelId: '42', announcementMessageId: '43', announcedAt: NOW });
  const embed = upcomingTournamentsEmbed([announced, tournament({ title: '3v3 Hoops' })], '41');
  const description = embed.data.description ?? '';
  assert.match(description, /1 inscrit : <@alice>/);
  assert.match(description, /https:\/\/discord\.com\/channels\/41\/42\/43/);
  assert.match(description, /3v3 Hoops/);

  const many = Array.from({ length: 8 }, (_, index) => tournament({ title: `Tournoi ${index}` }));
  assert.equal((upcomingTournamentsEmbed(many, '41').data.description ?? '').match(/Tournoi \d/g)?.length, UPCOMING_SHOWN_MAX);

  assert.equal(upcomingTournamentsEmbed([], '41').data.description, NO_UPCOMING_TOURNAMENT);
  const deleted = upcomingTournamentsEmbed([{ ...announced, announcementDeleted: true }], '41');
  assert.doesNotMatch(deleted.data.description ?? '', /discord\.com\/channels/);

  const cardText = (tournaments: StoredTournament[]) =>
    ((upcomingTournamentsCard(tournaments, '41').toJSON() as unknown as { components: { content?: string }[] }).components ?? [])
      .filter(block => block.content)
      .map(block => block.content)
      .join('\n');
  const v2 = cardText([announced, tournament({ title: '3v3 Hoops' })]);
  assert.match(v2, /## 🏅 Prochains tournois Rocket League/);
  assert.match(v2, /1 inscrit : <@alice>/);
  assert.match(v2, /https:\/\/discord\.com\/channels\/41\/42\/43/);
  assert.match(v2, /3v3 Hoops/);
  assert.match(cardText([]), new RegExp(NO_UPCOMING_TOURNAMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  const crowded = Array.from({ length: 4 }, (_, index) =>
    tournament({
      title: `2v2 Soccar #${index + 1}`,
      participants: Array.from({ length: 45 }, (_, i) => `1000000000000000${String(i).padStart(2, '0')}`),
      secondChanceParticipants: Array.from({ length: 45 }, (_, i) => `2000000000000000${String(i).padStart(2, '0')}`),
      announcementChannelId: '42',
      announcementMessageId: '43',
      announcedAt: NOW,
    }),
  );
  const totalV2Chars = cardText(crowded).length;
  assert.ok(totalV2Chars <= 3800, `carte V2 trop longue pour Discord (${totalV2Chars} caractères)`);
});
