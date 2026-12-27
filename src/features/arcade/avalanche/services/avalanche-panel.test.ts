import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ContainerBuilder } from 'discord.js';
import type { PanelMessages, PanelPostOptions } from '../../../../shared/discord/panel-messages';
import { AvalancheLivePanel } from './avalanche-live-panel';
import {
  MOUNTAIN_MAX_WIDTH,
  buildAvalanchePanel,
  journalLines,
  renderMountain,
  survivorsOf,
  rosterOf,
  type AvalanchePanelView,
  type AvalanchePlayer,
} from './avalanche-panel';

const ENDS = new Date('2026-12-21T12:00:00Z');
const at = (hourUtc: number, minute = 0) => new Date(Date.UTC(2026, 11, 21, hourUtc, minute));
const players = (count: number) => Array.from({ length: count }, (_, i) => ({ userId: `${100 + i}`, num: i + 1 }));
const snowflake = (i: number) => `${348000000000000000n + BigInt(i)}`;

function gameViews(count: number): AvalanchePanelView[] {
  const all = players(count);
  const views: AvalanchePanelView[] = [
    { phase: 'registration', registrationEndsAt: ENDS, players: [], eliminations: [] },
    { phase: 'registration', registrationEndsAt: ENDS, players: all, eliminations: [] },
    { phase: 'running', registrationEndsAt: ENDS, players: all, eliminations: [], nextEliminationAt: at(12, 30) },
  ];
  for (let i = 0; i < count - 1; i++) {
    const eliminations = all.slice(0, i + 1).map((p, k) => ({ ...p, at: at(12 + Math.floor(k / 3), (k % 3) * 20) }));
    views.push({ phase: 'running', registrationEndsAt: ENDS, players: all, eliminations, nextEliminationAt: at(20) });
  }
  const last = views[views.length - 1];
  views.push({ ...last, phase: 'finished', winner: survivorsOf(last)[0], rewardSummary: '🎒' });
  views.push({ phase: 'cancelled', registrationEndsAt: ENDS, players: all.slice(0, 1), eliminations: [] });
  return views;
}

const frame = (view: AvalanchePanelView) => ({ panel: buildAvalanchePanel(view), shown: view.players });
const panelText = (panel: ContainerBuilder) => JSON.stringify(panel.toJSON());

class FakeMessages implements Pick<PanelMessages, 'post' | 'edit'> {
  readonly edits: { messageId: string; panel: ContainerBuilder }[] = [];
  readonly posts: { panel: ContainerBuilder; options?: PanelPostOptions }[] = [];
  readonly existing = new Set<string>();
  private nextId = 1;

  async post(_channelId: string, panel: ContainerBuilder, options?: PanelPostOptions) {
    const id = `msg-${this.nextId++}`;
    this.existing.add(id);
    this.posts.push({ panel, options });
    return id;
  }

  async edit(_channelId: string, messageId: string, panel: ContainerBuilder) {
    if (!this.existing.has(messageId)) return false;
    this.edits.push({ messageId, panel });
    return true;
  }
}

function livePanel(messages: FakeMessages, messageId: string | null, recreated: string[] = []) {
  return new AvalancheLivePanel<AvalanchePlayer[]>({
    messages,
    channelId: 'jeux',
    messageId,
    minIntervalMs: 0,
    onRecreated: async (id) => void recreated.push(id),
    onError: (err) => assert.fail(String(err)),
  });
}

test('montagne ASCII ≤ 28 colonnes sur chaque état et journal cumulatif des emportés en <@id>', () => {
  for (const count of [2, 7, 50]) {
    for (const view of gameViews(count)) {
      for (const line of renderMountain(view)) {
        assert.ok([...line].length <= MOUNTAIN_MAX_WIDTH, `« ${line} » dépasse ${MOUNTAIN_MAX_WIDTH} colonnes`);
      }
      assert.ok(panelText(buildAvalanchePanel(view)).length < 4000);
    }
  }

  const views = gameViews(7);
  const midGame = views[5];
  assert.notDeepEqual(renderMountain(views[1]), renderMountain(midGame));
  assert.match(journalLines(midGame).join('\n'), /^\*\*Vague 1\*\* · 13h — <@100> \(1\) · <@101> \(2\) · <@102> \(3\)$/m);
  const finished = views[views.length - 2];
  const journal = journalLines(finished).join('\n');
  for (const p of players(6)) assert.ok(journal.includes(`<@${p.userId}> (${p.num})`));
  assert.match(panelText(buildAvalanchePanel(finished)), /Dernier grimpeur debout : <@106>/);

  const crowd = Array.from({ length: 150 }, (_, i) => ({ userId: snowflake(i), num: i + 1 }));
  const crowded = journalLines({
    phase: 'running',
    registrationEndsAt: ENDS,
    players: crowd,
    eliminations: crowd.slice(0, 149).map((p, i) => ({ ...p, at: at(12, i) })),
  });
  assert.match(crowded[0], /^… \d+ emportés plus tôt$/);
  assert.ok(crowded.join('\n').length <= 1900);
});

test('une partie complète édite le même message en place, sans aucun nouvel envoi', async () => {
  const messages = new FakeMessages();
  const spawnId = await messages.post('jeux', buildAvalanchePanel(gameViews(5)[0]));
  const panel = livePanel(messages, spawnId);

  for (const view of gameViews(5).slice(1, -1)) await panel.refresh(async () => frame(view));

  assert.equal(messages.posts.length, 1);
  assert.ok(messages.edits.length >= 6);
  assert.ok(messages.edits.every((e) => e.messageId === spawnId));
  assert.match(panelText(messages.edits.at(-1)!.panel), /AVALANCHE — TERMINÉE/);

  const burst = gameViews(5).slice(1, 6).map((view) => panel.refresh(async () => frame(view)));
  const before = messages.edits.length;
  await Promise.all(burst);
  assert.equal(messages.edits.length - before, 2, 'une rafale est fusionnée : l’édition en cours puis la dernière');

  let clock = 0;
  const waits: number[] = [];
  const throttled = new AvalancheLivePanel<AvalanchePlayer[]>({
    messages,
    channelId: 'jeux',
    messageId: spawnId,
    minIntervalMs: 1500,
    now: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
    onRecreated: async () => {},
    onError: (err) => assert.fail(String(err)),
  });
  await throttled.refresh(async () => frame(gameViews(5)[1]));
  clock += 400;
  await throttled.refresh(async () => frame(gameViews(5)[2]));
  assert.deepEqual(waits, [1100], 'deux rafraîchissements successifs restent espacés de 1,5 s');

  const cancelled = gameViews(5).at(-1)!;
  const final = throttled.finish(async () => frame(cancelled));
  const late = throttled.refresh(async () => frame(gameViews(5)[1]));
  await Promise.all([final, late]);
  assert.match(panelText(messages.edits.at(-1)!.panel), /reportée/, 'un rafraîchissement tardif ne remplace pas le rendu final');
});

test('message supprimé en cours de partie : recréé une fois, sans mention, puis de nouveau édité en place', async () => {
  const messages = new FakeMessages();
  const recreated: string[] = [];
  const panel = livePanel(messages, 'deleted-msg', recreated);
  const views = gameViews(4);

  await panel.refresh(async () => frame(views[3]));
  await panel.refresh(async () => frame(views[4]));

  assert.equal(messages.posts.length, 1);
  assert.deepEqual(messages.posts[0].options, { allowedMentions: { parse: [] } });
  assert.deepEqual(recreated, ['msg-1']);
  assert.deepEqual(messages.edits.map((e) => e.messageId), ['msg-1']);
});

test('inscriptions : chaque grimpeur affiché avec sa position, triés, sans dépasser les limites Discord', () => {
  const view: AvalanchePanelView = {
    phase: 'registration',
    registrationEndsAt: ENDS,
    players: [{ userId: '300', num: 42 }, { userId: '100', num: 7 }, { userId: '200', num: 13 }],
    eliminations: [],
  };
  assert.match(panelText(buildAvalanchePanel(view)), /\*\*7\*\* <@100> · \*\*13\*\* <@200> · \*\*42\*\* <@300>/);

  const full = Array.from({ length: 50 }, (_, i) => ({ userId: `${18446744073709551615n - BigInt(i)}`, num: 50 - i }));
  const crowded: AvalanchePanelView = { ...view, players: full };
  assert.equal(rosterOf(crowded).listed.length, 50);
  assert.equal(rosterOf(crowded).hidden, 0);
  const text = buildAvalanchePanel(crowded)
    .toJSON()
    .components.flatMap((c) => ('content' in c ? [c.content] : []))
    .join('');
  assert.ok(text.length <= 4000, `${text.length} caractères affichés`);
  for (const p of full) assert.ok(text.includes(`**${p.num}** <@${p.userId}>`));

  const overflow = rosterOf({ players: Array.from({ length: 120 }, (_, i) => ({ userId: snowflake(i), num: i + 1 })) });
  assert.ok(overflow.hidden > 0);
  assert.equal(overflow.listed.length + overflow.hidden, 120);
});

test('refresh rend les grimpeurs du premier panneau affiché après l’appel, null si l’affichage échoue', async () => {
  const messages = new FakeMessages();
  const spawnId = await messages.post('jeux', buildAvalanchePanel(gameViews(3)[0]));
  const errors: unknown[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const panel = new AvalancheLivePanel<AvalanchePlayer[]>({
    messages,
    channelId: 'jeux',
    messageId: spawnId,
    minIntervalMs: 0,
    onRecreated: async () => {},
    onError: (err) => errors.push(err),
  });

  const a = { userId: 'a', num: 1 };
  const b = { userId: 'b', num: 2 };
  const inFlight = panel.refresh(async () => {
    await gate;
    return { panel: buildAvalanchePanel(gameViews(3)[0]), shown: [] };
  });
  const first = panel.refresh(async () => ({ panel: buildAvalanchePanel(gameViews(3)[1]), shown: [a] }));
  const second = panel.refresh(async () => ({ panel: buildAvalanchePanel(gameViews(3)[1]), shown: [a, b] }));
  release();
  assert.deepEqual(await inFlight, []);
  assert.deepEqual(await first, [a, b], 'une demande fusionnée reçoit le rendu qui l’a remplacée');
  assert.deepEqual(await second, [a, b]);
  assert.equal(messages.edits.length, 2);

  const failing = new AvalancheLivePanel<AvalanchePlayer[]>({
    messages: {
      post: async () => {
        throw new Error('Missing Permissions');
      },
      edit: async () => {
        throw new Error('Missing Access');
      },
    },
    channelId: 'jeux',
    messageId: spawnId,
    minIntervalMs: 0,
    onRecreated: async () => {},
    onError: (err) => errors.push(err),
  });
  assert.equal(await failing.refresh(async () => ({ panel: buildAvalanchePanel(gameViews(3)[1]), shown: [a] })), null);
  assert.equal(errors.length, 1);

  assert.equal(await panel.refresh(async () => null), null, 'partie terminée entre-temps : rien d’affiché');
  await panel.finish(async () => ({ panel: buildAvalanchePanel(gameViews(3).at(-1)!), shown: [] }));
  assert.equal(await panel.refresh(async () => ({ panel: buildAvalanchePanel(gameViews(3)[1]), shown: [a] })), null);
});
