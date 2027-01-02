import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, MessageFlags, type MessageCreateOptions } from 'discord.js';
import annonce from '../slash/annonce';
import { ADMIN, MEMBER, button, buttons, command, galleryUrls, harness, texts, type CommandOptions } from '../testing/announcement-fakes';
import { BATCH_REPLIES, handleAnnouncementBatchButton, startAnnouncementBatch } from './announcement-batch';
import { ANNOUNCEMENT_REPLIES, handleAnnouncementButton } from './announcement-flow';
import { ANNOUNCEMENT_BATCH_ID, announcementTemplate } from './announcement-templates';

const BATCH_TEMPLATES = ['expedition', 'photos-tcg', 'ascension'];

async function batchPreview(h: ReturnType<typeof harness>, options: CommandOptions = {}) {
  const started = command({ modele: ANNOUNCEMENT_BATCH_ID, ...options });
  await startAnnouncementBatch(started.interaction, h.deps);
  const preview = started.edits[0];
  const publishId = buttons(preview?.components).find(node => node.custom_id?.startsWith('annonce:publish-batch:'))?.custom_id;
  return { started, preview, batchId: publishId?.split(':')[2] ?? '' };
}

const sentTemplate = (payload: MessageCreateOptions) => texts(payload.components)[0].split('\n')[0];

test('« Les 3 annonces » est proposé en premier, sans retirer les modèles seuls', () => {
  const modele = annonce.data.toJSON().options?.find(option => option.name === 'modele') as { choices: { value: string }[] };
  assert.deepEqual(
    modele.choices.map(choice => choice.value),
    [ANNOUNCEMENT_BATCH_ID, 'expedition', 'photos-tcg', 'ascension', 'libre'],
  );
});

test('le mode groupé garde les droits du mode individuel', async () => {
  const h = harness();
  const member = command({ modele: ANNOUNCEMENT_BATCH_ID, userId: MEMBER, admin: false });
  await startAnnouncementBatch(member.interaction, h.deps);
  assert.deepEqual(member.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.refused]);

  const thread = command({ modele: ANNOUNCEMENT_BATCH_ID, channelType: ChannelType.PublicThread });
  await startAnnouncementBatch(thread.interaction, h.deps);
  assert.deepEqual(thread.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.unsupportedChannel]);

  const blind = harness({ canPost: false });
  const refused = command({ modele: ANNOUNCEMENT_BATCH_ID });
  await startAnnouncementBatch(refused.interaction, blind.deps);
  assert.equal(refused.replies.length, 1);
  assert.equal(refused.edits.length, 0);
});

test('un seul aperçu privé, sans formulaire, montre les trois annonces et rien n’est publié', async () => {
  const h = harness();
  const { started, preview } = await batchPreview(h);
  assert.equal(started.modals.length, 0);
  assert.deepEqual(started.deferred, [{ flags: MessageFlags.Ephemeral }]);
  assert.equal(h.sent.length, 0);
  assert.deepEqual(galleryUrls(preview.components), BATCH_TEMPLATES.map(id => `attachment://banniere-${id}.jpg`));
  assert.equal(preview.files?.length, 3);
  const text = texts(preview.components).join('\n');
  for (const id of BATCH_TEMPLATES) assert.ok(text.includes(announcementTemplate(id, { ownerId: ADMIN })!.title), id);
  assert.deepEqual(
    buttons(preview.components).map(node => [node.custom_id?.split(':')[0], node.disabled ?? false]),
    [
      ['refuge', true],
      ['activity', true],
      ['activity', true],
      ['annonce', false],
      ['annonce', false],
    ],
  );
  assert.deepEqual(preview.allowedMentions, { parse: [] });
});

test('« Publier les 3 » envoie les trois messages dans l’ordre, avec leur bannière et leur bouton', async () => {
  const h = harness();
  const { batchId } = await batchPreview(h);
  const publish = button('publish-batch', batchId);
  await handleAnnouncementBatchButton(publish.interaction, h.deps);

  assert.equal(h.sent.length, 3);
  assert.deepEqual(h.sent.map(sentTemplate), BATCH_TEMPLATES.map(id => `## ${announcementTemplate(id, { ownerId: ADMIN })!.title}`));
  assert.deepEqual(h.sent.map(payload => buttons(payload.components).map(node => [node.custom_id, node.disabled ?? false])), [
    [['refuge:action:expedition', false]],
    [['activity:open:photos', false]],
    [['activity:open:ascension', false]],
  ]);
  assert.deepEqual(h.sent.map(payload => galleryUrls(payload.components)), BATCH_TEMPLATES.map(id => [`attachment://banniere-${id}.jpg`]));
  for (const payload of h.sent) assert.deepEqual(payload.allowedMentions, { parse: [] });
  assert.equal(new Set(h.sent.map(payload => payload.nonce)).size, 3);
  assert.match(texts(publish.edits[0].components).join('\n'), /Les 3 annonces sont publiées/);
  assert.equal(h.published.length, 3);
});

test('un double clic ne publie qu’une fois les trois annonces', async () => {
  const h = harness();
  const { batchId } = await batchPreview(h);
  const first = button('publish-batch', batchId);
  const second = button('publish-batch', batchId);
  await Promise.all([handleAnnouncementBatchButton(first.interaction, h.deps), handleAnnouncementBatchButton(second.interaction, h.deps)]);
  assert.equal(h.sent.length, 3);
  assert.deepEqual(second.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.expired]);
});

test('après un échec partiel, le nouvel essai ne renvoie que les annonces manquantes, avec le même nonce', async () => {
  let sends = 0;
  const h = harness({ sendError: () => (++sends === 2 ? new Error('Service Unavailable') : null) });
  const { batchId } = await batchPreview(h);

  const failed = button('publish-batch', batchId);
  await handleAnnouncementBatchButton(failed.interaction, h.deps);
  assert.equal(h.sent.length, 1);
  assert.equal(failed.followUps[0].content, BATCH_REPLIES.partial(1, 3, 'Service Unavailable'));
  const retryPreview = failed.edits[0];
  assert.match(texts(retryPreview.components).join('\n'), /1\/3 déjà publiée/);
  assert.equal(retryPreview.files?.length, 2);
  const retryButton = buttons(retryPreview.components).find(node => node.custom_id === `annonce:publish-batch:${batchId}`);
  assert.equal(retryButton?.label, 'Publier les 2 restantes');

  const retry = button('publish-batch', batchId);
  await handleAnnouncementBatchButton(retry.interaction, h.deps);
  assert.equal(h.sent.length, 3);
  assert.deepEqual(h.sent.map(sentTemplate), BATCH_TEMPLATES.map(id => `## ${announcementTemplate(id, { ownerId: ADMIN })!.title}`));
  assert.equal(h.sent[1].nonce, `annonce-${batchId}-1`);
  assert.equal(new Set(h.sent.map(payload => payload.nonce)).size, 3);
  assert.match(texts(retry.edits[0].components).join('\n'), /Les 3 annonces sont publiées/);
});

test('un échec sur la première annonce ne publie rien et garde le brouillon', async () => {
  let sends = 0;
  const h = harness({ sendError: () => (++sends === 1 ? new Error('Missing Access') : null) });
  const { batchId } = await batchPreview(h);
  const failed = button('publish-batch', batchId);
  await handleAnnouncementBatchButton(failed.interaction, h.deps);
  assert.equal(h.sent.length, 0);
  assert.equal(failed.followUps[0].content, BATCH_REPLIES.failed('Missing Access'));
  await handleAnnouncementBatchButton(button('publish-batch', batchId).interaction, h.deps);
  assert.equal(h.sent.length, 3);
});

test('« Annuler » n’envoie rien, et après un échec partiel ne retire pas ce qui est parti', async () => {
  const h = harness();
  const { batchId } = await batchPreview(h);
  const cancel = button('cancel-batch', batchId);
  await handleAnnouncementBatchButton(cancel.interaction, h.deps);
  assert.match(texts(cancel.updates[0].components).join('\n'), new RegExp(BATCH_REPLIES.cancelled));
  await handleAnnouncementBatchButton(button('publish-batch', batchId).interaction, h.deps);
  assert.equal(h.sent.length, 0);

  let sends = 0;
  const partial = harness({ sendError: () => (++sends === 2 ? new Error('boom') : null) });
  const second = await batchPreview(partial);
  await handleAnnouncementBatchButton(button('publish-batch', second.batchId).interaction, partial.deps);
  const late = button('cancel-batch', second.batchId);
  await handleAnnouncementBatchButton(late.interaction, partial.deps);
  assert.match(texts(late.updates[0].components).join('\n'), new RegExp(BATCH_REPLIES.cancelledAfterPartial));
  assert.equal(partial.sent.length, 1);
});

test('seul l’auteur publie le lot, et les boutons du mode individuel ne le touchent pas', async () => {
  const h = harness();
  const { batchId } = await batchPreview(h);
  const intruder = button('publish-batch', batchId, MEMBER);
  await handleAnnouncementBatchButton(intruder.interaction, h.deps);
  assert.deepEqual(intruder.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.notAuthor]);

  const individual = button('publish', batchId);
  await handleAnnouncementButton(individual.interaction, h.deps);
  assert.deepEqual(individual.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.expired]);
  assert.equal(h.sent.length, 0);
});

test('« sans_banniere » retire les trois bannières, les autres options sont signalées comme ignorées', async () => {
  const h = harness();
  const { preview, batchId } = await batchPreview(h, { sansBanniere: true, bouton: 'shop' });
  assert.deepEqual(galleryUrls(preview.components), []);
  assert.match(texts(preview.components).join('\n'), /options « bouton » et « banniere » sont ignorées/);
  await handleAnnouncementBatchButton(button('publish-batch', batchId).interaction, h.deps);
  assert.deepEqual(h.sent.map(payload => payload.files), [[], [], []]);
  assert.equal(buttons(h.sent[0].components)[0].custom_id, 'refuge:action:expedition');
});

test('sans « Joindre des fichiers », les trois partent sans bannière et la confirmation le dit', async () => {
  const h = harness({ canAttach: false });
  const { batchId } = await batchPreview(h);
  const publish = button('publish-batch', batchId);
  await handleAnnouncementBatchButton(publish.interaction, h.deps);
  assert.deepEqual(h.sent.map(payload => galleryUrls(payload.components)), [[], [], []]);
  assert.match(texts(publish.edits[0].components).join('\n'), /Publiées sans bannière/);
});
