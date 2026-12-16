import { Events, Message, PermissionFlagsBits } from 'discord.js';
import { challengeServices } from '../services/challenge.runtime';
import type { GuardOutcome } from '../services/challenge-thread-guard.service';
import type { IncomingAttachment } from '../services/thread-guard.rules';

async function guardThread(message: Message<true>, attachments: IncomingAttachment[]): Promise<GuardOutcome> {
  if (message.author.bot || message.system) return 'kept';
  const member = message.member ?? await message.guild.members.fetch(message.author.id).catch(() => null);
  if (!member) return 'kept';
  return challengeServices().threadGuard.inspect({
    threadId: message.channelId,
    messageId: message.id,
    author: {
      id: message.author.id,
      isAdmin: member.permissions.has(PermissionFlagsBits.ManageGuild),
      roleIds: [...member.roles.cache.keys()],
    },
    fromBot: message.author.bot,
    system: message.system,
    content: message.content,
    attachments,
  });
}

export default {
  name: Events.MessageCreate,
  once: false,

  async execute(_client: unknown, message: Message) {
    if (!message.inGuild() || !message.channel.isThread()) return;
    const attachments = message.attachments.map(a => ({ url: a.url, name: a.name, contentType: a.contentType }));
    try {
      if (await guardThread(message, attachments) === 'removed') return;
    } catch (error) {
      console.error('[Challenges] Modération du fil échouée :', error);
    }
    if (message.author.bot || message.attachments.size === 0) return;
    try {
      await challengeServices().review.submit({
        threadId: message.channelId,
        messageId: message.id,
        authorId: message.author.id,
        postedAt: message.createdAt,
        attachments,
      });
    } catch (error) {
      console.error('[Challenges] Dépôt de preuve échoué :', error);
    }
  },
};
