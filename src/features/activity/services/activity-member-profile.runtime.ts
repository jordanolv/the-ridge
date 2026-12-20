import type { Client } from 'discord.js';
import { ActivityHomeService } from './activity-home.service';
import { ActivityMemberProfileService } from './activity-member-profile';
import { guildMembers } from './activity-members.runtime';
import { ActivityStatsService } from './activity-stats.service';

let service: ActivityMemberProfileService | null = null;

export function activityMemberProfiles(client: Client): ActivityMemberProfileService {
  service ??= new ActivityMemberProfileService({
    members: guildMembers(client),
    home: member => ActivityHomeService.summary(member),
    leaderboards: member => ActivityStatsService.leaderboards(member.id, member.username),
  });
  return service;
}
