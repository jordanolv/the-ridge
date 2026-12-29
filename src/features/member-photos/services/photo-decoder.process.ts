import { createCanvas, loadImage } from '@napi-rs/canvas';

export interface DecodeRequest {
  data: Uint8Array;
  maxSide: number;
}

export type DecodeReply = { ok: true; data: Uint8Array; width: number; height: number } | { ok: false };

async function redraw({ data, maxSide }: DecodeRequest): Promise<DecodeReply> {
  const image = await loadImage(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  if (!(image.width > 0 && image.height > 0)) return { ok: false };
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return { ok: true, data: await canvas.encode('jpeg', 90), width, height };
}

process.once('message', (request: DecodeRequest) => {
  redraw(request)
    .catch((): DecodeReply => ({ ok: false }))
    .then(reply => process.send!(reply, () => process.exit(0)));
});
