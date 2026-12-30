import { getBranding } from '../../../../../../../shared/config/branding';
import { card } from '../components/card';
import { barChart, lineChart } from '../components/charts';
import { MUTED, titledPanel } from '../components/panel';
import { rankLine } from '../components/ranking';
import { kpi } from '../components/stat-card';
import { RADIUS_2026 } from '../geometry';
import { defineTabLook } from '../look';
import { box, text } from '../../../engine/elements';
import { formatDuration, formatNumber, plural } from '../../../engine/format';
import { axisLabels, lastWeek, PANELS, signed, streakSince, type ActivityData } from '../../../tabs/activity.tab';

const LAYOUT = { id: 'activite', panels: [...PANELS.kpis, PANELS.voice, PANELS.messages, PANELS.ranks, PANELS.economy], radius: RADIUS_2026 };

export const activityLook2026 = defineTabLook<ActivityData>({
  layout: LAYOUT,

  build(data, theme) {
    const { style } = theme;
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

      titledPanel(PANELS.voice, style, '🔊 Vocal par jour — 30 jours', barChart(data.voice.map(s => s / 3600), chartWidth, chartHeight, style.accent, axisLabels(data.days))),
      titledPanel(PANELS.messages, style, '💬 Messages par jour — 30 jours', barChart(data.messages, chartWidth, chartHeight, '#9b8cff', axisLabels(data.days))),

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
          text({ fontSize: 30, fontWeight: 900, color: 'white' }, `${formatNumber(balanceNow)} ${getBranding().currencySymbol}`),
          text({ fontSize: 17, color: MUTED }, `${signed(balanceDelta)} ${getBranding().currencySymbol} sur 30 jours`),
        ),
        lineChart(data.balance, PANELS.economy.width - 56, 130, '#f5c542', axisLabels(data.days)),
        box(
          { marginTop: 'auto', justifyContent: 'space-between', alignItems: 'baseline' },
          text({ fontSize: 18, color: MUTED }, 'Salaire estimé cette semaine'),
          text(
            { fontSize: 22, fontWeight: 900, color: 'white' },
            data.salary ? `≈ ${formatNumber(data.salary.estimate)} ${getBranding().currencySymbol}` : 'Non éligible',
          ),
        ),
      ),
    );
  },
});
