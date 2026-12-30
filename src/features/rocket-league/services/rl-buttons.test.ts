import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttachmentBuilder, ButtonInteraction, ChannelType, DiscordAPIError, EmbedBuilder, MessageFlags } from 'discord.js';
import { rlHarness } from '../testing/rl-fakes';
import { FakeChannel, THREAD_PERMISSIONS, fakeChannel } from '../testing/rl-channel-fakes';
import { slotKey } from './schedule.rules';
import { shopButtonId } from './rl-shop.views';
import { runRlButton } from './rl-buttons';
import { RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';

const NOW = 1_797_400_000;

const payloads = new Map<string, unknown>();
const BOT_AVATAR = 'https://cdn.discordapp.com/avatars/1/bot.png';

function interactionIn(
  channel: FakeChannel,
  customId: string,
  failures: Record<string, unknown> = {},
  clicker = 'alice',
  messageAuthor: string | null = null,
) {
  const message = { interactionMetadata: messageAuthor ? { user: { id: messageAuthor } } : null };
  const client = { user: { displayAvatarURL: () => BOT_AVATAR } };
  const interaction = { customId, user: { id: clicker }, message, channel, client, deferred: false, replied: false };
  const record = (name: string) => async (payload?: unknown) => {
    channel.events.push(name);
    if (failures[name]) throw failures[name];
    payloads.set(name, payload);
    if (name === 'deferUpdate') interaction.deferred = true;
    if (name === 'reply' || name === 'update') interaction.replied = true;
  };
  return Object.assign(interaction, {
    reply: record('reply'),
    update: record('update'),
    deferUpdate: record('deferUpdate'),
    followUp: record('followUp'),
    editReply: record('editReply'),
  }) as unknown as ButtonInteraction;
}

const archivedPost = () => fakeChannel({ id: 'post', type: ChannelType.PublicThread, archived: true, permissions: THREAD_PERMISSIONS });

async function click(channel: FakeChannel, customId: string, h: ReturnType<typeof rlHarness>, failures: Record<string, unknown> = {}) {
  await runRlButton(interactionIn(channel, customId, failures), () => h.services);
}

async function clickAs(channel: FakeChannel, customId: string, h: ReturnType<typeof rlHarness>, clicker: string, messageAuthor: string | null) {
  await runRlButton(interactionIn(channel, customId, {}, clicker, messageAuthor), () => h.services);
}

async function withTournament(secondChanceTime: number | null = NOW + 4500) {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([{ key: slotKey(NOW + 3600, 'Soccar', 2), startTime: NOW + 3600, title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, secondChanceTime }]);
  return { h, id: h.tournaments.docs[0].id };
}

const tournamentButton = (action: string, id: string) => `${RL_TOURNAMENT_BUTTON_PREFIX}:${action}:${id}`;
const FAILURE_MESSAGE = 'Une erreur est survenue, réessaie dans un instant.';

test('s inscrire depuis un post archivé : accusé de réception, réouverture, puis annonce mise à jour', async () => {
  const { h, id } = await withTournament(null);
  const post = archivedPost();
  await click(post, tournamentButton('join', id), h);
  assert.deepEqual(post.events, ['deferUpdate', 'setArchived:false', 'editReply']);
  assert.deepEqual(h.tournaments.docs[0].participants, ['alice']);
  const payload = payloads.get('editReply') as { flags: number; allowedMentions: unknown };
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(payload.allowedMentions, { parse: [] });
});

for (const action of ['join', 'second', 'leave']) {
  test(`bouton ${action} : Discord reçoit l accusé de réception avant la moindre requête, même lente`, async () => {
    const { h, id } = await withTournament();
    const post = archivedPost();
    const findById = h.tournaments.findById.bind(h.tournaments);
    h.tournaments.findById = async (tournamentId: string) => {
      post.events.push('findById');
      await new Promise((resolve) => setTimeout(resolve, 50));
      return findById(tournamentId);
    };
    await click(post, tournamentButton(action, id), h);
    assert.deepEqual([...new Set(post.events)], ['deferUpdate', 'findById', 'setArchived:false', 'editReply']);
  });
}

test('un tournoi purgé répond « plus suivi » en éphémère sans toucher à l annonce', async () => {
  const { h } = await withTournament();
  const channel = fakeChannel({ id: 'annonces', type: ChannelType.GuildText });
  await click(channel, tournamentButton('join', 'f'.repeat(24)), h);
  assert.deepEqual(channel.events, ['deferUpdate', 'followUp']);
  assert.deepEqual(payloads.get('followUp'), { content: 'Ce tournoi n\'est plus suivi.', flags: MessageFlags.Ephemeral });
});

test('une panne de la base n est pas prise pour un tournoi disparu : message d erreur distinct et journal', async () => {
  const { h, id } = await withTournament();
  h.tournaments.addParticipant = async () => { throw Object.assign(new Error('connection 3 to 10.0.0.5:27017 closed'), { name: 'MongoNetworkError' }); };
  const channel = fakeChannel({ id: 'annonces', type: ChannelType.GuildText });
  await click(channel, tournamentButton('join', id), h);
  assert.deepEqual(channel.events, ['deferUpdate', 'followUp']);
  assert.deepEqual(payloads.get('followUp'), { content: FAILURE_MESSAGE, flags: MessageFlags.Ephemeral });
  assert.deepEqual(h.logs.map((log) => log.level), ['error']);
  assert.match(h.logs[0].message, /rl:tournament:join:[a-f0-9]+ .*MongoNetworkError: connection 3 to 10\.0\.0\.5:27017 closed/);
});

test('une interaction expirée (10062) est journalisée sans le jeton, sans tentative de réponse', async () => {
  const { h, id } = await withTournament();
  const expired = new DiscordAPIError(
    { code: 10062, message: 'Unknown interaction' }, 10062, 404, 'POST',
    'https://discord.com/api/v10/interactions/1/jeton-secret/callback', { body: { type: 6 } },
  );
  const channel = fakeChannel({ id: 'annonces', type: ChannelType.GuildText });
  await click(channel, tournamentButton('join', id), h, { deferUpdate: expired });
  assert.deepEqual(channel.events, ['deferUpdate']);
  assert.deepEqual(h.tournaments.docs[0].participants, []);
  assert.deepEqual(h.logs.map((log) => log.level), ['warning']);
  assert.match(h.logs[0].message, /DiscordAPIError\[10062\]: Unknown interaction/);
  assert.doesNotMatch(h.logs[0].message, /jeton-secret/);
});

test('un bouton qui n est pas un bouton Rocket League est ignoré', async () => {
  const { h } = await withTournament();
  const channel = fakeChannel({ id: 'annonces', type: ChannelType.GuildText });
  await click(channel, 'shop:buy:1', h);
  await click(channel, `${RL_TOURNAMENT_BUTTON_PREFIX}:inconnu:1`, h);
  assert.deepEqual(channel.events, []);
});

test('changer de boutique depuis un post archivé le rouvre avant de remplacer l image', async () => {
  const h = rlHarness({ nowS: NOW });
  const snapshot = await h.snapshots.save({
    day: '2026-12-16', takenAt: NOW, endsAt: null,
    sections: [{ title: 'Boutique du jour', lines: [] }, { title: 'Vitrine', lines: [] }],
  });
  const post = archivedPost();
  await click(post, shopButtonId(snapshot.id, 1), h);
  assert.deepEqual(post.events, ['deferUpdate', 'setArchived:false', 'editReply']);
  assert.deepEqual(h.renderer.renders, [{ snapshotId: snapshot.id, sectionIndex: 1, look: '2027' }]);
});

test('la boutique publiée par le cron reste en DA par défaut quel que soit le design de celui qui pagine', async () => {
  const h = rlHarness({ nowS: NOW });
  const snapshot = await h.snapshots.save({
    day: '2026-12-16', takenAt: NOW, endsAt: null,
    sections: [{ title: 'Boutique du jour', lines: [] }, { title: 'Vitrine', lines: [] }],
  });
  h.looks.set('alice', '2026');
  const channel = fakeChannel({ id: 'annonces', type: ChannelType.GuildText });
  await clickAs(channel, shopButtonId(snapshot.id, 1), h, 'alice', null);
  await clickAs(channel, shopButtonId(snapshot.id, 0), h, 'bob', null);

  assert.deepEqual(h.renderer.renders.map(render => render.look), ['2027', '2027']);
});

test('une vitrine lancée par un membre garde son design pendant toute la pagination, sans prendre celui des autres', async () => {
  const h = rlHarness({ nowS: NOW });
  const snapshot = await h.snapshots.save({
    day: '2026-12-16', takenAt: NOW, endsAt: null,
    sections: [{ title: 'Boutique du jour', lines: [] }, { title: 'Vitrine', lines: [] }],
  });
  h.looks.set('carla', '2026');
  const channel = fakeChannel({ id: 'annonces', type: ChannelType.GuildText });
  await clickAs(channel, shopButtonId(snapshot.id, 1), h, 'alice', 'carla');
  await clickAs(channel, shopButtonId(snapshot.id, 0), h, 'bob', 'carla');
  await clickAs(channel, shopButtonId(snapshot.id, 1), h, 'carla', 'carla');

  assert.deepEqual(h.renderer.renders.map(render => render.look), ['2026', '2026']);
  h.looks.set('alice', '2026');
  h.looks.delete('carla');
  await clickAs(channel, shopButtonId(snapshot.id, 0), h, 'alice', 'carla');
  assert.deepEqual(h.renderer.renders.map(render => render.look), ['2026', '2026', '2027'], 'l’auteur a retiré son design : la vitrine suit, pas celui qui clique');
});

test('un ancien message de boutique (texte et image en pièce jointe) devient l embed au premier clic', async () => {
  const h = rlHarness({ nowS: NOW });
  const snapshot = await h.snapshots.save({
    day: '2026-12-16', takenAt: NOW, endsAt: NOW + 3600,
    sections: [{ title: 'Boutique du jour', lines: [] }, { title: 'Vitrine', lines: [] }],
  });
  const channel = fakeChannel({ id: 'shop', type: ChannelType.GuildText });
  await click(channel, shopButtonId(snapshot.id, 1), h);

  const payload = payloads.get('editReply') as { content: unknown; attachments: unknown[]; embeds: EmbedBuilder[]; files: AttachmentBuilder[] };
  assert.equal(payload.content, null);
  assert.deepEqual(payload.attachments, []);
  assert.equal(payload.embeds[0].data.title, 'Vitrine (2026-12-16)');
  assert.equal(payload.embeds[0].data.image?.url, 'attachment://boutique-rl-2-1.png');
  assert.deepEqual(payload.files.map((file) => file.name), ['boutique-rl-2-1.png']);
  assert.equal(payload.embeds[0].data.thumbnail?.url, BOT_AVATAR);
});

test('un bouton d une boutique purgée répond en éphémère sans toucher au message', async () => {
  const h = rlHarness({ nowS: NOW });
  const channel = fakeChannel({ id: 'shop', type: ChannelType.GuildText });
  await click(channel, shopButtonId('f'.repeat(24), 0), h);
  assert.deepEqual(channel.events, ['deferUpdate', 'followUp']);
  assert.equal((payloads.get('followUp') as { flags: number }).flags, MessageFlags.Ephemeral);
});

test('un identifiant de boutique illisible est ignoré', async () => {
  const h = rlHarness({ nowS: NOW });
  const channel = fakeChannel({ id: 'shop', type: ChannelType.GuildText });
  await click(channel, 'rl:shop:ancien-format', h);
  assert.deepEqual(channel.events, []);
  assert.deepEqual(h.renderer.renders, []);
});
