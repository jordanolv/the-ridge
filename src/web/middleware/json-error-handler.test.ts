import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { jsonErrorHandler } from './json-error-handler';

async function call(app: express.Express, path: string, init?: RequestInit) {
  const server = app.listen(0);
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
    return { status: response.status, type: response.headers.get('content-type') ?? '', body: await response.text() };
  } finally {
    server.close();
  }
}

function appThrowing(error: unknown) {
  const app = express();
  app.use(express.json());
  app.get('/boom', async () => {
    throw error;
  });
  app.post('/echo', (req, res) => {
    res.json(req.body);
  });
  app.use(jsonErrorHandler);
  return app;
}

test('une route async qui lève répond 500 en JSON, sans pile d’appels ni message interne', async t => {
  t.mock.method(console, 'error', () => undefined);
  const response = await call(appThrowing(new Error('Mongo timeout sur users')), '/boom');
  assert.equal(response.status, 500);
  assert.match(response.type, /application\/json/);
  assert.deepEqual(JSON.parse(response.body), { error: 'Erreur interne' });
  assert.doesNotMatch(response.body, /Mongo|at |node_modules/);
});

test('un JSON illisible reste une erreur 400 du client, sans la page HTML d’Express', async () => {
  const response = await call(appThrowing(null), '/echo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"oups"' });
  assert.equal(response.status, 400);
  assert.deepEqual(JSON.parse(response.body), { error: 'Requête invalide' });
});
