import type { Client } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import { LogService } from '../../../shared/logs/logs.service';
import { discordEchoPublisher, loadActivityEchoTarget } from '../../../shared/refuge/activity-echo';
import { ShopPublicationService } from './shop-publication.service';

const LOG_OPTIONS = { feature: 'activity', title: '🛒 Écho boutique' };

let service: ShopPublicationService | null = null;

export function shopPublications(client: Client): ShopPublicationService {
  service ??= new ShopPublicationService({
    target: () => loadActivityEchoTarget(getGuildId()),
    publisher: discordEchoPublisher(() => client),
    warn: message => LogService.warning(message, LOG_OPTIONS),
  });
  return service;
}
