import type { MessageCreateOptions } from 'discord.js';

export interface NoticeChannel {
  send(options: MessageCreateOptions): Promise<{ delete(): Promise<unknown> }>;
}

export interface TransientNoticeOptions {
  ttlMs: number;
  mentionUserId?: string;
  schedule?: (task: () => void, ms: number) => void;
}

export async function sendTransientNotice(channel: NoticeChannel, content: string, options: TransientNoticeOptions): Promise<boolean> {
  const allowedMentions = options.mentionUserId ? { users: [options.mentionUserId] } : { parse: [] };
  const notice = await channel.send({ content, allowedMentions }).catch(() => null);
  if (!notice) return false;
  (options.schedule ?? setTimeout)(() => void notice.delete().catch(() => {}), options.ttlMs);
  return true;
}
