import { createHash } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';
import type { TcgIllustrationBatchStatus, TcgIllustrationProvider, TcgIllustrationRequest, TcgIllustrationResult } from './tcg-illustration.provider';

const SIZES: Record<string, [number, number]> = { '5:4': [640, 512], '2:3': [512, 768] };

async function placeholder(request: TcgIllustrationRequest): Promise<Buffer> {
  const [width, height] = SIZES[request.aspectRatio] ?? [512, 512];
  const hue = createHash('sha256').update(request.key).digest()[0] * 1.4;
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, `hsl(${hue}, 55%, 72%)`);
  sky.addColorStop(1, `hsl(${(hue + 40) % 360}, 45%, 30%)`);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  context.fillStyle = 'rgba(15, 23, 42, 0.85)';
  context.beginPath();
  context.moveTo(0, height);
  context.lineTo(width * 0.3, height * 0.45);
  context.lineTo(width * 0.5, height * 0.6);
  context.lineTo(width * 0.75, height * 0.3);
  context.lineTo(width, height * 0.7);
  context.lineTo(width, height);
  context.fill();
  context.fillStyle = 'rgba(255, 255, 255, 0.85)';
  context.font = `bold ${Math.round(width / 14)}px sans-serif`;
  context.fillText('SIMULATION', width * 0.06, height * 0.12);
  return canvas.encode('png');
}

/** Fournisseur de développement : aucun appel réseau, une image de remplacement par demande, prête au deuxième passage. */
export class SimulatedIllustrationProvider implements TcgIllustrationProvider {
  readonly status = { name: 'simulated' as const, ready: true, billable: false };
  private readonly batches = new Map<string, { displayName: string; requests: TcgIllustrationRequest[]; polls: number }>();
  private sequence = 0;

  async createBatch({ displayName, requests }: Parameters<TcgIllustrationProvider['createBatch']>[0]) {
    const name = `batches/simulated-${++this.sequence}-${Date.now().toString(36)}`;
    this.batches.set(name, { displayName, requests, polls: 0 });
    return { name };
  }

  async findBatch(displayName: string) {
    for (const [name, batch] of this.batches) if (batch.displayName === displayName) return name;
    return null;
  }

  async getBatch(name: string, keys: readonly string[]): Promise<TcgIllustrationBatchStatus> {
    const batch = this.batches.get(name);
    if (!batch) return { state: 'failed', results: null, error: 'Lot simulé perdu au redémarrage' };
    if (batch.polls++ === 0) return { state: 'running', results: null, error: null };
    const byKey = new Map(batch.requests.map(request => [request.key, request]));
    const results: TcgIllustrationResult[] = await Promise.all(
      keys.map(async key => {
        const request = byKey.get(key);
        if (!request) return { key, image: null, error: 'Demande inconnue', usage: null };
        return { key, image: { data: await placeholder(request), contentType: 'image/png' }, error: null, usage: { promptTokens: 0, imageTokens: 0, textTokens: 0 } };
      }),
    );
    return { state: 'succeeded', results, error: null };
  }

  async cancelBatch(name: string) {
    this.batches.delete(name);
  }
}
