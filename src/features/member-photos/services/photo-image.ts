import { fork } from 'node:child_process';
import path from 'node:path';
import { identifyUnsupportedImage, readImageSize, sniffImageType } from '../../../shared/images/image-probe';
import { describeImageStructure } from '../../../shared/images/image-structure';
import type { DecodeReply, DecodeRequest } from './photo-decoder.process';
import type { PhotoDiagnostic, PhotoDecodeFailure } from './photo-diagnostics';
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

export interface PhotoDecoder {
  modulePath: string;
  execArgv: string[];
  args?: string[];
  timeoutMs: number;
}

export interface PhotoSanitizerOptions {
  report?: (diagnostic: PhotoDiagnostic) => void;
  decoder?: Partial<PhotoDecoder>;
}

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

const DEFAULT_DECODER: PhotoDecoder = {
  modulePath: path.join(__dirname, `photo-decoder.process${path.extname(__filename)}`),
  execArgv: path.extname(__filename) === '.ts' ? ['--require', '@swc-node/register'] : [],
  timeoutMs: 20_000,
};

const SLOW_DECODE_MS = 5_000;

/** Un plantage natif vient du fichier qu'on décode ; un SIGKILL qu'on n'a pas envoyé, du système (mémoire). */
const FILE_CRASH_SIGNALS = new Set<NodeJS.Signals>(['SIGSEGV', 'SIGBUS', 'SIGFPE', 'SIGILL', 'SIGABRT']);

type DecodeOutcome =
  | { ok: true; photo: SanitizedPhoto; orientation: number; rssMb: number }
  | { ok: false; failure: PhotoDecodeFailure; detail?: string };

function exitFailure(code: number | null, signal: NodeJS.Signals | null): DecodeOutcome {
  if (signal && FILE_CRASH_SIGNALS.has(signal)) return { ok: false, failure: 'crashed', detail: signal };
  if (signal === 'SIGKILL') return { ok: false, failure: 'killed', detail: signal };
  return { ok: false, failure: 'no-reply', detail: signal ?? `code ${code}` };
}

/**
 * Un décodeur natif qui plante sur un fichier fait tomber tout le processus : le décodage se fait donc dans un processus
 * à part, tué au bout du délai. La fin est lue sur `close` et non `exit` : `close` n'arrive qu'une fois le canal vidé,
 * la réponse ne peut pas être perdue derrière la sortie du processus.
 */
function redrawInIsolation(data: Buffer, decoder: PhotoDecoder): Promise<DecodeOutcome> {
  return new Promise(resolve => {
    let settled = false;
    let exit: { code: number | null; signal: NodeJS.Signals | null } = { code: null, signal: null };
    const child = fork(decoder.modulePath, decoder.args ?? [], {
      serialization: 'advanced',
      execArgv: decoder.execArgv,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const finish = (outcome: DecodeOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      resolve(outcome);
    };
    const timer = setTimeout(() => finish({ ok: false, failure: 'timeout' }), decoder.timeoutMs);
    child.once('message', (reply: DecodeReply) =>
      finish(
        reply.ok === true
          ? {
              ok: true,
              photo: { data: Buffer.from(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength), width: reply.width, height: reply.height },
              orientation: reply.orientation,
              rssMb: reply.rssMb,
            }
          : { ok: false, failure: 'undecodable', detail: reply.error },
      ),
    );
    child.once('exit', (code, signal) => (exit = { code, signal }));
    child.once('close', () => finish(exitFailure(exit.code, exit.signal)));
    child.once('error', error => finish({ ok: false, failure: 'unavailable', detail: (error as NodeJS.ErrnoException).code ?? 'error' }));
    child.send({ data, maxSide: MEMBER_PHOTO_STORED_SIDE, maxPixels: MEMBER_PHOTO_MAX_PIXELS } satisfies DecodeRequest, error => {
      if (error) finish({ ok: false, failure: 'unavailable', detail: (error as NodeJS.ErrnoException).code ?? 'send' });
    });
  });
}

const refuse = (status: 400 | 413 | 415 | 422 | 503, error: string) => ({ ok: false as const, status, error });

export const UNREADABLE_PHOTO = 'Photo illisible : essaie une autre image';
export const DECODER_UNAVAILABLE = 'La photo n’a pas pu être traitée de notre côté : réessaie dans quelques minutes';

const INTERNAL_FAILURES = new Set<PhotoDecodeFailure>(['timeout', 'killed', 'no-reply', 'unavailable']);

/** Décodée puis redessinée en JPEG : EXIF, GPS et profils retirés, orientation appliquée, côté réduit à 2048 px. */
export function memberPhotoSanitizer(options: PhotoSanitizerOptions = {}): PhotoSanitizer {
  const decoder: PhotoDecoder = { ...DEFAULT_DECODER, ...options.decoder };
  const report = options.report ?? (() => undefined);

  return async data => {
    if (!data || data.length === 0) return refuse(400, 'Fichier vide');
    const bytes = data.length;
    if (bytes > MEMBER_PHOTO_MAX_BYTES) {
      report({ outcome: 'refused', cause: 'too-heavy', format: sniffImageType(data) ?? identifyUnsupportedImage(data) ?? 'inconnu', bytes });
      return refuse(413, 'Photo trop lourde : 10 Mo au maximum');
    }
    const type = sniffImageType(data);
    if (!type) {
      const unsupported = identifyUnsupportedImage(data);
      report({ outcome: 'refused', cause: 'format', format: unsupported ?? 'inconnu', bytes });
      return refuse(415, `Format${unsupported ? ` ${unsupported}` : ''} refusé : JPEG, PNG ou WebP uniquement`);
    }

    const declared = readImageSize(data);
    if (!declared || declared.width === 0 || declared.height === 0) {
      report({ outcome: 'refused', cause: 'header', format: type, bytes, structure: describeImageStructure(data) });
      return refuse(415, UNREADABLE_PHOTO);
    }
    const size = { width: declared.width, height: declared.height };
    if (Math.max(declared.width, declared.height) > MEMBER_PHOTO_MAX_SIDE || declared.width * declared.height > MEMBER_PHOTO_MAX_PIXELS) {
      report({ outcome: 'refused', cause: 'too-large', format: type, bytes, ...size });
      return refuse(413, 'Photo trop grande : 50 mégapixels au maximum');
    }
    if (Math.min(declared.width, declared.height) < MEMBER_PHOTO_MIN_SIDE) {
      report({ outcome: 'refused', cause: 'too-small', format: type, bytes, ...size });
      return refuse(422, `Photo trop petite (${declared.width} × ${declared.height} px) : au moins ${MEMBER_PHOTO_MIN_SIDE} px de large et de haut`);
    }

    const queuedAt = Date.now();
    let startedAt = queuedAt;
    const outcome = await withDecodeSlot(() => {
      startedAt = Date.now();
      return redrawInIsolation(data, decoder);
    });
    const timing = { waitedMs: startedAt - queuedAt, durationMs: Date.now() - startedAt };

    if (outcome.ok === true) {
      if (timing.durationMs >= SLOW_DECODE_MS) {
        report({ outcome: 'slow', cause: 'slow', format: type, bytes, ...size, ...timing, orientation: outcome.orientation, rssMb: outcome.rssMb });
      }
      return { ok: true as const, data: outcome.photo };
    }
    const internal = INTERNAL_FAILURES.has(outcome.failure);
    report({
      outcome: internal ? 'failed' : 'refused',
      cause: outcome.failure,
      format: type,
      bytes,
      ...size,
      ...timing,
      detail: outcome.detail,
      structure: describeImageStructure(data),
    });
    return internal ? refuse(503, DECODER_UNAVAILABLE) : refuse(415, UNREADABLE_PHOTO);
  };
}

export const sanitizeMemberPhoto: PhotoSanitizer = memberPhotoSanitizer();
