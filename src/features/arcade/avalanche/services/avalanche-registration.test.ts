import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DiscordAPIError, RESTJSONErrorCodes, type ContainerBuilder, type MessageReplyOptions } from 'discord.js';
import { GameMessageCleaner } from '../../../../shared/discord/game-message-cleaner';
import { AvalancheLivePanel } from './avalanche-live-panel';
import { buildAvalanchePanel, rosterOf, type AvalanchePlayer } from './avalanche-panel';
import { registerAvalancheEntry, type AvalancheRegistrationDeps, type NumberClaim } from './avalanche-registration';

const ENDS = new Date('2026-12-21T12:00:00Z');

const apiError = (code: number) =>
  new DiscordAPIError({ code, message: 'refus' }, code, 403, 'DELETE', 'https://discord.com/api/v10/channels/jeux/messages/1', { body: undefined });

class FakeEntry {
  readonly reactions: string[] = [];
  readonly replies: MessageReplyOptions[] = [];
  deleted = 0;

  constructor(
    readonly authorId: string,
    readonly content: string,
    private readonly deleteError: number | null = null,
    readonly channelId = 'jeux',
  ) {}

  async delete() {
    this.deleted++;
    if (this.deleteError !== null) throw apiError(this.deleteError);
  }

  async react(emoji: string) {
    this.reactions.push(emoji);
  }

  async reply(options: MessageReplyOptions) {
    this.replies.push(options);
  }
}

class FakeGame {
  readonly players = new Map<string, number>();
  readonly firstEntries: string[] = [];
  closed = false;

  async claim(userId: string, num: number): Promise<NumberClaim> {
    await Promise.resolve();
    if (this.closed) return { status: 'closed' };
    const holder = [...this.players].find(([id, n]) => n === num && id !== userId);
    if (holder) return { status: 'taken' };
    const previous = this.players.get(userId) ?? null;
    this.players.set(userId, num);
    return { status: 'claimed', previous };
  }

  roster(): AvalanchePlayer[] {
    return [...this.players].map(([userId, num]) => ({ userId, num }));
  }
}

class FakePanelMessages {
  readonly edits: ContainerBuilder[] = [];
  failWith: Error | null = null;

  async post(): Promise<string> {
    throw this.failWith ?? new Error('pas de nouvel envoi attendu');
  }

  async edit(_channelId: string, _messageId: string, panel: ContainerBuilder) {
    if (this.failWith) throw this.failWith;
    this.edits.push(panel);
    return true;
  }
}

function setup(options: { minIntervalMs?: number } = {}) {
  const game = new FakeGame();
  const messages = new FakePanelMessages();
  const warnings: string[] = [];
  const errors: unknown[] = [];
  const panel = new AvalancheLivePanel<AvalanchePlayer[]>({
    messages,
    channelId: 'jeux',
    messageId: 'panneau',
    minIntervalMs: options.minIntervalMs ?? 0,
    sleep: async () => {},
    onRecreated: async () => {},
    onError: (error) => errors.push(error),
  });
  const cleaner = new GameMessageCleaner((channelId) => warnings.push(channelId), (error) => errors.push(error));
  const deps: AvalancheRegistrationDeps = {
    claim: (userId, num) => game.claim(userId, num),
    recordFirstEntry: async (userId) => void game.firstEntries.push(userId),
    showPlayers: () =>
      panel.refresh(async () => {
        const view = { phase: 'registration' as const, registrationEndsAt: ENDS, players: game.roster(), eliminations: [] };
        return { panel: buildAvalanchePanel(view), shown: rosterOf(view).listed };
      }),
    removeEntry: (entry) => cleaner.remove(entry),
  };
  return { game, messages, warnings, errors, deps };
}

const shownIn = (panel: ContainerBuilder) => JSON.stringify(panel.toJSON());

test('numéro valide : panneau édité avec le joueur et sa position, puis seul son message supprimé', async () => {
  const { game, messages, deps, warnings, errors } = setup();
  const entry = new FakeEntry('alice', ' 12 ');

  assert.equal(await registerAvalancheEntry(entry, deps), 'shown');
  assert.equal(messages.edits.length, 1);
  assert.match(shownIn(messages.edits[0]), /\*\*12\*\* <@alice>/);
  assert.equal(entry.deleted, 1);
  assert.deepEqual(entry.reactions, [], 'le panneau suffit, pas de réaction sur un message supprimé');
  assert.deepEqual(game.firstEntries, ['alice']);
  assert.deepEqual([warnings, errors], [[], []]);

  const chat = new FakeEntry('bob', 'je prends le 12 ?');
  assert.equal(await registerAvalancheEntry(chat, deps), 'ignored');
  assert.equal(chat.deleted, 0, 'un message qui n’est pas une saisie reste en place');
  assert.equal(messages.edits.length, 1);
});

test('changement de position : affiché puis supprimé, sans compter une seconde participation', async () => {
  const { game, messages, deps } = setup();
  await registerAvalancheEntry(new FakeEntry('alice', '12'), deps);
  const change = new FakeEntry('alice', '30');

  assert.equal(await registerAvalancheEntry(change, deps), 'shown');
  assert.match(shownIn(messages.edits.at(-1)!), /\*\*30\*\* <@alice>/);
  assert.doesNotMatch(shownIn(messages.edits.at(-1)!), /\*\*12\*\*/);
  assert.equal(change.deleted, 1);
  assert.deepEqual(game.firstEntries, ['alice']);
});

test('position déjà prise : refus sans ping, rien de supprimé ni d’édité', async () => {
  const { messages, deps } = setup();
  await registerAvalancheEntry(new FakeEntry('alice', '7'), deps);
  const late = new FakeEntry('bob', '7');

  assert.equal(await registerAvalancheEntry(late, deps), 'taken');
  assert.deepEqual(late.reactions, ['❌']);
  assert.equal(late.replies.length, 1);
  assert.match(String(late.replies[0].content), /position \*\*7\*\* est déjà prise/);
  assert.deepEqual(late.replies[0].allowedMentions, { parse: [], repliedUser: false });
  assert.equal(late.deleted, 0);
  assert.equal(messages.edits.length, 1);
});

test('inscriptions closes entre-temps : le message est ignoré', async () => {
  const { game, messages, deps } = setup();
  game.closed = true;
  const entry = new FakeEntry('alice', '7');

  assert.equal(await registerAvalancheEntry(entry, deps), 'closed');
  assert.deepEqual([entry.deleted, entry.reactions.length, entry.replies.length, messages.edits.length], [0, 0, 0, 0]);
});

test('panneau impossible à éditer : le message reste, avec ✅ pour confirmer l’inscription', async () => {
  const { game, messages, deps, errors } = setup();
  messages.failWith = apiError(RESTJSONErrorCodes.MissingPermissions);
  const entry = new FakeEntry('alice', '7');

  assert.equal(await registerAvalancheEntry(entry, deps), 'kept');
  assert.equal(entry.deleted, 0);
  assert.deepEqual(entry.reactions, ['✅']);
  assert.deepEqual(game.roster(), [{ userId: 'alice', num: 7 }]);
  assert.equal(errors.length, 1);

  const change = new FakeEntry('alice', '9');
  await registerAvalancheEntry(change, deps);
  assert.deepEqual(change.reactions, ['🔁']);
});

test('sans « Gérer les messages » : un seul avertissement, les suivants gardent leur message et leur ✅', async () => {
  const { messages, deps, warnings } = setup();
  const entries = ['alice', 'bob', 'carol'].map((id, i) => new FakeEntry(id, `${i + 1}`, RESTJSONErrorCodes.MissingPermissions));

  for (const entry of entries) assert.equal(await registerAvalancheEntry(entry, deps), 'kept');
  assert.deepEqual(warnings, ['jeux']);
  assert.deepEqual(entries.map((e) => e.deleted), [1, 0, 0], 'plus aucune tentative après le premier refus');
  assert.ok(entries.every((e) => e.reactions[0] === '✅'));
  assert.match(shownIn(messages.edits.at(-1)!), /\*\*3\*\* <@carol>/);
});

test('message déjà supprimé par son auteur : rien à signaler', async () => {
  const { deps, warnings, errors } = setup();
  const entry = new FakeEntry('alice', '7', RESTJSONErrorCodes.UnknownMessage);

  assert.equal(await registerAvalancheEntry(entry, deps), 'shown');
  assert.deepEqual([warnings, errors], [[], []]);
});

test('arrivées simultanées : une seule édition groupée, chaque message supprimé une fois affiché', async () => {
  const { game, messages, deps } = setup({ minIntervalMs: 1500 });
  const entries = Array.from({ length: 20 }, (_, i) => new FakeEntry(`joueur-${i}`, `${i + 1}`));

  const outcomes = await Promise.all(entries.map((entry) => registerAvalancheEntry(entry, deps)));

  assert.ok(outcomes.every((o) => o === 'shown'));
  assert.ok(messages.edits.length <= 2, `${messages.edits.length} éditions pour 20 inscriptions`);
  const last = shownIn(messages.edits.at(-1)!);
  for (const [i, entry] of entries.entries()) {
    assert.match(last, new RegExp(`\\*\\*${i + 1}\\*\\* <@${entry.authorId}>`));
    assert.equal(entry.deleted, 1);
  }
  assert.equal(game.firstEntries.length, 20);
});

test('même position envoyée en même temps : un seul gagnant, l’autre message reste avec son refus', async () => {
  const { game, deps } = setup();
  const alice = new FakeEntry('alice', '7');
  const bob = new FakeEntry('bob', '7');

  const outcomes = await Promise.all([registerAvalancheEntry(alice, deps), registerAvalancheEntry(bob, deps)]);

  assert.deepEqual(outcomes, ['shown', 'taken']);
  assert.deepEqual(game.roster(), [{ userId: 'alice', num: 7 }]);
  assert.deepEqual([alice.deleted, bob.deleted], [1, 0]);
});

test('deux saisies du même joueur avant l’affichage : sa position finale est affichée, les deux messages supprimés', async () => {
  const { game, messages, deps } = setup();
  const first = new FakeEntry('alice', '7');
  const second = new FakeEntry('alice', '9');

  const outcomes = await Promise.all([registerAvalancheEntry(first, deps), registerAvalancheEntry(second, deps)]);

  assert.deepEqual(outcomes, ['shown', 'shown']);
  assert.deepEqual(game.roster(), [{ userId: 'alice', num: 9 }]);
  assert.match(shownIn(messages.edits.at(-1)!), /\*\*9\*\* <@alice>/);
  assert.deepEqual([first.deleted, second.deleted], [1, 1]);
  assert.deepEqual(game.firstEntries, ['alice']);
});

test('joueur absent du panneau affiché (liste tronquée) : son message reste avec ✅', async () => {
  const { deps } = setup();
  const entry = new FakeEntry('alice', '7');

  const outcome = await registerAvalancheEntry(entry, { ...deps, showPlayers: async () => [{ userId: 'bob', num: 1 }] });

  assert.equal(outcome, 'kept');
  assert.equal(entry.deleted, 0);
  assert.deepEqual(entry.reactions, ['✅']);
});
