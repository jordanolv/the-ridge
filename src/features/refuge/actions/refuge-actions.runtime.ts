import { BotClient } from '../../../bot/client';
import { LogService } from '../../../shared/logs/logs.service';
import { refugeActionSources } from '../../../shared/refuge/refuge-action-sources';
import { contextualEchoRows } from '../services/refuge-contextual-buttons';
import { RefugeCooldowns } from '../services/refuge-cooldowns';
import { discordEchoPublisher } from '../services/refuge-echo.discord';
import { RefugeEchoService } from '../services/refuge-echo.service';
import { renderBalanceBanner, renderBalanceThumbnail } from '../services/balance-banner.renderer';
import { refugeActions, refugeConfig } from '../services/refuge.runtime';
import { FIRST_PAGES } from '../roles/refuge-roles.rules';
import { refugeRoles } from '../roles/refuge-roles.runtime';
import { registerRefugeActions } from './index';
import type { RefugeActionSources } from './refuge-action.sources';

export const refugeEcho = new RefugeEchoService({
  channel: (settings, target) => refugeConfig.targetChannel(settings, target),
  publisher: discordEchoPublisher(() => BotClient.getInstance()),
  cooldowns: new RefugeCooldowns(),
  components: contextualEchoRows,
  warn: message => LogService.warning(message, { feature: 'refuge', title: 'Écho du Refuge' }),
});

let bannerFailing = false;
let thumbnailFailing = false;

const sources: RefugeActionSources = {
  ...refugeActionSources,
  roles: ({ guild, user }) => refugeRoles.menu(guild.id, user.id, FIRST_PAGES),
  balanceBanner: async money => {
    try {
      const banner = await renderBalanceBanner(money);
      bannerFailing = false;
      return banner;
    } catch (error) {
      if (!bannerFailing) await LogService.warning(`Bannière du solde illisible, solde envoyé en texte : ${(error as Error).message}`, { feature: 'refuge', title: 'Solde' }).catch(() => undefined);
      bannerFailing = true;
      return null;
    }
  },
  balanceThumbnail: async money => {
    try {
      const thumbnail = await renderBalanceThumbnail(money);
      thumbnailFailing = false;
      return thumbnail;
    } catch (error) {
      if (!thumbnailFailing) await LogService.warning(`Vignette du solde illisible, écho envoyé en texte : ${(error as Error).message}`, { feature: 'refuge', title: 'Solde' }).catch(() => undefined);
      thumbnailFailing = true;
      return null;
    }
  },
};

let registered = false;

export function connectedRefugeActions(): typeof refugeActions {
  if (!registered) {
    registerRefugeActions(refugeActions, sources, { config: guildId => refugeConfig.load(guildId), echo: refugeEcho });
    registered = true;
  }
  return refugeActions;
}
