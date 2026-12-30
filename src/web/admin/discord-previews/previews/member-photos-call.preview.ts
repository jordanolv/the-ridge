import type { EmbedBuilder } from 'discord.js';
import { PHOTO_CALL_BANNER_NAME, photoCallBanner, photoCallMessage } from '../../../../features/member-photos/services/photo-call';
import { defineDiscordPreview } from '../discord-preview';
import { LYRA } from '../samples';

export default defineDiscordPreview({
  id: 'annonce-photos',
  label: 'Annonce des portraits TCG',
  location: 'Salon où la commande est lancée',
  trigger: '/annonce-photos (propriétaire du bot)',
  banner: null,
  build: async () => {
    const data = photoCallBanner();
    const message = photoCallMessage(LYRA, data);
    return [
      {
        embeds: message.embeds as EmbedBuilder[],
        components: message.components as never,
        componentsV2: false,
        files: data ? [{ name: PHOTO_CALL_BANNER_NAME, data }] : [],
      },
    ];
  },
});
