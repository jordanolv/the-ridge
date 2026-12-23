import type { Client } from 'discord.js';
import { findGeneralLeader } from '../../../shared/leaderboard/general-leader';
import { LogService } from '../../../shared/logs/logs.service';
import { loadRefugeHighlightSettings } from '../../../shared/refuge/refuge-highlights.gateway';
import { HighlightStateRepository } from '../repositories/highlight-state.repository';
import { discordHighlightPublisher } from './highlight-discord.publisher';
import { ServerHighlightsService } from './server-highlights.service';

export const HIGHLIGHTS_LOG_FEATURE = 'highlights';

let service: ServerHighlightsService | null = null;

export function serverHighlights(client: Client): ServerHighlightsService {
  service ??= new ServerHighlightsService({
    settings: loadRefugeHighlightSettings,
    store: HighlightStateRepository,
    publisher: discordHighlightPublisher(client),
    leader: findGeneralLeader,
    log: (level, title, message) => LogService[level](message, { feature: HIGHLIGHTS_LOG_FEATURE, title: `Vie du serveur — ${title}` }),
    now: () => new Date(),
  });
  return service;
}
