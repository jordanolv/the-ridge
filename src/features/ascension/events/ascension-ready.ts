import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { ascensionEcho } from '../services/ascension-echo.runtime';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    const echo = ascensionEcho(client);
    BotEventBus.on('ascension:run:finished', event => {
      void echo.announce(event);
    });
  },
};
