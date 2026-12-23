import type {
  ChangelogSummary,
  CollectionMountain,
  CollectionSummary,
  ExpeditionResultCard,
  ExpeditionsSummary,
  ExpeditionTierName,
  FeedEntry,
  HomeSummary,
  LaunchExpeditionResult,
  PackShow,
  PackTierInfo,
  PartiesSummary,
  PartyCard,
  ShopBuyResult,
  ShopSummary,
  ShowCard,
  StatScope,
  StatsSummary,
} from '../../../src/features/activity/activity.types';
import type { AscensionFinishResult, AscensionLeaderboard, AscensionRunStart } from '../../../src/features/ascension/ascension.types';
import { CURRENT_COURSE } from '../../../src/features/ascension/game/courses';
import { batchHighlight, summarizeBatch } from '../../../src/features/activity/services/expedition-batch';

/** Données d'aperçu, quand l'Activity est ouverte hors de Discord (navigateur, développement). */
export const SAMPLE_PACKS: PackTierInfo[] = [
  { id: 'sentier', label: 'Sentier', description: 'Probabilités normales', color: '#e67e22', cards: 3, owned: 2 },
  { id: 'falaise', label: 'Falaise', description: 'Meilleures chances de rare et épique', color: '#3498db', cards: 5, owned: 1 },
  { id: 'sommet', label: 'Sommet', description: 'Garantit une montagne Épique ou Légendaire', color: '#9b59b6', cards: 5, owned: 1 },
];

const RARITY = {
  common: { rarityLabel: 'Commune', color: '#95a5a6' },
  rare: { rarityLabel: 'Rare', color: '#3498db' },
  epic: { rarityLabel: 'Épique', color: '#9b59b6' },
  legendary: { rarityLabel: 'Légendaire', color: '#f1c40f' },
};

const card = (id: string, label: string, altitude: string, countries: string[], rarity: keyof typeof RARITY, lat: number, lng: number, isDuplicate = false): ShowCard => ({
  id,
  label,
  countries,
  altitude,
  elevation: Number.parseInt(altitude.replace(/\D/g, ''), 10),
  rarity,
  ...RARITY[rarity],
  image: `/api/activity/mountains/${encodeURIComponent(id)}/image`,
  lat,
  lng,
  isDuplicate,
  fragmentsGained: isDuplicate ? 3 : 0,
  expeditionsAwarded: 0,
});

const SAMPLE_CARDS: ShowCard[] = [
  card('Hvannadalshnj%C3%BAkur', 'Hvannadalshnjúkur', '2 110 m', ['Islande'], 'common', 64.01472, -16.67722, true),
  card('V%C3%A9suve', 'Vésuve', '1 281 m', ['Italie'], 'common', 40.82261, 14.42919),
  card('Mont_Fuji', 'Mont Fuji', '3 777 m', ['Japon'], 'rare', 35.360555555, 138.7275, true),
  card('Cervin', 'Cervin', '4 478 m', ['Suisse', 'Italie'], 'epic', 45.976388888, 7.658611111),
  card('Aconcagua', 'Aconcagua', '6 962 m', ['Argentine'], 'epic', -32.653055555, -70.011666666),
  card('Everest', 'Everest', '8 849 m', ['Népal', 'République populaire de Chine'], 'legendary', 27.988055555, 86.925),
];

export function samplePackShow(tier: ExpeditionTierName): PackShow {
  const pack = SAMPLE_PACKS.find(p => p.id === tier)!;
  return {
    id: crypto.randomUUID(),
    opener: SAMPLE_HOME.user,
    tier,
    tierLabel: pack.label,
    tierColor: pack.color,
    cards: SAMPLE_CARDS.slice(SAMPLE_CARDS.length - pack.cards),
    startsAt: Date.now() + 300,
    skippedAt: null,
    speed: 1,
    paceAnchor: null,
  };
}

export const SAMPLE_FEED: FeedEntry[] = [
  {
    id: 'feed-1',
    at: Date.now() - 4 * 60_000,
    user: { id: '1', username: 'lucas', displayName: 'Lucas' },
    tierLabel: 'Sommet',
    tierColor: '#9b59b6',
    best: { label: 'K2', rarityLabel: 'Légendaire', color: '#f1c40f' },
    fresh: 3,
    cards: 5,
  },
  {
    id: 'feed-2',
    at: Date.now() - 26 * 60_000,
    user: { id: '2', username: 'emma', displayName: 'Emma' },
    tierLabel: 'Sentier',
    tierColor: '#e67e22',
    best: { label: 'Mont Blanc', rarityLabel: 'Épique', color: '#9b59b6' },
    fresh: 1,
    cards: 3,
  },
];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type SampleMountain = [id: string, label: string, elevation: number, countries: string[], flags: string[], rarity: string, lat: number, lng: number];

const SAMPLE_MOUNTAINS: SampleMountain[] = [
  ["Everest", "Everest", 8849, ["Népal", "République populaire de Chine"], ["🇳🇵", "🇨🇳"], "legendary", 27.9881, 86.925],
  ["K2", "K2", 8611, ["Pakistan"], ["🇵🇰"], "legendary", 35.8811, 76.5133],
  ["Cervin", "Cervin", 4478, ["Suisse", "Italie"], ["🇨🇭", "🇮🇹"], "epic", 45.9764, 7.6586],
  ["Mauna_Kea", "Mauna Kea", 4207, ["États-Unis"], ["🇺🇸"], "rare", 19.8206, -155.4681],
  ["Mont_Saint_Helens", "Mont Saint Helens", 2549, ["États-Unis"], ["🇺🇸"], "common", 46.2003, -122.1894],
  ["Puncak_Jaya", "Puncak Jaya", 4884, ["Indonésie"], ["🇮🇩"], "epic", -4.0833, 137.1833],
  ["Tambora", "Tambora", 2850, ["Indonésie"], ["🇮🇩"], "common", -8.2453, 117.9928],
  ["Mont_Rainier", "Mont Rainier", 4389, ["États-Unis"], ["🇺🇸"], "epic", 46.8517, -121.7603],
  ["Mayon", "Mayon", 2462, ["Philippines"], ["🇵🇭"], "common", 13.2567, 123.685],
  ["Khan_Tengri", "Khan Tengri", 7010, ["Kirghizistan", "Kazakhstan", "République populaire de Chine"], ["🇰🇬", "🇰🇿", "🇨🇳"], "legendary", 42.2108, 80.175],
  ["Klioutchevsko%C3%AF", "Klioutchevskoï", 4800, ["Russie"], ["🇷🇺"], "epic", 56.0667, 160.6333],
  ["Agung", "Agung", 3142, ["Indonésie"], ["🇮🇩"], "rare", -8.3419, 115.5078],
  ["Paricut%C3%ADn", "Paricutín", 2800, ["Mexique"], ["🇲🇽"], "common", 19.493, -102.251],
  ["Grandes_Jorasses", "Grandes Jorasses", 4208, ["France"], ["🇫🇷"], "rare", 45.8681, 6.9889],
  ["Vignemale", "Vignemale", 3299, ["France"], ["🇫🇷"], "rare", 42.7739, -0.1475],
  ["Grand_Ballon", "Grand Ballon", 1424, ["France"], ["🇫🇷"], "common", 47.9008, 7.0981],
  ["Mont_Pani%C3%A9", "Mont Panié", 1629, ["France"], ["🇫🇷"], "common", -20.5883, 164.7706],
  ["Mont_Agel", "Mont Agel", 1148, ["France"], ["🇫🇷"], "common", 43.7753, 7.4264],
  ["Table_des_Trois_Rois", "Table des Trois Rois", 2446, ["France"], ["🇫🇷"], "common", 42.9194, -0.7275],
  ["Aiguille_de_Bionnassay", "Aiguille de Bionnassay", 4052, ["France"], ["🇫🇷"], "rare", 45.8358, 6.8181],
  ["Mont_Aigoual", "Mont Aigoual", 1567, ["France"], ["🇫🇷"], "common", 44.1168, 3.5834],
  ["L%27Ailefroide", "L'Ailefroide", 3954, ["France"], ["🇫🇷"], "rare", 44.885, 6.3561],
  ["Pic_du_Marbor%C3%A9", "Pic du Marboré", 3248, ["France"], ["🇫🇷"], "rare", 42.6928, 0.0117],
  ["Grand_Colombier_(Ain)", "Grand Colombier", 1534, ["France"], ["🇫🇷"], "common", 45.8992, 5.7611],
  ["Le_Sal%C3%A8ve", "Salève", 1379, ["France"], ["🇫🇷"], "common", 46.0942, 6.1403],
  ["Kebnekaise", "Kebnekaise", 2097, ["Suède"], ["🇸🇪"], "common", 67.8833, 18.55],
  ["Chkhara", "Chkhara", 5193, ["Russie", "Géorgie", "Union soviétique", "Empire russe"], ["🇷🇺", "🇬🇪", "🇷🇺", "🇷🇺"], "epic", 42.9994, 43.1117],
  ["Yu_Shan", "Yu Shan", 3952, ["Taïwan"], ["🇹🇼"], "rare", 23.47, 120.9573],
  ["Volc%C3%A1n_de_Fuego", "Volcán de Fuego", 3765, ["Guatemala"], ["🇬🇹"], "rare", 14.4747, -90.8808],
  ["Mont_Lu", "Mont Lu", 1474, ["République populaire de Chine"], ["🇨🇳"], "common", 29.5725, 115.9733],
  ["Pico_Bol%C3%ADvar", "Pico Bolívar", 4978, ["Venezuela"], ["🇻🇪"], "epic", 8.5409, -71.0465],
  ["Galeras_(volcan)", "Galeras", 4276, ["Colombie"], ["🇨🇴"], "epic", 1.2167, -77.3667],
  ["Hoher_Dachstein", "Hoher Dachstein", 2995, ["Autriche"], ["🇦🇹"], "common", 47.4752, 13.6057],
  ["Mont_Narodna%C3%AFa", "Mont Narodnaïa", 1894, ["Russie"], ["🇷🇺"], "common", 65.0333, 60.1167],
  ["Cerro_de_Monserrate", "Cerro de Monserrate", 3152, ["Colombie"], ["🇨🇴"], "rare", 4.6058, -74.0564],
  ["Cerro_de_Guadalupe", "Cerro de Guadalupe", 3260, ["Colombie"], ["🇨🇴"], "rare", 4.5919, -74.0544],
  ["Gspaltenhorn", "Gspaltenhorn", 3436, ["Suisse"], ["🇨🇭"], "rare", 46.5114, 7.8278],
  ["Grand_Combin", "Grand Combin", 4309, ["Suisse"], ["🇨🇭"], "epic", 45.9375, 7.2992],
  ["Fronalpstock_(Glaris)", "Fronalpstock", 2124, ["Suisse"], ["🇨🇭"], "common", 47.0683, 9.1078],
  ["Grassen_(sommet)", "Grassen", 2946, ["Suisse"], ["🇨🇭"], "common", 46.7634, 8.4483],
  ["Piz_Zup%C3%B2", "Piz Zupò", 3995, ["Italie"], ["🇮🇹"], "rare", 46.3683, 9.9311],
  ["Gefrorene-Wand-Spitzen", "Gefrorene-Wand-Spitzen", 3288, ["Autriche"], ["🇦🇹"], "rare", 47.0653, 11.6792],
  ["B%C3%B6s_Fulen", "Bös Fulen", 2801, ["Suisse"], ["🇨🇭"], "common", 46.9672, 8.9458],
  ["Auyan_Tepuy", "Auyán Tepuy", 2500, ["Venezuela"], ["🇻🇪"], "common", 5.9009, -62.55],
  ["Niesen", "Niesen", 2362, ["Suisse"], ["🇨🇭"], "common", 46.6461, 7.6525],
  ["Blauen_(Badenweiler)", "Hochblauen", 1165, ["Allemagne"], ["🇩🇪"], "common", 47.7775, 7.7011],
  ["Mount_Snow", "Mount Snow", 1093, ["États-Unis"], ["🇺🇸"], "common", 42.959, -72.9237],
  ["Sorikmarapi", "Sorikmarapi", 2145, ["Indonésie"], ["🇮🇩"], "common", 0.686, 99.539],
];

const altitude = (elevation: number) => `${new Intl.NumberFormat('fr-FR').format(elevation)} m`;

const sampleMountains = (discovered: (index: number) => boolean) =>
  SAMPLE_MOUNTAINS.map(([id, label, elevation, countries, flags, rarity, lat, lng], index): CollectionMountain => {
    const path = `/api/activity/mountains/${encodeURIComponent(id)}/image`;
    return {
      id,
      label,
      altitude: altitude(elevation),
      elevation,
      countries,
      flags,
      rarity,
      lat,
      lng,
      image: path,
      thumbnail: `${path}?size=thumb`,
      unlockedAt: discovered(index) ? Date.now() - index * 2.5 * DAY : null,
    };
  });

const SAMPLE_MEMBER = /^\d{17,20}$/;

/** `?view=collection&user=<snowflake>` montre l'album d'un autre membre ; un autre `user` montre le repli. */
export function sampleCollection(userId?: string): CollectionSummary {
  const other = userId !== undefined && SAMPLE_MEMBER.test(userId);
  const me = SAMPLE_HOME.user;
  return {
    collection: { id: 'peak-hunters', label: 'Peak Hunters' },
    owner: other ? { id: userId, displayName: 'Emma', self: false } : { id: me.id, displayName: me.displayName, self: true },
    notice: userId !== undefined && !other && userId !== me.id ? 'member-unavailable' : null,
    rarities: Object.entries(RARITY).reverse().map(([id, r]) => ({ id, label: r.rarityLabel, color: r.color })),
    mountains: sampleMountains(index => (other ? index % 2 === 0 : index % 3 !== 2)),
  };
}

export const series = (length: number, scale: number, seed: number) =>
  Array.from({ length }, (_, i) => {
    const wave = Math.sin(i / 2.3 + seed) * 0.5 + 0.5;
    const weekend = [5, 6].includes((i + 4) % 7) ? 1.6 : 1;
    return i % 9 === 4 ? 0 : Math.round(wave * weekend * scale);
  });

export const sampleDays = (length: number) =>
  Array.from({ length }, (_, i) => new Date(Date.now() - (length - 1 - i) * DAY).toISOString().slice(0, 10));

export const PLAYERS = ['Lucas', 'Emma', 'Grimpeur', 'Nina', 'Hugo', 'Léa', 'Tom', 'Jade', 'Noah', 'Chloé', 'Sacha'];

const SCOPES: Record<StatsSummary['leaderboards'][number]['id'], StatScope> = { weekly: 'current', voice: 'period', messages: 'period', streak: 'current', mountains: 'lifetime' };

const board = (id: StatsSummary['leaderboards'][number]['id'], label: string, unit: StatsSummary['leaderboards'][number]['unit'], top: number): StatsSummary['leaderboards'][number] => {
  const entries = PLAYERS.slice(0, 10).map((name, index) => ({
    rank: index + 1,
    userId: name === 'Grimpeur' ? '0' : String(index + 1),
    name,
    value: Math.round(top * (1 - index * 0.085)),
  }));
  return { id, label, unit, scope: SCOPES[id], entries, me: entries.find(e => e.userId === '0') ?? null };
};

export const SAMPLE_STATS: StatsSummary = {
  period: '30d',
  member: { id: '0', displayName: 'Grimpeur', avatarUrl: '/api/activity/avatar/0', self: true },
  players: 64,
  totals: [
    { id: 'messages', label: 'Messages', unit: 'messages', value: 2_684, rank: 4, scope: 'period' },
    { id: 'voice', label: 'En vocal', unit: 'seconds', value: 196_000, rank: 2, scope: 'period' },
    { id: 'streak', label: 'Série', unit: 'days', value: 12, rank: 7, scope: 'current' },
    { id: 'parties', label: 'Soirées', unit: 'parties', value: 23, rank: 3, scope: 'lifetime' },
  ],
  buckets: sampleDays(30),
  granularity: 'day',
  voice: series(30, 9000, 0),
  messages: series(30, 120, 1.7),
  leaderboards: [
    board('weekly', 'Semaine', 'points', 61200),
    board('voice', 'Vocal', 'seconds', 1_480_000),
    board('messages', 'Messages', 'messages', 26100),
    board('streak', 'Série', 'days', 48),
    board('mountains', 'Peak Hunters', 'mountains', 203),
  ],
  games: [
    { id: 'shifumi', label: 'Shifumi', emoji: '✊', wins: 34, played: 61 },
    { id: 'puissance4', label: 'Puissance 4', emoji: '🔴', wins: 12, played: 19 },
    { id: 'morpion', label: 'Morpion', emoji: '⭕', wins: 8, played: 21 },
    { id: 'battle', label: 'Battle', emoji: '⚔️', wins: 0, played: 0 },
    { id: 'bingo', label: 'Bingo', emoji: '🎯', wins: 3, played: 140 },
    { id: 'justePrix', label: 'Juste Prix', emoji: '💰', wins: 6, played: 38 },
    { id: 'avalanche', label: 'Avalanche', emoji: '🏔️', wins: 2, played: 9 },
    { id: 'enigme', label: 'Énigme', emoji: '🧩', wins: 1, played: 14 },
  ],
};

const participants = (count: number) => PLAYERS.slice(0, count).map((name, index) => ({ id: name === 'Grimpeur' ? '0' : String(index + 1), name }));

const party = (overrides: Partial<PartyCard> & Pick<PartyCard, 'id' | 'name' | 'game' | 'status' | 'startsAt'>): PartyCard => ({
  description: null,
  startedAt: null,
  endedAt: null,
  color: '#a78bfa',
  image: null,
  maxSlots: 10,
  participants: participants(6),
  attended: 0,
  joined: true,
  rewards: null,
  ...overrides,
});

const LIVE_PARTY = party({
  id: 'p-live',
  name: 'Tournoi Mario Kart',
  game: 'Mario Kart 8 Deluxe',
  description: 'Coupe 150cc, 4 grands prix. Le podium repart avec des RidgeCoins.',
  status: 'started',
  startsAt: Date.now() - 50 * 60_000,
  startedAt: Date.now() - 38 * 60_000,
  color: '#f472b6',
  maxSlots: 12,
  participants: participants(9),
});

export const SAMPLE_PARTIES: PartiesSummary = {
  live: [LIVE_PARTY],
  upcoming: [
    party({ id: 'p-1', name: 'Soirée Among Us', game: 'Among Us', status: 'pending', startsAt: Date.now() + 5 * HOUR, color: '#67e8f9', participants: participants(7), maxSlots: 10 }),
    party({ id: 'p-2', name: 'Lethal Company entre potes', game: 'Lethal Company', description: 'On vise le quota, ou pas.', status: 'pending', startsAt: Date.now() + 2 * DAY + 3 * HOUR, color: '#f59e0b', participants: participants(3), maxSlots: 4, joined: false }),
    party({ id: 'p-3', name: 'Quiz musical', game: 'Blind test', status: 'pending', startsAt: Date.now() + 6 * DAY, color: '#a78bfa', participants: participants(2), maxSlots: 20, joined: false }),
  ],
  past: [
    party({ id: 'p-4', name: 'Nuit Minecraft', game: 'Minecraft', status: 'ended', startsAt: Date.now() - 3 * DAY, endedAt: Date.now() - 3 * DAY + 4 * HOUR, color: '#34d399', attended: 8, rewards: { money: 150, xp: 300, expeditions: 1 } }),
    party({ id: 'p-5', name: 'Rocket League 3v3', game: 'Rocket League', status: 'ended', startsAt: Date.now() - 9 * DAY, endedAt: Date.now() - 9 * DAY + 2 * HOUR, color: '#60a5fa', attended: 6, joined: false, rewards: { money: 100, xp: 200, expeditions: 0 } }),
  ],
  attendedCount: 23,
};

export const SAMPLE_HOME: HomeSummary = {
  user: { id: '0', username: 'apercu', displayName: 'Grimpeur' },
  isAdmin: false,
  tcgEnabled: false,
  profile: {
    level: 42,
    xp: { current: 640, required: 1000 },
    money: 1328,
    streak: 12,
    weeklyPoints: 48300,
    lastWeekPoints: 41200,
    packBudget: { spent: 60, cap: 200, remaining: 140 },
  },
  peakHunters: {
    owned: 142,
    total: 289,
    byRarity: [
      { id: 'legendary', label: 'Légendaire', color: '#f1c40f', owned: 5, total: 18 },
      { id: 'epic', label: 'Épique', color: '#9b59b6', owned: 19, total: 44 },
      { id: 'rare', label: 'Rare', color: '#3498db', owned: 41, total: 83 },
      { id: 'common', label: 'Commune', color: '#95a5a6', owned: 77, total: 144 },
    ],
    packs: { sentier: 2, falaise: 1, sommet: 1 },
    expeditions: { sentier: 3, falaise: 1, sommet: 0 },
    fragments: 12,
    fragmentsPerExpedition: 20,
  },
  nextParty: LIVE_PARTY,
  actions: [
    {
      id: 'daily',
      kind: 'daily',
      category: 'reward',
      priority: 10,
      title: 'Récompense du jour disponible',
      subtitle: 'Récupère tes RidgeCoins, ton XP et peut-être des expéditions.',
      badge: 'Récompense',
      targetView: null,
      discordCommand: '/daily',
    },
    {
      id: 'packs',
      kind: 'packs',
      category: 'reward',
      priority: 20,
      title: '4 packs prêts à ouvrir',
      subtitle: '2 Sentier · 1 Falaise · 1 Sommet',
      badge: 'Peak Hunters',
      targetView: 'packs',
      actionLabel: 'Ouvrir mes packs',
    },
    {
      id: 'enigme',
      kind: 'enigme',
      category: 'event',
      priority: 50,
      title: 'Énigme du jour en cours',
      subtitle: "Ouverte jusqu'à 19:00 · réponses et chronos secrets jusqu'à la révélation.",
      badge: 'Énigme',
      targetView: null,
      discordCommand: 'Salon jeux',
    },
    {
      id: 'party:p-live',
      kind: 'party',
      category: 'party',
      priority: 70,
      title: LIVE_PARTY.name,
      subtitle: 'En cours · Mario Kart 8 Deluxe · Inscrit',
      badge: 'En cours',
      targetView: 'parties',
      actionLabel: 'Voir les soirées',
    },
  ],
  emptyState: null,
  latestVersion: '1.14.1',
  availableViews: ['home', 'packs', 'parties', 'stats', 'collection', 'discover'],
};

export const SAMPLE_CHANGELOG: ChangelogSummary = {
  latestVersion: '1.14.1',
  latest: {
    version: '1.14.1',
    timestamp: 1797537600,
    sections: [
      {
        type: 'update',
        blocks: [
          {
            title: '🚗 Rocket League — les annonces de tournoi',
            items: [
              "L'annonce passe à **une ligne par session** : ✅ le **tournoi**, puis 🔁 la **seconde chance** s'il y en a une, chacune avec son heure et son nombre d'inscrits",
              "Les **inscrits sont nommés** sur la ligne de leur session, dans l'ordre d'inscription, et un **—** indique une session encore vide. Personne n'est notifié",
            ],
          },
        ],
      },
    ],
  },
  history: [
    {
      version: '1.14.0',
      timestamp: 1797534000,
      sections: [
        {
          type: 'new',
          blocks: [
            {
              title: '🏆 Rocket League — tes ranks sur le serveur',
              items: [
                "**/rl lier** avec ton **pseudo Epic** exact relie ton compte Rocket League à ton profil, **/rl delier** retire le lien.",
                "**/rl rank** affiche ta carte en **Duel**, **Doubles** et **Standard**.",
              ],
            },
          ],
        },
      ],
    },
  ],
  guide: [
    {
      id: 'peak-hunters',
      title: 'Peak Hunters',
      summary: 'Collectionne 289 sommets du monde entier en passant en vocal et en ouvrant des packs.',
      status: 'active',
      statusDetail: '142 / 289 sommets débloqués',
      discordCommand: '/peak-hunters',
      targetView: 'collection',
      actionLabel: 'Ouvrir la collection',
    },
    {
      id: 'shop-expeditions',
      title: 'Boutique & Expéditions',
      summary: "Dépense tes RidgeCoins en packs ou cosmétiques et lance tes tickets d'expédition.",
      status: 'active',
      statusDetail: '4 expéditions en stock · 140 / 200 RC packs',
      discordCommand: '/shop',
      targetView: null,
      actionLabel: null,
    },
    {
      id: 'parties',
      title: 'Soirées',
      summary: 'Rejoins les soirées jeux du serveur pour jouer ensemble et décrocher des récompenses.',
      status: 'active',
      statusDetail: '23 soirées jouées',
      discordCommand: null,
      targetView: 'parties',
      actionLabel: 'Voir les soirées',
    },
    {
      id: 'rocket-league',
      title: 'Rocket League',
      summary: 'Relie ton compte Epic pour suivre tes ranks, les tournois Europe et le podium du lundi.',
      status: 'discover',
      statusDetail: 'Compte Epic non lié',
      discordCommand: '/rl lier',
      targetView: null,
      actionLabel: null,
    },
    {
      id: 'challenges',
      title: 'Challenges Relais',
      summary: 'Relève le défi collectif du jour en postant ta preuve dans le fil pour faire grimper la série.',
      status: 'discover',
      statusDetail: '1 défi en cours sur le serveur',
      discordCommand: '#challenges',
      targetView: null,
      actionLabel: null,
    },
    {
      id: 'mini-games',
      title: 'Mini-jeux',
      summary: "Tente ta chance chaque jour à l'énigme, au quiz, au bingo, au juste prix ou en duel.",
      status: 'active',
      statusDetail: '140 parties ou quiz joués',
      discordCommand: '/shifumi',
      targetView: null,
      actionLabel: null,
    },
    {
      id: 'profile-payroll',
      title: 'Profil & Paie hebdo',
      summary: 'Suis ton niveau, ton activité de la semaine et ta paie hebdomadaire versée chaque lundi.',
      status: 'active',
      statusDetail: 'Niveau 42 · 48 300 pts cette semaine',
      discordCommand: '/me',
      targetView: 'stats',
      actionLabel: 'Voir mes stats',
    },
  ],
};

const SAMPLE_SHOP_PRESETS = [
  { id: 'e74c3c', label: 'Écarlate', color: '#e74c3c' },
  { id: 'f39c12', label: 'Ambre', color: '#f39c12' },
  { id: 'f1c40f', label: 'Soleil', color: '#f1c40f' },
  { id: '2ecc71', label: 'Émeraude', color: '#2ecc71' },
  { id: '3498db', label: 'Océan', color: '#3498db' },
  { id: '9b59b6', label: 'Améthyste', color: '#9b59b6' },
  { id: 'ff6fb5', label: 'Rose', color: '#ff6fb5' },
  { id: 'f5f6fa', label: 'Neige', color: '#f5f6fa' },
];

const nextMondayTimestamp = () => {
  const now = new Date();
  const days = (8 - now.getDay()) % 7 || 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 0, 0, 0).getTime();
};

const sampleShopState: ShopSummary = {
  open: true,
  wallet: {
    balance: 185,
    packBudget: {
      spent: 70,
      remaining: 130,
      limit: 200,
      resetAt: nextMondayTimestamp(),
    },
  },
  maxQuantity: 6,
  supportsGradient: true,
  categories: [
    { id: 'packs', label: 'Packs' },
    { id: 'cosmetics', label: 'Cosmétiques' },
  ],
  items: [
    {
      id: 'pack-sentier',
      category: 'packs',
      label: 'Pack Sentier',
      description: '3 cartes au tirage normal.',
      price: 15,
      durationDays: null,
      soon: false,
      packTier: 'sentier',
      packCards: 3,
      ownedPacks: 2,
      colorPicker: false,
      variants: [],
      activeRental: null,
    },
    {
      id: 'pack-falaise',
      category: 'packs',
      label: 'Pack Falaise',
      description: '5 cartes, la dernière avec de meilleures chances de Rare et d’Épique.',
      price: 25,
      durationDays: null,
      soon: false,
      packTier: 'falaise',
      packCards: 5,
      ownedPacks: 1,
      colorPicker: false,
      variants: [],
      activeRental: null,
    },
    {
      id: 'pack-sommet',
      category: 'packs',
      label: 'Pack Sommet',
      description: '5 cartes, la dernière Épique ou Légendaire garantie.',
      price: 45,
      durationDays: null,
      soon: false,
      packTier: 'sommet',
      packCards: 5,
      ownedPacks: 1,
      colorPicker: false,
      variants: [],
      activeRental: null,
    },
    {
      id: 'role-color',
      category: 'cosmetics',
      label: 'Rôle coloré',
      description: 'Ton rôle perso, à la couleur de ton choix.',
      price: 40,
      durationDays: 30,
      soon: false,
      packTier: null,
      packCards: null,
      ownedPacks: null,
      colorPicker: true,
      variants: [],
      activeRental: {
        variantId: '3498db',
        variantLabel: 'Océan',
        expiresAt: Date.now() + 18 * DAY,
      },
    },
    {
      id: 'profile-theme',
      category: 'cosmetics',
      label: 'Design de carte',
      description: 'Un autre design pour ta carte /me, visible par tout le salon.',
      price: 50,
      durationDays: 30,
      soon: false,
      packTier: null,
      packCards: null,
      ownedPacks: null,
      colorPicker: false,
      variants: [
        { id: 'crepuscule', label: 'Crépuscule', color: '#e67e22' },
        { id: 'aurore', label: 'Aurore boréale', color: '#1abc9c' },
      ],
      activeRental: null,
    },
  ],
  colorPresets: SAMPLE_SHOP_PRESETS,
  packStock: { sentier: 2, falaise: 1, sommet: 1 },
  activeCardTheme: null,
};

export function sampleShop(): ShopSummary {
  return structuredClone(sampleShopState);
}

export function sampleBuyShopItem(input: { itemId: string; variantId?: string; quantity?: number }): ShopBuyResult {
  const item = sampleShopState.items.find(candidate => candidate.id === input.itemId);
  if (!item) return { ok: false, reason: 'item' };
  if (item.soon) return { ok: false, reason: 'soon' };
  const qty = Math.min(sampleShopState.maxQuantity, Math.max(1, Math.trunc(input.quantity ?? 1)));
  const total = item.price * qty;

  if ((item.colorPicker || item.variants.length > 0) && !input.variantId) {
    return { ok: false, reason: 'variant', wallet: structuredClone(sampleShopState.wallet) };
  }
  if (item.packTier && sampleShopState.wallet.packBudget.remaining < total) {
    return { ok: false, reason: 'limit', wallet: structuredClone(sampleShopState.wallet) };
  }
  if (sampleShopState.wallet.balance < total) {
    return { ok: false, reason: 'funds', wallet: structuredClone(sampleShopState.wallet) };
  }

  sampleShopState.wallet.balance -= total;
  if (item.packTier) {
    sampleShopState.wallet.packBudget.spent += total;
    sampleShopState.wallet.packBudget.remaining -= total;
    sampleShopState.packStock[item.packTier] += qty;
    item.ownedPacks = sampleShopState.packStock[item.packTier];
  }

  let expiresAt: number | null = null;
  const variantLabel =
    item.variants.find(v => v.id === input.variantId)?.label ??
    SAMPLE_SHOP_PRESETS.find(p => p.id === input.variantId)?.label ??
    (input.variantId ? `#${input.variantId.toUpperCase()}` : null);

  if (item.durationDays) {
    const base = item.activeRental && item.activeRental.expiresAt > Date.now() ? item.activeRental.expiresAt : Date.now();
    expiresAt = base + item.durationDays * qty * DAY;
    item.activeRental = { variantId: input.variantId ?? null, variantLabel, expiresAt };
    if (item.id === 'profile-theme' && input.variantId) {
      sampleShopState.activeCardTheme = input.variantId;
    }
  }

  return {
    ok: true,
    replayed: false,
    itemId: item.id,
    itemLabel: item.label,
    category: item.category,
    variantId: input.variantId ?? null,
    variantLabel,
    quantity: qty,
    total,
    expiresAt,
    packTier: item.packTier,
    wallet: structuredClone(sampleShopState.wallet),
    packStock: { ...sampleShopState.packStock },
  };
}

const sampleExpeditionsState: ExpeditionsSummary = {
  tiers: [
    {
      id: 'sentier',
      label: 'Sentier',
      description: 'Probabilités normales',
      color: '#e67e22',
      tickets: 24,
      opened: 24,
      odds: [
        { rarity: 'legendary', label: 'Légendaire', color: '#f1c40f', chance: 3 },
        { rarity: 'epic', label: 'Épique', color: '#9b59b6', chance: 12 },
        { rarity: 'rare', label: 'Rare', color: '#3498db', chance: 25 },
        { rarity: 'common', label: 'Commune', color: '#95a5a6', chance: 60 },
      ],
    },
    {
      id: 'falaise',
      label: 'Falaise',
      description: 'Meilleures chances de rare et épique',
      color: '#3498db',
      tickets: 2,
      opened: 9,
      odds: [
        { rarity: 'legendary', label: 'Légendaire', color: '#f1c40f', chance: 5 },
        { rarity: 'epic', label: 'Épique', color: '#9b59b6', chance: 20 },
        { rarity: 'rare', label: 'Rare', color: '#3498db', chance: 35 },
        { rarity: 'common', label: 'Commune', color: '#95a5a6', chance: 40 },
      ],
    },
    {
      id: 'sommet',
      label: 'Sommet',
      description: 'Garantit une montagne Épique ou Légendaire',
      color: '#9b59b6',
      tickets: 1,
      opened: 3,
      odds: [
        { rarity: 'legendary', label: 'Légendaire', color: '#f1c40f', chance: 25 },
        { rarity: 'epic', label: 'Épique', color: '#9b59b6', chance: 65 },
        { rarity: 'rare', label: 'Rare', color: '#3498db', chance: 10 },
      ],
    },
  ],
  fragments: 14,
  fragmentsPerExpedition: 20,
  totalUnlocked: 142,
  totalMountains: 289,
  dailyMountain: {
    date: new Date().toISOString().slice(0, 10),
    id: 'Cervin',
    label: 'Cervin',
    altitude: '4 478 m',
    countries: ['Suisse', 'Italie'],
    flags: ['🇨🇭', '🇮🇹'],
    rarity: 'epic',
    rarityLabel: 'Épique',
    color: '#9b59b6',
    image: '/api/activity/mountains/Cervin/image',
    owned: false,
    rewardClaimed: false,
    duplicateFragments: 8,
    voiceSecondsToday: 2460,
    unlockSecondsRequired: 3600,
  },
  activeRaid: {
    mountainId: 'K2',
    mountainLabel: 'K2',
    altitude: '8 611 m',
    rarity: 'legendary',
    rarityLabel: 'Légendaire',
    color: '#f1c40f',
    image: '/api/activity/mountains/K2/image',
    currentHp: 14_200,
    maxHp: 32_000,
    endsAt: Date.now() + 2 * DAY + 6 * HOUR,
    participants: 11,
    userContribution: 2_850,
  },
};

let sampleExpeditionDrawIndex = 0;

export function sampleExpeditions(): ExpeditionsSummary {
  return structuredClone(sampleExpeditionsState);
}

export function sampleLaunchExpedition(tier: ExpeditionTierName, count = 1): LaunchExpeditionResult {
  const target = sampleExpeditionsState.tiers.find(t => t.id === tier);
  if (!target || target.tickets < count) return { ok: false, reason: 'no-ticket' };

  target.tickets -= count;
  target.opened += count;

  const cards = Array.from({ length: count }, (): ExpeditionResultCard => {
    const picked = SAMPLE_CARDS[SAMPLE_CARDS.length - 1 - (sampleExpeditionDrawIndex++ % SAMPLE_CARDS.length)];
    let expeditionsAwarded = 0;
    if (picked.isDuplicate) {
      sampleExpeditionsState.fragments += picked.fragmentsGained;
      expeditionsAwarded = Math.floor(sampleExpeditionsState.fragments / sampleExpeditionsState.fragmentsPerExpedition);
      sampleExpeditionsState.fragments %= sampleExpeditionsState.fragmentsPerExpedition;
      sampleExpeditionsState.tiers[0].tickets += expeditionsAwarded;
    } else {
      sampleExpeditionsState.totalUnlocked += 1;
    }
    return {
      id: picked.id,
      label: picked.label,
      altitude: picked.altitude,
      countries: picked.countries,
      flags: ['🏔️'],
      rarity: picked.rarity,
      rarityLabel: picked.rarityLabel,
      color: picked.color,
      image: picked.image,
      isDuplicate: picked.isDuplicate,
      fragmentsGained: picked.isDuplicate ? picked.fragmentsGained : 0,
      expeditionsAwarded,
    };
  });

  return {
    ok: true,
    replayed: false,
    tier,
    tierLabel: target.label,
    tierColor: target.color,
    card: batchHighlight(cards)!,
    cards,
    batch: summarizeBatch(cards),
    tickets: {
      sentier: sampleExpeditionsState.tiers[0].tickets,
      falaise: sampleExpeditionsState.tiers[1].tickets,
      sommet: sampleExpeditionsState.tiers[2].tickets,
    },
    fragments: sampleExpeditionsState.fragments,
    fragmentsPerExpedition: sampleExpeditionsState.fragmentsPerExpedition,
    totalUnlocked: sampleExpeditionsState.totalUnlocked,
    totalMountains: sampleExpeditionsState.totalMountains,
  };
}

const SAMPLE_COURSE = { id: CURRENT_COURSE.id, name: CURRENT_COURSE.name };

export const SAMPLE_ASCENSION_LEADERBOARD: AscensionLeaderboard = {
  course: SAMPLE_COURSE,
  players: 14,
  top: [
    { rank: 1, userId: '1', displayName: 'Chamois', bestMs: 128_420 },
    { rank: 2, userId: '2', displayName: 'Bouquetin', bestMs: 141_070 },
    { rank: 3, userId: '3', displayName: 'Marmotte', bestMs: 152_900 },
    { rank: 4, userId: '0', displayName: 'Grimpeur', bestMs: 167_330 },
    { rank: 5, userId: '4', displayName: 'Gypaète', bestMs: 181_560 },
    { rank: 6, userId: '5', displayName: 'Edelweiss', bestMs: 203_010 },
  ],
  me: { rank: 4, userId: '0', displayName: 'Grimpeur', bestMs: 167_330 },
};

export const sampleAscensionStart = (): AscensionRunStart => ({ runId: 'apercu', course: SAMPLE_COURSE, seed: CURRENT_COURSE.seed });

export function sampleAscensionFinish(timeMs: number): AscensionFinishResult {
  const bestMs = Math.min(timeMs, SAMPLE_ASCENSION_LEADERBOARD.me!.bestMs);
  const rank = SAMPLE_ASCENSION_LEADERBOARD.top.filter(entry => entry.userId !== '0' && entry.bestMs < bestMs).length + 1;
  return { ok: true, timeMs, bestMs, improved: timeMs < SAMPLE_ASCENSION_LEADERBOARD.me!.bestMs, rank, players: SAMPLE_ASCENSION_LEADERBOARD.players };
}
