import { Events, Message } from 'discord.js';
import { challengeServices } from '../services/challenge.runtime';

export default {
  name: Events.MessageCreate,
  once: false,

  async execute(_client: unknown, message: Message) {
    if (message.author?.bot || !message.guild || !message.channel.isThread() || message.attachments.size === 0) return;
    try {
      await challengeServices().review.submit({
        threadId: message.channelId,
        messageId: message.id,
        authorId: message.author.id,
        postedAt: message.createdAt,
        attachments: message.attachments.map(a => ({ url: a.url, name: a.name, contentType: a.contentType })),
      });
    } catch (error) {
      console.error('[Challenges] Dépôt de preuve échoué :', error);
    }
  },
};
