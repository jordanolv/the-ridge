import { afterEach, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonInteraction, MessageFlags } from 'discord.js';
import { handlePayslipButton, payslipButton, PAYSLIP_BUTTON_ID } from './payslip-button';
import { computePayroll, PayrollService } from '../services/payroll.service';
import { PayrollConfigRepository } from '../repositories/payroll-config.repository';
import { PayslipRepository } from '../repositories/payslip.repository';
import { PayslipRecord } from '../models/payslip.model';
import PayrollRunModel from '../models/payroll-run.model';
import { UserService } from '../../user/services/user.service';
import { LogService } from '../../../shared/logs/logs.service';

const CONFIG = { enabled: true, budgetPerActive: 250, smicPercent: 40, qualificationThreshold: 1800 };
const SCORES = [
  { userId: 'kass', points: 156_150 },
  { userId: 'lyn', points: 54_450 },
  { userId: 'elio', points: 6_750 },
  { userId: 'dormant', points: 450 },
];

afterEach(() => mock.restoreAll());

function silenceLogs() {
  for (const level of ['info', 'success', 'warning'] as const) {
    mock.method(LogService, level, async () => undefined);
  }
}

function fakeClick(userId: string) {
  const reply = mock.fn(async (_payload: unknown) => undefined);
  const interaction = { customId: PAYSLIP_BUTTON_ID, user: { id: userId }, reply } as unknown as ButtonInteraction;
  return { interaction, reply };
}

function replyText(payload: any): string {
  return JSON.stringify(payload.components.map((c: any) => c.toJSON()));
}

function sentFlags(payload: any): number {
  return payload.flags;
}

test('la paie crédite chaque qualifié du montant calculé et garde sa fiche, sans MP', async () => {
  silenceLogs();
  mock.method(PayrollConfigRepository, 'get', async () => CONFIG);
  mock.method(PayrollRunModel, 'create', async () => ({}));
  const credit = mock.method(UserService, 'updateUserMoney', async (id: string) => (id === 'lyn' ? null : { discordId: id }));
  const record = mock.method(PayslipRepository, 'record', async () => undefined);

  const slips = await PayrollService.run(SCORES);

  const expected = computePayroll(SCORES, CONFIG);
  assert.deepEqual(slips, expected);
  assert.deepEqual(
    credit.mock.calls.map(c => [c.arguments[0], c.arguments[1], c.arguments[3]]),
    expected.map(s => [s.userId, s.total, 'mint']),
  );

  const kept = record.mock.calls.map(c => c.arguments[0] as Omit<PayslipRecord, 'paidAt'>);
  assert.deepEqual(kept.map(k => k.userId), ['kass', 'elio'], 'un compte non crédité ne doit pas avoir de fiche');
  const elio = expected.find(s => s.userId === 'elio')!;
  assert.deepEqual(kept[1], {
    userId: 'elio', weekKey: kept[1].weekKey, points: elio.points, rank: 3, headcount: 3,
    base: elio.base, variable: elio.variable, total: elio.total,
  });
});

test('une semaine déjà versée ne crédite ni n enregistre rien', async () => {
  silenceLogs();
  mock.method(PayrollConfigRepository, 'get', async () => CONFIG);
  mock.method(PayrollRunModel, 'create', async () => { throw new Error('E11000 duplicate key'); });
  const credit = mock.method(UserService, 'updateUserMoney', async () => ({}));
  const record = mock.method(PayslipRepository, 'record', async () => undefined);

  assert.deepEqual(await PayrollService.run(SCORES), []);
  assert.equal(credit.mock.callCount(), 0);
  assert.equal(record.mock.callCount(), 0);
});

test('une fiche impossible à enregistrer ne bloque pas les versements suivants', async () => {
  silenceLogs();
  mock.method(console, 'error', () => undefined);
  mock.method(PayrollConfigRepository, 'get', async () => CONFIG);
  mock.method(PayrollRunModel, 'create', async () => ({}));
  const credit = mock.method(UserService, 'updateUserMoney', async (id: string) => ({ discordId: id }));
  mock.method(PayslipRepository, 'record', async () => { throw new Error('mongo down'); });

  await PayrollService.run(SCORES);
  assert.equal(credit.mock.callCount(), 3);
});

test('le bouton de l annonce n apparaît que si la paie est active', async () => {
  mock.method(PayrollConfigRepository, 'get', async () => ({ ...CONFIG, enabled: false }));
  assert.equal(await PayrollService.announcementButton(), null);

  mock.restoreAll();
  mock.method(PayrollConfigRepository, 'get', async () => CONFIG);
  const button = await PayrollService.announcementButton();
  assert.equal((button!.toJSON() as { custom_id: string }).custom_id, PAYSLIP_BUTTON_ID);
});

test('le bouton ne porte rien de propre à un message ou une semaine : il survit au redémarrage', () => {
  assert.equal((payslipButton().toJSON() as { custom_id: string }).custom_id, 'payroll:payslip');
});

const KASS_SLIP: PayslipRecord = {
  userId: 'kass', weekKey: '2026-W49', points: 156_150, rank: 1, headcount: 3,
  base: 100, variable: 512, total: 612, paidAt: new Date('2026-11-29T23:00:05Z'),
};

test('Mon salaire répond en éphémère avec la dernière fiche de celui qui clique', async () => {
  const findLatest = mock.method(PayslipRepository, 'findLatest', async (id: string) => (id === 'kass' ? KASS_SLIP : null));
  mock.method(PayrollConfigRepository, 'getOrCreate', async () => CONFIG);
  const credit = mock.method(UserService, 'updateUserMoney', async () => { throw new Error('aucun versement attendu'); });
  const { interaction, reply } = fakeClick('kass');

  await handlePayslipButton(interaction);
  await handlePayslipButton(interaction);

  assert.deepEqual(findLatest.mock.calls.map(c => c.arguments[0]), ['kass', 'kass']);
  assert.equal(credit.mock.callCount(), 0);
  assert.equal(reply.mock.callCount(), 2);
  const [first, second] = reply.mock.calls.map(c => c.arguments[0] as any);
  assert.equal(sentFlags(first) & MessageFlags.Ephemeral, MessageFlags.Ephemeral);
  assert.equal(sentFlags(first) & MessageFlags.IsComponentsV2, MessageFlags.IsComponentsV2);
  assert.equal(replyText(first), replyText(second));
  assert.match(replyText(first), /\*\*612\*\* .+ versés/);
  assert.match(replyText(first), /lundi 30 novembre/);
  assert.match(replyText(first), /1ᵉʳ sur 3 qualifiés/);
});

test('Mon salaire sans historique l explique, sans montant', async () => {
  mock.method(PayslipRepository, 'findLatest', async () => null);
  mock.method(PayrollConfigRepository, 'getOrCreate', async () => CONFIG);
  const { interaction, reply } = fakeClick('lyn');

  await handlePayslipButton(interaction);

  const payload = reply.mock.calls[0].arguments[0] as any;
  assert.equal(sentFlags(payload) & MessageFlags.Ephemeral, MessageFlags.Ephemeral);
  assert.match(replyText(payload), /Pas encore de salaire/);
  assert.match(replyText(payload), /1 800|1 800/);
  assert.doesNotMatch(replyText(payload), /versés/);
});
