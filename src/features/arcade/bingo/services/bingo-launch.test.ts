import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launchBingo, type BingoLaunchSteps } from './bingo-launch';

function channel(options: { slowmode: number; failPost?: boolean; failActivate?: boolean }) {
  const events: string[] = [];
  const steps: BingoLaunchSteps = {
    currentSlowmode: () => options.slowmode,
    postBoard: async () => {
      if (options.failPost) throw new Error('envoi refusé');
      events.push('tableau');
      return { id: 'tableau' };
    },
    announce: async () => {
      events.push('annonce');
      return 'annonce';
    },
    activate: async (launch) => {
      if (options.failActivate) throw new Error('Mongo indisponible');
      events.push(`partie:${launch.originalSlowmode}`);
    },
    setSlowmode: async (seconds) => void events.push(`slowmode:${seconds}`),
    withdraw: async (launch) => void events.push(`retrait:${launch.messageId}:${launch.announceMessageId}`),
  };
  return { steps, events };
}

test('lancement : la partie est enregistrée avec le slowmode d’origine avant qu’il soit levé', async () => {
  const { steps, events } = channel({ slowmode: 300 });
  const launch = await launchBingo(steps);
  assert.deepEqual(events, ['tableau', 'annonce', 'partie:300', 'slowmode:0']);
  assert.equal(launch.originalSlowmode, 300);
});

test('sans slowmode d’origine, rien à lever', async () => {
  const { steps, events } = channel({ slowmode: 0 });
  await launchBingo(steps);
  assert.deepEqual(events, ['tableau', 'annonce', 'partie:0']);
});

test('tableau refusé : le salon garde son slowmode', async () => {
  const { steps, events } = channel({ slowmode: 300, failPost: true });
  await assert.rejects(launchBingo(steps), /envoi refusé/);
  assert.deepEqual(events, []);
});

test('partie non enregistrée : tableau et annonce retirés, slowmode intact', async () => {
  const { steps, events } = channel({ slowmode: 300, failActivate: true });
  await assert.rejects(launchBingo(steps), /Mongo indisponible/);
  assert.deepEqual(events, ['tableau', 'annonce', 'retrait:tableau:annonce']);
});
