import { test } from 'node:test';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import assert from 'node:assert/strict';
import { ARCHETYPES, DEFAULT_CAR } from '../modules/rocket-league/rocket-league.rules';
import { kickoffLaunch } from '../testing/arena-fakes';
import { arenaChannelHarness, render, type FakeMessage } from '../testing/arena-channel-fakes';
import { ArenaChannelService } from './arena-channel.service';
import { ArenaRevealService } from './arena-reveal.service';
import { ARENA_DISCUSSION_CHANNEL_NAME, ARENA_INFO_CHANNEL_NAME, parseRevealButtonId, REPLAYS_PER_MESSAGE, REVEAL_DELAY_MS, revealButtonId } from './arena-matchday.views';
import { findDiscipline } from '../disciplines';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import type { AnyDiscipline } from '../discipline';
import { DEFAULT_REWARDS } from '../arena.rules';
import type { FormatConfig } from '../formats/format.types';
import { text } from './arena.views';

type Harness = ReturnType<typeof arenaChannelHarness>;

const SCORE = /\*\*\d+ – \d+\*\*/;
const START = new Date('2026-12-24T10:00:00Z');
const MINUTE = 60_000;

function harnessWith(configure: (harness: Harness) => void = () => {}, layout: 'channel' | 'category' = 'category') {
  const harness = arenaChannelHarness(START, undefined, layout);
  harness.settings.settings.announceChannelId = 'announce';
  configure(harness);
  return harness;
}

async function launchWithPlayers(harness: Harness) {
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  for (const id of ['1', '2', '3']) {
    await harness.player.saveProfile({ id, displayName: `Membre ${id}` }, { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });
    await harness.player.register({ id, displayName: `Membre ${id}` }, 'join');
  }
  return edition;
}

async function runToEnd(harness: Harness) {
  for (let i = 0; i < 14 && (await harness.editions.latest())?.status !== 'finished'; i++) await harness.lifecycle.forceNext();
}

async function playDays(harness: Harness, days: number) {
  for (let day = 0; day < days; day++) {
    const edition = (await harness.editions.latest())!;
    const pending = edition.rounds.filter(round => !round.resolved);
    const dayKey = pending[0]?.resolvesAt.toISOString().slice(0, 10);
    for (const round of pending.filter(candidate => candidate.resolvesAt.toISOString().slice(0, 10) === dayKey)) {
      assert.equal(round.index, (await harness.editions.latest())!.rounds.find(candidate => !candidate.resolved)!.index);
      await harness.lifecycle.forceNext();
    }
  }
}

const channelNamed = (harness: Harness, name: string) => [...harness.gateway.channels.entries()].find(([, channel]) => channel.name === name)?.[0];
const infoId = (harness: Harness) => channelNamed(harness, ARENA_INFO_CHANNEL_NAME)!;
const cards = (harness: Harness, channelId = infoId(harness)) => harness.gateway.in(channelId).filter(message => message.json.includes('## ⚔️ '));
const calendars = (harness: Harness) => harness.gateway.in(infoId(harness)).filter(message => message.json.includes('Programme du'));
const revealIdOf = (message: FakeMessage) => parseRevealButtonId(/"custom_id":"(arena:reveal:[^"]+)"/.exec(message.json)![1])!;
const revealIdsOf = (message: FakeMessage) => [...message.json.matchAll(/"custom_id":"(arena:reveal:[^"]+)"/g)].map(([, id]) => parseRevealButtonId(id)!);
const MATCH_CODE = /\b(?:[JSUL]|[A-H])\d+\.\d+\b|\bBO\d\b/;

function serviceDeps(harness: Harness) {
  return {
    store: harness.channels,
    async resolve(editionId: string) {
      const edition = await harness.editions.byId(editionId);
      return edition ? { edition, discipline: rocketLeague as AnyDiscipline, settings: await harness.settings.get() } : null;
    },
    disciplineOf: (id: string) => findDiscipline(id),
    gateway: harness.gateway,
    now: () => harness.now(),
    warn: (message: string) => void harness.warnings.push(message),
  };
}

const revealService = (harness: Harness) => new ArenaRevealService(serviceDeps(harness));
const restartedService = (harness: Harness) => new ArenaChannelService(serviceDeps(harness));

test('publication : une catégorie par édition, infos en lecture seule et discussion ouverte, sous la catégorie des jeux', async () => {
  const harness = harnessWith();
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));

  const [[categoryId, category]] = [...harness.gateway.createdCategories.entries()];
  assert.deepEqual(category, { name: '🏆 Rocket League #1', anchorId: 'cat-games' });
  const info = harness.gateway.channels.get(infoId(harness))!;
  const discussionId = channelNamed(harness, ARENA_DISCUSSION_CHANNEL_NAME)!;
  assert.deepEqual(info, { name: ARENA_INFO_CHANNEL_NAME, categoryId, access: 'readonly' });
  assert.deepEqual(harness.gateway.channels.get(discussionId), { name: ARENA_DISCUSSION_CHANNEL_NAME, categoryId, access: 'discussion' });

  const record = (await harness.channels.byEdition(edition.id))!;
  assert.equal(record.layout, 'category');
  assert.equal(record.categoryId, categoryId);
  assert.equal(record.discussionId, discussionId);
  assert.match(harness.gateway.in(discussionId)[0].json, new RegExp(`<#${infoId(harness)}>`));
  assert.equal(harness.gateway.in(infoId(harness)).length, 1, 'un seul panneau');
  assert.match(harness.gateway.in('announce')[0].json, new RegExp(`<#${infoId(harness)}>`));
});

test('infos : un seul panneau complet à l’ouverture — introduction, compteur, échéance et trois boutons', async () => {
  const harness = harnessWith();
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  const [panel, ...others] = harness.gateway.in(infoId(harness));
  assert.deepEqual(others, []);
  assert.match(panel.json, /Rocket League · Édition #1/);
  assert.match(panel.json, new RegExp(rocketLeague.texts.pitch.slice(0, 20)));
  assert.match(panel.json, /0 \/ 8/);
  assert.match(panel.json, new RegExp(`clôture <t:${Math.floor(edition.startsAt.getTime() / 1000)}:R>`));
  assert.match(panel.json, new RegExp(rocketLeague.texts.createProfile));
  assert.match(panel.json, /tab=profil/);
  assert.match(panel.json, /tab=tableau/);
  assert.match(panel.json, /tab=classements/);
  assert.equal(harness.gateway.in('announce').length, 1, 'le renvoi du salon des annonces reste');
});

test('reprise après déploiement : une édition dont la carte d’ouverture est déjà partie ne republie rien, le panneau est édité en place', async () => {
  const harness = harnessWith();
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  const [panel] = harness.gateway.in(infoId(harness));
  await harness.channels.update(edition.id, { tracker: { ...(await harness.channels.byEdition(edition.id))!.tracker!, signature: 'ancien rendu' } });
  await restartedService(harness).sync();
  assert.equal(harness.gateway.in(infoId(harness)).length, 1);
  assert.equal(harness.gateway.in('announce').length, 1, 'aucun second renvoi');
  assert.equal(panel.edits, 1);
});

test('panneau publié sans être enregistré (crash, accusé perdu) : la reprise retrouve le message au lieu d’en publier un second', async () => {
  const harness = harnessWith();
  const launched = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  await harness.channels.update(launched.id, { tracker: null });
  await harness.player.saveProfile({ id: '1', displayName: 'Membre 1' }, { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });
  await harness.player.register({ id: '1', displayName: 'Membre 1' }, 'join');
  await restartedService(harness).sync();
  const messages = harness.gateway.in(infoId(harness));
  assert.equal(messages.length, 1);
  assert.match(messages[0].json, /1 \/ 8/);
  const record = (await harness.channels.byEdition((await harness.editions.latest())!.id))!;
  assert.equal(record.tracker?.messageId, messages[0].id);
});

test('la catégorie réglée dans l’admin sert d’ancre à la catégorie de l’édition', async () => {
  const harness = harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, categoryId: 'cat-kickoff' }));
  await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  assert.equal([...harness.gateway.createdCategories.values()][0].anchorId, 'cat-kickoff');
});

test('journée : programme avant, une carte par rencontre sans score à la fin, aucun message par passage', async () => {
  const harness = harnessWith();
  await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  assert.equal(calendars(harness).length, 1, 'le programme de la première journée part avec le tirage');
  assert.equal(cards(harness).length, 0);

  const edition = (await harness.editions.latest())!;
  const firstDay = edition.rounds.filter(round => round.resolvesAt.toISOString().slice(0, 10) === edition.rounds[0].resolvesAt.toISOString().slice(0, 10));
  assert.ok(firstDay.length > 1, 'le format de test joue plusieurs passages par journée');
  await harness.lifecycle.forceNext();
  assert.equal(cards(harness).length, 0, 'rien n’est publié avant la fin de la journée');
  assert.equal(calendars(harness).length, 1);

  for (let i = 1; i < firstDay.length; i++) await harness.lifecycle.forceNext();
  const played = (await harness.editions.latest())!;
  const dayMatches = played.matches.filter(match => firstDay.some(round => round.index === match.step) && !match.bye);
  const posted = cards(harness);
  assert.equal(posted.length, Math.ceil(dayMatches.length / REPLAYS_PER_MESSAGE), 'un message pour les replays de la journée');
  assert.deepEqual(posted.flatMap(card => revealIdsOf(card).map(id => id.matchId)).sort(), dayMatches.map(match => match.id).sort(), 'un bouton de résultat privé par rencontre');
  for (const card of posted) {
    assert.doesNotMatch(card.json, SCORE);
    assert.doesNotMatch(card.json, /Vainqueur :/);
    assert.doesNotMatch(card.json, MATCH_CODE, 'ni code de match ni BO');
    assert.equal((card.json.match(/"label":"Replay"/g) ?? []).length, revealIdsOf(card).length, 'un replay par rencontre');
    assert.equal((card.json.match(/Scores publics/g) ?? []).length, 1, 'un seul rappel de la révélation publique');
    assert.doesNotMatch(card.json, /pronostic|\bparis?\b|\bcotes?\b/i);
  }
  assert.equal(calendars(harness).length, 2, 'le programme de la journée suivante suit les cartes');
  const infoMessages = harness.gateway.in(infoId(harness));
  assert.ok(infoMessages.indexOf(calendars(harness)[1]) > infoMessages.indexOf(posted.at(-1)!));
});

test('programme et cartes ne trahissent aucun qualifié tant que les résultats ne sont pas publics', async () => {
  const harness = harnessWith();
  await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  await playDays(harness, 2);

  const edition = (await harness.editions.latest())!;
  const stepOf = (matchId: string) => edition.matches.find(match => match.id === matchId)!.step;
  const secondDayCards = cards(harness).filter(card => revealIdsOf(card).some(id => stepOf(id.matchId) >= 2));
  assert.ok(secondDayCards.length > 0);
  for (const card of secondDayCards) assert.doesNotMatch(card.json, /<@\d+>|🤖/, 'aucun nom sur une carte dont l’affiche dépend de résultats cachés');
  const laterCalendar = calendars(harness).at(-1)!;
  assert.doesNotMatch(laterCalendar.json, /<@\d+>|🤖/);
  assert.match(laterCalendar.json, /tirées? d’après des résultats encore cachés|Qualifié|Vainqueur|Perdant/);
  assert.doesNotMatch(laterCalendar.json, MATCH_CODE);
});

test('révélation : réponse éphémère avec le score au seul cliqueur, aucune modification publique', async () => {
  const harness = harnessWith();
  const edition = await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  const service = revealService(harness);

  const firstMatch = (await harness.editions.byId(edition.id))!.matches.find(match => match.step === 0 && !match.bye)!;
  assert.match(render([await service.reveal(edition.id, firstMatch.id)]), /pas disponible/, 'pas de résultat avant la publication de la carte');

  await playDays(harness, 1);
  const card = cards(harness)[0];
  const before = harness.gateway.messages.map(message => ({ ...message }));
  const { editionId, matchId } = revealIdOf(card);
  assert.equal(editionId, edition.id);
  const reply = render([await service.reveal(editionId, matchId)]);
  assert.match(reply, SCORE);
  assert.match(reply, /Vainqueur :/);
  assert.match(reply, /Visible par toi seul/);
  assert.doesNotMatch(reply, /custom_id/, 'pas de bouton dans la réponse');
  const played = (await harness.editions.byId(edition.id))!.matches.find(match => match.id === matchId)!;
  const [left, right] = played.wins!;
  assert.match(reply, new RegExp(`\\*\\*${left} – ${right}\\*\\*`));
  assert.deepEqual(harness.gateway.messages, before, 'aucun message posté ni édité au clic');
  assert.match(render([await service.reveal(edition.id, 'inconnu')]), /pas disponible/);
});

test('24 h après sa publication, chaque carte est éditée en place avec score et vainqueur, replay gardé', async () => {
  const harness = harnessWith();
  await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  await playDays(harness, 1);
  const posted = cards(harness);
  const ids = posted.map(card => card.id);

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS - MINUTE));
  await harness.channelService.sync();
  for (const card of cards(harness).filter(candidate => ids.includes(candidate.id))) {
    assert.equal(card.edits, 0, 'rien avant 24 h');
    assert.doesNotMatch(card.json, SCORE);
  }

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS));
  await harness.channelService.sync();
  for (const id of ids) {
    const card = harness.gateway.messages.find(message => message.id === id)!;
    assert.equal(card.edits, 1, 'édité en place, une seule fois');
    assert.match(card.json, SCORE);
    assert.match(card.json, /Vainqueur :/);
    assert.match(card.json, /"label":"Replay"/);
    assert.doesNotMatch(card.json, /arena:reveal/, 'le bouton de révélation n’a plus lieu d’être');
  }
  assert.equal(cards(harness).filter(card => !ids.includes(card.id) && card.json.includes('⚔️')).length, 0, 'aucune nouvelle carte pour ces matchs');

  await harness.channelService.sync();
  for (const id of ids) assert.equal(harness.gateway.messages.find(message => message.id === id)!.edits, 1, 'pas de seconde édition');
});

test('redémarrage : un nouveau service reprend les révélations sans republier ni doubler', async () => {
  const harness = harnessWith();
  await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  await playDays(harness, 1);
  const count = harness.gateway.messages.length;

  const restarted = restartedService(harness);
  await restarted.sync();
  assert.equal(harness.gateway.messages.length, count, 'rien n’est reposté au redémarrage');

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS + MINUTE));
  await restarted.sync();
  assert.ok(cards(harness).every(card => card.edits === 1 && SCORE.test(card.json)));
  assert.equal(harness.gateway.messages.length, count);
});

test('accusé perdu : une carte envoyée mais non enregistrée est retrouvée par son bouton, jamais doublée', async () => {
  const harness = harnessWith();
  const edition = await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  harness.gateway.failOn('post-lost-ack', 1, infoId(harness));
  await playDays(harness, 1);
  assert.ok(harness.errors.some(error => /non publiée/.test(error)), 'l’envoi a paru échouer');
  const stranded = (await harness.channels.byEdition(edition.id))!;
  assert.equal(stranded.replays.length, 0);
  assert.equal(cards(harness).length, 1, 'la carte est pourtant partie');

  harness.setNow(new Date(START.getTime() + 3 * 3600_000));
  await restartedService(harness).sync();
  const posted = cards(harness);
  const matchIds = posted.flatMap(card => revealIdsOf(card).map(id => id.matchId));
  assert.equal(new Set(matchIds).size, matchIds.length, 'chaque match dans un seul message');
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.equal(record.replays.length, matchIds.length, 'chaque match du message retrouvé est enregistré');
  assert.equal(posted.length, 1, 'le message retrouvé n’est pas renvoyé');
  for (const post of record.replays) assert.ok(posted.some(card => card.id === post.messageId), 'chaque carte enregistrée est celle publiée');
  const adopted = record.replays.find(post => post.messageId === posted[0].id)!;
  assert.equal(adopted.revealAt.getTime(), START.getTime() + REVEAL_DELAY_MS, 'la carte retrouvée garde l’échéance de sa publication');
});

test('une révélation en échec bloque le palmarès et l’archivage jusqu’à sa réussite', async () => {
  const harness = harnessWith();
  const edition = await launchWithPlayers(harness);
  await runToEnd(harness);
  harness.gateway.failOn('edit', 1000, infoId(harness));
  let at = START.getTime();
  const advance = async (by: number) => {
    at += by;
    harness.setNow(new Date(at));
    await harness.channelService.sync();
  };
  for (let i = 0; i < 4; i++) await advance(REVEAL_DELAY_MS);
  const blocked = (await harness.channels.byEdition(edition.id))!;
  assert.ok(blocked.replays.length > 0 && blocked.replays.every(post => !post.revealedAt), 'rien n’est tenu pour révélé tant que l’édition échoue');
  assert.ok(!blocked.archivedAt);
  assert.ok(!harness.gateway.in(infoId(harness)).some(message => message.json.includes('Palmarès')));
  assert.ok(harness.warnings.some(warning => /non révélés, nouvel essai/.test(warning)));

  harness.gateway.failures.length = 0;
  for (let i = 0; i < 4 && !(await harness.channels.byEdition(edition.id))!.archivedAt; i++) await advance(i === 0 ? 5 * MINUTE : REVEAL_DELAY_MS);
  const settled = (await harness.channels.byEdition(edition.id))!;
  assert.ok(settled.replays.every(post => post.revealedAt));
  assert.ok(settled.archivedAt);
  assert.equal(harness.gateway.in(infoId(harness)).filter(message => message.json.includes('Palmarès')).length, 1);
  assert.ok(cards(harness).every(card => SCORE.test(card.json)));
});

test('sans Gérer les salons : repli sur le salon des annonces, cartes et révélations comprises', async () => {
  const harness = harnessWith(h => (h.gateway.denyCategory = true));
  const edition = await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  await playDays(harness, 1);

  assert.equal(harness.gateway.createdCategories.size, 0);
  assert.equal((await harness.channels.byEdition(edition.id))!.mode, 'fallback');
  assert.ok(harness.warnings.some(warning => /Gérer les salons/.test(warning)));
  const announced = cards(harness, 'announce');
  assert.ok(announced.length > 0);

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS));
  await harness.channelService.sync();
  assert.ok(cards(harness, 'announce').every(card => SCORE.test(card.json)));
});

test('salon d’infos impossible à créer : la catégorie vide est retirée, repli sur les annonces', async () => {
  const harness = harnessWith(h => h.gateway.failOn('create', 1, ARENA_INFO_CHANNEL_NAME));
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.equal(record.mode, 'fallback');
  assert.equal(record.categoryId, null);
  assert.equal(harness.gateway.deleted.length, 1);
});

test('discussion impossible à créer : avertissement, le tournoi se suit quand même dans les infos', async () => {
  const harness = harnessWith(h => h.gateway.failOn('create', 1, ARENA_DISCUSSION_CHANNEL_NAME));
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.equal(record.mode, 'dedicated');
  assert.equal(record.discussionId, null);
  assert.ok(harness.warnings.some(warning => /discussion/.test(warning)));
  assert.equal(harness.gateway.in(infoId(harness)).length, 1);
});

test('redémarrage pendant la création : catégorie et salons du même nom repris, jamais recréés', async () => {
  const harness = harnessWith();
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  await harness.channels.update(edition.id, { mode: 'creating', categoryId: null, channelId: null, discussionId: null });
  const restarted = restartedService(harness);
  await restarted.sync();
  assert.equal(harness.gateway.createdCategories.size, 1);
  assert.equal(harness.gateway.channels.size, 2);
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.equal(record.channelId, infoId(harness));
  assert.equal(record.discussionId, channelNamed(harness, ARENA_DISCUSSION_CHANNEL_NAME));
});

test('arrêt entre le salon d’infos et la discussion : la reprise crée la discussion manquante', async () => {
  const harness = harnessWith();
  const edition = await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  const info = infoId(harness);
  harness.gateway.removeByHand(channelNamed(harness, ARENA_DISCUSSION_CHANNEL_NAME)!);
  harness.gateway.channels.delete(channelNamed(harness, ARENA_DISCUSSION_CHANNEL_NAME)!);
  await harness.channels.update(edition.id, { mode: 'creating', channelId: null, discussionId: null });
  await restartedService(harness).sync();
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.equal(record.mode, 'dedicated');
  assert.equal(record.channelId, info, 'le salon d’infos est repris');
  assert.ok(record.discussionId && harness.gateway.existing.has(record.discussionId), 'la discussion est créée à la reprise');
  assert.equal(harness.gateway.createdCategories.size, 1);
});

test('annulation en cours de tournoi : les cartes déjà publiées sont révélées avant l’archivage', async () => {
  const harness = harnessWith();
  const edition = await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  await playDays(harness, 1);
  await harness.lifecycle.cancel();
  const cancelled = (await harness.channels.byEdition(edition.id))!;
  assert.ok(cancelled.posted.includes('cancelled'));
  assert.ok(!cancelled.archivedAt, 'pas archivée tant que des cartes attendent leur score');

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS));
  await harness.channelService.sync();
  const archived = (await harness.channels.byEdition(edition.id))!;
  assert.ok(archived.archivedAt);
  assert.ok(cards(harness).every(card => SCORE.test(card.json)));
});

test('fin : le palmarès attend que tous les résultats soient publics, puis la discussion est verrouillée', async () => {
  const harness = harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, archiveCategoryId: 'cat-archives', deleteAfterDays: 3 }));
  const edition = await launchWithPlayers(harness);
  await runToEnd(harness);
  const finished = (await harness.editions.byId(edition.id))!;
  assert.equal(finished.status, 'finished');

  const tracker = harness.gateway.in(infoId(harness))[0];
  assert.doesNotMatch(tracker.json, /champion : (<@|🤖)/i, 'le suivi ne trahit pas le champion');
  assert.ok(!harness.gateway.in(infoId(harness)).some(message => message.json.includes('Palmarès')));

  let at = START.getTime();
  for (let i = 0; i < 4 && !(await harness.channels.byEdition(edition.id))!.archivedAt; i++) {
    at += REVEAL_DELAY_MS;
    harness.setNow(new Date(at));
    await harness.channelService.sync();
  }
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.ok(record.archivedAt, 'archivée une fois le palmarès publié');
  const palmares = harness.gateway.in(infoId(harness)).filter(message => message.json.includes('Palmarès'));
  assert.equal(palmares.length, 1);
  const playedMatches = finished.matches.filter(match => !match.bye && !match.skipped && match.winner);
  assert.equal(record.replays.length, playedMatches.length, 'chaque match joué a sa carte');
  assert.ok(record.replays.every(post => post.revealedAt));
  assert.ok(harness.gateway.channels.get(record.discussionId!)!.locked, 'discussion en lecture seule');
  assert.equal(harness.gateway.channels.get(infoId(harness))!.categoryId, record.categoryId, 'les salons restent dans la catégorie de l’édition');
  assert.match(harness.gateway.in(infoId(harness))[0].json, /champion : (<@|🤖)/i);

  harness.setNow(new Date(record.archivedAt!.getTime() + 3 * 24 * 3600_000));
  await harness.channelService.sync();
  assert.deepEqual(new Set(harness.gateway.deleted), new Set([record.channelId, record.discussionId, record.categoryId]));
});

async function finishAndSettle(harness: Harness, editionId: string) {
  await runToEnd(harness);
  let at = START.getTime();
  const settled = async () => (await harness.channels.byEdition(editionId))!.posted.includes('awards');
  for (let i = 0; i < 4 && !(await settled()); i++) {
    at += REVEAL_DELAY_MS;
    harness.setNow(new Date(at));
    await harness.channelService.sync();
  }
  return at;
}

test('verrouillage de la discussion refusé : l’archivage attend et réessaie', async () => {
  const harness = harnessWith();
  const edition = await launchWithPlayers(harness);
  const discussionId = channelNamed(harness, ARENA_DISCUSSION_CHANNEL_NAME)!;
  harness.gateway.failOn('lock', 1, discussionId);
  const at = await finishAndSettle(harness, edition.id);
  assert.ok(!(await harness.channels.byEdition(edition.id))!.archivedAt, 'pas archivée tant que la discussion reste ouverte');
  assert.ok(harness.warnings.some(warning => /discussion .* non verrouillé/.test(warning)));

  harness.setNow(new Date(at + 5 * MINUTE));
  await harness.channelService.sync();
  assert.ok((await harness.channels.byEdition(edition.id))!.archivedAt);
  assert.ok(harness.gateway.channels.get(discussionId)!.locked);
});

test('salon d’infos supprimé à la main : la suite part dans les annonces, discussion et catégorie restent supprimées à l’échéance', async () => {
  const harness = harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, deleteAfterDays: 3 }));
  const edition = await launchWithPlayers(harness);
  const lostInfo = infoId(harness);
  harness.gateway.removeByHand(lostInfo);
  await finishAndSettle(harness, edition.id);
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.ok(record.lostAt && record.archivedAt);
  assert.ok(cards(harness, 'announce').length > 0, 'les cartes passent dans les annonces');

  harness.setNow(new Date(record.archivedAt!.getTime() + 3 * 24 * 3600_000));
  await harness.channelService.sync();
  assert.ok(harness.gateway.deleted.includes(record.discussionId!));
  assert.ok(harness.gateway.deleted.includes(record.categoryId!));
  assert.ok((await harness.channels.byEdition(edition.id))!.deletedAt);
});

test('édition existante sur l’ancien salon unique : elle garde ses messages par passage après la mise à jour', async () => {
  const harness = harnessWith(() => {}, 'channel');
  const edition = await launchWithPlayers(harness);
  const updated = new ArenaChannelService({ ...serviceDeps(harness), layout: 'category' });
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  await updated.sync();
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.equal(record.layout, 'channel');
  assert.equal(harness.gateway.createdCategories.size, 0);
  const channelId = record.channelId!;
  assert.ok(harness.gateway.in(channelId).some(message => /Replay/.test(message.json) && !message.json.includes('arena:reveal')));
  assert.equal(cards(harness, channelId).filter(card => card.json.includes('arena:reveal')).length, 0);
});

test('bouton de révélation : identifiant court et relu tel quel', () => {
  const id = revealButtonId('6763a1b2c3d4e5f6a7b8c9d0', 'U2.1');
  assert.ok(id.length <= 100);
  assert.deepEqual(parseRevealButtonId(id), { editionId: '6763a1b2c3d4e5f6a7b8c9d0', matchId: 'U2.1' });
  assert.equal(parseRevealButtonId('arena:other:a:b'), null);
  assert.equal(parseRevealButtonId('arena:reveal:a'), null);
});

interface RawComponent {
  type: number;
  content?: string;
  components?: RawComponent[];
  accessory?: RawComponent;
}

function componentStats(message: FakeMessage): { components: number; textLength: number } {
  let components = 0;
  let textLength = 0;
  const visit = (component: RawComponent) => {
    components++;
    textLength += component.content?.length ?? 0;
    component.components?.forEach(visit);
    if (component.accessory) visit(component.accessory);
  };
  (JSON.parse(message.json) as RawComponent[]).forEach(visit);
  return { components, textLength };
}

const contents = (message: FakeMessage) => (JSON.parse(message.json) as RawComponent[]).flatMap(function collect(component: RawComponent): string[] {
  return [...(component.content ? [component.content] : []), ...(component.components ?? []).flatMap(collect), ...(component.accessory ? collect(component.accessory) : [])];
});

async function launchFormat(harness: Harness, format: FormatConfig, size: number) {
  const edition = await harness.lifecycle.launch({ startsAt: '2026-12-26T19:00:00.000Z', size, fillBots: true, matchHours: [21], format, settings: { gameSeconds: 150 }, rewards: DEFAULT_REWARDS });
  await harness.player.saveProfile({ id: '1', displayName: 'Membre 1' }, { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });
  await harness.player.register({ id: '1', displayName: 'Membre 1' }, 'join');
  await harness.lifecycle.forceNext();
  return edition;
}

const LEAGUE: FormatConfig = { phases: [{ kind: 'league', legs: 1, qualifiers: 0, bestOf: 1 }], tiebreaks: ['game-diff'] };

test('ligue : un message par journée de replays, en-tête lisible et une affiche par match, sans code ni BO', async () => {
  const harness = harnessWith();
  const edition = await launchFormat(harness, LEAGUE, 6);
  await playDays(harness, 1);

  const [page] = cards(harness);
  assert.equal(cards(harness).length, 1);
  const [header, ...lines] = contents(page);
  assert.match(header, /^## ⚔️ Ligue · Journée 1\n-# 🚗 Rocket League · Édition #1\n📅 <t:\d+:f> · En 1 manche$/);
  const fixtures = lines.filter(line => line.includes(' contre '));
  assert.equal(fixtures.length, 3, 'une affiche par rencontre');
  for (const line of fixtures) assert.match(line, /^(<@\d+>|🤖 [^·]+) contre (<@\d+>|🤖 [^·]+)$/, 'l’affiche seule, rien de répété');
  assert.doesNotMatch(page.json, MATCH_CODE);
  assert.doesNotMatch(page.json, /Match \d/, 'pas de numéro en ligue');
  assert.equal((page.json.match(/En 1 manche/g) ?? []).length, 1);
  assert.equal((page.json.match(/<t:\d+:R>/g) ?? []).length, 1, 'un seul rappel de la révélation publique');
  const json = JSON.parse(page.json) as RawComponent[];
  const rows = json[0].components!.filter(component => component.type === 1);
  assert.equal(rows.length, 3);
  for (const row of rows) assert.deepEqual(row.components!.map(button => (button as RawComponent & { label: string }).label), ['Replay', 'Résultat']);

  const calendar = calendars(harness).at(-1)!;
  const [programme] = contents(calendar);
  assert.match(programme, /^## 📅 Programme du <t:\d+:D>\n-# 🚗 Rocket League · Édition #1 · En 1 manche\n\n### ⏰ <t:\d+:t> · Ligue · Journée 2\n/);
  assert.doesNotMatch(calendar.json, MATCH_CODE);
  assert.equal((programme.match(/ contre /g) ?? []).length, 3);

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS));
  await harness.channelService.sync();
  const revealed = harness.gateway.messages.find(message => message.id === page.id)!;
  assert.equal(revealed.edits, 1, 'le message de la journée est édité une seule fois');
  assert.equal((revealed.json.match(/\*\*\d+ – \d+\*\*/g) ?? []).length, 3, 'chaque score dans le même message');
  assert.doesNotMatch(revealed.json, /arena:reveal|Scores publics/);
  assert.equal((revealed.json.match(/"label":"Replay"/g) ?? []).length, 3);
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.ok(record.replays.filter(post => post.messageId === page.id).every(post => post.revealedAt));
});

test('journée chargée : replays répartis sur plusieurs messages sous les limites de Discord, chaque match une fois', async () => {
  const harness = harnessWith();
  await launchFormat(harness, LEAGUE, 20);
  await playDays(harness, 1);
  const edition = (await harness.editions.latest())!;
  const dayMatches = edition.matches.filter(match => match.step === 0 && !match.bye);
  assert.equal(dayMatches.length, 10);

  const pages = cards(harness);
  assert.equal(pages.length, 2);
  assert.deepEqual(pages.map(page => revealIdsOf(page).length), [REPLAYS_PER_MESSAGE, 10 - REPLAYS_PER_MESSAGE]);
  assert.deepEqual(pages.flatMap(page => revealIdsOf(page).map(id => id.matchId)).sort(), dayMatches.map(match => match.id).sort());
  for (const page of pages) {
    const { components, textLength } = componentStats(page);
    assert.ok(components <= 40, `40 composants au plus (${components})`);
    assert.ok(textLength <= 4000, `4 000 caractères au plus (${textLength})`);
    assert.match(page.json, /## ⚔️ Ligue · Journée 1/);
  }

  const counts = pages.map(page => revealIdsOf(page).length);
  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS));
  await harness.channelService.sync();
  pages.forEach((page, index) => {
    assert.equal(page.edits, 1);
    assert.ok(componentStats(page).components <= 40);
    assert.equal((page.json.match(/\*\*\d+ – \d+\*\*/g) ?? []).length, counts[index]);
  });
});

test('élimination : matchs numérotés et « Vainqueur (…) » lisible à la place des codes', async () => {
  const harness = harnessWith();
  const format: FormatConfig = { phases: [{ kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }], tiebreaks: [] };
  await launchFormat(harness, format, 8);
  const [opening] = calendars(harness);
  assert.match(opening.json, /-# 🚗 Rocket League · Édition #1 · Au meilleur des 3 manches/);
  assert.match(opening.json, /### ⏰ <t:\d+:t> · Quarts de finale/);
  assert.equal((opening.json.match(/ · Match \d/g) ?? []).length, 4);

  await playDays(harness, 1);
  const semis = calendars(harness).at(-1)!;
  assert.match(semis.json, /\*Vainqueur \(Quarts de finale, match 1\)\* contre \*Vainqueur \(Quarts de finale, match 2\)\* · Match 1/);
  assert.doesNotMatch(semis.json, MATCH_CODE);
  const [quarters] = cards(harness);
  assert.match(quarters.json, /## ⚔️ Quarts de finale/);
  assert.equal((quarters.json.match(/ · Match \d/g) ?? []).length, 4);

  await playDays(harness, 1);
  const final = calendars(harness).at(-1)!;
  assert.match(final.json, /### ⏰ <t:\d+:t> · Finale\\n\*Vainqueur \(Demi-finales, match 1\)\* contre \*Vainqueur \(Demi-finales, match 2\)\*/);
  assert.match(final.json, /Au meilleur des 5 manches/);
});

test('cartes d’avant la mise à jour : chaque ancienne carte est révélée sur place, son bouton répond toujours', async () => {
  const harness = harnessWith();
  const edition = await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  await playDays(harness, 1);
  const record = harness.channels.records.get(edition.id)!;
  const [page] = cards(harness);
  harness.gateway.messages.splice(harness.gateway.messages.indexOf(page), 1);
  for (const post of record.replays) {
    const legacy = new ContainerBuilder().addTextDisplayComponents(text(`### ⚔️ ${post.matchId} · BO3`)).addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(revealButtonId(edition.id, post.matchId)).setLabel('Révéler les résultats').setStyle(ButtonStyle.Secondary)),
    );
    post.messageId = await harness.gateway.post(infoId(harness), [legacy]);
  }
  const legacyIds = record.replays.map(post => post.messageId);
  assert.equal(new Set(legacyIds).size, legacyIds.length);

  const reply = render([await revealService(harness).reveal(edition.id, record.replays[0].matchId)]);
  assert.match(reply, SCORE);
  assert.match(reply, /Visible par toi seul/);

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS));
  await harness.channelService.sync();
  for (const id of legacyIds) {
    const card = harness.gateway.messages.find(message => message.id === id)!;
    assert.equal(card.edits, 1);
    assert.equal((card.json.match(/\*\*\d+ – \d+\*\*/g) ?? []).length, 1, 'une ancienne carte garde son seul match');
    assert.doesNotMatch(card.json, /arena:reveal/);
  }
  assert.ok((await harness.channels.byEdition(edition.id))!.replays.every(post => post.revealedAt));
});

test('arrêt avant l’enregistrement d’un message de replays : tous ses matchs sont repris ensemble, jamais tronqués', async () => {
  const harness = harnessWith();
  const edition = await launchWithPlayers(harness);
  await harness.lifecycle.forceNext();
  const store = harness.channels;
  const addReplays = store.addReplays.bind(store);
  let failures = 1;
  store.addReplays = async (editionId, posts) => {
    if (failures-- > 0) throw new Error('Mongo indisponible');
    return addReplays(editionId, posts);
  };
  await playDays(harness, 1);
  assert.equal((await store.byEdition(edition.id))!.replays.length, 0);
  const [page] = cards(harness);
  const shown = revealIdsOf(page).map(id => id.matchId);
  assert.ok(shown.length > 1);

  harness.setNow(new Date(START.getTime() + REVEAL_DELAY_MS + MINUTE));
  const restarted = restartedService(harness);
  await restarted.sync();
  await restarted.sync();
  const record = (await store.byEdition(edition.id))!;
  assert.deepEqual(record.replays.filter(post => post.messageId === page.id).map(post => post.matchId).sort(), [...shown].sort(), 'tout le message est repris');
  assert.equal(cards(harness).length, 1, 'rien n’est republié');
  assert.equal(page.edits, 1);
  assert.equal((page.json.match(/\*\*\d+ – \d+\*\*/g) ?? []).length, shown.length, 'la révélation garde chaque match du message');
});
