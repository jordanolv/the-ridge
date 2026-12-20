import type { Client } from 'discord.js';
import { ActivityCollectionService } from './activity-collection.service';
import { guildMembers } from './activity-members.runtime';
import { peakHuntersCollection } from './collections/peak-hunters.collection';

let service: ActivityCollectionService | null = null;

export function activityCollections(client: Client): ActivityCollectionService {
  service ??= new ActivityCollectionService({ provider: peakHuntersCollection, members: guildMembers(client) });
  return service;
}
