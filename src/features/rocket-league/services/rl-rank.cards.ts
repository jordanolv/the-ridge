import {
  LeaderboardRow,
  LeaderboardView,
  MemberProfile,
  PlaylistRank,
  PodiumCategoryResult,
  PodiumEntry,
  PodiumView,
  RankCardView,
} from '../rl-ranks.types';
import {
  CardNode, FRAME, HEADER_HEIGHT, MUTED, ONE_LINE, SLANT, SOFT, TEXT, box, chip, coin, display, footer, header, highlight, image, panel, rgba, text,
} from './rl-card.kit';
import { PODIUM_CATEGORIES } from './podium.rules';
import { CREAM, INK, MEDALS, SKY } from '../../../shared/visual-identity/palette';
import { RANKED_PLAYLISTS, UNRANKED_COLOR, bestRank, divisionLabel, tierInfo } from './rank.rules';
import { rankBadge } from './rl-rank.badges';

export const RANK_CARD_WIDTH = 1000;
const MARGIN = 28;
const GAP = 20;
const FOOTER_HEIGHT = 76;
const PLAYLIST_ROW_HEIGHT = 216;
const PLAYLIST_TEXT_WIDTH = 440;
const LEADER_TITLE_HEIGHT = 70;
const LEADER_ROW_HEIGHT = 108;
const LEADER_RANK_WIDTH = 330;
const PODIUM_TITLE_HEIGHT = 70;
const PODIUM_BODY_HEIGHT = 372;
const PODIUM_EMPTY_HEIGHT = 96;
const INNER_WIDTH = RANK_CARD_WIDTH - 2 * MARGIN;

const STEP_HEIGHTS = [92, 64, 44];

const frenchNumber = new Intl.NumberFormat('fr-FR');
export const formatNumber = (value: number) => frenchNumber.format(value).replace(/[  ]/g, ' ');

const groupColor = (rank: Pick<PlaylistRank, 'tier'> | null) => (rank ? tierInfo(rank.tier).group?.color : null) ?? UNRANKED_COLOR;

function avatar(member: MemberProfile | undefined, size: number, ring: string): CardNode {
  const initial = (member?.name.trim()[0] ?? '?').toUpperCase();
  return box(
    {
      width: size, height: size, borderRadius: size / 2, flexShrink: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
      border: `${Math.max(3, Math.round(size / 28))}px solid ${ring}`, backgroundColor: SKY,
    },
    member?.avatar
      ? image(member.avatar, { width: size, height: size, objectFit: 'cover' })
      : text({ ...display(Math.round(size * 0.5)), color: INK }, initial),
  );
}

function portrait(member: MemberProfile, size: number): CardNode {
  return member.avatar
    ? image(member.avatar, { width: size, height: size, objectFit: 'cover' })
    : text({ ...display(Math.round(size * 0.55)), color: MUTED }, (member.name.trim()[0] ?? '?').toUpperCase());
}

function sectionTitle(title: string, unit: string, height: number): CardNode {
  return box(
    { height, alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', borderBottom: `1px solid ${FRAME}` },
    text({ ...display(34), color: TEXT, letterSpacing: 0.5, transform: SLANT }, title.toLocaleUpperCase('fr-FR')),
    unit ? chip(unit, SKY, INK, 22) : null,
  );
}

function column(height: number, ...children: CardNode[]): CardNode {
  return box({ position: 'relative', width: RANK_CARD_WIDTH, height, flexDirection: 'column', padding: `14px ${MARGIN}px ${MARGIN}px`, gap: GAP }, ...children);
}

const cardHeight = (sections: number, sectionsHeight: number) => MARGIN + 14 + HEADER_HEIGHT + sectionsHeight + FOOTER_HEIGHT + (sections + 1) * GAP;

function playlistRow(playlist: typeof RANKED_PLAYLISTS[number], rank: PlaylistRank | undefined): CardNode {
  const color = groupColor(rank ?? null);
  const label = rank ? tierInfo(rank.tier).label : 'Aucune donnée';
  const division = rank ? divisionLabel(rank) : null;
  const subtitle = division ?? (!rank ? 'Pas de rank renvoyé pour ce mode' : rank.tier === 0 ? 'Matchs de classement à jouer' : ' ');
  const extras = rank
    ? [rank.matches > 0 ? `${formatNumber(rank.matches)} matchs` : null, rank.winStreak > 1 ? `Série de ${rank.winStreak} victoires` : null].filter(Boolean).join(' · ')
    : '';
  return box(
    {
      ...panel, height: PLAYLIST_ROW_HEIGHT, alignItems: 'center', padding: '0 30px 0 0', overflow: 'hidden', flexShrink: 0,
      backgroundImage: `linear-gradient(90deg, ${rgba(color, 0.22)} 0%, ${rgba(color, 0)} 50%)`,
    },
    box({ width: 10, height: PLAYLIST_ROW_HEIGHT, backgroundColor: color, flexShrink: 0 }),
    image(rankBadge(rank?.tier ?? 0), { width: 176, height: 196, marginLeft: 16, marginRight: 20, flexShrink: 0 }),
    box(
      { flexDirection: 'column', flexGrow: 1, flexShrink: 1, minWidth: 0 },
      text({ ...display(27), color: MUTED, letterSpacing: 2 }, `${playlist.label} · ${playlist.format}`.toLocaleUpperCase('fr-FR')),
      text({ ...display(68, { lineHeight: 1.04 }), color: TEXT, ...ONE_LINE, maxWidth: PLAYLIST_TEXT_WIDTH }, label.toLocaleUpperCase('fr-FR')),
      text({ fontSize: 34, fontWeight: 700, color: SOFT, ...ONE_LINE, maxWidth: PLAYLIST_TEXT_WIDTH }, subtitle),
      extras ? text({ fontSize: 24, color: MUTED, marginTop: 2, ...ONE_LINE, maxWidth: PLAYLIST_TEXT_WIDTH }, extras) : null,
    ),
    rank ? box(
      { flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0, marginLeft: 24 },
      text({ ...display(86, { lineHeight: 1 }), color: TEXT, transform: SLANT }, formatNumber(rank.mmr)),
      text({ ...display(28), color: MUTED, letterSpacing: 2 }, 'MMR'),
    ) : null,
  );
}

export function rankCardHeight(): number {
  return cardHeight(RANKED_PLAYLISTS.length, RANKED_PLAYLISTS.length * PLAYLIST_ROW_HEIGHT);
}

export function rankCardNode(view: RankCardView): CardNode {
  const best = bestRank(view.ranks);
  const totals = [
    view.totals.wins !== null ? `${formatNumber(view.totals.wins)} victoires` : null,
    view.totals.mvps !== null ? `${formatNumber(view.totals.mvps)} MVP` : null,
  ].filter(Boolean).join(' · ');
  return column(
    rankCardHeight(),
    header('Rocket League · Ranks', view.member.name, `Epic : ${view.epicName}`, portrait(view.member, 108), RANK_CARD_WIDTH - 2 * MARGIN),
    ...RANKED_PLAYLISTS.map((p) => playlistRow(p, view.ranks.find((r) => r.playlist === p.id))),
    footer(box(
      { alignItems: 'center', gap: 14, minWidth: 0 },
      image(rankBadge(best?.tier ?? 0), { width: 48, height: 53, flexShrink: 0 }),
      text({ fontSize: 26, fontWeight: 700, ...ONE_LINE, maxWidth: 380 }, best ? `Meilleur : ${tierInfo(best.tier).label}` : 'Pas encore classé'),
      totals ? text({ fontSize: 22, opacity: 0.75, ...ONE_LINE, maxWidth: 280 }, totals) : null,
    )),
  );
}

function placeBadge(place: number, size: number): CardNode {
  return box(
    {
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      backgroundColor: MEDALS[place] ?? CREAM, border: `2px solid ${INK}`,
    },
    text({ ...display(Math.round(size * 0.52)), color: INK }, String(place + 1)),
  );
}

function leaderRow(row: LeaderboardRow, place: number): CardNode {
  const color = groupColor(row.rank);
  const division = divisionLabel(row.rank);
  return box(
    { height: LEADER_ROW_HEIGHT, alignItems: 'center', gap: 16, padding: '0 22px', borderTop: place > 0 ? `1px solid ${rgba(INK, 0.12)}` : 'none', flexShrink: 0 },
    placeBadge(place, 50),
    avatar(row.member, 62, color),
    box(
      { flexDirection: 'column', flexGrow: 1, flexShrink: 1, minWidth: 0 },
      text({ fontSize: 34, fontWeight: 700, color: TEXT, ...ONE_LINE, maxWidth: 300 }, row.member.name),
      text({ fontSize: 22, color: MUTED, ...ONE_LINE, maxWidth: 300 }, `Epic : ${row.epicName}`),
    ),
    image(rankBadge(row.rank.tier), { width: 86, height: 96, flexShrink: 0 }),
    box(
      { flexDirection: 'column', width: LEADER_RANK_WIDTH, flexShrink: 0 },
      text({ ...display(42, { lineHeight: 1.04 }), color: TEXT, ...ONE_LINE, maxWidth: LEADER_RANK_WIDTH }, tierInfo(row.rank.tier).label.toLocaleUpperCase('fr-FR')),
      text({ fontSize: 28, fontWeight: 700, color: SOFT, ...ONE_LINE, maxWidth: LEADER_RANK_WIDTH }, `${division ? `${division.replace('Division', 'Div.')} · ` : ''}${formatNumber(row.rank.mmr)} MMR`),
    ),
  );
}

const leaderSectionHeight = (rows: number) => LEADER_TITLE_HEIGHT + Math.max(1, rows) * LEADER_ROW_HEIGHT + 10;

export function leaderboardHeight(view: LeaderboardView): number {
  return cardHeight(view.playlists.length, view.playlists.reduce((sum, p) => sum + leaderSectionHeight(p.rows.length), 0));
}

export function leaderboardNode(view: LeaderboardView): CardNode {
  const sections = view.playlists.map(({ playlist, rows }) => {
    const meta = RANKED_PLAYLISTS.find((p) => p.id === playlist);
    return box(
      { ...panel, height: leaderSectionHeight(rows.length), flexDirection: 'column', overflow: 'hidden', flexShrink: 0 },
      sectionTitle(meta?.label ?? playlist, meta?.format ?? '', LEADER_TITLE_HEIGHT),
      ...(rows.length > 0
        ? rows.map((row, place) => leaderRow(row, place))
        : [box(
          { height: LEADER_ROW_HEIGHT, alignItems: 'center', padding: '0 24px' },
          text({ fontSize: 28, color: MUTED }, 'Aucun membre classé dans ce mode pour l\'instant.'),
        )]),
    );
  });
  const subtitle = view.linkedCount === 0
    ? 'Aucun membre lié : /rl lier <pseudo Epic>'
    : `${formatNumber(view.linkedCount)} membre${view.linkedCount > 1 ? 's' : ''} lié${view.linkedCount > 1 ? 's' : ''} · meilleurs ranks par mode`;
  return column(
    leaderboardHeight(view),
    header('Rocket League · Serveur', 'CLASSEMENT DES RANKS', subtitle, null, RANK_CARD_WIDTH - 2 * MARGIN),
    ...sections,
    footer(text({ fontSize: 19, opacity: 0.8 }, 'Lie ton compte avec /rl lier pour apparaître ici')),
  );
}

function entryValue(category: PodiumCategoryResult['category'], entry: PodiumEntry): string {
  if (category === 'wins') return `${formatNumber(entry.value)} victoire${entry.value > 1 ? 's' : ''}`;
  if (category === 'mmr') return `+${formatNumber(entry.value)} MMR`;
  return `${entry.value} % de MVP`;
}

function rewardTag(entry: PodiumEntry, test: boolean): CardNode {
  if (entry.reward > 0) {
    return box(
      { alignItems: 'center', gap: 8, padding: '4px 14px 4px 6px', borderRadius: 18, backgroundColor: INK, marginTop: 10 },
      coin(24),
      text({ ...display(22), color: '#ffe08a' }, `+${entry.reward}${test ? ' (test)' : ''}`),
    );
  }
  return text({ fontSize: 16, color: MUTED, marginTop: 12 }, entry.alreadyRewarded ? 'Déjà récompensé' : ' ');
}

function podiumColumn(category: PodiumCategoryResult['category'], entry: PodiumEntry | undefined, place: number, members: Map<string, MemberProfile>, test: boolean): CardNode {
  const width = (INNER_WIDTH - 2 * 24 - 2 * 16) / 3;
  if (!entry) return box({ width, flexShrink: 0 });
  const member = members.get(entry.discordId);
  const size = place === 0 ? 118 : 96;
  return box(
    { width, flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0 },
    avatar(member, size, MEDALS[place]),
    text({ fontSize: 25, fontWeight: 900, color: TEXT, marginTop: 10, ...ONE_LINE, maxWidth: width - 12 }, member?.name ?? entry.epicName),
    box({ marginTop: 6 }, highlight(entryValue(category, entry), 24, width - 12)),
    text({ fontSize: 16, color: MUTED, marginTop: 6, ...ONE_LINE, maxWidth: width - 12 }, entry.detail ?? `Epic : ${entry.epicName}`),
    rewardTag(entry, test),
    box(
      {
        width: width - 20, height: STEP_HEIGHTS[place], marginTop: 12, alignItems: 'center', justifyContent: 'center',
        backgroundColor: MEDALS[place],
      },
      text({ ...display(place === 0 ? 50 : 40, { lineHeight: 1 }), color: INK }, String(place + 1)),
    ),
  );
}

const podiumSectionHeight = (category: PodiumCategoryResult) => PODIUM_TITLE_HEIGHT + (category.entries.length > 0 ? PODIUM_BODY_HEIGHT : PODIUM_EMPTY_HEIGHT);

export function podiumHeight(view: PodiumView): number {
  return cardHeight(view.podium.categories.length, view.podium.categories.reduce((sum, c) => sum + podiumSectionHeight(c), 0));
}

const shortDate = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' });

export function podiumNode(view: PodiumView): CardNode {
  const { podium } = view;
  const sections = podium.categories.map((category) => {
    const meta = PODIUM_CATEGORIES.find((c) => c.id === category.category);
    const order = [1, 0, 2];
    return box(
      { ...panel, height: podiumSectionHeight(category), flexDirection: 'column', overflow: 'hidden', flexShrink: 0 },
      sectionTitle(meta?.title ?? category.category, meta?.unit ?? '', PODIUM_TITLE_HEIGHT),
      category.entries.length > 0
        ? box(
          { height: PODIUM_BODY_HEIGHT - 2, alignItems: 'flex-end', justifyContent: 'center', gap: 16, padding: '0 24px' },
          ...order.map((place) => podiumColumn(category.category, category.entries[place], place, view.members, view.test)),
        )
        : box(
          { height: PODIUM_EMPTY_HEIGHT, alignItems: 'center', padding: '0 24px' },
          text({ fontSize: 21, color: MUTED }, 'Personne au classement cette semaine.'),
        ),
    );
  });
  const period = `Du ${shortDate.format(new Date(podium.fromS * 1000))} au ${shortDate.format(new Date(podium.toS * 1000))}`;
  return column(
    podiumHeight(view),
    header(
      view.test ? 'Rocket League · Aperçu de test' : 'Rocket League · Hebdo',
      'PODIUM DE LA SEMAINE',
      `${period} · ${formatNumber(podium.participants)} joueur${podium.participants > 1 ? 's' : ''} suivi${podium.participants > 1 ? 's' : ''}`,
      view.test ? chip('Test', MEDALS[0], INK, 28) : null,
      RANK_CARD_WIDTH - 2 * MARGIN,
    ),
    ...sections,
    footer(text({ fontSize: 19, opacity: 0.8 }, 'Une seule récompense par membre et par semaine')),
  );
}
