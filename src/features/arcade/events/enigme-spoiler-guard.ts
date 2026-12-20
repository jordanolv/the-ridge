import { Events, type Message } from 'discord.js';
import { EnigmeService } from '../enigme/services/enigme.service';

export default {
  name: Events.MessageCreate,
  once: false,

  async execute(_client: unknown, message: Message) {
    if (!message.inGuild()) return;
    await EnigmeService.removeSpoilerMessage(message).catch(() => false);
  },
};
