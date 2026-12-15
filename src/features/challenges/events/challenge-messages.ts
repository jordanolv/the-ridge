import { Message } from 'discord.js';
import { challengeServices } from '../services/challenge.runtime';

export async function handleChallengeMessage(message: Message): Promise<void> {
  if (!message.channel.isThread() || message.attachments.size === 0) return;
  await challengeServices().review.submit({
    threadId: message.channelId,
    messageId: message.id,
    authorId: message.author.id,
    postedAt: message.createdAt,
    attachments: message.attachments.map(a => ({ url: a.url, name: a.name, contentType: a.contentType })),
  });
}
