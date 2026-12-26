import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GeminiBatchIllustrationProvider } from './tcg-illustration-gemini.provider';
import { TcgIllustrationProviderError } from './tcg-illustration.provider';
import { illustrationProviderFromEnv } from './tcg-illustration.runtime';

const KEY = 'cle-fictive-de-test';
const BASE = 'https://gemini.invalid';

interface Recorded {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: any;
}

function fakeFetch(responses: ((call: Recorded) => { status?: number; json?: unknown; text?: string })[]) {
  const calls: Recorded[] = [];
  const fetcher = (async (url: string | URL, init: RequestInit = {}) => {
    const call = { url: String(url), method: init.method ?? 'GET', headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const next = responses.shift();
    if (!next) throw new Error(`appel réseau inattendu : ${call.url}`);
    const reply = next(call);
    const payload = reply.text ?? JSON.stringify(reply.json ?? {});
    return new Response(payload, { status: reply.status ?? 200 });
  }) as typeof fetch;
  return { fetcher, calls };
}

const imagePart = (data: string) => ({ inlineData: { mimeType: 'image/png', data: Buffer.from(data).toString('base64') } });

test('Gemini Batch : création inline conforme à la doc (clé en en-tête, références en base64, ratio et taille)', async () => {
  const { fetcher, calls } = fakeFetch([() => ({ json: { name: 'batches/abc123', metadata: { state: 'BATCH_STATE_PENDING' } } })]);
  const provider = new GeminiBatchIllustrationProvider(KEY, fetcher, BASE);
  const created = await provider.createBatch({
    displayName: 'the-ridge-tcg-1',
    model: 'gemini-nano-banana-3',
    requests: [{ key: 'item:1', prompt: 'Une scène fictive', references: [{ data: Buffer.from('photo-fictive'), contentType: 'image/jpeg' }], aspectRatio: '2:3', imageSize: '1K' }],
  });
  assert.deepEqual(created, { name: 'batches/abc123' });
  const [call] = calls;
  assert.equal(call.method, 'POST');
  assert.equal(call.url, `${BASE}/v1beta/models/gemini-nano-banana-3:batchGenerateContent`);
  assert.equal(call.headers['x-goog-api-key'], KEY);
  assert.equal(call.url.includes(KEY), false, 'jamais de clé dans l’URL');
  const [entry] = call.body.batch.input_config.requests.requests;
  assert.equal(call.body.batch.display_name, 'the-ridge-tcg-1');
  assert.deepEqual(entry.metadata, { key: 'item:1' });
  assert.deepEqual(entry.request.generationConfig, { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3', imageSize: '1K' } });
  assert.deepEqual(entry.request.contents[0].parts, [
    { text: 'Une scène fictive' },
    { inlineData: { mimeType: 'image/jpeg', data: Buffer.from('photo-fictive').toString('base64') } },
  ]);
});

test('Gemini Batch : lecture des résultats inline, pensées ignorées, erreurs partielles et coût relevé', async () => {
  const shapes = [
    {
      metadata: { state: 'BATCH_STATE_SUCCEEDED' },
      response: {
        inlinedResponses: {
          inlinedResponses: [
            {
              metadata: { key: 'b' },
              error: { code: 400, message: 'refus de sécurité' },
            },
            {
              metadata: { key: 'a' },
              response: {
                candidates: [{ content: { parts: [{ ...imagePart('brouillon'), thought: true }, imagePart('finale')] } }],
                usageMetadata: { promptTokenCount: 3000, candidatesTokenCount: 1200, thoughtsTokenCount: 400, candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1120 }, { modality: 'TEXT', tokenCount: 80 }] },
              },
            },
          ],
        },
      },
    },
    {
      state: 'JOB_STATE_SUCCEEDED',
      dest: {
        inlinedResponses: [
          { metadata: { key: 'a' }, response: { candidates: [{ content: { parts: [imagePart('finale')] } }] } },
          { metadata: { key: 'b' }, response: { candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [{ text: 'non' }] } }] } },
        ],
      },
    },
  ];
  for (const shape of shapes) {
    const { fetcher, calls } = fakeFetch([() => ({ json: shape })]);
    const status = await new GeminiBatchIllustrationProvider(KEY, fetcher, BASE).getBatch('batches/abc123', ['a', 'b']);
    assert.equal(calls[0].url, `${BASE}/v1beta/batches/abc123`);
    assert.equal(status.state, 'succeeded');
    const [a, b] = status.results!;
    assert.equal(a.key, 'a');
    assert.equal(a.image?.data.toString(), 'finale');
    assert.equal(a.image?.contentType, 'image/png');
    assert.equal(b.image, null);
    assert.ok(b.error);
  }
  const { fetcher } = fakeFetch([() => ({ json: shapes[0] })]);
  const [first] = (await new GeminiBatchIllustrationProvider(KEY, fetcher, BASE).getBatch('batches/abc123', ['a'])).results!;
  assert.deepEqual(first.usage, { promptTokens: 3000, imageTokens: 1120, textTokens: 480 });
});

test('Gemini Batch : états en cours et terminaux, recherche paginée par nom, annulation', async () => {
  for (const [raw, state] of [
    ['JOB_STATE_PENDING', 'pending'],
    ['BATCH_STATE_RUNNING', 'running'],
    ['JOB_STATE_EXPIRED', 'expired'],
    ['BATCH_STATE_CANCELLED', 'cancelled'],
    ['JOB_STATE_FAILED', 'failed'],
  ] as const) {
    const { fetcher } = fakeFetch([() => ({ json: { metadata: { state: raw }, error: { message: 'détail' } } })]);
    const status = await new GeminiBatchIllustrationProvider(KEY, fetcher, BASE).getBatch('batches/x', ['a']);
    assert.equal(status.state, state);
    assert.equal(status.results, null);
  }

  const { fetcher, calls } = fakeFetch([
    () => ({ json: { operations: [{ name: 'batches/autre', metadata: { displayName: 'autre' } }], nextPageToken: 'page2' } }),
    () => ({ json: { operations: [{ name: 'batches/cible', metadata: { displayName: 'the-ridge-tcg-7' } }] } }),
    () => ({ json: {} }),
  ]);
  const provider = new GeminiBatchIllustrationProvider(KEY, fetcher, BASE);
  assert.equal(await provider.findBatch('the-ridge-tcg-7'), 'batches/cible');
  assert.match(calls[1].url, /pageToken=page2/);
  await provider.cancelBatch('batches/cible');
  assert.equal(calls[2].url, `${BASE}/v1beta/batches/cible:cancel`);
  assert.equal(calls[2].method, 'POST');
  await assert.rejects(provider.getBatch('../models', []), TcgIllustrationProviderError);
});

test('Gemini Batch : une erreur HTTP garde son statut, sans jamais citer la clé', async () => {
  const { fetcher } = fakeFetch([() => ({ status: 403, json: { error: { message: 'Permission denied' } } })]);
  const error = await new GeminiBatchIllustrationProvider(KEY, fetcher, BASE)
    .createBatch({ displayName: 'x', model: 'gemini-nano-banana-3', requests: [] })
    .catch(caught => caught);
  assert.ok(error instanceof TcgIllustrationProviderError);
  assert.equal(error.status, 403);
  assert.equal(error.message.includes(KEY), false);
});

test('fournisseur choisi par l’environnement : rien sans clé, simulé sur demande', () => {
  assert.equal(illustrationProviderFromEnv({}).status.name, 'none');
  assert.equal(illustrationProviderFromEnv({}).status.ready, false);
  assert.equal(illustrationProviderFromEnv({ GEMINI_API_KEY: KEY }).status.name, 'gemini');
  assert.equal(illustrationProviderFromEnv({ GEMINI_API_KEY: KEY, TCG_ILLUSTRATION_PROVIDER: 'simulated' }).status.billable, false);
  assert.equal(illustrationProviderFromEnv({ GEMINI_API_KEY: KEY, TCG_ILLUSTRATION_PROVIDER: 'none' }).status.ready, false);
});
