import { getBranding } from '../../../../../shared/config/branding';
import { estimateWeeklySalary, type SalaryEstimate } from '../../../../../shared/economy/salary-estimate';
import { LogService } from '../../../../../shared/logs/logs.service';
import { UserRepository } from '../../user.repository';
import { card } from '../components/card';
import { barChart, lineChart, type AxisLabel } from '../components/charts';
import { MUTED, titledPanel } from '../components/panel';
import { rankLine } from '../components/ranking';
import { kpi } from '../components/stat-card';
import { display } from '../../../../../shared/visual-identity/nodes';
import { box, text } from '../engine/elements';
import { formatDuration, formatNumber, plural } from '../engine/format';
import { rect } from '../engine/geometry';
import { toneOf } from '../engine/tone';
import { balanceHistory, dailyTotals, parisDays } from '../engine/series';
import { defineTab } from './tab';

const DAYS = 30;
const KPI_WIDTH = 344;

export const PANELS = {
  kpis: [0, 1, 2, 3].map(i => rect(28 + i * (KPI_WIDTH + 22), 28, KPI_WIDTH, 150)),
  voice: rect(28, 200, 900, 325),
  messages: rect(28, 547, 900, 325),
  ranks: rect(950, 200, 522, 325),
  economy: rect(950, 547, 522, 325),
};

const LAYOUT = { id: 'activite', panels: [...PANELS.kpis, PANELS.voice, PANELS.messages, PANELS.ranks, PANELS.economy] };

const repository = new UserRepository();

interface Rank {
  label: string;
  rank: number;
  detail?: string;
}

export interface ActivityData {
  days: Date[];
  messages: number[];
  voice: number[];
  totalMessages: number;
  totalVoice: number;
  streak: number;
  weeklyPoints: number;
  lastWeekPoints: number;
  balance: number[];
  players: number;
  ranks: Rank[];
  salary: SalaryEstimate | null;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
export const lastWeek = (values: number[]) => sum(values.slice(-7));
export const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`;

/** La série compte aujourd'hui : elle a commencé il y a `streak - 1` jours. */
export function streakSince(days: Date[], streak: number): string {
  if (streak <= 0) return 'Aucune série en cours';
  const start = new Date(days[days.length - 1].getTime() - (streak - 1) * 86_400_000);
  return `depuis le ${start.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: streak > 300 ? 'numeric' : undefined, timeZone: 'Europe/Paris' })}`;
}

export function axisLabels(days: Date[]): AxisLabel[] {
  const short = (d: Date) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Paris' });
  return [
    { index: 0, text: short(days[0]) },
    { index: Math.floor(days.length / 2), text: short(days[Math.floor(days.length / 2)]) },
    { index: days.length - 1, text: "Aujourd'hui" },
  ];
}

export const activityTab = defineTab<ActivityData>({
  id: 'activite',
  label: 'Activité',
  emoji: '📊',
  layout: LAYOUT,

  async load({ user, account }) {
    const stats = account.stats;
    const since = parisDays(DAYS)[0];
    since.setUTCHours(0, 0, 0, 0);

    const [movements, players, messagesRank, voiceRank, streakRank, partiesRank, weeklyRank, salary] = await Promise.all([
      LogService.economyMovements(user.id, since),
      repository.countUsers(),
      repository.rankBy('stats.totalMsg', stats?.totalMsg ?? 0),
      repository.rankBy('stats.voiceTime', stats?.voiceTime ?? 0),
      repository.rankBy('stats.dailyStreak', stats?.dailyStreak ?? 0),
      repository.rankBy('stats.partyParticipated', stats?.partyParticipated ?? 0),
      repository.rankBy('stats.activityPoints', stats?.activityPoints ?? 0),
      estimateWeeklySalary(user.id),
    ]);

    return {
      days: parisDays(DAYS),
      messages: dailyTotals((stats?.messageHistory ?? []).map(m => ({ date: m.date, amount: m.count })), DAYS).map(d => d.total),
      voice: dailyTotals((stats?.voiceHistory ?? []).map(v => ({ date: v.date, amount: v.time })), DAYS).map(d => d.total),
      totalMessages: stats?.totalMsg ?? 0,
      totalVoice: stats?.voiceTime ?? 0,
      streak: stats?.dailyStreak ?? 0,
      weeklyPoints: stats?.activityPoints ?? 0,
      lastWeekPoints: stats?.lastWeekActivityPoints ?? 0,
      balance: balanceHistory(account.profil?.money ?? 0, movements, DAYS),
      players,
      ranks: [
        { label: '💬 Messages', rank: messagesRank },
        { label: '🔊 Vocal', rank: voiceRank },
        { label: '🔥 Série', rank: streakRank },
        { label: '⚡ Activité de la semaine', rank: weeklyRank },
        { label: '🎉 Soirées', rank: partiesRank, detail: plural(stats?.partyParticipated ?? 0, 'soirée') },
      ],
      salary,
    };
  },

  build(data, theme) {
    const { style } = theme;
    const tone = toneOf(style);
    const balanceNow = data.balance[data.balance.length - 1];
    const balanceDelta = balanceNow - data.balance[0];
    const chartWidth = PANELS.voice.width - 56;
    const chartHeight = PANELS.voice.height - 100;

    return card(
      theme,
      LAYOUT,
      kpi(PANELS.kpis[0], style, '💬 Messages', formatNumber(data.totalMessages), `+${formatNumber(lastWeek(data.messages))} ces 7 derniers jours`),
      kpi(PANELS.kpis[1], style, '🔊 Temps vocal', formatDuration(data.totalVoice), `+${formatDuration(lastWeek(data.voice))} ces 7 derniers jours`),
      kpi(PANELS.kpis[2], style, '🔥 Série active', plural(data.streak, 'jour'), streakSince(data.days, data.streak)),
      kpi(PANELS.kpis[3], style, '⚡ Activité de la semaine', `${formatNumber(data.weeklyPoints)} pts`, `${formatNumber(data.lastWeekPoints)} pts la semaine dernière`),

      titledPanel(PANELS.voice, style, '🔊 Vocal par jour — 30 jours', barChart(data.voice.map(s => s / 3600), chartWidth, chartHeight, style.accent, tone.ink, axisLabels(data.days))),
      titledPanel(PANELS.messages, style, '💬 Messages par jour — 30 jours', barChart(data.messages, chartWidth, chartHeight, tone.track, tone.ink, axisLabels(data.days))),

      titledPanel(
        PANELS.ranks,
        style,
        '🏆 Classements',
        box(
          { flexDirection: 'column', justifyContent: 'space-around', flexGrow: 1 },
          ...data.ranks.map(r => rankLine(r.label, r.rank, data.players, r.detail)),
        ),
      ),

      titledPanel(
        PANELS.economy,
        style,
        '💰 Économie',
        box(
          { alignItems: 'baseline', gap: 12 },
          text(display(38), `${formatNumber(balanceNow)} ${getBranding().currencySymbol}`),
          text({ fontSize: 17, ...MUTED }, `${signed(balanceDelta)} ${getBranding().currencySymbol} sur 30 jours`),
        ),
        lineChart(data.balance, PANELS.economy.width - 56, 124, style.accent, tone.ink, axisLabels(data.days)),
        box(
          { marginTop: 'auto', justifyContent: 'space-between', alignItems: 'baseline' },
          text({ fontSize: 18, ...MUTED }, 'Salaire estimé cette semaine'),
          text(
            display(26),
            data.salary ? `≈ ${formatNumber(data.salary.estimate)} ${getBranding().currencySymbol}` : 'Non éligible',
          ),
        ),
      ),
    );
  },
});
