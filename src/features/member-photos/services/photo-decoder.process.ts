import { createCanvas, loadImage } from '@napi-rs/canvas';
import { sniffImageType } from '../../../shared/images/image-probe';
import { detachJpegOrientation, orientationTransform, swapsAxes, type Orientation } from '../../../shared/images/jpeg-orientation';

export interface DecodeRequest {
  data: Uint8Array;
  maxSide: number;
}

export type DecodeReply =
  | { ok: true; data: Uint8Array; width: number; height: number; orientation: Orientation; rssMb: number }
  | { ok: false; error: string };

const rssMb = () => Math.round(process.resourceUsage().maxRSS / 1024);

/** Seul le libellé technique de l'erreur sort du processus, borné et sans caractère inattendu. */
const technical = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).replace(/[^\w .:,()'-]/g, '').slice(0, 80) || 'inconnue';

async function redraw({ data, maxSide }: DecodeRequest): Promise<DecodeReply> {
  const input = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const { data: decodable, orientation } = sniffImageType(input) === 'image/jpeg' ? detachJpegOrientation(input) : { data: input, orientation: 1 as const };
  const image = await loadImage(decodable);
  if (!(image.width > 0 && image.height > 0)) return { ok: false, error: 'dimensions nulles' };
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const drawnWidth = Math.max(1, Math.round(image.width * scale));
  const drawnHeight = Math.max(1, Math.round(image.height * scale));
  const [width, height] = swapsAxes(orientation) ? [drawnHeight, drawnWidth] : [drawnWidth, drawnHeight];
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.setTransform(...orientationTransform(orientation, drawnWidth, drawnHeight));
  context.drawImage(image, 0, 0, drawnWidth, drawnHeight);
  return { ok: true, data: await canvas.encode('jpeg', 90), width, height, orientation, rssMb: rssMb() };
}

process.once('message', (request: DecodeRequest) => {
  redraw(request)
    .catch((error): DecodeReply => ({ ok: false, error: technical(error) }))
    .then(reply => process.send!(reply, () => process.exit(0)));
});
