import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  ContainerBuilder,
  DiscordAPIError,
  EmbedBuilder,
  MessageFlags,
  RESTJSONErrorCodes,
  TextDisplayBuilder,
  type Guild,
  type InteractionEditReplyOptions,
  type User,
} from 'discord.js';
import { bannerFile, discordFiles, withBanner } from '../../../shared/discord/banners';
import { refugeActionButtonId } from '../refuge-action-id';
import { REFUGE_ACTION_KEYS, type RefugeActionKey, type RefugeConfig, type RefugeSettings } from '../refuge.types';
import { FAILED_MESSAGE, RefugeActionRegistry } from '../services/refuge-action.registry';
import { contextualEchoRows } from '../services/refuge-contextual-buttons';
import { ACTIVITY_CHANNEL, echoHarness, GUILD, REFUGE_CHANNEL, enableAllActions, refugeConfigWith, RL_CHANNEL, setEcho, type EchoHarness } from '../testing/refuge-echo-fakes';
import { BALANCE_BANNER_NAME, BALANCE_ECHO_THUMBNAIL_NAME, balanceText } from './balance.action';
import { dailyEchoPlan } from './daily.action';
import { registerRefugeActions } from './index';
import { NO_PROFILE_MESSAGE } from './profile.action';
import type { RefugeActionSources } from './refuge-action.sources';
import { PUBLISHED_HERE, type RefugeButtonInteraction } from './refuge-action.runner';
import { RL_NOT_LINKED_MESSAGE } from './rocket-league.actions';

type Call = { via: 'defer' | 'edit' | 'delete' | 'reply' | 'followUp'; payload: Record<string, unknown> };

class FakeButton implements RefugeButtonInteraction {
  replied = false;
  deferred = false;
  readonly guildId = GUILD;
  readonly guild = { id: GUILD } as Guild;
  readonly channel = { isThread: () => false };
  readonly user: User;
  readonly calls: Call[] = [];
  deleteFails = false;
  editFailures: unknown[] = [];

  constructor(readonly customId: string, userId = 'u1', readonly channelId: string | null = REFUGE_CHANNEL) {
    this.user = { id: userId, displayName: `Membre ${userId}`, displayAvatarURL: () => 'https://cdn/avatar.png' } as unknown as User;
  }

  async deferReply(options: { flags: number }) {
    this.deferred = true;
    this.calls.push({ via: 'defer', payload: options });
  }

  async editReply(options: InteractionEditReplyOptions) {
    this.calls.push({ via: 'edit', payload: options as Record<string, unknown> });
    if (this.editFailures.length > 0) {
      const next = this.editFailures.shift();
      if (next) throw next;
    }
  }

  async deleteReply() {
    if (this.deleteFails) throw new Error('Unknown Message');
    this.calls.push({ via: 'delete', payload: {} });
  }

  async reply(options: { content: string; flags: number }) {
    this.replied = true;
    this.calls.push({ via: 'reply', payload: options });
  }

  async followUp(options: { content: string; flags: number }) {
    this.calls.push({ via: 'followUp', payload: options });
  }

  edits() {
    return this.calls.filter(call => call.via === 'edit').map(call => call.payload);
  }
}

const picture = () => new AttachmentBuilder(Buffer.from('png'), { name: 'carte.png' });
const tabsRow = () => new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('me:profile:u1:u1').setLabel('Profil').setStyle(ButtonStyle.Primary));
const container = (text: string) => new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(text));

function fakeSources(overrides: Partial<RefugeActionSources> = {}): RefugeActionSources {
  return {
    profile: async () => ({ reply: { files: [picture()], components: [tabsRow()] }, share: { files: [picture()] } }),
    balance: async () => ({ money: 1234, level: 5, xp: { current: 40, required: 200 }, daily: { canClaim: true, nextAvailableAt: null }, streak: 3 }),
    balanceBanner: async money => Buffer.from(`jpeg ${money}`),
    balanceThumbnail: async money => Buffer.from(`thumb ${money}`),
    claimDaily: async () => ({
      status: 'claimed',
      reply: { components: [new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent('# 🎁 Daily récupéré'))], files: [picture()], componentsV2: true },
      share: { components: [new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent('# 🎁 Daily récupéré'))], componentsV2: true },
      streak: 3,
      specialReward: false,
      streakAnnounced: false,
    }),
    leaderboard: async () => ({ reply: { components: [container('Classement — Tu es #2')], componentsV2: true }, share: { components: [container('Classement — <@u1> est #2')], componentsV2: true } }),
    rlRank: async () => ({ status: 'ok', reply: { embeds: [new EmbedBuilder().setTitle('Ranks')] }, share: { embeds: [new EmbedBuilder().setTitle('Ranks')] } }),
    rlLeaderboard: async () => ({ status: 'ok', reply: { embeds: [new EmbedBuilder().setTitle('Classement RL')] }, share: { embeds: [new EmbedBuilder().setTitle('Classement RL')] } }),
    rlTournaments: async () => ({ components: [container('## 🏅 Prochains tournois Rocket League')], componentsV2: true }),
    roles: async () => ({ status: 'ok', card: container('🎭 Mes rôles'), failures: [] }),
    expedition: async () => ({ card: { components: [container('🏔️ Expédition')], componentsV2: true }, expiresAfterMs: null }),
    ...overrides,
  };
}

interface Harness extends EchoHarness {
  config: RefugeConfig;
  click(key: RefugeActionKey, userId?: string, channelId?: string, prepare?: (interaction: FakeButton) => void): Promise<FakeButton>;
  errors: unknown[];
}

function harness(
  options: { sources?: Partial<RefugeActionSources>; config?: RefugeConfig; contextual?: boolean; schedule?: (task: () => void, ms: number) => void } = {},
): Harness {
  const echo = echoHarness(options.contextual ? { components: contextualEchoRows } : {});
  const config = options.config ?? refugeConfigWith();
  const registry = new RefugeActionRegistry<FakeButton>();
  const errors: unknown[] = [];
  registerRefugeActions(registry, fakeSources(options.sources), { config: async () => config, echo: echo.echo, schedule: options.schedule });
  const deps = {
    rule: async (_guildId: string, key: RefugeActionKey) => config.settings.actions[key],
    onError: async (error: unknown) => {
      errors.push(error);
    },
  };
  return {
    ...echo,
    config,
    errors,
    async click(key, userId = 'u1', channelId = REFUGE_CHANNEL, prepare = () => {}) {
      const interaction = new FakeButton(refugeActionButtonId(key), userId, channelId);
      prepare(interaction);
      await registry.dispatch(interaction, deps);
      return interaction;
    },
  };
}

test('toutes les actions du Refuge sont branchées et répondent en éphémère', async () => {
  const h = harness({ config: refugeConfigWith(enableAllActions) });
  for (const key of REFUGE_ACTION_KEYS) {
    const interaction = await h.click(key);
    assert.deepEqual(interaction.calls[0], { via: 'defer', payload: { flags: MessageFlags.Ephemeral } }, key);
    assert.ok(interaction.edits().length >= 1, key);
    assert.equal(interaction.calls.some(call => call.via === 'followUp'), false, key);
  }
  assert.deepEqual(h.errors, []);
});

test('profil : carte privée avec ses onglets, écho public de la seule image dans le salon d activité', async () => {
  const h = harness();
  const interaction = await h.click('profile');
  const [reply, note] = interaction.edits();
  assert.equal((reply.files as unknown[]).length, 1);
  assert.equal((reply.components as unknown[]).length, 1);
  assert.equal(note.content, `-# 📣 Partagé dans <#${ACTIVITY_CHANNEL}>`);
  assert.equal(note.files, undefined);

  const [echo] = h.publisher.in(ACTIVITY_CHANNEL);
  assert.equal(echo.message.content, '👤 <@u1> présente son profil');
  assert.deepEqual(echo.message.components, []);
  assert.equal((echo.message.files as unknown[]).length, 1);
});

test('mes rôles : menu privé en Components V2, jamais d écho même réglé sur toujours', async () => {
  const config = refugeConfigWith(enableAllActions);
  config.settings.actions.roles.publicEcho = 'always';
  const h = harness({ config });
  const [reply, ...rest] = (await h.click('roles')).edits();
  assert.equal(reply.flags, MessageFlags.IsComponentsV2);
  assert.equal((reply.components as ContainerBuilder[])[0].toJSON().components.length, 1);
  assert.deepEqual(rest, []);
  assert.equal(h.publisher.sent.length, 0);

  const refused = harness({ config, sources: { roles: async () => ({ status: 'refused', message: '🚫 non' }) } });
  assert.equal((await refused.click('roles')).edits()[0].content, '🚫 non');
});

test('expédition : réponse privée sans écho, le suivi s’efface après son délai et le choix reste', async () => {
  const config = refugeConfigWith(enableAllActions);
  config.settings.actions.expedition.publicEcho = 'always';
  const timers: { task: () => void; ms: number }[] = [];
  const schedule = (task: () => void, ms: number) => {
    timers.push({ task, ms });
  };
  const tracking = harness({
    config,
    schedule,
    sources: { expedition: async () => ({ card: { components: [container('⏳ Expédition Sentier en cours')], componentsV2: true }, expiresAfterMs: 10_000 }) },
  });
  const interaction = await tracking.click('expedition');
  assert.equal(interaction.edits()[0].flags, MessageFlags.IsComponentsV2);
  assert.equal(tracking.publisher.sent.length, 0);
  assert.deepEqual(timers.map(timer => timer.ms), [10_000]);
  assert.equal(interaction.calls.some(call => call.via === 'delete'), false);
  timers[0].task();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(interaction.calls.at(-1)?.via, 'delete');

  timers.length = 0;
  await harness({ config, schedule }).click('expedition');
  assert.deepEqual(timers, [], 'le choix des catégories ne s’efface pas');
});

test('profil absent : message clair, pas d écho', async () => {
  const h = harness({ sources: { profile: async () => null } });
  const interaction = await h.click('profile');
  assert.equal(interaction.edits()[0].content, NO_PROFILE_MESSAGE);
  assert.equal(h.publisher.sent.length, 0);
});

test('double diffusion : classement dans le salon d activité, ranks RL dans le salon Rocket League', async () => {
  const h = harness();
  await h.click('leaderboard');
  await h.click('rl-rank');
  await h.click('rl-leaderboard');
  assert.deepEqual(h.publisher.sent.map(entry => entry.channelId), [ACTIVITY_CHANNEL, RL_CHANNEL, RL_CHANNEL]);
  assert.equal(h.publisher.sent[1].message.content, '🚗 <@u1> partage ses ranks Rocket League');
});

test('classement (Components V2) : la mention du partage s ajoute en bas de la réponse privée', async () => {
  const h = harness();
  const interaction = await h.click('leaderboard');
  const [reply, note] = interaction.edits();
  assert.equal(reply.flags, MessageFlags.IsComponentsV2);
  const blocks = note.components as unknown[];
  assert.equal(blocks.length, 2);
  assert.equal((blocks[1] as TextDisplayBuilder).data.content, `-# 📣 Partagé dans <#${ACTIVITY_CHANNEL}>`);
  assert.equal(note.flags, MessageFlags.IsComponentsV2);
});

test('écho du classement : sans bannière jointe, boutons contextuels allégés et transmission des réglages', async () => {
  const seen: { inThread: boolean; contextual: boolean }[] = [];
  const rowsOf = (components: unknown) => ((components ?? []) as unknown[]).filter((c): c is ActionRowBuilder<ButtonBuilder> => c instanceof ActionRowBuilder);

  const on = harness({
    contextual: true,
    sources: {
      leaderboard: async (requester, settings) => {
        seen.push({ inThread: requester.inThread, contextual: settings.contextualButtonsEnabled });
        return {
          reply: { components: [container('Classement interactif')], files: [picture()], componentsV2: true },
          share: { components: [container('Classement public')], componentsV2: true },
        };
      },
    },
  });
  await on.click('leaderboard');
  assert.deepEqual(seen, [{ inThread: false, contextual: true }]);
  const [post] = on.publisher.in(ACTIVITY_CHANNEL);
  assert.equal(post.message.files, undefined);
  assert.deepEqual(buttonIdsOf(rowsOf(post.message.components)), ['refuge:action:leaderboard', 'activity:open:leaderboards']);

  const thread = harness({ contextual: true });
  thread.publisher.threads.add(ACTIVITY_CHANNEL);
  await thread.click('leaderboard');
  assert.deepEqual(buttonIdsOf(rowsOf(thread.publisher.in(ACTIVITY_CHANNEL)[0].message.components)), ['refuge:action:leaderboard']);
});

test('tournois RL et daily ordinaire publient en V2 par défaut', async () => {
  const h = harness({ contextual: true, config: refugeConfigWith(enableAllActions) });

  await h.click('rl-tournaments');
  assert.equal(h.publisher.in(RL_CHANNEL).length, 1);
  const [rlPost] = h.publisher.in(RL_CHANNEL);
  assert.equal(rlPost.message.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(rlPost.message.allowedMentions, { parse: [] });
  const [rlHeadline] = rlPost.message.components as [TextDisplayBuilder];
  assert.equal(rlHeadline.toJSON().content, '🏅 <@u1> regarde les prochains tournois Rocket League');
  const rlRows = (rlPost.message.components as unknown[]).filter((c): c is ActionRowBuilder<ButtonBuilder> => c instanceof ActionRowBuilder);
  assert.deepEqual(buttonIdsOf(rlRows), ['activity:open:rocket-league']);

  await h.click('daily');
  assert.equal(h.publisher.in(ACTIVITY_CHANNEL).length, 1);
  const [dailyPost] = h.publisher.in(ACTIVITY_CHANNEL);
  assert.equal(dailyPost.message.flags, MessageFlags.IsComponentsV2);
  const [dailyHeadline] = dailyPost.message.components as [TextDisplayBuilder];
  assert.equal(dailyHeadline.toJSON().content, '🎁 <@u1> a récupéré son daily');
});

type Json = {
  type: number;
  content?: string;
  custom_id?: string;
  items?: { media: { url: string }; description?: string }[];
  accessory?: { type: number; media?: { url: string }; description?: string };
  components?: Json[];
};

function balanceReply(interaction: FakeButton) {
  const [reply] = interaction.edits();
  const [container] = (reply.components as ContainerBuilder[]).map(component => component.toJSON() as unknown as Json);
  const blocks = container.components ?? [];
  return {
    reply,
    files: (reply.files as AttachmentBuilder[] | undefined) ?? [],
    gallery: blocks.find(block => block.items),
    text: blocks.filter(block => block.content).map(block => block.content).join('\n'),
    buttons: blocks.flatMap(block => block.components ?? []).map(button => button.custom_id),
  };
}

test('solde : carte privée avec la bannière du vrai montant, bouton Boutique et écho public par défaut', async () => {
  const h = harness({ contextual: true });
  const interaction = await h.click('balance');
  assert.deepEqual(interaction.calls[0], { via: 'defer', payload: { flags: MessageFlags.Ephemeral } });
  const { reply, files, gallery, text, buttons } = balanceReply(interaction);
  assert.equal(reply.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(files.map(file => [file.name, String(file.attachment)]), [[BALANCE_BANNER_NAME, 'jpeg 1234']]);
  assert.deepEqual(gallery?.items, [{ media: { url: `attachment://${BALANCE_BANNER_NAME}` }, description: 'Mon solde : 1 234 RC' }]);
  assert.match(text, /Niveau \*\*5\*\*/);
  assert.match(text, /récupère-le avec le bouton 🎁 Daily/);
  assert.doesNotMatch(text, /💰/);
  assert.deepEqual(buttons, ['activity:open:shop']);

  const [, note] = interaction.edits();
  const noteBlocks = note.components as unknown[];
  assert.equal((noteBlocks.at(-1) as TextDisplayBuilder).data.content, `-# 📣 Partagé dans <#${ACTIVITY_CHANNEL}>`);

  const [post] = h.publisher.in(ACTIVITY_CHANNEL);
  assert.equal(post.message.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(post.message.allowedMentions, { parse: [] });
  const [headline, card, actionRow] = post.message.components as [TextDisplayBuilder, ContainerBuilder, ActionRowBuilder<ButtonBuilder>];
  assert.equal(headline.toJSON().content, '💰 <@u1> fait le point sur son solde');
  const cardJson = card.toJSON() as unknown as Json;
  const cardBlocks = cardJson.components ?? [];
  assert.equal(cardBlocks.find(block => block.items), undefined);
  const section = cardBlocks.find(block => block.type === ComponentType.Section);
  assert.ok(section, 'section compacte avec miniature attendue');
  assert.deepEqual(section.accessory, {
    type: ComponentType.Thumbnail,
    media: { url: `attachment://${BALANCE_ECHO_THUMBNAIL_NAME}` },
    description: 'Solde : 1 234 RC',
  });
  const cardText = (section.components ?? []).filter(block => block.content).map(block => block.content).join('\n');
  assert.match(cardText, /### \*\*1\s234\*\*/);
  assert.match(cardText, /Niveau \*\*5\*\* · 40 \/ 200 XP · 🔥 Série : 3 jours/);
  assert.match(cardText, /🎁 Daily : \*\*disponible\*\*/);
  assert.doesNotMatch(cardText, /récupère-le avec le bouton/);
  assert.deepEqual(
    ((post.message.files as AttachmentBuilder[] | undefined) ?? []).map(file => [file.name, String(file.attachment)]),
    [[BALANCE_ECHO_THUMBNAIL_NAME, 'thumb 1234']],
  );
  assert.deepEqual(buttonIdsOf([actionRow]), ['refuge:action:balance', 'activity:open:shop', 'activity:open:home']);
});

test('solde : chaque clic relit le solde et redessine son montant', async () => {
  let money = 10;
  const drawn: number[] = [];
  const h = harness({
    sources: {
      balance: async () => ({ money, level: 1, xp: { current: 0, required: 100 }, daily: { canClaim: false, nextAvailableAt: null }, streak: 0 }),
      balanceBanner: async amount => {
        drawn.push(amount);
        return Buffer.from('jpeg');
      },
    },
  });
  await h.click('balance');
  money = 1_250;
  const second = await h.click('balance');
  assert.deepEqual(drawn, [10, 1_250]);
  assert.equal(balanceReply(second).gallery?.items?.[0].description, 'Mon solde : 1 250 RC');
});

test('solde : rendu en échec, le montant part en texte en privé comme dans l écho public', async () => {
  const h = harness({ sources: { balanceBanner: async () => null, balanceThumbnail: async () => null } });
  const { files, gallery, text, buttons } = balanceReply(await h.click('balance'));
  assert.deepEqual(files, []);
  assert.equal(gallery, undefined);
  assert.match(text, /💰 \*\*1\s234\*\*/);
  assert.deepEqual(buttons, ['activity:open:shop']);

  const [post] = h.publisher.in(ACTIVITY_CHANNEL);
  assert.equal(post.message.files, undefined);
  const [, card] = post.message.components as [TextDisplayBuilder, ContainerBuilder];
  const cardBlocks = (card.toJSON() as unknown as Json).components ?? [];
  assert.equal(cardBlocks.find(block => block.type === ComponentType.Section), undefined);
  assert.match(cardBlocks.filter(block => block.content).map(block => block.content).join('\n'), /### \*\*1\s234\*\*/);
});

test('solde : pas de bouton Boutique si le dashboard l a retiré ou dans un fil (privé et écho)', async () => {
  const hidden = harness({ contextual: true, config: refugeConfigWith(settings => void (settings.activityButtons.shop = false)) });
  assert.deepEqual(balanceReply(await hidden.click('balance')).buttons, []);
  const hiddenRows = (hidden.publisher.in(ACTIVITY_CHANNEL)[0].message.components as unknown[]).filter(
    (c): c is ActionRowBuilder<ButtonBuilder> => c instanceof ActionRowBuilder,
  );
  assert.deepEqual(buttonIdsOf(hiddenRows), ['refuge:action:balance', 'activity:open:home']);

  const inThread = harness({ contextual: true });
  inThread.publisher.threads.add(ACTIVITY_CHANNEL);
  const interaction = await inThread.click('balance', 'u1', REFUGE_CHANNEL, button => Object.assign(button, { channel: { isThread: () => true } }));
  assert.deepEqual(balanceReply(interaction).buttons, []);
  const threadRows = (inThread.publisher.in(ACTIVITY_CHANNEL)[0].message.components as unknown[]).filter(
    (c): c is ActionRowBuilder<ButtonBuilder> => c instanceof ActionRowBuilder,
  );
  assert.deepEqual(buttonIdsOf(threadRows), ['refuge:action:balance']);
});

test('solde : anti-spam sur l écho public, puis publication possible pour un autre membre', async () => {
  const h = harness({ contextual: true });
  const [first, second] = await Promise.all([h.click('balance', 'u1'), h.click('balance', 'u1')]);
  assert.ok(first.edits().length >= 1 && second.edits().length >= 1);
  assert.equal(h.publisher.in(ACTIVITY_CHANNEL).length, 1);
  assert.equal([first, second].filter(interaction => interaction.edits().length === 2).length, 1);

  await h.click('balance', 'u2');
  assert.equal(h.publisher.in(ACTIVITY_CHANNEL).length, 2);
  const [headline] = h.publisher.in(ACTIVITY_CHANNEL)[1].message.components as [TextDisplayBuilder];
  assert.equal(headline.toJSON().content, '💰 <@u2> fait le point sur son solde');
});

test('solde : écho coupé au dashboard, salon absent, salon du Refuge ou erreur Discord restent non bloquants', async () => {
  const off = harness({ config: refugeConfigWith(settings => setEcho(settings, 'balance', 'off')) });
  const unset = harness({ config: refugeConfigWith(settings => { settings.activityChannelId = null; }) });
  const refuge = harness({ config: refugeConfigWith(settings => { settings.activityChannelId = REFUGE_CHANNEL; }) });
  const locked = harness();
  locked.publisher.refusals.set(ACTIVITY_CHANNEL, { ok: false, reason: 'forbidden' });
  const broken = harness();
  broken.publisher.failWith = new Error('Discord 503');

  for (const h of [off, unset, refuge, locked, broken]) {
    const interaction = await h.click('balance');
    assert.equal(interaction.edits().length, 1);
    assert.equal(h.publisher.sent.length, 0);
    assert.deepEqual(h.errors, []);
  }
  assert.equal(locked.warnings.length, 1);
  assert.equal(broken.warnings.length, 1);
});

test('solde : clic dans le salon d activité, écho seul puis carte privée pendant le cooldown', async () => {
  const h = harness({ contextual: true });
  const first = await h.click('balance', 'u1', ACTIVITY_CHANNEL);
  assert.deepEqual(first.calls.map(call => call.via), ['defer', 'delete']);
  assert.equal(h.publisher.in(ACTIVITY_CHANNEL).length, 1);

  const second = await h.click('balance', 'u1', ACTIVITY_CHANNEL);
  assert.deepEqual(second.calls.map(call => call.via), ['defer', 'edit']);
  assert.equal(h.publisher.in(ACTIVITY_CHANNEL).length, 1);
});

test('anti-spam : 2 clics du même membre = 2 réponses éphémères, 1 seul message public ; un autre membre a le sien', async () => {
  const h = harness();
  const [first, second] = await Promise.all([h.click('profile'), h.click('profile')]);
  assert.ok(first.edits().length >= 1 && second.edits().length >= 1);
  assert.equal(h.publisher.sent.length, 1);
  assert.equal([first, second].filter(interaction => interaction.edits().length === 2).length, 1);

  await h.click('profile', 'u2');
  assert.equal(h.publisher.sent.length, 2);
  assert.equal(h.publisher.sent[1].message.content, '👤 <@u2> présente son profil');
});

test('salon non configuré, salon du Refuge ou salon sans droits : réponse privée intacte, sans mention de partage', async () => {
  const unset = harness({ config: refugeConfigWith(settings => { settings.activityChannelId = null; }) });
  const refuge = harness({ config: refugeConfigWith(settings => { settings.activityChannelId = REFUGE_CHANNEL; }) });
  const locked = harness();
  locked.publisher.refusals.set(ACTIVITY_CHANNEL, { ok: false, reason: 'forbidden' });
  const deleted = harness();
  deleted.publisher.refusals.set(ACTIVITY_CHANNEL, { ok: false, reason: 'missing' });

  for (const h of [unset, refuge, locked, deleted]) {
    const interaction = await h.click('profile');
    assert.equal(interaction.edits().length, 1);
    assert.equal(h.publisher.sent.length, 0);
    assert.deepEqual(h.errors, []);
  }
  assert.equal(locked.warnings.length, 1);
  assert.equal(deleted.warnings.length, 1);
});

test('rank RL sans compte Epic : explique /rl lier, aucun écho', async () => {
  const h = harness({ sources: { rlRank: async () => ({ status: 'not-linked' }) } });
  const interaction = await h.click('rl-rank');
  assert.equal(interaction.edits()[0].content, RL_NOT_LINKED_MESSAGE);
  assert.match(RL_NOT_LINKED_MESSAGE, /\/rl lier/);
  assert.equal(h.publisher.sent.length, 0);
});

test('Rocket League indisponible : message du service, aucun écho', async () => {
  const h = harness({ sources: { rlLeaderboard: async () => ({ status: 'unavailable', message: '🚫 Prime indisponible' }) } });
  const interaction = await h.click('rl-leaderboard');
  assert.equal(interaction.edits()[0].content, '🚫 Prime indisponible');
  assert.equal(h.publisher.sent.length, 0);
});

test('daily déjà réclamé : temps restant en privé, aucun écho même en always', async () => {
  const h = harness({
    config: refugeConfigWith(settings => setEcho(settings, 'daily', 'always')),
    sources: { claimDaily: async () => ({ status: 'refused', message: '⏰ Revenez <t:1766185200:R>.' }) },
  });
  const interaction = await h.click('daily');
  assert.equal(interaction.edits()[0].content, '⏰ Revenez <t:1766185200:R>.');
  assert.equal(h.publisher.sent.length, 0);
});

test('daily réclamé : la carte du daily, série comprise, en privé', async () => {
  const h = harness();
  const interaction = await h.click('daily');
  const [reply] = interaction.edits();
  assert.equal(reply.flags, MessageFlags.IsComponentsV2);
  assert.equal((reply.components as unknown[]).length, 1);
  assert.equal(reply.content, undefined);
});

test('daily sur palier : écho public si la Vie du serveur ne l a pas annoncé', async () => {
  const claimed = (streakAnnounced: boolean) => ({
    claimDaily: async () => ({ status: 'claimed' as const, reply: { embeds: [new EmbedBuilder()] }, share: { embeds: [new EmbedBuilder()] }, streak: 7, specialReward: false, streakAnnounced }),
  });
  const alone = harness({ sources: claimed(false) });
  await alone.click('daily');
  assert.equal(alone.publisher.sent.length, 1);
  assert.equal(alone.publisher.sent[0].message.content, '🔥 <@u1> atteint **7 jours** de série et récupère son daily !');

  const highlighted = harness({ sources: claimed(true) });
  const interaction = await highlighted.click('daily');
  assert.equal(highlighted.publisher.sent.length, 0);
  assert.equal(interaction.edits().length, 1);

  const always = harness({ sources: claimed(true), config: refugeConfigWith(settings => setEcho(settings, 'daily', 'always')) });
  await always.click('daily');
  assert.equal(always.publisher.sent.length, 0);
});

test('daily avec une montagne légendaire : compte comme un jalon même en milestone_only', async () => {
  const h = harness({
    config: refugeConfigWith(settings => setEcho(settings, 'daily', 'milestone_only')),
    sources: { claimDaily: async () => ({ status: 'claimed', reply: { embeds: [new EmbedBuilder()] }, share: { embeds: [new EmbedBuilder()] }, streak: 2, specialReward: true, streakAnnounced: false }) },
  });
  await h.click('daily');
  assert.equal(h.publisher.sent[0]?.message.content, '🌟 <@u1> décroche une montagne légendaire avec son daily !');
});

test('daily en always hors palier : écho ordinaire', async () => {
  const h = harness();
  await h.click('daily');
  const [headline] = (h.publisher.sent[0]?.message.components ?? []) as TextDisplayBuilder[];
  assert.equal(headline.toJSON().content, '🎁 <@u1> a récupéré son daily');
  assert.equal(h.publisher.sent[0]?.message.flags, MessageFlags.IsComponentsV2);
});

test('tournois RL : écho V2 par défaut dans le salon RL, anti-spam, boutons contextuels et erreurs non bloquantes', async () => {
  const h = harness({ contextual: true, config: refugeConfigWith(enableAllActions) });
  const [first, second] = await Promise.all([h.click('rl-tournaments', 'u1'), h.click('rl-tournaments', 'u1')]);
  assert.ok(first.edits().length >= 1 && second.edits().length >= 1);
  assert.equal(h.publisher.in(RL_CHANNEL).length, 1);

  const thread = harness({ contextual: true, config: refugeConfigWith(enableAllActions) });
  thread.publisher.threads.add(RL_CHANNEL);
  await thread.click('rl-tournaments');
  const threadRows = (thread.publisher.in(RL_CHANNEL)[0].message.components as unknown[]).filter(
    (c): c is ActionRowBuilder<ButtonBuilder> => c instanceof ActionRowBuilder,
  );
  assert.deepEqual(threadRows, []);

  const locked = harness({ config: refugeConfigWith(enableAllActions) });
  locked.publisher.refusals.set(RL_CHANNEL, { ok: false, reason: 'forbidden' });
  const interaction = await locked.click('rl-tournaments');
  assert.equal(interaction.edits().length, 1);
  assert.equal(locked.publisher.sent.length, 0);
  assert.deepEqual(locked.errors, []);
  assert.equal(locked.warnings.length, 1);
});

test('panne d un service métier : message d échec en éphémère, erreur journalisée, aucun écho', async () => {
  const h = harness({ sources: { leaderboard: async () => { throw new Error('Mongo indisponible'); } } });
  const interaction = await h.click('leaderboard');
  assert.deepEqual(interaction.calls.at(-1), { via: 'followUp', payload: { content: FAILED_MESSAGE, flags: MessageFlags.Ephemeral } });
  assert.equal((h.errors[0] as Error).message, 'Mongo indisponible');
  assert.equal(h.publisher.sent.length, 0);
});

const buttonIdsOf = (components: unknown) =>
  ((components ?? []) as ActionRowBuilder<ButtonBuilder>[]).flatMap(r => r.components.map(b => (b.toJSON() as { custom_id: string }).custom_id));

test('écho public : les boutons contextualisés suivent la carte, selon le dashboard', async () => {
  const on = harness({ contextual: true });
  await on.click('rl-rank');
  assert.deepEqual(buttonIdsOf(on.publisher.in(RL_CHANNEL)[0].message.components), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard', 'activity:open:rocket-league']);

  on.publisher.threads.add(ACTIVITY_CHANNEL);
  await on.click('profile');
  assert.deepEqual(buttonIdsOf(on.publisher.in(ACTIVITY_CHANNEL)[0].message.components), ['refuge:action:profile', 'refuge:action:leaderboard']);

  const off = harness({ contextual: true, config: refugeConfigWith(settings => { settings.contextualButtonsEnabled = false; }) });
  await off.click('rl-rank');
  assert.deepEqual(off.publisher.in(RL_CHANNEL)[0].message.components, []);
});

test('écho du daily : carte sans bannière jointe, boutons du daily selon le dashboard et le salon', async () => {
  const always = (patch: (settings: RefugeSettings) => void = () => {}) =>
    refugeConfigWith(settings => {
      setEcho(settings, 'daily', 'always');
      patch(settings);
    });
  const rowsOf = (components: unknown) => ((components ?? []) as unknown[]).filter((c): c is ActionRowBuilder<ButtonBuilder> => c instanceof ActionRowBuilder);

  const on = harness({ contextual: true, config: always() });
  await on.click('daily');
  const [post] = on.publisher.in(ACTIVITY_CHANNEL);
  assert.equal(post.message.files, undefined);
  assert.deepEqual(buttonIdsOf(rowsOf(post.message.components)), ['activity:open:home', 'activity:open:inventory', 'activity:open:shop']);

  const noShop = harness({ contextual: true, config: always(settings => { settings.activityButtons.shop = false; }) });
  await noShop.click('daily');
  assert.deepEqual(buttonIdsOf(rowsOf(noShop.publisher.in(ACTIVITY_CHANNEL)[0].message.components)), ['activity:open:home', 'activity:open:inventory']);

  const off = harness({ contextual: true, config: always(settings => { settings.contextualButtonsEnabled = false; }) });
  await off.click('daily');
  assert.deepEqual(rowsOf(off.publisher.in(ACTIVITY_CHANNEL)[0].message.components), []);

  const thread = harness({ contextual: true, config: always() });
  thread.publisher.threads.add(ACTIVITY_CHANNEL);
  await thread.click('daily');
  assert.deepEqual(rowsOf(thread.publisher.in(ACTIVITY_CHANNEL)[0].message.components), []);
});

test('daily : la source reçoit les réglages du Refuge pour choisir les boutons de la carte privée', async () => {
  const seen: { inThread: boolean; contextual: boolean }[] = [];
  const h = harness({
    config: refugeConfigWith(settings => { settings.contextualButtonsEnabled = false; }),
    sources: {
      claimDaily: async (requester, settings) => {
        seen.push({ inThread: requester.inThread, contextual: settings.contextualButtonsEnabled });
        return { status: 'refused', message: 'déjà fait' };
      },
    },
  });
  await h.click('daily');
  assert.deepEqual(seen, [{ inThread: false, contextual: false }]);
});

test('clic dans le salon de l écho : publication publique seule, sans carte privée en double', async () => {
  const h = harness({ contextual: true });
  const interaction = await h.click('rl-rank', 'u1', RL_CHANNEL);
  assert.deepEqual(interaction.calls.map(call => call.via), ['defer', 'delete']);
  const [post] = h.publisher.in(RL_CHANNEL);
  assert.equal(post.message.content, '🚗 <@u1> partage ses ranks Rocket League');
  assert.deepEqual(buttonIdsOf(post.message.components), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard', 'activity:open:rocket-league']);
});

test('clic dans le salon de l écho pendant le cooldown : réponse éphémère seule, aucun nouveau message public', async () => {
  const h = harness({ contextual: true });
  await h.click('profile', 'u1', ACTIVITY_CHANNEL);
  const again = await h.click('profile', 'u1', ACTIVITY_CHANNEL);
  assert.equal(h.publisher.sent.length, 1);
  assert.deepEqual(again.calls.map(call => call.via), ['defer', 'edit']);
  assert.equal((again.edits()[0].files as unknown[]).length, 1);
  assert.equal(again.edits()[0].content, undefined);

  const doubleClick = harness();
  const clicks = await Promise.all([doubleClick.click('profile', 'u1', ACTIVITY_CHANNEL), doubleClick.click('profile', 'u1', ACTIVITY_CHANNEL)]);
  assert.equal(doubleClick.publisher.sent.length, 1);
  assert.deepEqual(clicks.map(click => click.calls.map(call => call.via)).sort(), [['defer', 'delete'], ['defer', 'edit']]);
});

test('clic dans le salon de l écho sans écho public (off) : réponse éphémère seule', async () => {
  const h = harness({ config: refugeConfigWith(settings => setEcho(settings, 'rl-rank', 'off')) });
  const interaction = await h.click('rl-rank', 'u1', RL_CHANNEL);
  assert.equal(h.publisher.sent.length, 0);
  assert.deepEqual(interaction.calls.map(call => call.via), ['defer', 'edit']);
});

test('réponse éphémère impossible à retirer : simple accusé, jamais la carte en double', async () => {
  const h = harness();
  const interaction = await h.click('rl-rank', 'u1', RL_CHANNEL, button => { button.deleteFails = true; });
  assert.equal(h.publisher.sent.length, 1);
  assert.deepEqual(interaction.edits(), [{ content: PUBLISHED_HERE, allowedMentions: { parse: [] } }]);
});

test('clic depuis un autre salon public : même flux que depuis le Refuge', async () => {
  const h = harness();
  const interaction = await h.click('profile', 'u1', RL_CHANNEL);
  const [reply, note] = interaction.edits();
  assert.equal((reply.files as unknown[]).length, 1);
  assert.equal(note.content, `-# 📣 Partagé dans <#${ACTIVITY_CHANNEL}>`);
  assert.deepEqual(h.publisher.sent.map(entry => entry.channelId), [ACTIVITY_CHANNEL]);
  assert.equal(interaction.calls.some(call => call.via === 'delete'), false);
});

test('dailyEchoPlan : un palier déjà annoncé par la Vie du serveur n a pas d écho Refuge', () => {
  const highlights = refugeConfigWith().settings.highlights;
  assert.deepEqual(dailyEchoPlan(highlights, { streak: 7, specialReward: false, streakAnnounced: true }), { echo: false });
  assert.deepEqual(dailyEchoPlan(highlights, { streak: 7, specialReward: true, streakAnnounced: true }), { echo: false });
  assert.deepEqual(dailyEchoPlan(highlights, { streak: 7, specialReward: false, streakAnnounced: false }), { echo: true, streakMilestone: true, milestone: true });
  assert.deepEqual(dailyEchoPlan(highlights, { streak: 8, specialReward: false, streakAnnounced: false }), { echo: true, streakMilestone: false, milestone: false });
  assert.deepEqual(dailyEchoPlan(highlights, { streak: 8, specialReward: true, streakAnnounced: false }), { echo: true, streakMilestone: false, milestone: true });
});

test('balanceText : solde, niveau, état du daily et série', () => {
  const text = balanceText({ money: 1500, level: 3, xp: { current: 10, required: 250 }, daily: { canClaim: false, nextAvailableAt: 1_766_185_200_000 }, streak: 1 });
  assert.match(text, /\*\*1\s500\*\*/);
  assert.match(text, /Niveau \*\*3\*\* · 10 \/ 250 XP/);
  assert.match(text, /déjà récupéré aujourd’hui · prochain <t:1766185200:R>/);
  assert.match(text, /Série : 1 jour$/);
});

test('repli bannière Refuge : retente sans bannière sur refus pièce jointe (50013) et conserve la carte allégée pour la note de partage', async () => {
  const banner = bannerFile('leaderboard');
  const cardWithBanner = withBanner(new ContainerBuilder(), 'leaderboard', banner)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('Classement interactif'));
  const apiError = (code: number) =>
    new DiscordAPIError({ code, message: 'refus' }, code, 403, 'PATCH', 'https://discord.com/api/v10/webhooks/app/token/messages/@original', { body: undefined });

  const h = harness({
    sources: {
      leaderboard: async () => ({
        reply: { components: [cardWithBanner], files: discordFiles([banner]), componentsV2: true },
        share: { components: [container('Classement public')], componentsV2: true },
      }),
    },
  });

  const interaction = await h.click('leaderboard', 'u1', REFUGE_CHANNEL, button => {
    button.editFailures.push(apiError(RESTJSONErrorCodes.MissingPermissions));
  });

  assert.deepEqual(h.errors, []);
  const edits = interaction.edits();
  assert.equal(edits.length, 3);
  assert.equal((edits[0].files as unknown[]).length, 1);
  assert.equal(edits[1].files, undefined);
  const fallbackContainer = (edits[1].components as ContainerBuilder[])[0].toJSON() as unknown as { components: { type: number }[] };
  assert.equal(fallbackContainer.components.some(c => c.type === ComponentType.MediaGallery), false);
  const noteContainer = (edits[2].components as ContainerBuilder[])[0].toJSON() as unknown as { components: { type: number }[] };
  assert.equal(noteContainer.components.some(c => c.type === ComponentType.MediaGallery), false);

  const expired = await h.click('leaderboard', 'u1', REFUGE_CHANNEL, button => {
    button.editFailures.push(apiError(RESTJSONErrorCodes.UnknownInteraction));
  });
  assert.equal(expired.edits().length, 1, 'une interaction périmée ne déclenche pas le repli bannière');
});
