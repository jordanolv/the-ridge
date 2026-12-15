import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';
import type { ProofKind, ProofStatus } from '../challenge.types';

class ProofAttachmentDoc {
  @prop({ required: true }) url!: string;
  @prop({ required: true }) name!: string;
  @prop({ required: true, type: String }) kind!: ProofKind;
}

@index({ messageId: 1 }, { unique: true })
@index({ challengeId: 1, status: 1 })
export class ChallengeProof {
  @prop({ required: true }) challengeId!: string;
  @prop({ required: true }) threadId!: string;
  @prop({ required: true }) messageId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) postedAt!: Date;
  @prop({ required: true }) day!: string;
  @prop({ _id: false, type: () => [ProofAttachmentDoc], default: [] }) attachments!: ProofAttachmentDoc[];
  @prop({ required: true, type: String }) status!: ProofStatus;
  @prop({ type: String, default: null }) reason!: string | null;
  @prop({ type: String, default: null }) eligibleFrom!: string | null;
  @prop({ type: Number, default: null }) target!: number | null;
  @prop({ type: String, default: null }) reviewerId!: string | null;
  @prop({ type: Date, default: null }) reviewedAt!: Date | null;
  @prop({ type: Date, default: null }) lockedAt!: Date | null;
  @prop({ type: String, default: null }) lockToken!: string | null;
  @prop({ type: String, default: null }) cardMessageId!: string | null;
  @prop({ default: false }) cardSynced!: boolean;
}

const ChallengeProofModel = getModelForClass(ChallengeProof, {
  schemaOptions: { collection: 'challenge_proofs', timestamps: true },
});

export type IChallengeProof = DocumentType<ChallengeProof>;
export default ChallengeProofModel;
