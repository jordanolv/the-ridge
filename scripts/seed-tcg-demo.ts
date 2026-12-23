import dotenv from 'dotenv';
import type { Client } from 'discord.js';
import { db } from '../src/shared/db';
import { LogService } from '../src/shared/logs/logs.service';
import { ensurePlayerAccount, mintOnce } from '../src/shared/economy/wallet';
import { parseAdminIds } from '../src/features/activity/services/activity-admin-access';
import { tcgCatalog, tcgTransition } from '../src/features/tcg/services/tcg.runtime';
import { tcgBoosterCatalog } from '../src/features/tcg/services/tcg-boosters.runtime';
import { REDENOMINATION_MARKER, RedenominationMarkerRepository } from '../src/features/shop/repositories/redenomination-marker.repository';
import { demoSeedReceipt, unseededBalances } from '../src/features/shop/services/demo-shop-opening';
import type { TcgResult } from '../src/features/tcg/services/tcg-catalog.service';
import type { TcgRarity } from '../src/features/tcg/tcg.types';

dotenv.config();

const USAGE = `Usage : npm run seed:tcg-demo -- [--guild <id>] [--money <montant>] [--user <id>]… [--no-activate] [--open-shop]

Remplit une base de dev vide avec une série de démonstration, un booster standard en vente et de la
monnaie pour les admins (OWNER_DISCORD_ID, OWNER_ID, ADMIN_USER_IDS, plus chaque --user). Ouvre aussi
la boutique en posant le marqueur de redénomination (migrations/redenominate-v1), mais seulement si tout
l'argent de la base vient du seed : la monnaie qu'il verse est déjà à la nouvelle échelle. Sur une copie de
la prod pas encore convertie, il ne la pose pas : lancer scripts/redenominate.mjs à la place. Relançable :
ce qui existe déjà est gardé, la monnaie n'est versée qu'une fois par membre.

  --guild <id>      serveur (sinon GUILD_ID)
  --money <n>       monnaie versée à chaque admin (défaut 1000)
  --user <id>       membre de plus à créditer (répétable)
  --no-activate     laisse le TCG coupé, pour tester la bascule depuis ⚙️ Admin → TCG
  --open-shop       pose le marqueur même si des soldes ne viennent pas du seed (soldes déjà convertis)`;

const SET = { code: 'DEMO', name: 'Démo — Premiers Sommets', description: 'Série de démonstration pour tester le TCG en dev.', icon: '🏔️', accentColor: '#38BDF8', status: 'active', sortOrder: 0 };

const BOOSTER = { name: 'Booster Premiers Sommets', description: 'Booster de démonstration de la série DEMO.', icon: '🎴', accentColor: '#38BDF8', kind: 'standard', status: 'active', featured: true, price: 25, sortOrder: 0 };

const CARDS: { title: string; categoryLabel: string; rarity: TcgRarity; flavorText: string }[] = [
  { title: 'Sentier balisé', categoryLabel: 'Lieu', rarity: 'common', flavorText: 'Trois traits de peinture et on ne se perd plus.' },
  { title: 'Gourde cabossée', categoryLabel: 'Objet', rarity: 'common', flavorText: 'Elle a vu plus de sommets que toi.' },
  { title: 'Marmotte guetteuse', categoryLabel: 'Faune', rarity: 'common', flavorText: 'Un sifflement, et tout le vallon le sait.' },
  { title: 'Cairn', categoryLabel: 'Lieu', rarity: 'common', flavorText: 'Chaque randonneur y pose sa pierre.' },
  { title: 'Bâtons de marche', categoryLabel: 'Objet', rarity: 'common', flavorText: 'Quatre appuis valent mieux que deux.' },
  { title: 'Chamois', categoryLabel: 'Faune', rarity: 'uncommon', flavorText: 'Il passe là où le sentier renonce.' },
  { title: 'Refuge gardé', categoryLabel: 'Lieu', rarity: 'uncommon', flavorText: 'Soupe chaude et dortoir qui ronfle.' },
  { title: 'Piolet', categoryLabel: 'Objet', rarity: 'uncommon', flavorText: 'Le meilleur ami du glacier.' },
  { title: 'Lac d’altitude', categoryLabel: 'Lieu', rarity: 'rare', flavorText: 'Trop froid pour s’y baigner, trop beau pour repartir.' },
  { title: 'Gypaète barbu', categoryLabel: 'Faune', rarity: 'rare', flavorText: 'Trois mètres d’envergure au-dessus des crêtes.' },
  { title: 'Aurore sur l’arête', categoryLabel: 'Moment', rarity: 'holo', flavorText: 'Le réveil à trois heures valait le coup.' },
  { title: 'Mer de nuages', categoryLabel: 'Moment', rarity: 'epic', flavorText: 'Au-dessus, le soleil ; en dessous, la grisaille.' },
  { title: 'Bivouac étoilé', categoryLabel: 'Moment', rarity: 'illustration', flavorText: 'Personne n’a dormi, tout le monde s’en souvient.' },
  { title: 'Le Grand Sommet', categoryLabel: 'Sommet', rarity: 'legendary', flavorText: 'Celui qu’on regarde depuis la vallée depuis des années.' },
  { title: 'Cordée d’or', categoryLabel: 'Légende', rarity: 'secret', flavorText: 'Ensemble jusqu’en haut, ensemble jusqu’en bas.' },
];

interface Options {
  guildId: string;
  money: number;
  extraUsers: string[];
  activate: boolean;
  forceOpenShop: boolean;
}

function parseOptions(argv: string[]): Options | 'help' | string {
  const options: Options = { guildId: process.env.GUILD_ID ?? '', money: 1000, extraUsers: [], activate: true, forceOpenShop: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => argv[++i] ?? '';
    if (arg === '--help') return 'help';
    else if (arg === '--guild') options.guildId = value();
    else if (arg === '--money') options.money = Number(value());
    else if (arg === '--user') options.extraUsers.push(value());
    else if (arg === '--no-activate') options.activate = false;
    else if (arg === '--open-shop') options.forceOpenShop = true;
    else return `Argument inconnu : ${arg}`;
  }
  if (!/^\d{17,20}$/.test(options.guildId)) return 'Serveur manquant : --guild <id> ou GUILD_ID';
  if (!Number.isInteger(options.money) || options.money < 0) return '--money : entier positif attendu';
  if (options.extraUsers.some(id => !/^\d{17,20}$/.test(id))) return '--user : id Discord attendu';
  return options;
}

function localDatabaseOnly(uri: string): string | null {
  if (process.env.NODE_ENV === 'production') return 'NODE_ENV=production : seed refusé';
  const host = uri.replace(/^mongodb(\+srv)?:\/\/([^@/]*@)?/, '').split(/[/?]/)[0];
  const local = host.split(',').every(h => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(h));
  return local ? null : 'MONGODB_URI ne pointe pas sur une base locale : seed refusé';
}

function unwrap<T>(result: TcgResult<T>, step: string): T {
  if (result.ok === false) throw new Error(`${step} : ${result.error}`);
  return result.data;
}

async function seedSet(guildId: string): Promise<string> {
  const catalog = tcgCatalog();
  const existing = (await catalog.workshop(guildId)).sets.find(set => set.code === SET.code);
  const set = existing ?? unwrap(await catalog.createSet(guildId, SET), 'Série');
  console.log(`${existing ? '·' : '+'} Série ${SET.code} « ${set.name} »`);

  const { cards } = unwrap(await catalog.setCards(guildId, set.id), 'Cartes');
  const numbers = new Set(cards.map(card => card.number));
  let created = 0;
  for (const [index, card] of CARDS.entries()) {
    if (numbers.has(index + 1)) continue;
    unwrap(await catalog.createCard(guildId, set.id, { ...card, number: index + 1, artistCredit: 'The Ridge' }), `Carte ${card.title}`);
    created++;
  }
  console.log(`${created ? '+' : '·'} Cartes : ${created} créée(s), ${CARDS.length - created} déjà là`);
  return set.id;
}

async function seedBooster(guildId: string, setId: string): Promise<void> {
  const boosters = tcgBoosterCatalog();
  const existing = (await boosters.list(guildId)).find(booster => booster.name === BOOSTER.name);
  if (existing) {
    console.log(`· Booster « ${existing.name} » (${existing.status})`);
    return;
  }
  const booster = unwrap(await boosters.create(guildId, { ...BOOSTER, setIds: [setId] }), 'Booster');
  console.log(`+ Booster « ${booster.name} » en vente à ${BOOSTER.price}`);
}

async function activate(guildId: string): Promise<void> {
  if ((await tcgCatalog().workshop(guildId)).config.enabled) {
    console.log('· TCG déjà activé');
    return;
  }
  const offlineClient = { users: { fetch: async () => null } } as unknown as Client;
  const result = unwrap(await tcgTransition(offlineClient).activate(guildId), 'Activation');
  if (!result.enabled) throw new Error(`Activation incomplète : ${result.failures.map(f => `${f.userId} (${f.error})`).join(', ')}`);
  console.log(`+ TCG activé (${result.processed} stock(s) Peak Hunters converti(s))`);
}

async function openShop(force: boolean): Promise<void> {
  if (await RedenominationMarkerRepository.isPosed()) {
    console.log(`· Boutique déjà ouverte (marqueur ${REDENOMINATION_MARKER})`);
    return;
  }
  const unseeded = unseededBalances(await RedenominationMarkerRepository.positiveBalances());
  if (unseeded.length > 0 && !force) {
    console.log(
      `· Boutique laissée fermée : ${unseeded.length} solde(s) ne viennent pas du seed, peut-être à l'ancienne échelle.\n` +
        '  Base copiée de la prod : node scripts/redenominate.mjs --apply. Soldes déjà convertis : relancer avec --open-shop.',
    );
    return;
  }
  const posed = await RedenominationMarkerRepository.poseOnce({ source: 'seed:tcg-demo', forced: unseeded.length > 0 });
  console.log(posed ? `+ Boutique ouverte (marqueur ${REDENOMINATION_MARKER} posé)` : `· Boutique déjà ouverte (marqueur ${REDENOMINATION_MARKER})`);
}

async function discordUsername(id: string): Promise<string> {
  const token = process.env.DISCORD_TOKEN;
  if (!token) return id;
  const response = await fetch(`https://discord.com/api/v10/users/${id}`, { headers: { Authorization: `Bot ${token}` } }).catch(() => null);
  const user = response?.ok ? ((await response.json()) as { username?: string }) : null;
  return user?.username ?? id;
}

async function creditAdmins(options: Options): Promise<void> {
  const ids = new Set([...parseAdminIds(process.env.OWNER_DISCORD_ID, process.env.OWNER_ID, process.env.ADMIN_USER_IDS), ...options.extraUsers]);
  if (ids.size === 0) console.log('· Aucun admin configuré : pas de monnaie versée (utilise --user <id>)');
  if (options.money === 0) return;
  for (const id of ids) {
    const receipt = demoSeedReceipt(id);
    if (await LogService.hasEconomyRef(id, receipt, 'mint')) {
      console.log(`· ${id} déjà crédité`);
      continue;
    }
    await ensurePlayerAccount({ id, username: await discordUsername(id) });
    await mintOnce(id, options.money, 'Seed démo TCG (dev)', receipt, 'tcg');
    console.log(`+ ${options.money} versés à ${id}`);
  }
}

async function main(): Promise<number> {
  const options = parseOptions(process.argv.slice(2));
  if (options === 'help') {
    console.log(USAGE);
    return 0;
  }
  if (typeof options === 'string') {
    console.error(`✗ ${options}\n\n${USAGE}`);
    return 1;
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('✗ MONGODB_URI doit être défini dans .env.');
    return 1;
  }
  const refusal = localDatabaseOnly(uri);
  if (refusal) {
    console.error(`✗ ${refusal}`);
    return 1;
  }

  await db.connect(uri);
  try {
    console.log(`Serveur ${options.guildId}`);
    const setId = await seedSet(options.guildId);
    await seedBooster(options.guildId, setId);
    if (options.activate) await activate(options.guildId);
    else console.log('· TCG laissé coupé (--no-activate)');
    await creditAdmins(options);
    await openShop(options.forceOpenShop);
    return 0;
  } finally {
    await db.disconnect().catch(() => undefined);
  }
}

main()
  .catch(error => {
    console.error('✗', error instanceof Error ? error.message : error);
    return 1;
  })
  .then(code => process.exit(code));
