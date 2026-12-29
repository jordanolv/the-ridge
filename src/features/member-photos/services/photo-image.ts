import { fork } from 'node:child_process';
import path from 'node:path';
import { readImageSize, sniffImageType } from '../../../shared/images/image-probe';
import type { DecodeReply, DecodeRequest } from './photo-decoder.process';
import {
  MEMBER_PHOTO_MAX_BYTES,
  MEMBER_PHOTO_MAX_PIXELS,
  MEMBER_PHOTO_MAX_SIDE,
  MEMBER_PHOTO_MIN_SIDE,
  MEMBER_PHOTO_STORED_SIDE,
  type MemberPhotosResult,
} from '../member-photos.types';

export interface SanitizedPhoto {
  data: Buffer;
  width: number;
  height: number;
}

export type PhotoSanitizer = (data: Buffer | null) => Promise<MemberPhotosResult<SanitizedPhoto>>;

const MAX_PARALLEL_DECODES = 2;
let decoding = 0;
const waiting: (() => void)[] = [];

/** Un décodage alloue largeur × hauteur × 4 octets : deux à la fois, les autres attendent leur tour. */
async function withDecodeSlot<T>(work: () => Promise<T>): Promise<T> {
  if (decoding >= MAX_PARALLEL_DECODES) await new Promise<void>(resolve => waiting.push(resolve));
  decoding += 1;
  try {
    return await work();
  } finally {
    decoding -= 1;
    waiting.shift()?.();
  }
}

const DECODE_TIMEOUT_MS = 20_000;
const DECODER = path.join(__dirname, `photo-decoder.process${path.extname(__filename)}`);
const DECODER_EXEC_ARGV = path.extname(__filename) === '.ts' ? ['--require', '@swc-node/register'] : [];

/**
 * Skia plante tout le processus (segfault) sur certains fichiers tronqués : le décodage se fait donc dans un processus
 * à part, tué au bout de 20 s. Une photo qui le fait tomber est simplement refusée, le bot continue.
 */
function redrawInIsolation(data: Buffer): Promise<SanitizedPhoto | null> {
  return new Promise(resolve => {
    const child = fork(DECODER, [], { serialization: 'advanced', execArgv: DECODER_EXEC_ARGV, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    let settled = false;
    const finish = (photo: SanitizedPhoto | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.exitCode === null) child.kill('SIGKILL');
      resolve(photo);
    };
    const timer = setTimeout(() => finish(null), DECODE_TIMEOUT_MS);
    child.once('message', (reply: DecodeReply) =>
      finish(reply.ok === true ? { data: Buffer.from(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength), width: reply.width, height: reply.height } : null),
    );
    child.once('exit', () => finish(null));
    child.once('error', () => finish(null));
    child.send({ data, maxSide: MEMBER_PHOTO_STORED_SIDE } satisfies DecodeRequest);
  });
}

const refuse = (status: 400 | 413 | 415 | 422, error: string) => ({ ok: false as const, status, error });

/** Décodée puis redessinée en JPEG : EXIF, GPS et profils retirés, orientation appliquée, côté réduit à 2048 px. */
export const sanitizeMemberPhoto: PhotoSanitizer = async data => {
  if (!data || data.length === 0) return refuse(400, 'Fichier vide');
  if (data.length > MEMBER_PHOTO_MAX_BYTES) return refuse(413, 'Photo trop lourde : 10 Mo au maximum');
  if (!sniffImageType(data)) return refuse(415, 'Format refusé : JPEG, PNG ou WebP uniquement');

  const declared = readImageSize(data);
  if (!declared || declared.width === 0 || declared.height === 0) return refuse(415, 'Photo illisible : essaie une autre image');
  if (Math.max(declared.width, declared.height) > MEMBER_PHOTO_MAX_SIDE || declared.width * declared.height > MEMBER_PHOTO_MAX_PIXELS) {
    return refuse(413, 'Photo trop grande : 50 mégapixels au maximum');
  }
  if (Math.min(declared.width, declared.height) < MEMBER_PHOTO_MIN_SIDE) {
    return refuse(422, `Photo trop petite (${declared.width} × ${declared.height} px) : au moins ${MEMBER_PHOTO_MIN_SIDE} px de large et de haut`);
  }

  const photo = await withDecodeSlot(() => redrawInIsolation(data));
  return photo ? { ok: true as const, data: photo } : refuse(415, 'Photo illisible : essaie une autre image');
};
