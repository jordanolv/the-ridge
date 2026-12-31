import type { Client } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import { LogService } from '../../../shared/logs/logs.service';
import { discordEchoPublisher, loadActivityEchoTarget } from '../../../shared/refuge/activity-echo';
import { AscensionEchoService } from './ascension-echo.service';

const LOG_OPTIONS = { feature: 'ascension', title: '🧗 Écho Ascension' };

let service: AscensionEchoService | null = null;

export function ascensionEcho(client: Client): AscensionEchoService {
  service ??= new AscensionEchoService({
    target: () => loadActivityEchoTarget(getGuildId()),
    publisher: discordEchoPublisher(() => client),
    warn: message => LogService.warning(message, LOG_OPTIONS),
  });
  return service;
}
