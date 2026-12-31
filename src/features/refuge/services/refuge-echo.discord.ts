import { DiscordAPIError, PermissionFlagsBits, RESTJSONErrorCodes, type Client, type MessageCreateOptions } from 'discord.js';
import type { EchoDelivery, EchoRefusal, RefugeEchoPublisher } from './refuge-echo.service';

const PERMISSION_LABELS = {
  ViewChannel: 'Voir le salon',
  SendMessages: 'Envoyer des messages',
  SendMessagesInThreads: 'Envoyer des messages dans les fils',
  AttachFiles: 'Joindre des fichiers',
  EmbedLinks: 'Intégrer des liens',
} as const;

export type EchoPermission = keyof typeof PERMISSION_LABELS;

export function requiredEchoPermissions(message: Pick<MessageCreateOptions, 'files' | 'embeds'>, inThread: boolean): EchoPermission[] {
  const permissions: EchoPermission[] = ['ViewChannel', inThread ? 'SendMessagesInThreads' : 'SendMessages'];
  if (message.files?.length) permissions.push('AttachFiles');
  if (message.embeds?.length) permissions.push('EmbedLinks');
  return permissions;
}

export function missingPermissionsDetail(missing: EchoPermission[]): string {
  return `il me manque ${missing.map(permission => `*${PERMISSION_LABELS[permission]}*`).join(', ')}`;
}

const REFUSAL_CODES = new Map<number, EchoRefusal>([
  [RESTJSONErrorCodes.UnknownChannel, 'missing'],
  [RESTJSONErrorCodes.MissingAccess, 'forbidden'],
  [RESTJSONErrorCodes.MissingPermissions, 'forbidden'],
  [RESTJSONErrorCodes.ThreadLocked, 'forbidden'],
]);

const refusalOf = (error: unknown): EchoRefusal | null => (error instanceof DiscordAPIError ? REFUSAL_CODES.get(Number(error.code)) ?? null : null);

async function refusedOrRethrow<T>(task: () => Promise<T>): Promise<T | EchoRefusal> {
  try {
    return await task();
  } catch (error) {
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    throw error;
  }
}

const isRefusal = (value: unknown): value is EchoRefusal => typeof value === 'string';

export function discordEchoPublisher(client: () => Client): RefugeEchoPublisher {
  return {
    async publish(channelId, build): Promise<EchoDelivery> {
      const channel = await refusedOrRethrow(() => client().channels.fetch(channelId));
      if (isRefusal(channel)) return { ok: false, reason: channel };
      if (!channel) return { ok: false, reason: 'missing' };
      if (channel.isDMBased() || !channel.isSendable()) return { ok: false, reason: 'unsupported' };

      const me = channel.guild.members.me ?? (await channel.guild.members.fetchMe());
      const granted = channel.permissionsFor(me);
      const message = build({ inThread: channel.isThread(), canAttachFiles: granted?.has(PermissionFlagsBits.AttachFiles) ?? false });
      const missing = requiredEchoPermissions(message, channel.isThread()).filter(permission => !granted?.has(PermissionFlagsBits[permission]));
      if (missing.length) return { ok: false, reason: 'forbidden', detail: missingPermissionsDetail(missing) };

      if (channel.isThread() && channel.archived && !channel.locked) await channel.setArchived(false, 'Écho du Refuge').catch(() => undefined);
      const sent = await refusedOrRethrow(() => channel.send(message));
      return isRefusal(sent) ? { ok: false, reason: sent } : { ok: true };
    },
  };
}
