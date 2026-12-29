import {
  LeaderboardRow,
  LeaderboardView,
  MemberProfile,
  PlaylistRank,
  PodiumCategoryResult,
  PodiumEntry,
  PodiumView,
  RankCardView,
} from '../../rl-ranks.types';
import {
  CardNode, MUTED, ONE_LINE, RIDGE_ACCENT, SOFT, TEXT, box, chip, coin, image, panel, rgba, text,
} from './rl-card.kit';
import { PODIUM_CATEGORIES } from '../podium.rules';
import { getBranding } from '../../../../shared/config/branding';
import { RANKED_PLAYLISTS, UNRANKED_COLOR, bestRank, divisionLabel, tierInfo } from '../rank.rules';
import { rankBadge } from '../rl-rank.badges';

export const RANK_CARD_WIDTH = 1000;
const MARGIN = 28;
const GAP = 18;
const HEADER_HEIGHT = 168;
const FOOTER_HEIGHT = 84;
const PLAYLIST_ROW_HEIGHT = 186;
const LEADER_TITLE_HEIGHT = 66;
const LEADER_ROW_HEIGHT = 74;
const PODIUM_TITLE_HEIGHT = 70;
const PODIUM_BODY_HEIGHT = 360;
const PODIUM_EMPTY_HEIGHT = 96;
const INNER_WIDTH = RANK_CARD_WIDTH - 2 * MARGIN;

const PLACE_COLORS = ['#f5c542', '#cfd8e3', '#d98c4f'];
const STEP_HEIGHTS = [92, 64, 44];

const frenchNumber = new Intl.NumberFormat('fr-FR');
export const formatNumber = (value: number) => frenchNumber.format(value).replace(/[  ]/g, ' ');

const groupColor = (rank: Pick<PlaylistRank, 'tier'> | null) => (rank ? tierInfo(rank.tier).group?.color : null) ?? UNRANKED_COLOR;

function avatar(member: MemberProfile | undefined, size: number, ring: string): CardNode {
  const initial = (member?.name.trim()[0] ?? '?').toUpperCase();
  return box(
    {
      width: size, height: size, borderRadius: size / 2, flexShrink: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
      border: `${Math.max(3, Math.round(size / 28))}px solid ${ring}`, backgroundImage: `linear-gradient(135deg, ${RIDGE_ACCENT} 0%, #2b6f9e 100%)`,
    },
    member?.avatar
      ? image(member.avatar, { width: size, height: size, objectFit: 'cover' })
      : text({ fontSize: Math.round(size * 0.45), fontWeight: 900, color: TEXT }, initial),
  );
}

function header(logo: Buffer | null, kicker: string, title: string, subtitle: string, side: CardNode | null): CardNode {
  return box(
    { ...panel, height: HEADER_HEIGHT, alignItems: 'center', padding: '0 30px', gap: 26 },
    side,
    box(
      { flexDirection: 'column', flexGrow: 1, minWidth: 0 },
      text({ fontSize: 20, fontWeight: 700, color: RIDGE_ACCENT, letterSpacing: 4 }, kicker),
      text({ fontSize: 50, fontWeight: 900, color: TEXT, marginTop: 2, ...ONE_LINE, maxWidth: 640 }, title),
      text({ fontSize: 24, color: SOFT, marginTop: 4, ...ONE_LINE, maxWidth: 640 }, subtitle),
    ),
    logo ? image(logo, { width: 92, height: 92, objectFit: 'contain', flexShrink: 0 }) : null,
  );
}

function footer(left: CardNode): CardNode {
  return box(
    { ...panel, height: FOOTER_HEIGHT, alignItems: 'center', justifyContent: 'space-between', padding: '0 30px' },
    left,
    text({ fontSize: 22, fontWeight: 900, color: TEXT, letterSpacing: 3 }, getBranding().brandName.toUpperCase()),
  );
}

function column(height: number, ...children: CardNode[]): CardNode {
  return box({ position: 'absolute', left: 0, top: 0, width: RANK_CARD_WIDTH, height, flexDirection: 'column', padding: MARGIN, gap: GAP }, ...children);
}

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
      ...panel, height: PLAYLIST_ROW_HEIGHT, alignItems: 'center', padding: '0 30px 0 0', overflow: 'hidden',
      backgroundImage: `linear-gradient(90deg, ${rgba(color, 0.35)} 0%, rgba(52, 59, 71, 0) 55%)`,
    },
    box({ width: 10, height: PLAYLIST_ROW_HEIGHT, backgroundColor: color, flexShrink: 0 }),
    image(rankBadge(rank?.tier ?? 0), { width: 136, height: 151, marginLeft: 22, marginRight: 22, flexShrink: 0 }),
    box(
      { flexDirection: 'column', flexGrow: 1, minWidth: 0 },
      text({ fontSize: 21, fontWeight: 700, color: RIDGE_ACCENT, letterSpacing: 3 }, `${playlist.label.toUpperCase()} · ${playlist.format.toUpperCase()}`),
      text({ fontSize: 44, fontWeight: 900, color: TEXT, marginTop: 4, ...ONE_LINE, maxWidth: 470 }, label),
      text({ fontSize: 26, fontWeight: 700, color: SOFT, marginTop: 2 }, subtitle),
      extras ? text({ fontSize: 19, color: MUTED, marginTop: 6, ...ONE_LINE, maxWidth: 470 }, extras) : null,
    ),
    rank ? box(
      { flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 },
      text({ fontSize: 56, fontWeight: 900, color: TEXT }, formatNumber(rank.mmr)),
      text({ fontSize: 20, fontWeight: 700, color: MUTED, letterSpacing: 3 }, 'MMR'),
    ) : null,
  );
}

export function rankCardHeight(): number {
  return 2 * MARGIN + HEADER_HEIGHT + RANKED_PLAYLISTS.length * PLAYLIST_ROW_HEIGHT + FOOTER_HEIGHT + (RANKED_PLAYLISTS.length + 1) * GAP;
}

export function rankCardNode(view: RankCardView, logo: Buffer | null): CardNode {
  const best = bestRank(view.ranks);
  const totals = [
    view.totals.wins !== null ? `${formatNumber(view.totals.wins)} victoires` : null,
    view.totals.mvps !== null ? `${formatNumber(view.totals.mvps)} MVP` : null,
  ].filter(Boolean).join(' · ');
  return column(
    rankCardHeight(),
    header(logo, 'ROCKET LEAGUE · RANKS', view.member.name, `Epic : ${view.epicName}`, avatar(view.member, 118, RIDGE_ACCENT)),
    ...RANKED_PLAYLISTS.map((p) => playlistRow(p, view.ranks.find((r) => r.playlist === p.id))),
    footer(box(
      { alignItems: 'center', gap: 14, minWidth: 0 },
      image(rankBadge(best?.tier ?? 0), { width: 44, height: 49 }),
      text({ fontSize: 22, fontWeight: 700, color: TEXT, ...ONE_LINE, maxWidth: 360 }, best ? `Meilleur rank : ${tierInfo(best.tier).label}` : 'Pas encore classé'),
      totals ? text({ fontSize: 20, color: SOFT, ...ONE_LINE, maxWidth: 330 }, `Total : ${totals}`) : null,
    )),
  );
}

function leaderRow(row: LeaderboardRow, place: number): CardNode {
  const color = groupColor(row.rank);
  const division = divisionLabel(row.rank);
  return box(
    { height: LEADER_ROW_HEIGHT, alignItems: 'center', gap: 16, padding: '0 22px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' },
    box(
      {
        width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        backgroundColor: PLACE_COLORS[place] ?? 'rgba(255, 255, 255, 0.12)',
      },
      text({ fontSize: 22, fontWeight: 900, color: place < 3 ? '#13202b' : TEXT }, String(place + 1)),
    ),
    avatar(row.member, 54, rgba(color, 0.9)),
    box(
      { flexDirection: 'column', flexGrow: 1, minWidth: 0 },
      text({ fontSize: 27, fontWeight: 700, color: TEXT, ...ONE_LINE, maxWidth: 360 }, row.member.name),
      text({ fontSize: 18, color: MUTED, ...ONE_LINE, maxWidth: 360 }, `Epic : ${row.epicName}`),
    ),
    image(rankBadge(row.rank.tier), { width: 54, height: 60, flexShrink: 0 }),
    box(
      { flexDirection: 'column', alignItems: 'flex-end', width: 250, flexShrink: 0 },
      text({ fontSize: 24, fontWeight: 900, color: TEXT, ...ONE_LINE, maxWidth: 250 }, tierInfo(row.rank.tier).label),
      text({ fontSize: 19, color: SOFT }, `${division ? `${division.replace('Division', 'Div.')} · ` : ''}${formatNumber(row.rank.mmr)} MMR`),
    ),
  );
}

const leaderSectionHeight = (rows: number) => LEADER_TITLE_HEIGHT + Math.max(1, rows) * LEADER_ROW_HEIGHT + 10;

export function leaderboardHeight(view: LeaderboardView): number {
  const sections = view.playlists.reduce((sum, p) => sum + leaderSectionHeight(p.rows.length), 0);
  return 2 * MARGIN + HEADER_HEIGHT + sections + FOOTER_HEIGHT + (view.playlists.length + 1) * GAP;
}

export function leaderboardNode(view: LeaderboardView, logo: Buffer | null): CardNode {
  const sections = view.playlists.map(({ playlist, rows }) => {
    const meta = RANKED_PLAYLISTS.find((p) => p.id === playlist);
    return box(
      { ...panel, height: leaderSectionHeight(rows.length), flexDirection: 'column', overflow: 'hidden' },
      box(
        { height: LEADER_TITLE_HEIGHT, alignItems: 'center', justifyContent: 'space-between', padding: '0 24px' },
        text({ fontSize: 28, fontWeight: 900, color: TEXT, letterSpacing: 2 }, (meta?.label ?? playlist).toUpperCase()),
        text({ fontSize: 20, fontWeight: 700, color: RIDGE_ACCENT, letterSpacing: 3 }, meta?.format.toUpperCase() ?? ''),
      ),
      ...(rows.length > 0
        ? rows.map((row, place) => leaderRow(row, place))
        : [box(
          { height: LEADER_ROW_HEIGHT, alignItems: 'center', padding: '0 24px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' },
          text({ fontSize: 22, color: MUTED }, 'Aucun membre classé dans ce mode pour l\'instant.'),
        )]),
    );
  });
  const subtitle = view.linkedCount === 0
    ? 'Aucun membre lié : /rl lier <pseudo Epic>'
    : `${view.linkedCount} membre${view.linkedCount > 1 ? 's' : ''} lié${view.linkedCount > 1 ? 's' : ''} · meilleurs ranks par mode`;
  return column(
    leaderboardHeight(view),
    header(logo, 'ROCKET LEAGUE · SERVEUR', 'CLASSEMENT DES RANKS', subtitle, null),
    ...sections,
    footer(text({ fontSize: 20, color: SOFT }, 'Lie ton compte avec /rl lier pour apparaître ici')),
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
      { alignItems: 'center', gap: 8, padding: '6px 14px', borderRadius: 18, backgroundColor: 'rgba(19, 32, 43, 0.55)', marginTop: 8 },
      coin(24),
      text({ fontSize: 22, fontWeight: 900, color: '#ffe08a' }, `+${entry.reward}${test ? ' (test)' : ''}`),
    );
  }
  return text({ fontSize: 17, color: MUTED, marginTop: 10 }, entry.alreadyRewarded ? 'Déjà récompensé' : ' ');
}

function podiumColumn(category: PodiumCategoryResult['category'], entry: PodiumEntry | undefined, place: number, members: Map<string, MemberProfile>, test: boolean): CardNode {
  const width = (INNER_WIDTH - 2 * 24 - 2 * 16) / 3;
  if (!entry) return box({ width, flexShrink: 0 });
  const member = members.get(entry.discordId);
  const size = place === 0 ? 118 : 96;
  return box(
    { width, flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0 },
    avatar(member, size, PLACE_COLORS[place]),
    text({ fontSize: 26, fontWeight: 900, color: TEXT, marginTop: 10, ...ONE_LINE, maxWidth: width - 12 }, member?.name ?? entry.epicName),
    text({ fontSize: 24, fontWeight: 900, color: RIDGE_ACCENT, marginTop: 2, ...ONE_LINE, maxWidth: width - 12 }, entryValue(category, entry)),
    text({ fontSize: 17, color: MUTED, marginTop: 2, ...ONE_LINE, maxWidth: width - 12 }, entry.detail ?? `Epic : ${entry.epicName}`),
    rewardTag(entry, test),
    box(
      {
        width: width - 20, height: STEP_HEIGHTS[place], marginTop: 12, borderRadius: '10px 10px 0 0', alignItems: 'center', justifyContent: 'center',
        backgroundImage: `linear-gradient(180deg, ${rgba(PLACE_COLORS[place], 0.95)} 0%, ${rgba(PLACE_COLORS[place], 0.45)} 100%)`,
      },
      text({ fontSize: place === 0 ? 46 : 36, fontWeight: 900, color: '#13202b' }, String(place + 1)),
    ),
  );
}

const podiumSectionHeight = (category: PodiumCategoryResult) => PODIUM_TITLE_HEIGHT + (category.entries.length > 0 ? PODIUM_BODY_HEIGHT : PODIUM_EMPTY_HEIGHT);

export function podiumHeight(view: PodiumView): number {
  const sections = view.podium.categories.reduce((sum, c) => sum + podiumSectionHeight(c), 0);
  return 2 * MARGIN + HEADER_HEIGHT + sections + FOOTER_HEIGHT + (view.podium.categories.length + 1) * GAP;
}

const shortDate = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' });

export function podiumNode(view: PodiumView, logo: Buffer | null): CardNode {
  const { podium } = view;
  const sections = podium.categories.map((category) => {
    const meta = PODIUM_CATEGORIES.find((c) => c.id === category.category);
    const order = [1, 0, 2];
    return box(
      { ...panel, height: podiumSectionHeight(category), flexDirection: 'column', overflow: 'hidden' },
      box(
        { height: PODIUM_TITLE_HEIGHT, alignItems: 'center', justifyContent: 'space-between', padding: '0 24px' },
        text({ fontSize: 30, fontWeight: 900, color: TEXT }, meta?.title ?? category.category),
        text({ fontSize: 19, fontWeight: 700, color: RIDGE_ACCENT, letterSpacing: 2 }, (meta?.unit ?? '').toUpperCase()),
      ),
      category.entries.length > 0
        ? box(
          { height: PODIUM_BODY_HEIGHT, alignItems: 'flex-end', justifyContent: 'center', gap: 16, padding: '0 24px' },
          ...order.map((place) => podiumColumn(category.category, category.entries[place], place, view.members, view.test)),
        )
        : box(
          { height: PODIUM_EMPTY_HEIGHT, alignItems: 'center', padding: '0 24px' },
          text({ fontSize: 22, color: MUTED }, 'Personne au classement cette semaine.'),
        ),
    );
  });
  const period = `Du ${shortDate.format(new Date(podium.fromS * 1000))} au ${shortDate.format(new Date(podium.toS * 1000))}`;
  return column(
    podiumHeight(view),
    header(
      logo,
      view.test ? 'ROCKET LEAGUE · APERÇU DE TEST' : 'ROCKET LEAGUE · HEBDO',
      'PODIUM DE LA SEMAINE',
      `${period} · ${podium.participants} joueur${podium.participants > 1 ? 's' : ''} suivi${podium.participants > 1 ? 's' : ''}`,
      view.test ? chip('TEST', '#f5c542', '#13202b', 20) : null,
    ),
    ...sections,
    footer(text({ fontSize: 20, color: SOFT }, 'Une seule récompense par membre et par semaine')),
  );
}
