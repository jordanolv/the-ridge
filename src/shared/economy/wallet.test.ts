import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { UserService } from '../../features/user/services/user.service';
import { LogService } from '../logs/logs.service';
import { mintOnce } from './wallet';

const originals = { creditOnce: UserService.creditOnce, economy: LogService.economy, hasEconomyRef: LogService.hasEconomyRef };
after(() => {
  UserService.creditOnce = originals.creditOnce;
  LogService.economy = originals.economy;
  LogService.hasEconomyRef = originals.hasEconomyRef;
});

test('mintOnce : un journal perdu fait échouer le versement, le rejeu l’écrit sans recréditer', async () => {
  const receipts = new Set<string>();
  const logs = new Set<string>();
  let balance = 0;
  let logWrites = true;
  UserService.creditOnce = async (_id, amount, receipt) => {
    if (receipts.has(receipt)) return false;
    receipts.add(receipt);
    balance += amount;
    return true;
  };
  LogService.economy = async (_id, _amount, _reason, _feature, _flow, ref) => {
    if (logWrites && ref) logs.add(ref);
  };
  LogService.hasEconomyRef = async (_id, ref) => logs.has(ref);

  logWrites = false;
  await assert.rejects(mintOnce('ada', 150, 'Cadeau', 'christmas-gift:1'), /journal/);
  assert.equal(balance, 150);

  logWrites = true;
  await mintOnce('ada', 150, 'Cadeau', 'christmas-gift:1');
  await mintOnce('ada', 150, 'Cadeau', 'christmas-gift:1');
  assert.equal(balance, 150);
  assert.deepEqual([...logs], ['christmas-gift:1']);
});
