import { rlMemberLink } from '../../../shared/rocket-league/rl-member-link';
import { memberProfile } from '../../../shared/user/member-profile';
import type { ActivityMyProfileDeps } from './activity-my-profile';

export const myProfileDeps: ActivityMyProfileDeps = {
  readAccount: memberProfile.read,
  writeBio: memberProfile.writeBio,
  rocketLeague: rlMemberLink,
};
