import { LogService } from '../../../shared/logs/logs.service';
import { ActivityAuthService } from './activity-auth.service';
import { ActivityLaunchLogger } from './activity-launch-log';

export const activityLaunchLogger = new ActivityLaunchLogger({
  identify: accessToken => ActivityAuthService.identify(accessToken),
  record: entry => LogService.record(entry),
});

export function logActivityLaunch(accessToken: string): Promise<boolean> {
  return activityLaunchLogger.logForToken(accessToken);
}
