import dotenv from 'dotenv';
import { Client } from 'discord.js';
import { db } from '../src/shared/db';
import type { KickoffEditionRecord } from '../src/features/kickoff/kickoff.ports';
import { KICKOFF_STATS, type KickoffStage, type KickoffStats } from '../src/features/kickoff/kickoff.types';

dotenv.config();

const USAGE = `Kickoff 1v1 — banc d'essai sur une base locale (jamais la prod).

  npm run dev:kickoff               édition prête : pilote + inscription du propriétaire, Swiss tiré (7 bots)
  npm run dev:kickoff -- --open     idem sans tirer le Swiss (le pilote reste modifiable)
  npm run dev:kickoff -- --next     joue l'étape suivante (tirage, passage de Swiss ou de playoffs, remise des prix)
  npm run dev:kickoff -- --swiss    joue tout le Swiss : les playoffs sont remplies, rien n'est encore joué
  npm run dev:kickoff -- --all      enchaîne tout jusqu'au podium et aux récompenses
  npm run dev:kickoff -- --status   affiche l'édition sans rien changer

Relançable : réutilise l'édition en cours et le pilote existant. Les étapes passent par
KickoffLifecycleService, comme « Forcer l'étape suivante » dans ⚙️ Admin > Kickoff 1v1.`;

type Mode = 'prepare' | 'open' | 'next' | 'swiss' | 'all' | 'status';
const MODES: Record<string, Mode> = { '--open': 'open', '--next': 'next', '--swiss': 'swiss', '--all': 'all', '--status': 'status' };
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const MAX_STEPS = 20;

function parseMode(args: string[]): Mode | 'help' | null {
  if (args.includes('--help') || args.includes('-h')) return 'help';
  if (args.length === 0) return 'prepare';
  if (args.length > 1) return null;
  return MODES[args[0]] ?? null;
}

function refuseUnsafeTarget(uri: string | undefined): string | null {
  if (process.env.NODE_ENV === 'production') return 'NODE_ENV=production : refusé.';
  if (!uri) return 'MONGODB_URI absent du .env.';
  if (!uri.startsWith('mongodb://')) return 'seule une base locale mongodb:// est acceptée.';
  const hosts = uri.slice('mongodb://'.length).split('/')[0].split('@').pop()!.split(',');
  const remote = hosts.find(host => !LOCAL_HOSTS.has(host.replace(/:\d+$/, '')));
  return remote ? `hôte non local (${remote}) : refusé.` : null;
}

const loadKickoff = async () => {
  const [runtime, lifecycle, repositories, rules, tournament, view, bracket] = await Promise.all([
    import('../src/features/kickoff/services/kickoff.runtime'),
    import('../src/features/kickoff/services/kickoff-lifecycle.service'),
    import('../src/features/kickoff/repositories/kickoff.repository'),
    import('../src/features/kickoff/kickoff.rules'),
    import('../src/features/kickoff/bracket/tournament'),
    import('../src/features/kickoff/services/kickoff-view'),
    import('../src/features/kickoff/bracket/bracket'),
  ]);
  return { ...runtime, ...lifecycle, ...repositories, ...rules, ...tournament, ...view, ...bracket };
};

type Kickoff = Awaited<ReturnType<typeof loadKickoff>>;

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

function archetypeOf(kickoff: Kickoff, stats: KickoffStats): string {
  const exact = kickoff.ARCHETYPES.find(archetype => KICKOFF_STATS.every(stat => archetype.stats[stat] === stats[stat]));
  if (exact) return exact.label;
  const dominant = kickoff.dominantStat(stats);
  return `${kickoff.STAT_LABELS[dominant].label} dominant`;
}

const STAGES: { stage: KickoffStage; label: string }[] = [
  { stage: 'upper', label: 'Upper' },
  { stage: 'lower', label: 'Lower' },
  { stage: 'final', label: 'Finale' },
];

function describe(kickoff: Kickoff, edition: KickoffEditionRecord | null): string {
  if (!edition) return 'Aucune édition en cours.';
  const { bracketSize, matchHours, swissBestOf, bracketBestOf, grandFinalReset } = edition.config;
  const lines = [
    `Édition #${edition.number} (${edition.id}) — ${edition.status}, ${bracketSize} pilotes`,
    `  Swiss BO${swissBestOf}, playoffs BO${bracketBestOf}${grandFinalReset ? ' avec reset' : ''}, passages à ${matchHours.map(hour => `${hour} h`).join(', ')}`,
  ];
  const pilots = edition.entrants.length > 0 ? edition.entrants : edition.registrations;
  const names = new Map(pilots.map(pilot => [pilot.id, pilot.name]));
  const fullView = { userId: '', antiSpoiler: false, revealed: new Set<string>() };
  const standings = new Map(kickoff.editionView(edition, fullView).standings.map(standing => [standing.entrant.id, standing]));
  for (const pilot of pilots) {
    const stats = KICKOFF_STATS.map(stat => pilot.stats[stat]).join('/');
    const standing = standings.get(pilot.id);
    const record = standing ? `  Swiss ${standing.wins}-${standing.losses}${standing.status === 'qualified' ? ' ✓' : standing.status === 'eliminated' ? ' ✗' : ''}` : '';
    lines.push(`  ${pilot.isBot ? '🤖' : '🧑'} ${pilot.name.padEnd(20)} ${stats}  ${archetypeOf(kickoff, pilot.stats).padEnd(20)}${record}`);
  }
  for (const step of kickoff.scheduleView(edition)) lines.push(`  ${step.resolved ? '✓' : '·'} ${step.name}`);
  for (const { stage, label } of STAGES) {
    const played = edition.matches.filter(match => match.stage === stage && match.winner);
    if (played.length === 0) continue;
    const results = played.map(match => `${kickoff.matchCode(match)} ${names.get(kickoff.winnerOf(match)!) ?? '?'} ${Math.max(...match.wins!)}-${Math.min(...match.wins!)}`);
    lines.push(`  ${label} : ${results.join(' · ')}`);
  }
  const podium = kickoff.placements(edition.matches);
  if (podium.champion) lines.push(`  🏆 ${names.get(podium.champion)} · 🥈 ${names.get(podium.finalist!)} · 🥉 ${podium.semifinalists.map(id => names.get(id)).join(', ')}`);
  if (edition.status === 'finished') lines.push(`  Récompenses versées : ${edition.rewardsPaidAt ? 'oui' : 'non'}`);
  return lines.join('\n');
}

async function ensureEdition(kickoff: Kickoff, client: Client, now: () => Date): Promise<KickoffEditionRecord> {
  const lifecycle = kickoff.kickoffLifecycle(client);
  const active = await kickoff.KickoffEditionRepository.active();
  if (active) return active;
  const { defaults } = await kickoff.kickoffSettingsRepository(now).get();
  const input = { ...defaults, bracketSize: 8 as const, startsAt: new Date(now().getTime() + 60 * 60 * 1000).toISOString() };
  try {
    return await lifecycle.launch(input);
  } catch (error) {
    if (!(error instanceof kickoff.KickoffWeeklyLimitError)) throw error;
    console.warn(`⚠ ${error.message} Lancement sans récompense.`);
    return lifecycle.launch({ ...input, rewards: { champion: 0, finalist: 0, semifinalist: 0 } });
  }
}

async function ensureOwnerRegistered(kickoff: Kickoff, owner: { id: string; displayName: string }): Promise<void> {
  const players = kickoff.kickoffPlayers();
  if (!(await kickoff.KickoffPlayerRepository.get(owner.id))) {
    const polyvalent = kickoff.ARCHETYPES.find(archetype => archetype.id === 'polyvalent')!;
    const saved = await players.saveProfile(owner, { stats: polyvalent.stats, car: kickoff.DEFAULT_CAR });
    if (!saved.ok) throw new Error(saved.message);
    console.log(`✓ Pilote créé pour ${owner.displayName} (${polyvalent.label}).`);
  }
  const edition = await kickoff.KickoffEditionRepository.active();
  if (edition?.status !== 'registration' || edition.registrations.some(entrant => entrant.id === owner.id)) return;
  const registered = await players.register(owner, 'join');
  if (!registered.ok) throw new Error(registered.message);
  console.log(`✓ ${owner.displayName} inscrit.`);
}

type Until = 'one' | 'swiss' | 'finished';

function swissDone(edition: KickoffEditionRecord): boolean {
  return edition.matches.some(match => match.stage === 'upper' && match.round === 0 && match.a);
}

async function advance(kickoff: Kickoff, client: Client, until: Until): Promise<void> {
  const lifecycle = kickoff.kickoffLifecycle(client);
  for (let step = 0; step < MAX_STEPS; step++) {
    const before = await kickoff.KickoffEditionRepository.active();
    if (!before || (until === 'swiss' && swissDone(before))) return;
    const pending = before.status === 'running' ? kickoff.scheduleView(before).find(candidate => !candidate.resolved)?.name : undefined;
    const done = await lifecycle.forceNext();
    const after = (await kickoff.KickoffEditionRepository.byId(before.id)) ?? before;
    console.log(`→ ${done}${pending ? ` (${pending})` : ''} : ${before.status} → ${after.status}`);
    if (until === 'one' || after.status === 'finished' || after.status === 'cancelled') return;
  }
}

async function main(): Promise<number> {
  const mode = parseMode(process.argv.slice(2));
  if (mode === 'help' || mode === null) {
    console.log(USAGE);
    return mode === null ? 1 : 0;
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

  const kickoff = await loadKickoff();
  const now = () => new Date();
  await db.connect(MONGODB_URI!);
  const client = await restClient(DISCORD_TOKEN, GUILD_ID);
  try {
    if (mode === 'prepare' || mode === 'open') {
      const owner = { id: OWNER_DISCORD_ID, displayName: await ownerName(client, GUILD_ID, OWNER_DISCORD_ID) };
      await ensureEdition(kickoff, client, now);
      await ensureOwnerRegistered(kickoff, owner);
      const edition = await kickoff.KickoffEditionRepository.active();
      if (mode === 'prepare' && edition?.status === 'registration') await advance(kickoff, client, 'one');
    }
    if (mode === 'next') await advance(kickoff, client, 'one');
    if (mode === 'swiss') await advance(kickoff, client, 'swiss');
    if (mode === 'all') await advance(kickoff, client, 'finished');
    const latest = (await kickoff.KickoffEditionRepository.active()) ?? (await kickoff.KickoffEditionRepository.latest());
    console.log(describe(kickoff, latest));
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
