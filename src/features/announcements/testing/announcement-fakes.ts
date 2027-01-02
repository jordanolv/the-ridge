import { ChannelType, ComponentType, PermissionFlagsBits, PermissionsBitField, type MessageCreateOptions } from 'discord.js';
import { AnnouncementDraftStore, DraftStore, type AnnouncementBatch } from '../services/announcement-drafts';
import type { AnnouncementDeps } from '../services/announcement-flow';
import { announcementCustomId, type AnnouncementAction } from '../services/announcement-message';

export const ADMIN = '111111111111111111';
export const MEMBER = '222222222222222222';
export const CHANNEL = '333333333333333333';
export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

type Json = { type: number; components?: Json[]; accessory?: Json; custom_id?: string; disabled?: boolean; label?: string; content?: string; items?: { media: { url: string } }[] };

const json = (components: MessageCreateOptions['components']) => (components ?? []).map(component => ('toJSON' in component ? component.toJSON() : component) as Json);
const walk = (nodes: Json[]): Json[] => nodes.flatMap(node => [node, ...walk(node.components ?? [])]);
export const buttons = (components: MessageCreateOptions['components']) => walk(json(components)).filter(node => node.type === ComponentType.Button);
export const texts = (components: MessageCreateOptions['components']) => walk(json(components)).flatMap(node => (node.type === ComponentType.TextDisplay ? [node.content ?? ''] : []));
export const galleryUrls = (components: MessageCreateOptions['components']) => walk(json(components)).flatMap(node => node.items?.map(item => item.media.url) ?? []);

export function harness({ canPost = true, canAttach = true, sendError }: { canPost?: boolean; canAttach?: boolean; sendError?: () => Error | null } = {}) {
  const sent: MessageCreateOptions[] = [];
  const downloads: string[] = [];
  const published: string[] = [];
  let now = 1_000_000;
  const drafts = new AnnouncementDraftStore(() => now);
  const deps: AnnouncementDeps = {
    drafts,
    batches: new DraftStore<AnnouncementBatch>(() => now),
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

export interface CommandOptions {
  userId?: string;
  admin?: boolean;
  modele?: string;
  channelType?: ChannelType;
  bouton?: string | null;
  banniere?: { url: string; size: number; contentType: string | null } | null;
  sansBanniere?: boolean;
}

export function command({ userId = ADMIN, admin = true, modele = 'expedition', channelType = ChannelType.GuildText, bouton = null, banniere = null, sansBanniere }: CommandOptions = {}) {
  const replies: { content: string; flags?: number }[] = [];
  const modals: ReturnType<import('discord.js').ModalBuilder['toJSON']>[] = [];
  const deferred: { flags?: number }[] = [];
  const edits: MessageCreateOptions[] = [];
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
    async deferReply(options: { flags?: number }) {
      deferred.push(options);
    },
    async editReply(payload: MessageCreateOptions) {
      edits.push(payload);
    },
  };
  return { interaction: interaction as never, replies, modals, deferred, edits };
}

export function modalSubmit(draftId: string, values: Record<string, string>, { userId = ADMIN, fromMessage = false } = {}) {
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

export function button(action: AnnouncementAction, draftId: string, userId = ADMIN) {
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

