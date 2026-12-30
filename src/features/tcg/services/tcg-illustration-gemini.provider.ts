import {
  TCG_ILLUSTRATION_BATCH_STATES,
  TcgIllustrationProviderError,
  type TcgIllustrationBatchState,
  type TcgIllustrationBatchStatus,
  type TcgIllustrationProvider,
  type TcgIllustrationResult,
  type TcgIllustrationUsage,
} from './tcg-illustration.provider';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com';

type Fetch = typeof fetch;
type Json = Record<string, any>;

const LIST_PAGES = 5;

function batchState(raw: unknown): TcgIllustrationBatchState {
  const name = String(raw ?? '')
    .replace(/^(JOB|BATCH)_STATE_/, '')
    .toLowerCase();
  return (TCG_ILLUSTRATION_BATCH_STATES as readonly string[]).includes(name) ? (name as TcgIllustrationBatchState) : 'pending';
}

function inlinedResponses(body: Json): Json[] | null {
  const holder = body.response?.inlinedResponses ?? body.dest?.inlinedResponses ?? body.metadata?.output?.inlinedResponses ?? body.output?.inlinedResponses;
  if (Array.isArray(holder)) return holder;
  if (Array.isArray(holder?.inlinedResponses)) return holder.inlinedResponses;
  return null;
}

const responsesFile = (body: Json): string | null =>
  body.response?.responsesFile ?? body.dest?.fileName ?? body.metadata?.output?.responsesFile ?? body.output?.responsesFile ?? null;

function usageOf(metadata: Json | undefined): TcgIllustrationUsage | null {
  if (!metadata) return null;
  const details: Json[] = Array.isArray(metadata.candidatesTokensDetails) ? metadata.candidatesTokensDetails : [];
  const candidates = Number(metadata.candidatesTokenCount ?? 0);
  const imageTokens = details.length ? details.filter(detail => detail.modality === 'IMAGE').reduce((sum, detail) => sum + Number(detail.tokenCount ?? 0), 0) : candidates;
  return {
    promptTokens: Number(metadata.promptTokenCount ?? 0),
    imageTokens,
    textTokens: Math.max(0, candidates - imageTokens) + Number(metadata.thoughtsTokenCount ?? 0),
  };
}

export function geminiResult(key: string, entry: Json | undefined): TcgIllustrationResult {
  if (!entry) return { key, image: null, error: 'Réponse absente du lot', usage: null };
  if (entry.error) return { key, image: null, error: String(entry.error.message ?? 'Erreur du fournisseur'), usage: null };
  const response: Json = entry.response ?? {};
  const usage = usageOf(response.usageMetadata);
  const candidate: Json | undefined = response.candidates?.[0];
  const parts: Json[] = candidate?.content?.parts ?? [];
  const image = parts.filter(part => !part.thought && (part.inlineData ?? part.inline_data)?.data).at(-1);
  const blob = image?.inlineData ?? image?.inline_data;
  const mimeType: string = blob?.mimeType ?? blob?.mime_type ?? '';
  if (blob && mimeType.startsWith('image/')) return { key, image: { data: Buffer.from(blob.data, 'base64'), contentType: mimeType }, error: null, usage };
  const reason = response.promptFeedback?.blockReason ?? candidate?.finishReason ?? parts.find(part => part.text)?.text ?? 'aucune image renvoyée';
  return { key, image: null, error: `Pas d’image : ${String(reason).slice(0, 300)}`, usage };
}

export class GeminiBatchIllustrationProvider implements TcgIllustrationProvider {
  readonly status = { name: 'gemini' as const, ready: true, billable: true };

  constructor(
    private readonly apiKey: string,
    private readonly fetcher: Fetch = fetch,
    private readonly base = GEMINI_API_BASE,
  ) {}

  async createBatch({ displayName, model, requests }: Parameters<TcgIllustrationProvider['createBatch']>[0]) {
    const body = {
      batch: {
        display_name: displayName,
        input_config: {
          requests: {
            requests: requests.map(request => ({
              request: {
                contents: [
                  {
                    role: 'user',
                    parts: [
                      { text: request.prompt },
                      ...request.references.map(reference => ({ inlineData: { mimeType: reference.contentType, data: reference.data.toString('base64') } })),
                    ],
                  },
                ],
                generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: request.aspectRatio, imageSize: request.imageSize } },
              },
              metadata: { key: request.key },
            })),
          },
        },
      },
    };
    const created = await this.call('POST', `/v1beta/models/${encodeURIComponent(model)}:batchGenerateContent`, body, 120_000);
    if (typeof created.name !== 'string' || !created.name.startsWith('batches/')) throw new TcgIllustrationProviderError('Réponse de création de lot inattendue', null);
    return { name: created.name as string };
  }

  async findBatch(displayName: string): Promise<string | null> {
    let pageToken = '';
    for (let page = 0; page < LIST_PAGES; page++) {
      const listed = await this.call('GET', `/v1beta/batches?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`);
      const operations: Json[] = listed.operations ?? listed.batches ?? [];
      const found = operations.find(operation => (operation.metadata?.displayName ?? operation.displayName) === displayName);
      if (found?.name) return String(found.name);
      if (!listed.nextPageToken) return null;
      pageToken = String(listed.nextPageToken);
    }
    return null;
  }

  async getBatch(name: string, keys: readonly string[]): Promise<TcgIllustrationBatchStatus> {
    const body = await this.call('GET', `/v1beta/${this.batchPath(name)}`);
    const state = batchState(body.metadata?.state ?? body.state);
    if (state !== 'succeeded') return { state, results: null, error: state === 'failed' ? String(body.error?.message ?? 'Lot en échec') : null };
    const entries = inlinedResponses(body) ?? (await this.responsesFromFile(responsesFile(body)));
    const byKey = new Map(entries.flatMap(entry => (entry.metadata?.key ?? entry.key ? [[String(entry.metadata?.key ?? entry.key), entry] as const] : [])));
    const results = keys.map((key, index) => geminiResult(key, byKey.size ? byKey.get(key) : entries[index]));
    return { state, results, error: null };
  }

  async cancelBatch(name: string): Promise<void> {
    await this.call('POST', `/v1beta/${this.batchPath(name)}:cancel`, {});
  }

  private batchPath(name: string): string {
    if (!/^batches\/[\w-]+$/.test(name)) throw new TcgIllustrationProviderError('Nom de lot invalide', null);
    return name;
  }

  private async responsesFromFile(file: string | null): Promise<Json[]> {
    if (!file || !/^files\/[\w-]+$/.test(file)) return [];
    const response = await this.fetcher(`${this.base}/download/v1beta/${file}:download?alt=media`, {
      headers: { 'x-goog-api-key': this.apiKey },
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new TcgIllustrationProviderError(`Téléchargement des résultats refusé (${response.status})`, response.status);
    return (await response.text())
      .split('\n')
      .filter(line => line.trim())
      .map(line => JSON.parse(line) as Json);
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = 30_000): Promise<Json> {
    const response = await this.fetcher(`${this.base}${path}`, {
      method,
      headers: { 'x-goog-api-key': this.apiKey, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload = (await response.json().catch(() => ({}))) as Json;
    if (!response.ok) {
      const message = typeof payload.error?.message === 'string' ? payload.error.message.slice(0, 300) : `HTTP ${response.status}`;
      throw new TcgIllustrationProviderError(`Gemini : ${message}`, response.status);
    }
    return payload;
  }
}
