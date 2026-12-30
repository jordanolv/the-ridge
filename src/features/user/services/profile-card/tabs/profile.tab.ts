import { getBranding } from '../../../../../shared/config/branding';
import { MONO_FONT } from '../../../../../shared/visual-identity/fonts';
import { ridgeLogo, SUMMIT_STICKER_RATIO } from '../../../../../shared/visual-identity/marks';
import { mono, slashLabel } from '../../../../../shared/visual-identity/nodes';
import { UserMountainsRepository } from '../../../../peak-hunters/repositories/user-mountains.repository';
import { MountainService } from '../../../../peak-hunters/services/mountain.service';
import { activityChart } from '../components/activity-chart';
import { card } from '../components/card';
import { openPanel, panel, panelTitle } from '../components/panel';
import { avatarSquare, giantName } from '../components/profile-header';
import { progressBar } from '../components/progress-bar';
import { roleBadges } from '../components/role-badges';
import { statTile } from '../components/stat-card';
import { SUMMIT_SRC } from '../engine/assets';
import { fetchAvatar } from '../engine/avatar';
import { box, image, text } from '../engine/elements';
import { formatDate, formatDuration, formatNumber } from '../engine/format';
import { rect } from '../engine/geometry';
import { sanitizeText, truncateToWidth } from '../engine/text';
import { toneOf } from '../engine/tone';
import { dailyTotals, type DailyTotal } from '../engine/series';
import { xpProgress } from '../../xp-progress';
import { defineTab } from './tab';

const TILE = { width: 240, height: 112, columns: [48, 304, 560], rows: [345, 473] };
const BIO_SIZE = 18;
const STICKER = { left: 790, bottom: -16, width: 760 };

const PANELS = {
  header: rect(28, 24, 800, 300),
  side: rect(850, 24, 622, 366),
  ridgecoin: rect(TILE.columns[0], TILE.rows[0], TILE.width, TILE.height),
  messages: rect(TILE.columns[1], TILE.rows[0], TILE.width, TILE.height),
  level: rect(TILE.columns[2], TILE.rows[0], TILE.width, TILE.height),
  voice: rect(TILE.columns[0], TILE.rows[1], TILE.width, TILE.height),
  birthday: rect(TILE.columns[1], TILE.rows[1], TILE.width, TILE.height),
  joined: rect(TILE.columns[2], TILE.rows[1], TILE.width, TILE.height),
  activity: rect(48, 610, 752, 250),
};

const LAYOUT = { id: 'profil', panels: Object.values(PANELS) };

export interface ProfileData {
  pseudo: string;
  bio: string;
  avatar: Buffer;
  ridgecoin: string;
  level: string;
  messages: string;
  voice: string;
  birthday: string;
  joinedAt: string;
  roles: { name: string; color: string }[];
  voiceFortnight: DailyTotal[];
  mountains: { unlocked: number; total: number };
  xp: { current: number; required: number; percent: number };
}

export function currencyCardLabel(): string {
  const { currencyName } = getBranding();
  return currencyName === 'RidgeCoins' ? 'RidgeCoin' : currencyName;
}

type TilePanel = 'ridgecoin' | 'messages' | 'level' | 'voice' | 'birthday' | 'joined';

const STATS: { panel: TilePanel; label: string | (() => string); value: (d: ProfileData) => string; size: number; highlight?: boolean }[] = [
  { panel: 'ridgecoin', label: currencyCardLabel, value: d => d.ridgecoin, size: 46, highlight: true },
  { panel: 'messages', label: 'Messages', value: d => d.messages, size: 46 },
  { panel: 'level', label: 'Niveaux', value: d => d.level, size: 46 },
  { panel: 'voice', label: 'Temps vocal', value: d => d.voice, size: 46 },
  { panel: 'birthday', label: 'Anniversaire', value: d => d.birthday, size: 34 },
  { panel: 'joined', label: 'Ici depuis', value: d => d.joinedAt, size: 34 },
];

const bioLine = (bio: string, width: number) =>
  truncateToWidth(sanitizeText(bio).toLocaleUpperCase('fr-FR'), width - 30, BIO_SIZE, 400, { family: MONO_FONT, tracking: BIO_SIZE * 0.14 });

export const profileTab = defineTab<ProfileData>({
  id: 'profil',
  label: 'Profil',
  emoji: '👤',
  layout: LAYOUT,

  async load({ user, member, account }) {
    const [avatar, mountains] = await Promise.all([
      fetchAvatar(user.displayAvatarURL({ size: 256, extension: 'png' })),
      UserMountainsRepository.getByUserId(user.id),
    ]);
    const level = account.profil?.lvl ?? 0;
    const roles = member
      ? [...member.roles.cache.values()]
          .filter(role => role.id !== member.guild.id)
          .sort((a, b) => b.position - a.position)
          .map(role => ({ name: role.name, color: role.hexColor }))
      : [];

    return {
      pseudo: user.username,
      bio: account.bio?.trim() || 'Aucune bio définie.',
      avatar,
      ridgecoin: formatNumber(account.profil?.money ?? 0),
      level: String(level),
      messages: formatNumber(account.stats?.totalMsg ?? 0),
      voice: formatDuration(account.stats?.voiceTime ?? 0),
      birthday: formatDate(account.infos?.birthDate),
      joinedAt: formatDate(account.infos?.registeredAt),
      roles,
      voiceFortnight: dailyTotals((account.stats?.voiceHistory ?? []).map(v => ({ date: v.date, amount: v.time })), 14),
      mountains: { unlocked: mountains?.unlockedMountains.length ?? 0, total: MountainService.count },
      xp: xpProgress(level, account.profil?.exp ?? 0),
    };
  },

  build(data, theme) {
    const { style } = theme;
    const tone = toneOf(style);
    const { unlocked, total } = data.mountains;
    const mountainRatio = total > 0 ? unlocked / total : 0;
    const sideWidth = PANELS.side.width - 42;

    return card(
      theme,
      LAYOUT,
      image(SUMMIT_SRC, { position: 'absolute', left: STICKER.left, bottom: STICKER.bottom, width: STICKER.width, height: Math.round(STICKER.width / SUMMIT_STICKER_RATIO) }),
      openPanel(
        PANELS.header,
        style,
        { flexDirection: 'column', padding: '14px 20px 0 20px', gap: 16 },
        slashLabel(`Profil · ${getBranding().brandName}`, { accent: style.accent, color: tone.muted }),
        box({ flexGrow: 1, flexDirection: 'column', justifyContent: 'flex-end', paddingBottom: 6 }, giantName(data.pseudo, PANELS.header.width - 40, 230, style.accent)),
      ),
      openPanel(
        PANELS.side,
        style,
        { flexDirection: 'column', padding: '12px 22px 0 20px' },
        box(
          { justifyContent: 'space-between', alignItems: 'flex-start', height: 108 },
          avatarSquare(data.avatar, 100, style.accent),
          image(ridgeLogo(tone.ink), { width: 130, height: 76, marginTop: 6 }),
        ),
        box({ marginTop: 14 }, slashLabel(bioLine(data.bio, sideWidth), { size: BIO_SIZE, accent: style.accent })),
        box({ marginTop: 22, height: 84 }, roleBadges(data.roles, sideWidth, 2, style.accent, tone.frame)),
        box(
          { gap: 40, marginTop: 30 },
          progressBar('Niveau', data.level, data.xp.percent, `${formatNumber(data.xp.current)} / ${formatNumber(data.xp.required)} XP`, style),
          progressBar('Montagnes', `${unlocked} / ${total}`, mountainRatio, `${Math.round(mountainRatio * 100)} %`, style),
        ),
      ),
      ...STATS.map(stat =>
        statTile(PANELS[stat.panel], style, typeof stat.label === 'function' ? stat.label() : stat.label, stat.value(data), { valueSize: stat.size, highlight: stat.highlight }),
      ),
      panel(
        PANELS.activity,
        style,
        { flexDirection: 'column', padding: '14px 22px 12px' },
        box(
          { justifyContent: 'space-between', alignItems: 'baseline' },
          panelTitle('Vocal · cette semaine', style),
          text({ ...mono(15), color: tone.muted, whiteSpace: 'nowrap' }, '— SEM. PRÉCÉDENTE'),
        ),
        box({ marginTop: 6 }, activityChart(data.voiceFortnight, PANELS.activity.width - 44, 196, style.accent, tone.ink)),
      ),
    );
  },
});
