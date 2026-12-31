import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { DiscordPreviewDefinition, DiscordPreviewDraftMessage } from './discord-preview';
import { SAMPLE_MENTIONS } from './samples';
import type { DiscordPreview, DiscordPreviewMessage, DiscordPreviewsView } from './discord-previews.types';
import arena from './previews/arena.preview';
import arenaMatchday from './previews/arena-matchday.preview';
import daily from './previews/daily.preview';
import gamesHub from './previews/games-hub.preview';
import help from './previews/help.preview';
import leaderboard from './previews/leaderboard.preview';
import memberPhotosCall from './previews/member-photos-call.preview';
import patchnotes from './previews/patchnotes.preview';
import refuge from './previews/refuge.preview';
import { sendEmbedsPreviews } from './previews/send-embeds.preview';
import weeklyRecap from './previews/weekly-recap.preview';

export const DISCORD_PREVIEWS: readonly DiscordPreviewDefinition[] = [refuge, patchnotes, gamesHub, weeklyRecap, arena, arenaMatchday, ...sendEmbedsPreviews, memberPhotosCall, daily, leaderboard, help];

export type AttachmentUrl = (previewId: string, file: PanelFile) => string;

const toJson = (encodable: { toJSON(): unknown }) => encodable.toJSON();

function messageView(message: DiscordPreviewDraftMessage, attachmentUrl: (file: PanelFile) => string): DiscordPreviewMessage {
  return {
    componentsV2: message.componentsV2 ?? true,
    components: (message.components ?? []).map(toJson),
    embeds: (message.embeds ?? []).map(toJson),
    attachments: (message.files ?? []).map(file => ({ name: file.name, url: attachmentUrl(file) })),
  };
}

const lastFiles = new Map<string, PanelFile>();
const fileKey = (previewId: string, name: string) => `${previewId}/${name}`;

async function previewView(definition: DiscordPreviewDefinition, now: Date, attachmentUrl: AttachmentUrl): Promise<DiscordPreview> {
  const messages = await definition.build({ now });
  for (const file of messages.flatMap(message => message.files ?? [])) lastFiles.set(fileKey(definition.id, file.name), file);
  const { id, label, location, trigger, banner } = definition;
  return { id, label, location, trigger, banner, messages: messages.map(message => messageView(message, file => attachmentUrl(id, file))) };
}

export async function buildDiscordPreviews(attachmentUrl: AttachmentUrl, now = new Date()): Promise<DiscordPreviewsView> {
  const previews = await Promise.all(DISCORD_PREVIEWS.map(definition => previewView(definition, now, attachmentUrl)));
  return { now: now.toISOString(), mentions: SAMPLE_MENTIONS, previews };
}

/** Fichier d'un aperçu : celui du dernier rendu, sinon reconstruit. Une image générée suit le même chemin qu'une bannière. */
export async function discordPreviewAttachment(previewId: string, name: string, now = new Date()): Promise<PanelFile | null> {
  const cached = lastFiles.get(fileKey(previewId, name));
  if (cached) return cached;
  const definition = DISCORD_PREVIEWS.find(candidate => candidate.id === previewId);
  if (!definition) return null;
  const messages = await definition.build({ now });
  return messages.flatMap(message => message.files ?? []).find(file => file.name === name) ?? null;
}
