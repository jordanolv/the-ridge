import dotenv from 'dotenv';
import { Client } from 'discord.js';
import { db } from '../src/shared/db';
import type { ArenaEditionRecord } from '../src/features/arena/arena.ports';
import type { AnyDiscipline } from '../src/features/arena/discipline';

dotenv.config();

const USAGE = `Arène — banc d'essai sur une base locale (jamais la prod).

  npm run dev:arena -- [discipline] [mode]

  discipline        id ou alias (rocket-league par défaut, kickoff accepté)
  (sans mode)       édition prête : profil + inscription du propriétaire, tirage fait (bots en complément)
  --open            idem sans faire le tirage (le profil reste modifiable)
  --next            joue l'étape suivante (tirage, passage, remise des prix)
  --phase           joue toute la phase en cours : la suivante est remplie, rien n'y est encore joué
  --all             enchaîne tout jusqu'au podium et aux récompenses
  --status          affiche l'édition sans rien changer

Relançable : réutilise l'édition en cours et le profil existant. Les étapes passent par le cycle
de vie de l'Arène, comme « Forcer l'étape suivante » dans ⚙️ Admin > Arène.`;

type Mode = 'prepare' | 'open' | 'next' | 'phase' | 'all' | 'status';
const MODES: Record<string, Mode> = { '--open': 'open', '--next': 'next', '--phase': 'phase', '--all': 'all', '--status': 'status' };
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const MAX_STEPS = 60;
const DEV_SIZE = 8;

function parseArgs(args: string[]): { mode: Mode; discipline: string } | 'help' | null {
  if (args.includes('--help') || args.includes('-h')) return 'help';
  const flags = args.filter(arg => arg.startsWith('--'));
  const names = args.filter(arg => !arg.startsWith('--'));
  if (flags.length > 1 || names.length > 1) return null;
  const mode = flags.length === 0 ? 'prepare' : MODES[flags[0]];
  return mode ? { mode, discipline: names[0] ?? 'rocket-league' } : null;
}

function refuseUnsafeTarget(uri: string | undefined): string | null {
  if (process.env.NODE_ENV === 'production') return 'NODE_ENV=production : refusé.';
  if (!uri) return 'MONGODB_URI absent du .env.';
  if (!uri.startsWith('mongodb://')) return 'seule une base locale mongodb:// est acceptée.';
  const hosts = uri.slice('mongodb://'.length).split('/')[0].split('@').pop()!.split(',');
  const remote = hosts.find(host => !LOCAL_HOSTS.has(host.replace(/:\d+$/, '')));
  return remote ? `hôte non local (${remote}) : refusé.` : null;
}

const loadArena = async () => {
  const [runtime, lifecycle, repositories, view, rng, rules] = await Promise.all([
    import('../src/features/arena/services/arena.runtime'),
    import('../src/features/arena/services/arena-lifecycle.service'),
    import('../src/features/arena/repositories/arena.repository'),
    import('../src/features/arena/services/arena-view'),
    import('../src/features/arena/rng'),
    import('../src/features/arena/formats/format.rules'),
  ]);
  return { ...runtime, ...lifecycle, ...repositories, ...view, ...rng, ...rules };
};

type Arena = Awaited<ReturnType<typeof loadArena>>;

async function restClient(token: string, guildId: string): Promise<Client> {
  const client = new Client({ intents: [] });
  client.token = token;
  client.rest.setToken(token);
  await client.guilds.fetch(guildId);
  return client;
}

async function ownerName(client: Client, guildId: string, ownerId: string): Promise<string> {
  const member = await client.guilds.cache.get(guildId)?.members.fetch(ownerId).catch(() => null);
  return member?.displayName ?? 'Propriétaire';
}

const FULL_VIEW = { userId: '', antiSpoiler: false, revealed: new Set<string>() };

function describe(arena: Arena, discipline: AnyDiscipline, edition: ArenaEditionRecord | null): string {
  if (!edition) return 'Aucune édition en cours.';
  const view = arena.editionView(edition, discipline, FULL_VIEW);
  const lines = [`${discipline.view.emoji} ${discipline.view.name} — édition #${edition.number} (${edition.id}), ${edition.status}, ${edition.size} ${discipline.view.participant.many}`, `  ${view.formatSummary}`];
  for (const summary of view.settingsSummary) lines.push(`  ${summary}`);
  for (const entrant of view.entrants) lines.push(`  ${entrant.isBot ? '🤖' : '🧑'} ${entrant.name}`);
  for (const step of view.schedule) lines.push(`  ${step.resolved ? '✓' : '·'} ${step.name}`);
  for (const phase of view.phases) {
    for (const section of phase.sections) {
      const played = section.rounds.flatMap(round => round.matches).filter(match => match.winner && !match.bye);
      if (played.length > 0) lines.push(`  ${section.title} : ${played.length} match(s) joué(s)`);
      for (const standing of section.standings ?? []) lines.push(`    ${standing.entrant.name.padEnd(20)} ${standing.wins}-${standing.losses} ${standing.status}`);
    }
  }
  const { podium } = arena.leaderboards(edition, discipline, [], FULL_VIEW);
  if (podium.champion) lines.push(`  🏆 ${podium.champion.name} · 🥈 ${podium.finalist?.name ?? '?'} · 🥉 ${[podium.third, podium.fourth].map(entrant => entrant?.name ?? '?').join(', ')}`);
  if (edition.status === 'finished') lines.push(`  Récompenses versées : ${edition.rewardsPaidAt ? 'oui' : 'non'}`);
  return lines.join('\n');
}

async function ensureEdition(arena: Arena, discipline: AnyDiscipline, client: Client): Promise<void> {
  const editions = arena.arenaEditionRepository(discipline);
  if (await editions.active()) return;
  const lifecycle = arena.arenaLifecycle(client, discipline);
  const { defaults } = await arena.arenaSettingsRepository(discipline, () => new Date()).get();
  const input = { ...defaults, size: DEV_SIZE, format: arena.fitFormat(defaults.format, DEV_SIZE), startsAt: new Date(Date.now() + 3600_000).toISOString() };
  try {
    await lifecycle.launch(input);
  } catch (error) {
    if (!(error instanceof arena.ArenaWeeklyLimitError)) throw error;
    console.warn(`⚠ ${error.message} Lancement sans récompense.`);
    await lifecycle.launch({ ...input, rewards: { champion: 0, finalist: 0, semifinalist: 0 } });
  }
}

async function ensureOwnerRegistered(arena: Arena, discipline: AnyDiscipline, owner: { id: string; displayName: string }): Promise<void> {
  const players = arena.arenaPlayers(discipline);
  const summary = await players.summary(owner);
  if (!summary.me.profile) {
    const [bot] = discipline.makeBots(1, arena.createRng(arena.hashSeed('dev', owner.id)));
    const saved = await players.saveProfile(owner, bot.profile);
    if ('message' in saved) throw new Error(saved.message);
    console.log(`✓ Profil créé pour ${owner.displayName}.`);
  }
  const edition = await arena.arenaEditionRepository(discipline).active();
  if (edition?.status !== 'registration' || edition.registrations.some(entrant => entrant.id === owner.id)) return;
  const registered = await players.register(owner, 'join');
  if ('message' in registered) throw new Error(registered.message);
  console.log(`✓ ${owner.displayName} inscrit.`);
}

type Until = 'one' | 'phase' | 'finished';

const startedPhases = (edition: ArenaEditionRecord) => new Set(edition.matches.map(match => match.phase)).size;

async function advance(arena: Arena, discipline: AnyDiscipline, client: Client, until: Until): Promise<void> {
  const editions = arena.arenaEditionRepository(discipline);
  const lifecycle = arena.arenaLifecycle(client, discipline);
  const first = await editions.active();
  const phases = first ? startedPhases(first) : 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    const before = await editions.active();
    if (!before || (until === 'phase' && step > 0 && startedPhases(before) > phases)) return;
    const pending = before.status === 'running' ? arena.scheduleView(before).find(candidate => !candidate.resolved)?.name : undefined;
    const done = await lifecycle.forceNext();
    const after = (await editions.byId(before.id)) ?? before;
    console.log(`→ ${done}${pending ? ` (${pending})` : ''} : ${before.status} → ${after.status}`);
    if (until === 'one' || after.status === 'finished' || after.status === 'cancelled') return;
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args === 'help' || args === null) {
    console.log(USAGE);
    return args === null ? 1 : 0;
  }
  const { MONGODB_URI, DISCORD_TOKEN, GUILD_ID, OWNER_DISCORD_ID } = process.env;
  const refusal = refuseUnsafeTarget(MONGODB_URI);
  if (refusal) {
    console.error(`✗ ${refusal}`);
    return 1;
  }
  if (!DISCORD_TOKEN || !GUILD_ID || !OWNER_DISCORD_ID) {
    console.error('✗ DISCORD_TOKEN, GUILD_ID et OWNER_DISCORD_ID doivent être définis dans .env.');
    return 1;
  }

  const arena = await loadArena();
  const discipline = arena.arenaDiscipline(args.discipline);
  if (!discipline) {
    console.error(`✗ Discipline inconnue : ${args.discipline}.`);
    return 1;
  }
  await db.connect(MONGODB_URI!);
  const client = await restClient(DISCORD_TOKEN, GUILD_ID);
  try {
    const { mode } = args;
    if (mode === 'prepare' || mode === 'open') {
      const owner = { id: OWNER_DISCORD_ID, displayName: await ownerName(client, GUILD_ID, OWNER_DISCORD_ID) };
      await ensureEdition(arena, discipline, client);
      await ensureOwnerRegistered(arena, discipline, owner);
      const edition = await arena.arenaEditionRepository(discipline).active();
      if (mode === 'prepare' && edition?.status === 'registration') await advance(arena, discipline, client, 'one');
    }
    if (mode === 'next') await advance(arena, discipline, client, 'one');
    if (mode === 'phase') await advance(arena, discipline, client, 'phase');
    if (mode === 'all') await advance(arena, discipline, client, 'finished');
    const editions = arena.arenaEditionRepository(discipline);
    console.log(describe(arena, discipline, (await editions.active()) ?? (await editions.latest())));
    return 0;
  } finally {
    await client.destroy();
    await db.disconnect().catch(() => undefined);
  }
}

main()
  .catch(error => {
    console.error('✗ Erreur inattendue :', error);
    return 1;
  })
  .then(code => process.exit(code));
