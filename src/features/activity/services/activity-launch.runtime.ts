import { LogService } from '../../../shared/logs/logs.service';
import { activityViews } from '../activity-view-catalog';
import type { ActivityLaunchDeps } from './activity-launch';
import { ActivityLiveService } from './activity-live.service';
import { LaunchIntentStore } from './launch-intents';

export const activityLaunchIntents = new LaunchIntentStore();

export const activityLaunchDeps: ActivityLaunchDeps = {
  views: activityViews,
  intents: activityLaunchIntents,
  notifyOpenActivity: (userId, scope) => ActivityLiveService.notifyLaunch(userId, scope),
  reportFailure: (error, interaction) => {
    void LogService.warning(`Lancement refusé pour <@${interaction.user.id}> dans <#${interaction.channelId}> : ${(error as Error).message}`, {
      feature: 'activity',
      title: 'Activity non lancée',
    });
  },
};
