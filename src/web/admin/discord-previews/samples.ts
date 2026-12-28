import type { DiscordPreviewMentions } from './discord-previews.types';

export const SAMPLE_MENTIONS: DiscordPreviewMentions = {
  users: {
    '410000000000000001': 'Lyra',
    '410000000000000002': 'Sherpa_Max',
    '410000000000000003': 'Névé',
    '410000000000000004': 'Cordée',
  },
  channels: {
    '420000000000000001': '🕹️・jeux',
    '420000000000000002': 'Feu de camp',
    '420000000000000003': 'La Cordée',
  },
  roles: {},
};

export const [LYRA, MAX, NEVE, CORDEE] = Object.keys(SAMPLE_MENTIONS.users);
export const [GAMES_CHANNEL, CAMPFIRE_CHANNEL, ROPE_CHANNEL] = Object.keys(SAMPLE_MENTIONS.channels);
