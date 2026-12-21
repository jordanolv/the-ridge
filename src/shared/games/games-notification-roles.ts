import { GamesForumService } from '../../features/discord/services/games-forum.service';
import type { NotificationRoles } from '../../features/games-hub/games-hub.types';

export async function gamesNotificationRoles(): Promise<NotificationRoles> {
  return (await GamesForumService.getConfig()).pingRoles;
}
