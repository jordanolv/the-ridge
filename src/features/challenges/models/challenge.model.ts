import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';
import type { ChallengeStatus, ProofKind, RecapStatus, RewardStatus } from '../challenge.types';

class ResetUndoDoc {
  @prop({ required: true }) streak!: number;
  @prop({ required: true }) currentTarget!: number;
  @prop({ type: String, default: null }) lastResetDay!: string | null;
}

class RelayStateDoc {
  @prop({ required: true }) currentTarget!: number;
  @prop({ default: 0 }) streak!: number;
  @prop({ type: Number, default: null }) recordTarget!: number | null;
  @prop({ default: 0 }) recordStreak!: number;
  @prop({ type: String, default: null }) recordDay!: string | null;
  @prop({ type: String, default: null }) lastValidatedDay!: string | null;
  @prop({ type: String, default: null }) lastResetDay!: string | null;
  @prop({ type: String, default: null }) completedDay!: string | null;
  @prop({ _id: false, type: () => ResetUndoDoc, default: null }) resetUndo!: ResetUndoDoc | null;
  @prop({ type: String, default: null }) missedDaysFrom!: string | null;
}

class RelayRewardDoc {
  @prop({ required: true }) amount!: number;
  @prop({ required: true, type: String }) status!: RewardStatus;
  @prop({ type: Date, default: null }) claimedAt!: Date | null;
  @prop({ type: Date, default: null }) paidAt!: Date | null;
  @prop({ type: String, default: null }) error!: string | null;
}

class RelayContributionDoc {
  @prop({ required: true }) proofId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) day!: string;
  @prop({ required: true }) target!: number;
  @prop({ required: true }) reviewerId!: string;
  @prop({ required: true }) validatedAt!: Date;
  @prop({ _id: false, required: true, type: () => RelayRewardDoc }) reward!: RelayRewardDoc;
}

class MilestoneRewardDoc {
  @prop({ required: true }) money!: number;
}

class RelayMilestoneDoc {
  @prop({ required: true }) target!: number;
  @prop({ _id: false, required: true, type: () => MilestoneRewardDoc }) reward!: MilestoneRewardDoc;
}

class MilestonePayoutDoc {
  @prop({ required: true }) userId!: string;
  @prop({ _id: false, required: true, type: () => RelayRewardDoc }) reward!: RelayRewardDoc;
}

class MilestoneAwardDoc {
  @prop({ required: true }) target!: number;
  @prop({ required: true }) day!: string;
  @prop({ required: true }) proofId!: string;
  @prop({ required: true }) reachedAt!: Date;
  @prop({ type: String, default: null }) recapDay!: string | null;
  @prop({ _id: false, type: () => [MilestonePayoutDoc], default: [] }) payouts!: MilestonePayoutDoc[];
}

class ChallengeDiscordDoc {
  @prop({ type: String, default: null }) channelId!: string | null;
  @prop({ type: String, default: null }) headerMessageId!: string | null;
  @prop({ type: String, default: null }) threadId!: string | null;
  @prop({ default: 0 }) headerSyncedRevision!: number;
  @prop({ default: 0 }) headerInvalidations!: number;
  @prop({ type: String, default: null }) lastError!: string | null;
}

class ChallengeRecapDoc {
  @prop({ type: String, default: null }) day!: string | null;
  @prop({ type: String, default: null }) status!: RecapStatus | null;
  @prop({ type: Date, default: null }) claimedAt!: Date | null;
  @prop({ type: String, default: null }) messageId!: string | null;
  @prop({ default: false }) final!: boolean;
}

@index({ 'discord.threadId': 1 })
@index({ status: 1 })
export class Challenge {
  @prop({ default: 'daily-relay' }) kind!: 'daily-relay';
  @prop({ required: true, type: String }) status!: ChallengeStatus;
  @prop({ default: 0 }) revision!: number;

  @prop({ required: true }) title!: string;
  @prop({ default: '' }) rules!: string;
  @prop({ default: '' }) unit!: string;
  @prop({ required: true }) firstTarget!: number;
  @prop({ type: Number, default: null }) finalTarget!: number | null;
  @prop({ required: true }) increment!: number;
  @prop({ required: true }) resetAfterMissedDays!: number;
  @prop({ required: true }) playerCooldownDays!: number;
  @prop({ type: () => [String], default: [] }) proofKinds!: ProofKind[];
  @prop({ required: true }) recapTime!: string;
  @prop({ required: true }) rewardAmount!: number;
  @prop({ default: false }) allowSelfValidation!: boolean;
  @prop({ type: String, default: null }) validatorRoleId!: string | null;
  @prop({ _id: false, type: () => [RelayMilestoneDoc], default: [] }) milestones!: RelayMilestoneDoc[];
  @prop({ default: false }) proofOnlyThread!: boolean;

  @prop({ _id: false, required: true, type: () => RelayStateDoc }) state!: RelayStateDoc;
  @prop({ _id: false, type: () => [RelayContributionDoc], default: [] }) contributions!: RelayContributionDoc[];
  @prop({ _id: false, type: () => [MilestoneAwardDoc], default: [] }) milestoneAwards!: MilestoneAwardDoc[];
  @prop({ _id: false, type: () => ChallengeRecapDoc, default: () => ({}) }) recap!: ChallengeRecapDoc;
  @prop({ _id: false, type: () => ChallengeDiscordDoc, default: () => ({}) }) discord!: ChallengeDiscordDoc;
  @prop({ type: () => [String], default: [] }) voidedLocks!: string[];

  @prop({ type: Date, default: null }) publishLeaseUntil!: Date | null;
  @prop({ type: Date, default: null }) publishedAt!: Date | null;
  @prop({ type: Date, default: null }) closedAt!: Date | null;
}

const ChallengeModel = getModelForClass(Challenge, {
  schemaOptions: { collection: 'challenges', timestamps: true },
});

export type IChallenge = DocumentType<Challenge>;
export default ChallengeModel;
