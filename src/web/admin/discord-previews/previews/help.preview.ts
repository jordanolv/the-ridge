import { helpCard } from '../../../../features/discord/services/help.view';
import { getBranding } from '../../../../shared/config/branding';
import { defineDiscordPreview } from '../discord-preview';
import { REFUGE_CHANNEL, SAMPLE_GUILD } from '../samples';

export default defineDiscordPreview({
  id: 'aide',
  label: 'Aide',
  location: 'Réponse visible par le seul membre qui lance /help',
  trigger: '/help, puis le menu pour détailler une catégorie',
  banner: null,
  build: async () => {
    const { brandName, currencyName } = getBranding();
    const context = { brandName, currencyName, rocketLeagueEnabled: true, isAdmin: false, guildId: SAMPLE_GUILD, refugeChannelId: REFUGE_CHANNEL };
    return [{ components: [helpCard(context)] }, { components: [helpCard(context, 'challenges')] }];
  },
});
