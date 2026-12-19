import type { Client } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import { ActivityCollectionService, type CollectionMembers } from './activity-collection.service';
import { peakHuntersCollection } from './collections/peak-hunters.collection';

function guildMembers(client: Client): CollectionMembers {
  return {
    async find(userId) {
      const guild = client.guilds.cache.get(getGuildId());
      const member = await guild?.members.fetch(userId).catch(() => null);
      if (!member || member.user.bot) return null;
      return { id: member.id, username: member.user.username, displayName: member.displayName };
    },
  };
}

let service: ActivityCollectionService | null = null;

export function activityCollections(client: Client): ActivityCollectionService {
  service ??= new ActivityCollectionService({ provider: peakHuntersCollection, members: guildMembers(client) });
  return service;
}
