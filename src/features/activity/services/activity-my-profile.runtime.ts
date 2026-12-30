import { rlMemberLink } from '../../../shared/rocket-league/rl-member-link';
import { UserService } from '../../user/services/user.service';
import type { ActivityMyProfileDeps } from './activity-my-profile';

export const myProfileDeps: ActivityMyProfileDeps = {
  async readAccount(userId) {
    const account = await UserService.getUserByDiscordId(userId);
    return account ? { bio: account.bio ?? null, registeredAt: account.infos?.registeredAt ?? null } : null;
  },
  writeBio: (userId, bio) => UserService.updateBio(userId, bio),
  rocketLeague: rlMemberLink,
};
