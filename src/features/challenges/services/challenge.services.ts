import { ChallengeDeps } from '../challenge.types';
import { ChallengeAdminService } from './challenge-admin.service';
import { ChallengeDailyService } from './challenge-daily.service';
import { ChallengePublicationService } from './challenge-publication.service';
import { ChallengeReviewService } from './challenge-review.service';
import { ChallengeThreadGuardService } from './challenge-thread-guard.service';

export interface ChallengeServices {
  admin: ChallengeAdminService;
  review: ChallengeReviewService;
  publication: ChallengePublicationService;
  daily: ChallengeDailyService;
  threadGuard: ChallengeThreadGuardService;
}

export function createChallengeServices(deps: ChallengeDeps): ChallengeServices {
  const review = new ChallengeReviewService(deps);
  const threadGuard = new ChallengeThreadGuardService(deps);
  const publication = new ChallengePublicationService(deps, threadGuard);
  const daily = new ChallengeDailyService(deps, review, publication);
  const admin = new ChallengeAdminService(deps, review, publication, daily, threadGuard);
  return { admin, review, publication, daily, threadGuard };
}
