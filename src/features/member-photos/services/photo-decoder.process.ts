import sharp from 'sharp';

export interface DecodeRequest {
  data: Uint8Array;
  maxSide: number;
  maxPixels: number;
}

export type DecodeReply =
  | { ok: true; data: Uint8Array; width: number; height: number; orientation: number; rssMb: number }
  | { ok: false; error: string };

sharp.cache(false);
sharp.concurrency(1);

const rssMb = () => Math.round(process.resourceUsage().maxRSS / 1024);

const technical = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/[^\w .:,()'-]/g, '').slice(0, 80) || 'inconnue';

/**
 * libvips plutôt que Skia (`@napi-rs/canvas`) : `loadImage` cherche « <svg » dans tout le fichier avant de regarder sa
 * signature, et un PNG, JPEG ou WebP dont le premier « <s » est « <svg » (métadonnée XMP, commentaire, octets en fin
 * de fichier) était lu comme un SVG puis rejeté : « Invalid SVG image ».
 */
async function redraw({ data, maxSide, maxPixels }: DecodeRequest): Promise<DecodeReply> {
  const input = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const image = sharp(input, { failOn: 'error', limitInputPixels: maxPixels, sequentialRead: true });
  const { orientation = 1 } = await image.metadata();
  const { data: output, info } = await image
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
  return { ok: true, data: output, width: info.width, height: info.height, orientation, rssMb: rssMb() };
}

process.once('message', (request: DecodeRequest) => {
  redraw(request)
    .catch((error): DecodeReply => ({ ok: false, error: technical(error) }))
    .then(reply => process.send!(reply, () => process.exit(0)));
});
