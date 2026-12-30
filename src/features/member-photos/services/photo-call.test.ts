import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ButtonStyle,
  ChannelType,
  DiscordAPIError,
  MessageFlags,
  PermissionFlagsBits,
  PermissionsBitField,
  RESTJSONErrorCodes,
  type ChatInputCommandInteraction,
  type MessageCreateOptions,
} from 'discord.js';
import annoncePhotos from '../slash/annonce-photos';
import { existsSync } from 'node:fs';
import { PHOTO_CALL_BANNER_NAME, PHOTO_CALL_BUTTON_ID, PHOTO_CALL_BUTTON_LABEL, PHOTO_CALL_REPLIES, photoCallBanner, photoCallBannerPath, photoCallMessage, publishPhotoCall } from './photo-call';

const OWNER = '111111111111111111';
const MEMBER = '222222222222222222';
const BOT_CAN_POST = new PermissionsBitField([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks]);

interface Invocation {
  userId?: string;
  inGuild?: boolean;
  channelType?: ChannelType | null;
  cachedChannel?: boolean;
  appPermissions?: PermissionsBitField;
  sendError?: unknown;
}

function invoke({ userId = OWNER, inGuild = true, channelType = ChannelType.GuildText, cachedChannel = true, appPermissions = BOT_CAN_POST, sendError }: Invocation = {}) {
  const sent: MessageCreateOptions[] = [];
  const replies: { content: string; flags?: number }[] = [];
  const edits: string[] = [];
  const deferred: { flags?: number }[] = [];
  const channel =
    channelType === null
      ? null
      : {
          type: channelType,
          isSendable: () => channelType !== ChannelType.GuildCategory,
          async send(payload: MessageCreateOptions) {
            if (sendError) throw sendError;
            sent.push(payload);
          },
        };
  const interaction = {
    user: { id: userId },
    channelId: 'salon-1',
    guildId: 'guild-1',
    inGuild: () => inGuild,
    channel: cachedChannel ? channel : null,
    client: {
      channels: {
        fetch: async () => {
          if (!channel) throw new Error('Unknown Channel');
          return channel;
        },
      },
    },
    appPermissions,
    async reply(payload: { content: string; flags?: number }) {
      replies.push(payload);
    },
    async deferReply(payload: { flags?: number }) {
      deferred.push(payload);
    },
    async editReply(content: string) {
      edits.push(content);
    },
  } as unknown as ChatInputCommandInteraction;
  return { interaction, sent, replies, edits, deferred };
}

const owner = { ownerId: () => OWNER };
const discordError = (code: number) =>
  new DiscordAPIError({ code, message: 'refus' }, code, 403, 'POST', '/channels/salon-1/messages', { body: undefined, files: undefined });

test('/annonce-photos est déclarée pour les serveurs seulement et masquée aux non-administrateurs', () => {
  const json = annoncePhotos.data.toJSON();
  assert.equal(json.name, 'annonce-photos');
  assert.equal(json.default_member_permissions, PermissionFlagsBits.Administrator.toString());
  assert.deepEqual(json.contexts, [0]);
  assert.ok(json.description.length <= 100);
  assert.equal(typeof annoncePhotos.execute, 'function');
});

test('un membre qui n’est pas le propriétaire reçoit un refus privé et rien n’est publié', async () => {
  const run = invoke({ userId: MEMBER });
  await publishPhotoCall(run.interaction, owner);
  assert.deepEqual(run.replies, [{ content: PHOTO_CALL_REPLIES.refused, flags: MessageFlags.Ephemeral }]);
  assert.deepEqual(run.deferred, []);
  assert.deepEqual(run.sent, []);
});

test('sans propriétaire configuré, la commande est refusée à tout le monde', async () => {
  for (const ownerId of [undefined, '']) {
    const run = invoke({ userId: OWNER });
    await publishPhotoCall(run.interaction, { ownerId: () => ownerId });
    assert.equal(run.replies[0]?.content, PHOTO_CALL_REPLIES.refused);
    assert.deepEqual(run.sent, []);
  }
});

test('hors serveur, même le propriétaire est refusé', async () => {
  const run = invoke({ inGuild: false });
  await publishPhotoCall(run.interaction, owner);
  assert.equal(run.replies[0]?.content, PHOTO_CALL_REPLIES.refused);
  assert.deepEqual(run.sent, []);
});

test('le propriétaire publie l’annonce dans le salon de la commande, puis reçoit une confirmation privée', async () => {
  const run = invoke();
  await publishPhotoCall(run.interaction, owner);
  assert.deepEqual(run.deferred, [{ flags: MessageFlags.Ephemeral }]);
  assert.equal(run.sent.length, 1);
  assert.deepEqual(run.edits, [PHOTO_CALL_REPLIES.published]);
});

test('l’annonce se publie aussi dans un salon d’annonces, comme dans un salon texte ou vocal', async () => {
  for (const channelType of [ChannelType.GuildAnnouncement, ChannelType.GuildText, ChannelType.GuildVoice]) {
    for (const cachedChannel of [true, false]) {
      const run = invoke({ channelType, cachedChannel });
      await publishPhotoCall(run.interaction, owner);
      assert.equal(run.sent.length, 1, `salon ${ChannelType[channelType]} (cache : ${cachedChannel})`);
      assert.deepEqual(run.edits, [PHOTO_CALL_REPLIES.published]);
    }
  }
});

test('le salon est relu quand il n’est pas en cache', async () => {
  const run = invoke({ cachedChannel: false, channelType: ChannelType.GuildVoice });
  await publishPhotoCall(run.interaction, owner);
  assert.equal(run.sent.length, 1);
});

test('l’annonce ne mentionne personne et porte un seul bouton « 📸 Upload photo » vers Mon profil → Mes photos', () => {
  const message = photoCallMessage(OWNER);
  assert.equal(message.content, undefined);
  assert.deepEqual(message.allowedMentions, { parse: [] });

  const [row] = (message.components ?? []).map(component => ('toJSON' in component ? component.toJSON() : component)) as {
    components: { label?: string; custom_id?: string; style?: number }[];
  }[];
  assert.equal(row?.components.length, 1);
  const [button] = row.components;
  assert.equal(button?.label, 'Upload photo');
  assert.equal(button?.custom_id, 'activity:open:photos');
  assert.equal(button?.style, ButtonStyle.Primary);
  assert.equal((button as { emoji?: { name?: string } }).emoji?.name, '📸');
  assert.equal(PHOTO_CALL_BUTTON_LABEL, 'Upload photo');

  const [embed] = (message.embeds ?? []).map(item => ('toJSON' in item ? item.toJSON() : item));
  const text = [embed?.title, embed?.description, ...(embed?.fields ?? []).flatMap(field => [field.name, field.value])].join('\n');
  assert.equal(embed?.author?.name, 'THE RIDGE · SÉRIE 1');
  assert.equal(embed?.title, '✨ Ta carte illustrée dans le Ridge TCG');
  assert.equal(embed?.footer?.text, 'The Ridge · Collection Série 1');
  assert.deepEqual(embed?.fields?.map(field => field.name), ['📷 Pour un rendu au top', '🔒 100 % privé']);
  assert.match(text, /2 à 3 portraits/);
  assert.match(text, /JPEG, PNG ou WebP · 10 Mo max/);
  assert.match(text, /Mon profil → Mes photos/);
  assert.match(text, new RegExp(`Seuls toi et <@${OWNER}>`));
  assert.doesNotMatch(text, /@everyone|@here/);
  assert.ok(JSON.stringify(embed).length < 6000);
  assert.equal(embed?.image, undefined);
  assert.deepEqual(message.files, []);
});

test('la bannière validée est jointe au message et affichée dans l’embed', () => {
  assert.ok(existsSync(photoCallBannerPath()), 'assets/banners/annonce-photos.jpg manquant');
  const banner = photoCallBanner();
  assert.ok(banner && banner.length > 0);
  const message = photoCallMessage(OWNER, banner);
  const [embed] = (message.embeds ?? []).map(item => ('toJSON' in item ? item.toJSON() : item));
  assert.equal(embed?.image?.url, `attachment://${PHOTO_CALL_BANNER_NAME}`);
  const [file] = (message.files ?? []) as { name?: string; attachment?: unknown }[];
  assert.equal(file?.name, PHOTO_CALL_BANNER_NAME);
  assert.equal(file?.attachment, banner);
});

test('avec Joindre des fichiers, l’annonce part avec sa bannière ; sans, elle part quand même, sans image', async () => {
  const withFiles = invoke({ appPermissions: new PermissionsBitField([...BOT_CAN_POST.toArray(), 'AttachFiles']) });
  await publishPhotoCall(withFiles.interaction, owner);
  assert.equal((withFiles.sent[0]?.files ?? []).length, 1);

  const withoutFiles = invoke();
  await publishPhotoCall(withoutFiles.interaction, owner);
  assert.deepEqual(withoutFiles.sent[0]?.files, []);
  assert.deepEqual(withoutFiles.edits, [PHOTO_CALL_REPLIES.published]);
});

test('dans un fil ou un salon introuvable, rien n’est publié et le propriétaire est prévenu', async () => {
  for (const options of [
    { channelType: ChannelType.PublicThread },
    { channelType: ChannelType.AnnouncementThread },
    { channelType: ChannelType.GuildForum },
    { channelType: null, cachedChannel: false },
  ] satisfies Invocation[]) {
    const run = invoke(options);
    await publishPhotoCall(run.interaction, owner);
    assert.deepEqual(run.sent, []);
    assert.deepEqual(run.edits, [PHOTO_CALL_REPLIES.unsupportedChannel]);
  }
});

test('sans Intégrer des liens dans le salon, le bot n’envoie rien et le dit', async () => {
  const run = invoke({ appPermissions: new PermissionsBitField([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]) });
  await publishPhotoCall(run.interaction, owner);
  assert.deepEqual(run.sent, []);
  assert.deepEqual(run.edits, [PHOTO_CALL_REPLIES.missingPermission]);
});

test('un refus de Discord à l’envoi devient un message privé, une autre erreur remonte', async () => {
  for (const code of [RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.MissingPermissions]) {
    const run = invoke({ sendError: discordError(code) });
    await publishPhotoCall(run.interaction, owner);
    assert.deepEqual(run.edits, [PHOTO_CALL_REPLIES.missingPermission]);
  }

  const run = invoke({ sendError: new Error('réseau') });
  await assert.rejects(publishPhotoCall(run.interaction, owner), /réseau/);
  assert.deepEqual(run.edits, []);
});
