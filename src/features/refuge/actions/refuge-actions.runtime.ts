import { BotClient } from '../../../bot/client';
import { LogService } from '../../../shared/logs/logs.service';
import { refugeActionSources } from '../../../shared/refuge/refuge-action-sources';
import { contextualEchoRows } from '../services/refuge-contextual-buttons';
import { RefugeCooldowns } from '../services/refuge-cooldowns';
import { discordEchoPublisher } from '../services/refuge-echo.discord';
import { RefugeEchoService } from '../services/refuge-echo.service';
import { refugeActions, refugeConfig } from '../services/refuge.runtime';
import { registerRefugeActions } from './index';

export const refugeEcho = new RefugeEchoService({
  channel: (settings, target) => refugeConfig.targetChannel(settings, target),
  publisher: discordEchoPublisher(() => BotClient.getInstance()),
  cooldowns: new RefugeCooldowns(),
  components: contextualEchoRows,
  warn: message => LogService.warning(message, { feature: 'refuge', title: 'Écho du Refuge' }),
});

let registered = false;

export function connectedRefugeActions(): typeof refugeActions {
  if (!registered) {
    registerRefugeActions(refugeActions, refugeActionSources, { config: guildId => refugeConfig.load(guildId), echo: refugeEcho });
    registered = true;
  }
  return refugeActions;
}
