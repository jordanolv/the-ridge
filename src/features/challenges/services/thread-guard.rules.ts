import { ChallengeRecord, ProofAttachment, ProofKind } from '../challenge.types';

export interface IncomingAttachment {
  url: string;
  name: string;
  contentType: string | null;
}

export interface ReviewActor {
  id: string;
  isAdmin: boolean;
  roleIds: string[];
}

export interface ThreadMessage {
  threadId: string;
  messageId: string;
  author: ReviewActor;
  fromBot: boolean;
  system: boolean;
  content: string;
  attachments: IncomingAttachment[];
}

type GuardedChallenge = Pick<ChallengeRecord, 'status' | 'proofOnlyThread' | 'proofKinds' | 'validatorRoleId'>;

const VIDEO_EXT = /\.(mp4|mov|webm|mkv|avi|m4v)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|heic|avif)$/i;
const LINK = /https?:\/\/\S/i;

export function canReview(challenge: Pick<ChallengeRecord, 'validatorRoleId'>, actor: ReviewActor): boolean {
  return actor.isAdmin || (!!challenge.validatorRoleId && actor.roleIds.includes(challenge.validatorRoleId));
}

function kindOf(attachment: IncomingAttachment): ProofKind | null {
  const type = attachment.contentType ?? '';
  if (type.startsWith('video/') || VIDEO_EXT.test(attachment.name)) return 'video';
  if (type.startsWith('image/') || IMAGE_EXT.test(attachment.name)) return 'image';
  return null;
}

export function acceptedAttachments(challenge: Pick<ChallengeRecord, 'proofKinds'>, attachments: IncomingAttachment[]): ProofAttachment[] {
  return attachments
    .map(a => ({ url: a.url, name: a.name, kind: kindOf(a) }))
    .filter((a): a is ProofAttachment => a.kind !== null && challenge.proofKinds.includes(a.kind));
}

export function hasLink(content: string): boolean {
  return LINK.test(content);
}

/** Un lien n'est pas une preuve enregistrée, mais un validateur peut le juger : il reste. */
export function isOffTopic(challenge: GuardedChallenge, message: ThreadMessage): boolean {
  if (!challenge.proofOnlyThread || challenge.status !== 'published') return false;
  if (message.fromBot || message.system || canReview(challenge, message.author)) return false;
  return !hasLink(message.content) && acceptedAttachments(challenge, message.attachments).length === 0;
}
