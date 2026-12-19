import type { ObservedRlRank } from '../../../shared/highlights/server-highlights.types';
import type { HighlightAnnouncement, HighlightButton, HighlightSettings, LeaderSnapshot } from '../highlights.types';

const RL_ACCENT = 0x4b8ef7;
const LEADER_ACCENT = 0xf1c40f;
const DAILY_ACCENT = 0xe74c3c;

const RL_BUTTONS: HighlightButton[] = [
  { action: 'rl-rank', label: 'Mon rank', emoji: '🚗' },
  { action: 'rl-leaderboard', label: 'Classement RL', emoji: '📊' },
];
const LEADER_BUTTONS: HighlightButton[] = [
  { action: 'leaderboard', label: 'Classement', emoji: '🏆' },
  { action: 'profile', label: 'Mon profil', emoji: '👤' },
];
const DAILY_BUTTONS: HighlightButton[] = [{ action: 'daily', label: 'Daily', emoji: '🎁' }];

function contextualButtons(settings: HighlightSettings, buttons: HighlightButton[]): HighlightButton[] {
  if (!settings.contextualButtonsEnabled) return [];
  return buttons.filter(button => settings.enabledActions.has(button.action));
}

function hexColor(color: string | null, fallback: number): number {
  const parsed = color ? Number.parseInt(color.replace('#', ''), 16) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

const formatNumber = (value: number) => value.toLocaleString('fr-FR');

export function rlRankUpAnnouncement(settings: HighlightSettings, channelId: string, userId: string, rank: ObservedRlRank): HighlightAnnouncement {
  return {
    kind: 'rl-rank-up',
    channelId,
    accentColor: hexColor(rank.color, RL_ACCENT),
    lines: [
      '## 🚗 Montée de rank',
      `<@${userId}> passe **${rank.label}** en ${rank.playlistLabel} !`,
    ],
    buttons: contextualButtons(settings, RL_BUTTONS),
  };
}

export function leaderAnnouncement(settings: HighlightSettings, channelId: string, leader: LeaderSnapshot, previousUserId: string): HighlightAnnouncement {
  return {
    kind: 'leaderboard-leader',
    channelId,
    accentColor: LEADER_ACCENT,
    lines: [
      '## 👑 Nouveau n°1',
      `<@${leader.userId}> prend la tête du classement général et détrône <@${previousUserId}>.`,
      `-# Niveau ${leader.level} · ${formatNumber(leader.exp)} XP`,
    ],
    buttons: contextualButtons(settings, LEADER_BUTTONS),
  };
}

export function dailyStreakAnnouncement(settings: HighlightSettings, channelId: string, userId: string, milestone: number): HighlightAnnouncement {
  return {
    kind: 'daily-streak',
    channelId,
    accentColor: DAILY_ACCENT,
    lines: [
      '## 🔥 Série en feu',
      `<@${userId}> atteint **${milestone} jours** de série !`,
    ],
    buttons: contextualButtons(settings, DAILY_BUTTONS),
  };
}
