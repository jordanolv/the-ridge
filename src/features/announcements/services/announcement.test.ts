import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ChannelType, ComponentType, MessageFlags, PermissionFlagsBits, PermissionsBitField, type MessageCreateOptions } from 'discord.js';
import { announcementButton } from '../../../shared/announcements/announcement-buttons';
import annonce from '../slash/annonce';
import { ANNOUNCEMENT_BANNER_MAX_BYTES, bannerFromBytes, downloadBanner, uploadedBannerRefusal } from './announcement-banner';
import { ANNOUNCEMENT_DRAFT_TTL_MS, AnnouncementDraftStore } from './announcement-drafts';
import { ANNOUNCEMENT_REPLIES, handleAnnouncementButton, startAnnouncement, submitAnnouncementModal, type AnnouncementDeps } from './announcement-flow';
import { announcementCustomId, previewPayload, publicationPayload } from './announcement-message';
import { announcementBannerPath, announcementTemplate, announcementTemplates } from './announcement-templates';

const ADMIN = '111111111111111111';
const MEMBER = '222222222222222222';
const CHANNEL = '333333333333333333';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

type Json = { type: number; components?: Json[]; accessory?: Json; custom_id?: string; disabled?: boolean; label?: string; content?: string; items?: { media: { url: string } }[] };

const json = (components: MessageCreateOptions['components']) => (components ?? []).map(component => ('toJSON' in component ? component.toJSON() : component) as Json);
const walk = (nodes: Json[]): Json[] => nodes.flatMap(node => [node, ...walk(node.components ?? [])]);
const buttons = (components: MessageCreateOptions['components']) => walk(json(components)).filter(node => node.type === ComponentType.Button);
const texts = (components: MessageCreateOptions['components']) => walk(json(components)).flatMap(node => (node.type === ComponentType.TextDisplay ? [node.content ?? ''] : []));
const galleryUrls = (components: MessageCreateOptions['components']) => walk(json(components)).flatMap(node => node.items?.map(item => item.media.url) ?? []);

function harness({ canPost = true, canAttach = true, sendError }: { canPost?: boolean; canAttach?: boolean; sendError?: () => Error | null } = {}) {
  const sent: MessageCreateOptions[] = [];
  const downloads: string[] = [];
  const published: string[] = [];
  let now = 1_000_000;
  const drafts = new AnnouncementDraftStore(() => now);
  const deps: AnnouncementDeps = {
    drafts,
    ownerId: () => ADMIN,
    channel: async () => ({
      canPost,
      canAttach,
      async send(payload) {
        const error = sendError?.();
        if (error) throw error;
        sent.push(payload);
        return { url: `https://discord.com/channels/g/${CHANNEL}/${sent.length}` };
      },
    }),
    download: async url => {
      downloads.push(url);
      return PNG;
    },
    defaultBanner: file => ({ name: `banniere-${file}`, data: Buffer.from('jpeg') }),
    published: async (_draft, url) => {
      published.push(url);
    },
  };
  return { deps, sent, downloads, published, drafts, advance: (ms: number) => (now += ms) };
}

interface CommandOptions {
  userId?: string;
  admin?: boolean;
  modele?: string;
  channelType?: ChannelType;
  bouton?: string | null;
  banniere?: { url: string; size: number; contentType: string | null } | null;
  sansBanniere?: boolean;
}

function command({ userId = ADMIN, admin = true, modele = 'expedition', channelType = ChannelType.GuildText, bouton = null, banniere = null, sansBanniere }: CommandOptions = {}) {
  const replies: { content: string; flags?: number }[] = [];
  const modals: ReturnType<import('discord.js').ModalBuilder['toJSON']>[] = [];
  const interaction = {
    user: { id: userId },
    guildId: 'guild-1',
    inGuild: () => true,
    memberPermissions: new PermissionsBitField(admin ? [PermissionFlagsBits.Administrator] : [PermissionFlagsBits.ManageGuild]),
    options: {
      getString: (name: string) => (name === 'modele' ? modele : name === 'bouton' ? bouton : null),
      getChannel: () => ({ id: CHANNEL, type: channelType }),
      getAttachment: () => banniere,
      getBoolean: () => sansBanniere ?? null,
    },
    async reply(payload: { content: string; flags?: number }) {
      replies.push(payload);
    },
    async showModal(modal: import('discord.js').ModalBuilder) {
      modals.push(modal.toJSON());
    },
  };
  return { interaction: interaction as never, replies, modals };
}

function modalSubmit(draftId: string, values: Record<string, string>, { userId = ADMIN, fromMessage = false } = {}) {
  const calls: string[] = [];
  const edits: MessageCreateOptions[] = [];
  const replies: { content: string }[] = [];
  const fields = new Map(Object.entries(values).map(([id, value]) => [id, { customId: id, value }]));
  const interaction = {
    customId: announcementCustomId('modal', draftId),
    user: { id: userId },
    fields: { fields, getTextInputValue: (id: string) => fields.get(id)!.value },
    isFromMessage: () => fromMessage,
    async deferReply(options: { flags?: number }) {
      calls.push(`deferReply:${options.flags}`);
    },
    async deferUpdate() {
      calls.push('deferUpdate');
    },
    async editReply(payload: MessageCreateOptions) {
      edits.push(payload);
    },
    async reply(payload: { content: string }) {
      replies.push(payload);
    },
  };
  return { interaction: interaction as never, calls, edits, replies };
}

function button(action: 'publish' | 'edit' | 'cancel', draftId: string, userId = ADMIN) {
  const replies: { content: string }[] = [];
  const followUps: { content: string }[] = [];
  const edits: MessageCreateOptions[] = [];
  const updates: MessageCreateOptions[] = [];
  const modals: unknown[] = [];
  const interaction = {
    customId: announcementCustomId(action, draftId),
    user: { id: userId },
    async reply(payload: { content: string }) {
      replies.push(payload);
    },
    async followUp(payload: { content: string }) {
      followUps.push(payload);
    },
    async deferUpdate() {},
    async editReply(payload: MessageCreateOptions) {
      edits.push(payload);
    },
    async update(payload: MessageCreateOptions) {
      updates.push(payload);
    },
    async showModal(modal: unknown) {
      modals.push(modal);
    },
  };
  return { interaction: interaction as never, replies, followUps, edits, updates, modals };
}

async function draftFromCommand(h: ReturnType<typeof harness>, options: CommandOptions = {}) {
  const started = command(options);
  await startAnnouncement(started.interaction, h.deps);
  assert.equal(started.modals.length, 1, JSON.stringify(started.replies));
  const draftId = started.modals[0].custom_id.split(':')[2];
  return { draftId, started };
}

async function previewed(h: ReturnType<typeof harness>, options: CommandOptions = {}, values: Record<string, string> = { title: 'Titre', body: 'Texte de l’annonce', buttonLabel: '' }) {
  const { draftId } = await draftFromCommand(h, options);
  const submitted = modalSubmit(draftId, values);
  await submitAnnouncementModal(submitted.interaction, h.deps);
  return { draftId, submitted };
}

test('les trois modèles courts ont leur bouton, leur bannière et au plus trois lignes', () => {
  for (const id of ['expedition', 'photos-tcg', 'ascension']) {
    const template = announcementTemplate(id)!;
    assert.ok(template, id);
    assert.ok(template.title.length <= 60, `${id} : titre trop long`);
    assert.ok(template.body.split('\n').length <= 3, `${id} : plus de trois lignes`);
    assert.ok(announcementButton(template.buttonId), `${id} : bouton inconnu`);
    const banner = bannerFromBytes(readFileSync(announcementBannerPath(template.bannerFile!)));
    assert.equal(banner?.name, 'banniere.jpg', `${id} : bannière absente ou illisible`);
  }
  assert.deepEqual(announcementTemplates().map(template => template.id), ['expedition', 'photos-tcg', 'ascension', 'libre']);
});

test('le modèle Expédition annonce la fin de Peak Hunters sans promettre de conversion', () => {
  const { title, body } = announcementTemplate('expedition')!;
  assert.match(title, /Peak Hunters/);
  assert.match(body, /Ridge TCG/);
  assert.match(body, /restent dans ta collection/);
  assert.doesNotMatch(body, /convert|rembours|monnaie/i);
});

test('le modèle Photos cite le validateur sans le notifier, ou reste générique sans propriétaire', () => {
  assert.match(announcementTemplate('photos-tcg', { ownerId: ADMIN })!.body, new RegExp(`<@${ADMIN}>`));
  assert.match(announcementTemplate('photos-tcg')!.body, /le propriétaire du bot/);
});

test('la commande propose au plus 25 choix par option', () => {
  const data = annonce.data.toJSON();
  for (const option of data.options ?? []) if ('choices' in option && option.choices) assert.ok(option.choices.length <= 25, option.name);
  assert.equal(data.default_member_permissions, PermissionFlagsBits.Administrator.toString());
});

test('une bannière jointe est jugée sur son contenu, pas sur son type annoncé', () => {
  assert.equal(bannerFromBytes(PNG)?.name, 'banniere.png');
  assert.equal(bannerFromBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.name, 'banniere.jpg');
  assert.equal(bannerFromBytes(Buffer.from('GIF89a'))?.name, 'banniere.gif');
  assert.equal(bannerFromBytes(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]))?.name, 'banniere.webp');
  assert.equal(bannerFromBytes(Buffer.from('<svg></svg>')), null);
  assert.equal(bannerFromBytes(Buffer.alloc(0)), null);
  assert.equal(uploadedBannerRefusal({ url: 'x', size: ANNOUNCEMENT_BANNER_MAX_BYTES + 1, contentType: 'image/png' }), 'too-large');
  assert.equal(uploadedBannerRefusal({ url: 'x', size: 10, contentType: 'application/pdf' }), 'not-image');
  assert.equal(uploadedBannerRefusal({ url: 'x', size: 10, contentType: null }), null);
});

test('le téléchargement de la bannière ne sort pas du CDN de Discord', async () => {
  let fetched = false;
  const fakeFetch = (async () => {
    fetched = true;
    return new Response(PNG);
  }) as typeof fetch;
  await assert.rejects(downloadBanner('http://169.254.169.254/latest', fakeFetch));
  await assert.rejects(downloadBanner('https://exemple.fr/image.png', fakeFetch));
  assert.equal(fetched, false);
  assert.deepEqual(await downloadBanner('https://cdn.discordapp.com/ephemeral-attachments/1/2/b.png', fakeFetch), PNG);
});

test('un brouillon expire et ne se prend qu’une fois', () => {
  let now = 0;
  const store = new AnnouncementDraftStore(() => now);
  const input = { userId: ADMIN, guildId: 'g', channelId: CHANNEL, templateId: 'libre', title: '', body: 'x', buttonId: null, buttonLabel: '', banner: { kind: 'none' as const } };
  const draft = store.create(input);
  assert.equal(store.take(draft.id)?.id, draft.id);
  assert.equal(store.take(draft.id), null);
  const later = store.create(input);
  now += ANNOUNCEMENT_DRAFT_TTL_MS;
  assert.equal(store.get(later.id), null);
});

test('la publication ne notifie personne, réutilise un nonce et porte le bouton actif', () => {
  const store = new AnnouncementDraftStore();
  const draft = store.create({ userId: ADMIN, guildId: 'g', channelId: CHANNEL, templateId: 'libre', title: 'Salut @everyone', body: '<@&444> <@555>', buttonId: 'photos', buttonLabel: '', banner: { kind: 'none' } });
  const banner = { name: 'banniere.png', data: PNG };
  const payload = publicationPayload(draft, banner);
  assert.deepEqual(payload.allowedMentions, { parse: [] });
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.equal(payload.nonce, `annonce-${draft.id}`);
  assert.equal(payload.enforceNonce, true);
  assert.deepEqual(galleryUrls(payload.components), ['attachment://banniere.png']);
  assert.deepEqual(buttons(payload.components).map(node => [node.custom_id, node.disabled ?? false, node.label]), [['activity:open:photos', false, 'Envoyer mes photos']]);

  const preview = previewPayload(draft, banner);
  assert.deepEqual(preview.allowedMentions, { parse: [] });
  assert.deepEqual(buttons(preview.components).map(node => [node.custom_id, node.disabled ?? false]), [
    ['activity:open:photos', true],
    [`annonce:publish:${draft.id}`, false],
    [`annonce:edit:${draft.id}`, false],
    [`annonce:cancel:${draft.id}`, false],
  ]);
  assert.match(texts(preview.components).join('\n'), /sans notifier personne/);
});

test('seul un administrateur ouvre l’éditeur, et jamais vers un fil', async () => {
  const h = harness();
  const member = command({ userId: MEMBER, admin: false });
  await startAnnouncement(member.interaction, h.deps);
  assert.deepEqual(member.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.refused]);
  assert.equal(member.modals.length, 0);

  const thread = command({ channelType: ChannelType.PublicThread });
  await startAnnouncement(thread.interaction, h.deps);
  assert.deepEqual(thread.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.unsupportedChannel]);

  const blind = harness({ canPost: false });
  const refused = command();
  await startAnnouncement(refused.interaction, blind.deps);
  assert.deepEqual(refused.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.missingPermission(CHANNEL)]);

  const heavy = command({ banniere: { url: 'https://cdn.discordapp.com/a.png', size: ANNOUNCEMENT_BANNER_MAX_BYTES + 1, contentType: 'image/png' } });
  await startAnnouncement(heavy.interaction, h.deps);
  assert.deepEqual(heavy.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.bannerTooLarge]);
});

test('l’éditeur s’ouvre prérempli avec le modèle choisi', async () => {
  const h = harness();
  const { started } = await draftFromCommand(h, { modele: 'ascension' });
  const values = started.modals[0].components.map(row => (row as { components: { custom_id: string; value?: string }[] }).components[0]);
  const template = announcementTemplate('ascension')!;
  assert.deepEqual(values.map(input => [input.custom_id, input.value]), [
    ['title', template.title],
    ['body', template.body],
    ['buttonLabel', 'Jouer à Ascension'],
  ]);
});

test('l’aperçu est privé et ne publie rien', async () => {
  const h = harness();
  const { submitted } = await previewed(h);
  assert.deepEqual(submitted.calls, [`deferReply:${MessageFlags.Ephemeral}`]);
  assert.equal(submitted.edits.length, 1);
  assert.equal(h.sent.length, 0);
  assert.deepEqual(galleryUrls(submitted.edits[0].components), ['attachment://banniere-expedition.jpg']);
  assert.match(texts(submitted.edits[0].components).join('\n'), /## Titre\nTexte de l’annonce/);
});

test('« Publier » envoie une seule fois, même sur un double clic', async () => {
  const h = harness();
  const { draftId } = await previewed(h);
  const first = button('publish', draftId);
  const second = button('publish', draftId);
  await Promise.all([handleAnnouncementButton(first.interaction, h.deps), handleAnnouncementButton(second.interaction, h.deps)]);
  assert.equal(h.sent.length, 1);
  assert.deepEqual(second.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.expired]);
  assert.match(texts(first.edits[0].components).join('\n'), /Annonce publiée/);
  assert.deepEqual(h.published, ['https://discord.com/channels/g/333333333333333333/1']);
  assert.equal(buttons(h.sent[0].components)[0].custom_id, 'refuge:action:expedition');
});

test('un autre membre ne peut ni publier ni modifier le brouillon', async () => {
  const h = harness();
  const { draftId } = await previewed(h);
  const intruder = button('publish', draftId, MEMBER);
  await handleAnnouncementButton(intruder.interaction, h.deps);
  assert.deepEqual(intruder.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.notAuthor]);
  const edit = modalSubmit(draftId, { title: 'x', body: 'y' }, { userId: MEMBER });
  await submitAnnouncementModal(edit.interaction, h.deps);
  assert.deepEqual(edit.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.notAuthor]);
  assert.equal(h.sent.length, 0);
});

test('un échec d’envoi garde le brouillon, et le nouvel essai réutilise le même nonce', async () => {
  let failures = 1;
  const h = harness({ sendError: () => (failures-- > 0 ? new Error('Service Unavailable') : null) });
  const { draftId } = await previewed(h);
  const failed = button('publish', draftId);
  await handleAnnouncementButton(failed.interaction, h.deps);
  assert.match(failed.followUps[0].content, /Service Unavailable/);
  assert.equal(h.sent.length, 0);

  const retry = button('publish', draftId);
  await handleAnnouncementButton(retry.interaction, h.deps);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].nonce, `annonce-${draftId}`);
});

test('sans « Joindre des fichiers », l’annonce part sans bannière et le dit', async () => {
  const h = harness({ canAttach: false });
  const { draftId } = await previewed(h);
  const publish = button('publish', draftId);
  await handleAnnouncementButton(publish.interaction, h.deps);
  assert.deepEqual(h.sent[0].files, []);
  assert.deepEqual(galleryUrls(h.sent[0].components), []);
  assert.match(texts(publish.edits[0].components).join('\n'), new RegExp(ANNOUNCEMENT_REPLIES.publishedWithoutBanner.slice(0, 20)));
});

test('une bannière jointe remplace celle du modèle, « sans bannière » la retire', async () => {
  const uploaded = harness();
  const url = 'https://cdn.discordapp.com/ephemeral-attachments/1/2/perso.png';
  const { draftId } = await previewed(uploaded, { banniere: { url, size: PNG.length, contentType: 'image/png' } });
  await handleAnnouncementButton(button('publish', draftId).interaction, uploaded.deps);
  assert.deepEqual(uploaded.downloads, [url]);
  assert.deepEqual(galleryUrls(uploaded.sent[0].components), ['attachment://banniere.png']);

  const bare = harness();
  const bareDraft = await previewed(bare, { sansBanniere: true });
  await handleAnnouncementButton(button('publish', bareDraft.draftId).interaction, bare.deps);
  assert.deepEqual(bare.sent[0].files, []);
});

test('« Aucun bouton » publie sans bouton, un autre choix remplace celui du modèle', async () => {
  const none = harness();
  const { draftId } = await previewed(none, { bouton: 'aucun' });
  await handleAnnouncementButton(button('publish', draftId).interaction, none.deps);
  assert.deepEqual(buttons(none.sent[0].components), []);

  const other = harness();
  const otherDraft = await previewed(other, { bouton: 'ascension' }, { title: '', body: 'Corps', buttonLabel: 'Grimper' });
  await handleAnnouncementButton(button('publish', otherDraft.draftId).interaction, other.deps);
  assert.deepEqual(buttons(other.sent[0].components).map(node => [node.custom_id, node.label]), [['activity:open:ascension', 'Grimper']]);
  assert.deepEqual(texts(other.sent[0].components), ['Corps']);
});

test('« Modifier » rouvre l’éditeur, la nouvelle version remplace l’aperçu en place', async () => {
  const h = harness();
  const { draftId } = await previewed(h);
  const edit = button('edit', draftId);
  await handleAnnouncementButton(edit.interaction, h.deps);
  assert.equal(edit.modals.length, 1);
  const resubmitted = modalSubmit(draftId, { title: 'Nouveau', body: 'Autre texte', buttonLabel: '' }, { fromMessage: true });
  await submitAnnouncementModal(resubmitted.interaction, h.deps);
  assert.deepEqual(resubmitted.calls, ['deferUpdate']);
  assert.match(texts(resubmitted.edits[0].components).join('\n'), /## Nouveau\nAutre texte/);
});

test('« Annuler » oublie le brouillon sans rien publier', async () => {
  const h = harness();
  const { draftId } = await previewed(h);
  const cancel = button('cancel', draftId);
  await handleAnnouncementButton(cancel.interaction, h.deps);
  assert.match(texts(cancel.updates[0].components).join('\n'), /rien n’a été publié/);
  const late = button('publish', draftId);
  await handleAnnouncementButton(late.interaction, h.deps);
  assert.deepEqual(late.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.expired]);
  assert.equal(h.sent.length, 0);
});

test('un brouillon expiré ne se publie plus', async () => {
  const h = harness();
  const { draftId } = await previewed(h);
  h.advance(ANNOUNCEMENT_DRAFT_TTL_MS);
  const late = button('publish', draftId);
  await handleAnnouncementButton(late.interaction, h.deps);
  assert.deepEqual(late.replies.map(reply => reply.content), [ANNOUNCEMENT_REPLIES.expired]);
  assert.equal(h.sent.length, 0);
});
