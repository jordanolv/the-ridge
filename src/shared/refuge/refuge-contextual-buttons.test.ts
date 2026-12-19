import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { reservedRecord, type PackOpeningRecord } from '../../features/activity/services/pack-opening.store';
import { packPublication } from '../../features/activity/services/pack-publication.view';
import type { RefugeSettings } from '../../features/refuge/refuge.types';
import { defaultRefugeSettings } from '../../features/refuge/services/refuge-config.rules';
import { contextualButtons, contextualRows, withContextualRows, type ContextualPublication } from '../../features/refuge/services/refuge-contextual-buttons';
import { refugeConfig } from '../../features/refuge/services/refuge.runtime';
import type { ShopSnapshot, StoredTournament } from '../../features/rocket-league/rocket-league.types';
import { leaderboardMessage, podiumMessage, rankMessage } from '../../features/rocket-league/services/rl-rank.views';
import { shopButtons } from '../../features/rocket-league/services/rl-shop.views';
import { tournamentComponents } from '../../features/rocket-league/services/rl-views';
import { samplePodium, sampleRankCard } from '../../features/rocket-league/testing/rl-rank-samples';
import { withRefugeContextualButtons } from './refuge-contextual-buttons';

interface Json {
  type?: number;
  custom_id?: string;
  components?: Json[];
}

const json = (component: unknown) => (component as { toJSON(): Json }).toJSON();
const flatten = (node: Json): Json[] => [node, ...(node.components ?? []).flatMap(flatten)];
const customIds = (components: readonly unknown[] | undefined) =>
  (components ?? []).map(json).flatMap(flatten).flatMap(node => (node.custom_id ? [node.custom_id] : []));
const actionRows = (components: readonly unknown[] | undefined) => (components ?? []).map(json).filter(node => node.type === ComponentType.ActionRow);

const settings = (enabled = true): RefugeSettings => ({ ...defaultRefugeSettings(), contextualButtonsEnabled: enabled });
const merged = <T>(components: readonly T[] | undefined, publication: ContextualPublication, inThread = false, enabled = true) =>
  withContextualRows(components, contextualButtons(publication, settings(enabled), { inThread }));

const RL_RANKS_TAB = 'activity:open:rocket-league?section=ranks';

const tournament = (overrides: Partial<StoredTournament> = {}): StoredTournament => ({
  id: '1', key: 'k', startTime: 1_797_400_000, title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, secondChanceTime: 1_797_400_900,
  estimated: false, participants: [], secondChanceParticipants: [],
  announcementChannelId: null, announcementMessageId: null, announcementRoleId: null, announcedAt: null,
  ...overrides,
});

const shopView = (sections: number) => ({
  snapshot: { id: 'a'.repeat(24), sections: Array.from({ length: sections }, (_, index) => ({ title: `Vitrine ${index + 1}`, lines: [] })) } as unknown as ShopSnapshot,
  sectionIndex: 0,
});

const opening: PackOpeningRecord = {
  ...reservedRecord({ openingId: '0123456789abcdef01234567', userId: '444444444444444444', guildId: 'g', requestId: 'r-1', tier: 'falaise', createdAt: new Date(1_000) }),
  state: 'opened',
  cards: [{ mountainId: 'Everest', rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
};

test('carte de rank RL : Mon rank et Classement RL ajoutés, le bouton Activity existant tient lieu d Ouvrir RL', () => {
  const message = rankMessage(sampleRankCard(), null, true);
  assert.deepEqual(customIds(merged(message.components, 'rl-rank')), [RL_RANKS_TAB, 'refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
});

test('classement RL et podium dans un fil : actions seules, aucun bouton d Activity', () => {
  const leaderboard = leaderboardMessage(0, [], null, false);
  assert.deepEqual(customIds(merged(leaderboard.components, 'rl-leaderboard', true)), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
  const podium = podiumMessage(samplePodium(), null, false);
  assert.deepEqual(customIds(merged(podium.components, 'rl-podium', true)), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
});

test('podium hebdo hors fil : Ouvrir RL déjà présent, pas de doublon', () => {
  const podium = podiumMessage(samplePodium(), null, true);
  assert.deepEqual(customIds(merged(podium.components, 'rl-podium')), [RL_RANKS_TAB, 'refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
});

test('boutique du jour : vitrines intactes, Mon rank ajouté, Ouvrir RL seulement s il manque', () => {
  const withActivity = shopButtons(shopView(2), { includeActivityButton: true });
  const result = merged(withActivity, 'rl-shop');
  assert.deepEqual(customIds(result.slice(0, withActivity.length)), customIds(withActivity));
  assert.deepEqual(customIds(result.slice(withActivity.length)), ['refuge:action:rl-rank']);

  const forumPost = shopButtons(shopView(5), { includeActivityButton: false });
  assert.deepEqual(customIds(merged(forumPost, 'rl-shop', true).slice(forumPost.length)), ['refuge:action:rl-rank']);
  assert.deepEqual(customIds(merged([], 'rl-shop')), ['refuge:action:rl-rank', 'activity:open:rocket-league']);
});

test('boutique avec 25 vitrines : 5 lignes déjà prises, rien n est ajouté', () => {
  const rows = shopButtons(shopView(25), { includeActivityButton: true });
  assert.equal(rows.length, 5);
  assert.deepEqual(merged(rows, 'rl-shop'), rows);
});

test('annonce de tournoi : boutons d inscription intacts, Ouvrir RL jamais en double', () => {
  const announcement = tournamentComponents(tournament(), { includeActivityButton: true });
  assert.deepEqual(merged(announcement, 'rl-tournament'), announcement);
  const inThread = tournamentComponents(tournament(), { includeActivityButton: false });
  assert.deepEqual(merged(inThread, 'rl-tournament', true), inThread);
  assert.ok(customIds(announcement).every(id => id.length <= 100));
});

test('annonce de tournoi sans bouton Activity : Ouvrir RL ajouté sur une ligne à part', () => {
  const bare = tournamentComponents(tournament(), { includeActivityButton: false });
  const result = merged(bare, 'rl-tournament');
  assert.equal(actionRows(result).length, 2);
  assert.deepEqual(customIds(result.slice(bare.length)), ['activity:open:rocket-league']);
});

test('publication de pack (#192) : Ouvrir mes packs et Voir sa collection couvrent déjà les deux vues', () => {
  const container = packPublication(opening, false);
  assert.deepEqual(contextualRows([container], contextualButtons('collection', settings(), { inThread: false })), []);
});

test('option coupée : chaque publication garde exactement ses boutons métier', () => {
  const rank = rankMessage(sampleRankCard(), null, true).components;
  const shop = shopButtons(shopView(3), { includeActivityButton: true });
  assert.deepEqual(merged(rank, 'rl-rank', false, false), rank);
  assert.deepEqual(merged(shop, 'rl-shop', false, false), shop);
});

test('pont partagé : lit l option du serveur, et sans serveur ou config illisible laisse le message tel quel', async t => {
  const rows = shopButtons(shopView(2), { includeActivityButton: true });
  const configs = new Map([
    ['on', settings(true)],
    ['off', settings(false)],
  ]);
  t.mock.method(refugeConfig, 'load', async (guildId: string) => {
    const found = configs.get(guildId);
    if (!found) throw new Error('Mongo indisponible');
    return { guildId, settings: found, panel: { channelId: null, messageId: null, signature: null } };
  });

  const on = await withRefugeContextualButtons(rows, 'rl-shop', { guildId: 'on', inThread: false });
  assert.deepEqual(customIds(on.slice(rows.length)), ['refuge:action:rl-rank']);
  assert.deepEqual(await withRefugeContextualButtons(rows, 'rl-shop', { guildId: 'off', inThread: false }), rows);
  assert.deepEqual(await withRefugeContextualButtons(rows, 'rl-shop', { guildId: 'broken', inThread: false }), rows);
  assert.deepEqual(await withRefugeContextualButtons(rows, 'rl-shop', { guildId: null, inThread: false }), rows);
  assert.deepEqual(await withRefugeContextualButtons(undefined, 'rl-podium', { guildId: 'on', inThread: true }).then(customIds), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
});
