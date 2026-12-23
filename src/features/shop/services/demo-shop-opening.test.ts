import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoSeedReceipt, unseededBalances } from './demo-shop-opening';

test('base de démo : seuls les comptes crédités par le seed ont de l’argent', () => {
  const holders = [
    { discordId: '1', money: 1056, mintReceipts: [demoSeedReceipt('1')] },
    { discordId: '2', money: 0, mintReceipts: [] },
  ];
  assert.deepEqual(unseededBalances(holders), []);
});

test('copie de prod : un solde que le seed n’a pas versé bloque l’ouverture', () => {
  const holders = [
    { discordId: '1', money: 1056, mintReceipts: [demoSeedReceipt('1')] },
    { discordId: '2', money: 48_000, mintReceipts: ['christmas-gift:abc'] },
    { discordId: '3', money: 120, mintReceipts: [demoSeedReceipt('1')] },
  ];
  assert.deepEqual(
    unseededBalances(holders).map(holder => holder.discordId),
    ['2', '3'],
  );
});
