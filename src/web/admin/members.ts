import type { BotClient } from '../../bot/client';
import { ActivityRolesConfigRepository } from '../../features/activity-roles/repositories/activity-roles-config.repository';
import { PayrollConfigRepository } from '../../features/payroll/repositories/payroll-config.repository';
import { computePayroll } from '../../features/payroll/services/payroll.service';
import UserModel from '../../features/user/models/user.model';
import { runWeekly } from '../../shared/cron/weekly.cron';
import type { ActivityRolesView, AdminUsersView, PayrollConfigView, PayrollPreviewView } from './admin-parity.types';

const USER_SORT_FIELDS: Record<string, string> = {
  activity: 'stats.activityPoints',
  messages: 'stats.totalMsg',
  voice: 'stats.voiceTime',
  level: 'profil.lvl',
  money: 'profil.money',
};

const optionalId = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

function clampRange(value: unknown, min: number, max: number): number | undefined {
  const n = parseInt(String(value), 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : undefined;
}

export async function loadAdminUsers(rawSort: unknown, rawLimit: unknown): Promise<AdminUsersView> {
  const sortField = USER_SORT_FIELDS[String(rawSort ?? 'activity')] ?? USER_SORT_FIELDS.activity!;
  const parsedLimit = parseInt(String(rawLimit ?? '25'), 10) || 25;
  const limit = Math.min(Math.max(parsedLimit, 1), 100);

  const users = await UserModel.find()
    .sort({ [sortField]: -1 })
    .limit(limit)
    .select('discordId name profil stats.activityPoints stats.totalMsg stats.voiceTime stats.dailyStreak')
    .lean();

  return {
    users: users.map((u: any) => ({
      discordId: u.discordId,
      name: u.name,
      lvl: u.profil?.lvl ?? 1,
      money: u.profil?.money ?? 0,
      activityPoints: u.stats?.activityPoints ?? 0,
      totalMsg: u.stats?.totalMsg ?? 0,
      voiceTime: u.stats?.voiceTime ?? 0,
      dailyStreak: u.stats?.dailyStreak ?? 0,
    })),
  };
}

export async function loadActivityRoles(client: BotClient): Promise<ActivityRolesView> {
  const config = await ActivityRolesConfigRepository.getOrCreate();
  const guild = client.guilds.cache.get(process.env.GUILD_ID!);
  const roleName = (id?: string | null) => (id ? guild?.roles.cache.get(id)?.name ?? '(inconnu)' : null);
  return {
    enabled: config.enabled,
    activeThresholdPercent: config.activeThresholdPercent,
    regularThresholdPercent: config.regularThresholdPercent,
    roleIds: {
      podium: config.podiumRoleId ?? null,
      active: config.activeRoleId ?? null,
      regular: config.regularRoleId ?? null,
      inactive: config.inactiveRoleId ?? null,
    },
    roles: {
      podium: roleName(config.podiumRoleId),
      active: roleName(config.activeRoleId),
      regular: roleName(config.regularRoleId),
      inactive: roleName(config.inactiveRoleId),
    },
  };
}

export async function updateActivityRoles(body: Record<string, unknown>): Promise<void> {
  const activeThreshold = clampRange(body.activeThresholdPercent, 1, 100);
  const regularThreshold = clampRange(body.regularThresholdPercent, 1, 100);
  await ActivityRolesConfigRepository.update({
    ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
    ...(activeThreshold !== undefined ? { activeThresholdPercent: activeThreshold } : {}),
    ...(regularThreshold !== undefined ? { regularThresholdPercent: regularThreshold } : {}),
    ...('podiumRoleId' in body ? { podiumRoleId: optionalId(body.podiumRoleId) } : {}),
    ...('activeRoleId' in body ? { activeRoleId: optionalId(body.activeRoleId) } : {}),
    ...('regularRoleId' in body ? { regularRoleId: optionalId(body.regularRoleId) } : {}),
    ...('inactiveRoleId' in body ? { inactiveRoleId: optionalId(body.inactiveRoleId) } : {}),
  });
}

export async function runWeeklyRotation(client: BotClient): Promise<void> {
  await runWeekly(client);
}

export async function loadPayrollConfig(): Promise<PayrollConfigView> {
  const config = await PayrollConfigRepository.getOrCreate();
  return {
    enabled: config.enabled,
    budgetPerActive: config.budgetPerActive,
    smicPercent: config.smicPercent,
    qualificationThreshold: config.qualificationThreshold,
  };
}

export async function updatePayrollConfig(body: Record<string, unknown>): Promise<void> {
  const budget = clampRange(body.budgetPerActive, 1, 100_000);
  const smic = clampRange(body.smicPercent, 0, 100);
  const threshold = clampRange(body.qualificationThreshold, 0, 10_000_000);
  await PayrollConfigRepository.update({
    ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
    ...(budget !== undefined ? { budgetPerActive: budget } : {}),
    ...(smic !== undefined ? { smicPercent: smic } : {}),
    ...(threshold !== undefined ? { qualificationThreshold: threshold } : {}),
  });
}

export async function previewPayroll(query: Record<string, unknown>): Promise<PayrollPreviewView> {
  const config = await PayrollConfigRepository.getOrCreate();
  const num = (value: unknown, fallback: number) => {
    const n = parseInt(String(value), 10);
    return Number.isFinite(n) ? n : fallback;
  };
  const params = {
    budgetPerActive: num(query.budgetPerActive, config.budgetPerActive),
    smicPercent: num(query.smicPercent, config.smicPercent),
    qualificationThreshold: num(query.qualificationThreshold, config.qualificationThreshold),
  };

  const users = await UserModel.find({ 'stats.lastWeekActivityPoints': { $gt: 0 } })
    .select('discordId name stats.lastWeekActivityPoints')
    .lean();

  const scores = users
    .map((u) => ({ userId: u.discordId, name: u.name, points: u.stats?.lastWeekActivityPoints ?? 0 }))
    .sort((a, b) => b.points - a.points);

  const byId = new Map(scores.map((s) => [s.userId, s.name]));
  const slips = computePayroll(scores, params).map((s) => ({ ...s, name: byId.get(s.userId) ?? s.userId }));
  const totals = slips.map((s) => s.total).sort((a, b) => a - b);
  const median = totals.length
    ? totals.length % 2
      ? totals[(totals.length - 1) / 2]
      : (totals[totals.length / 2 - 1] + totals[totals.length / 2]) / 2
    : 0;

  return {
    params,
    scored: scores.length,
    qualified: slips.length,
    totalPaid: slips.reduce((sum, s) => sum + s.total, 0),
    median,
    min: totals[0] ?? 0,
    max: totals[totals.length - 1] ?? 0,
    slips,
  };
}
