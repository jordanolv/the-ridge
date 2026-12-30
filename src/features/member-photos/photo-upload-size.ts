import { MEMBER_PHOTO_MIN_SIDE, MEMBER_PHOTO_STORED_SIDE } from './member-photos.types';

export function photoUploadSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, Math.max(MEMBER_PHOTO_STORED_SIDE / Math.max(width, height), MEMBER_PHOTO_MIN_SIDE / Math.min(width, height)));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
