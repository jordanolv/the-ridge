import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ComponentType,
  DiscordAPIError,
  MessageFlags,
  PermissionFlagsBits,
  PermissionsBitField,
  RESTJSONErrorCodes,
  type InteractionEditReplyOptions,
} from 'discord.js';
import { bannerFile } from '../../../shared/discord/banners';
import { canShowActivityButton } from '../../../shared/refuge/refuge-contextual-buttons';
import {
  LEADERBOARD_CATEGORY_SELECT_ID,
  type LeaderboardData,
  type LeaderboardType,
} from '../services/leaderboard.view';
import { canAttachBanner, createLeaderboardHandlers, type LeaderboardHandlerDeps } from './leaderboard';

function discordApiError(code: number, status = 403): DiscordAPIError {
  return new DiscordAPIError(
    { code, message: `Discord error ${code}` },
    code,
    status,
    'PATCH',
    'https://discord.com/api/v10/webhooks/app/token/messages/@original',
    { body: undefined },
  );
}

function sampleData(type: LeaderboardType, page: number, requesterId = 'owner'): LeaderboardData {
  return {
    type,
    requesterId,
    totalEntries: 24,
    page,
    requesterStanding: { rank: 2, value: 500, neighborValue: 600 },
    entries: Array.from({ length: 10 }, (_, idx) => ({
      userId: `u${(page - 1) * 10 + idx + 1}`,
      displayName: `Membre${(page - 1) * 10 + idx + 1}`,
      value: 600 - idx * 20,
    })),
  };
}

interface FakeInteractionOptions {
  userId?: string;
  ownerId?: string | null;
  ephemeral?: boolean;
  inGuild?: boolean;
  inThread?: boolean;
  attachFiles?: boolean;
  messageId?: string;
  customId?: string;
  values?: string[];
  onEdit?: (payload: InteractionEditReplyOptions, callIndex: number) => Promise<void> | void;
}

function makeFakeInteraction(opts: FakeInteractionOptions = {}) {
  const {
    userId = 'owner',
    ownerId = 'owner',
    ephemeral = false,
    inGuild = true,
    inThread = false,
    attachFiles = true,
    messageId = 'msg-1',
    customId = 'leaderboard:next:messages:2',
    values = ['vocal'],
    onEdit,
  } = opts;

  const replies: { content?: string; flags?: number }[] = [];
  const followUps: { content?: string; flags?: number }[] = [];
  const edits: InteractionEditReplyOptions[] = [];
  let deferred = false;
  let replied = false;

  const flags = { has: (flag: number) => ephemeral && flag === MessageFlags.Ephemeral };
  const appPermissions = inGuild
    ? new PermissionsBitField(attachFiles ? [PermissionFlagsBits.AttachFiles] : [])
    : null;

  const interaction = {
    user: { id: userId },
    guildId: inGuild ? 'guild-1' : null,
    channel: { isThread: () => inThread },
    customId,
    values,
    appPermissions,
    inGuild: () => inGuild,
    get deferred() { return deferred; },
    get replied() { return replied; },
    message: {
      id: messageId,
      flags,
      interactionMetadata: ownerId ? { user: { id: ownerId } } : null,
    },
    deferReply: async () => { deferred = true; },
    deferUpdate: async () => { deferred = true; },
    reply: async (payload: { content?: string; flags?: number }) => {
      replied = true;
      replies.push(payload);
    },
    followUp: async (payload: { content?: string; flags?: number }) => {
      followUps.push(payload);
    },
    editReply: async (payload: InteractionEditReplyOptions) => {
      edits.push(payload);
      if (onEdit) await onEdit(payload, edits.length);
    },
  };

  return { interaction, replies, followUps, edits };
}

function hasBannerGallery(payload: InteractionEditReplyOptions): boolean {
  const [container] = (payload.components ?? []) as { toJSON(): { components: { type: number }[] } }[];
  return Boolean(container?.toJSON().components.some(c => c.type === ComponentType.MediaGallery));
}

test('handleButtonInteraction : succès pagination leaderboard:next et rétrocompatibilité leaderboard_vocal', async () => {
  const loaded: { type: LeaderboardType; page: number }[] = [];
  const deps: LeaderboardHandlerDeps = {
    loadData: async (user, _client, type, page = 1) => {
      loaded.push({ type, page });
      return sampleData(type, page, user.id);
    },
    canShowActivityButton: async () => true,
    banner: () => bannerFile('leaderboard'),
  };
  const handlers = createLeaderboardHandlers(deps);

  const paged = makeFakeInteraction({ customId: 'leaderboard:next:messages:2' });
  await handlers.handleButtonInteraction(paged.interaction as never, {} as never);
  assert.deepEqual(loaded[0], { type: 'messages', page: 2 });
  assert.equal(paged.edits.length, 1);
  assert.deepEqual(paged.edits[0].attachments, []);
  assert.equal(hasBannerGallery(paged.edits[0]), true);

  const legacy = makeFakeInteraction({ customId: 'leaderboard_vocal' });
  await handlers.handleButtonInteraction(legacy.interaction as never, {} as never);
  assert.deepEqual(loaded[1], { type: 'vocal', page: 1 });
  assert.equal(legacy.edits.length, 1);
});

test('handleSelectInteraction : changer de catégorie réinitialise toujours en page 1 et rejette une valeur invalide', async () => {
  const loaded: { type: LeaderboardType; page: number }[] = [];
  const deps: LeaderboardHandlerDeps = {
    loadData: async (user, _client, type, page = 1) => {
      loaded.push({ type, page });
      return sampleData(type, page, user.id);
    },
    canShowActivityButton: async () => false,
    banner: () => bannerFile('leaderboard'),
  };
  const handlers = createLeaderboardHandlers(deps);

  const valid = makeFakeInteraction({ customId: LEADERBOARD_CATEGORY_SELECT_ID, values: ['mountains'] });
  await handlers.handleSelectInteraction(valid.interaction as never, {} as never);
  assert.deepEqual(loaded, [{ type: 'mountains', page: 1 }]);
  assert.equal(valid.edits.length, 1);

  const invalid = makeFakeInteraction({ customId: LEADERBOARD_CATEGORY_SELECT_ID, values: ['inconnue'] });
  await handlers.handleSelectInteraction(invalid.interaction as never, {} as never);
  assert.equal(invalid.replies.length, 1);
  assert.equal(invalid.replies[0].flags, MessageFlags.Ephemeral);
  assert.equal(invalid.edits.length, 0);

  const badButton = makeFakeInteraction({ customId: 'leaderboard:bad:messages:0' });
  await handlers.handleButtonInteraction(badButton.interaction as never, {} as never);
  assert.equal(badButton.replies.length, 1);
  assert.equal(badButton.replies[0].flags, MessageFlags.Ephemeral);
});

test('ownership fail-closed : message public sans interactionMetadata refusé, message éphémère autorisé', async () => {
  let loads = 0;
  const handlers = createLeaderboardHandlers({
    loadData: async (user, _client, type, page = 1) => {
      loads += 1;
      return sampleData(type, page, user.id);
    },
    canShowActivityButton: async () => false,
    banner: () => null,
  });

  const publicNoMeta = makeFakeInteraction({ ownerId: null, ephemeral: false });
  await handlers.handleButtonInteraction(publicNoMeta.interaction as never, {} as never);
  assert.equal(loads, 0);
  assert.equal(publicNoMeta.replies.length, 1);
  assert.equal(publicNoMeta.replies[0].flags, MessageFlags.Ephemeral);
  assert.match(publicNoMeta.replies[0].content ?? '', /ne t’appartient pas/);

  const ephemeralNoMeta = makeFakeInteraction({ ownerId: null, ephemeral: true });
  await handlers.handleButtonInteraction(ephemeralNoMeta.interaction as never, {} as never);
  assert.equal(loads, 1);
  assert.equal(ephemeralNoMeta.edits.length, 1);
  assert.equal(ephemeralNoMeta.replies.length, 0);
});

test('canAttachBanner : respecte AttachFiles en public, autorise en éphémère et hors serveur', () => {
  assert.equal(canAttachBanner(makeFakeInteraction({ inGuild: true, attachFiles: true }).interaction as never), true);
  assert.equal(canAttachBanner(makeFakeInteraction({ inGuild: true, attachFiles: false, ephemeral: false }).interaction as never), false);
  assert.equal(canAttachBanner(makeFakeInteraction({ inGuild: true, attachFiles: false, ephemeral: true }).interaction as never), true);
  assert.equal(canAttachBanner(makeFakeInteraction({ inGuild: false, attachFiles: false }).interaction as never), true);
});

test('repli bannière : retente sans bannière sur 50013/40005, mais jamais sur 10062/40060/50027 ni sur erreur serveur', async () => {
  const baseDeps: LeaderboardHandlerDeps = {
    loadData: async (user, _client, type, page = 1) => sampleData(type, page, user.id),
    canShowActivityButton: async () => false,
    banner: () => bannerFile('leaderboard'),
  };
  const handlers = createLeaderboardHandlers(baseDeps);

  for (const code of [RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.RequestEntityTooLarge]) {
    const retry = makeFakeInteraction({
      onEdit: async (_payload, callIndex) => {
        if (callIndex === 1) throw discordApiError(code, code === 40005 ? 413 : 403);
      },
    });
    await handlers.handleButtonInteraction(retry.interaction as never, {} as never);
    assert.equal(retry.edits.length, 2, `code ${code} doit retenter sans bannière`);
    assert.equal(hasBannerGallery(retry.edits[0]), true);
    assert.equal(hasBannerGallery(retry.edits[1]), false);
    assert.deepEqual(retry.edits[1].files, []);
    assert.equal(retry.followUps.length, 0);
  }

  for (const code of [
    RESTJSONErrorCodes.UnknownInteraction,
    RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged,
    RESTJSONErrorCodes.UnknownMessage,
    RESTJSONErrorCodes.InvalidWebhookToken,
  ]) {
    const silent = makeFakeInteraction({
      onEdit: async () => {
        throw discordApiError(code, 404);
      },
    });
    await handlers.handleButtonInteraction(silent.interaction as never, {} as never);
    assert.equal(silent.edits.length, 1, `code ${code} ne doit pas retenter sans bannière`);
    assert.equal(silent.followUps.length, 0, `code ${code} doit rester silencieux`);
  }

  const originalError = console.error;
  console.error = () => {};
  try {
    const serverError = makeFakeInteraction({
      onEdit: async () => {
        throw new Error('503 Discord indisponible');
      },
    });
    await handlers.handleButtonInteraction(serverError.interaction as never, {} as never);
    assert.equal(serverError.edits.length, 1, 'une vraie erreur ne retire pas silencieusement la bannière');
    assert.equal(serverError.followUps.length, 1);
    assert.equal(serverError.followUps[0].flags, MessageFlags.Ephemeral);
  } finally {
    console.error = originalError;
  }
});

test('anti-race double-clic : un premier clic lent ne peut pas écraser un second clic plus récent', async () => {
  let releaseFirst!: () => void;
  const firstPending = new Promise<void>(resolve => {
    releaseFirst = resolve;
  });

  const applied: string[] = [];
  const handlers = createLeaderboardHandlers({
    loadData: async (user, _client, type, page = 1) => {
      if (type === 'messages' && page === 2) await firstPending;
      return sampleData(type, page, user.id);
    },
    canShowActivityButton: async () => false,
    banner: () => null,
  });

  const first = makeFakeInteraction({
    messageId: 'same-msg',
    customId: 'leaderboard:next:messages:2',
    onEdit: () => { applied.push('messages:2'); },
  });
  const second = makeFakeInteraction({
    messageId: 'same-msg',
    customId: LEADERBOARD_CATEGORY_SELECT_ID,
    values: ['vocal'],
    onEdit: () => { applied.push('vocal:1'); },
  });

  const firstRun = handlers.handleButtonInteraction(first.interaction as never, {} as never);
  await new Promise(resolve => setImmediate(resolve));
  const secondRun = handlers.handleSelectInteraction(second.interaction as never, {} as never);
  await new Promise(resolve => setImmediate(resolve));
  releaseFirst();
  await Promise.all([firstRun, secondRun]);

  assert.deepEqual(applied, ['vocal:1']);
  assert.equal(first.edits.length, 0);
  assert.equal(second.edits.length, 1);
});

test('canShowActivityButton : coupé dans un fil, hors serveur ou si contextualButtonsEnabled est désactivé', async () => {
  assert.equal(await canShowActivityButton('g1', true, async () => ({ contextualButtonsEnabled: true })), false);
  assert.equal(await canShowActivityButton(null, false), false);
  assert.equal(await canShowActivityButton('g1', false, async () => ({ contextualButtonsEnabled: false })), false);
  assert.equal(await canShowActivityButton('g1', false, async () => null), false);
  assert.equal(await canShowActivityButton('g1', false, async () => ({ contextualButtonsEnabled: true })), true);
});
