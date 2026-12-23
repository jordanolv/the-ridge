import type { PermissionsString } from 'discord.js';
import { REFUGE_TARGET_CHANNELS, type RefugeConfig, type RefugeTargetChannel } from '../refuge.types';
import { SNOWFLAKE } from './refuge-config.rules';
import { getBranding } from '../../../shared/config/branding';
import { isRocketLeagueEnabled } from '../../../shared/config/features';

export const REFUGE_CHANNEL_NAME = '🧭・le-refuge';
export const ACTIVITY_CHANNEL_NAME = '📡・activité';
export const WELCOME_CATEGORY_NAME = '🏔️ THE RIDGE';

export function refugeChannelName(env: NodeJS.ProcessEnv = process.env): string {
  const slug = normalizeChannelName(getBranding(env).refugeDefaultName) || 'le-refuge';
  return `🧭・${slug}`;
}

export function welcomeCategoryName(env: NodeJS.ProcessEnv = process.env): string {
  return `🏔️ ${getBranding(env).brandName.toUpperCase()}`;
}

export interface RefugeSetupOptions {
  guildId: string | null;
  apply: boolean;
  renameActivity: boolean;
  forceConfig: boolean;
}

export type ParsedSetupArgs =
  | { kind: 'run'; options: RefugeSetupOptions }
  | { kind: 'help' }
  | { kind: 'error'; message: string };

export const SETUP_USAGE = [
  'Usage : npm run setup:refuge -- [--guild <id>] [--apply] [--rename-activity] [--force-config]',
  '',
  'Prépare Le Refuge sur un serveur Discord sans rien supprimer. Sans --apply, affiche seulement le plan.',
  '',
  '  --guild <id>        serveur cible (sinon GUILD_ID, ou le seul serveur du bot)',
  '  --apply             applique le plan sur Discord et MongoDB (--guild obligatoire si le bot voit plusieurs serveurs)',
  '  --dry-run           affiche le plan sans rien modifier (par défaut)',
  '  --rename-activity   renomme le salon d’activité réutilisé (#commandes…) en 📡・activité',
  '  --force-config      remplace les salons déjà choisis dans la config du Refuge par ceux détectés',
  '  --help              affiche cette aide',
].join('\n');

export function parseSetupArgs(argv: readonly string[]): ParsedSetupArgs {
  const options: RefugeSetupOptions = { guildId: null, apply: false, renameActivity: false, forceConfig: false };
  let dryRun = false;
  for (let index = 0; index < argv.length; index++) {
    const [flag, inline] = argv[index].split(/=(.*)/s, 2);
    switch (flag) {
      case '--help':
      case '-h':
        return { kind: 'help' };
      case '--apply':
        options.apply = true;
        break;
      case '--dry-run':
        dryRun = true;
        break;
      case '--rename-activity':
        options.renameActivity = true;
        break;
      case '--force-config':
        options.forceConfig = true;
        break;
      case '--guild': {
        const value = inline ?? argv[++index];
        if (!value || !SNOWFLAKE.test(value)) return { kind: 'error', message: '--guild attend un identifiant de serveur Discord.' };
        options.guildId = value;
        break;
      }
      default:
        return { kind: 'error', message: `Option inconnue : ${argv[index]}` };
    }
  }
  if (dryRun && options.apply) return { kind: 'error', message: '--dry-run et --apply ne peuvent pas être combinés.' };
  return { kind: 'run', options };
}

export interface GuildSummary {
  id: string;
  name: string;
}

export type GuildSelection = { ok: true; guild: GuildSummary } | { ok: false; error: string };

export interface GuildSelectionRequest {
  requestedGuildId: string | null;
  envGuildId: string | null | undefined;
  apply: boolean;
}

const guildList = (guilds: readonly GuildSummary[]) => guilds.map(guild => `  • ${guild.name} (${guild.id})`).join('\n');

export function selectSetupGuild(guilds: readonly GuildSummary[], request: GuildSelectionRequest): GuildSelection {
  if (!guilds.length) return { ok: false, error: 'Le bot n’est présent sur aucun serveur.' };
  const available = `Serveurs accessibles :\n${guildList(guilds)}`;
  const byId = (id: string) => guilds.find(guild => guild.id === id);

  if (request.requestedGuildId) {
    const guild = byId(request.requestedGuildId);
    return guild ? { ok: true, guild } : { ok: false, error: `Le bot n’a pas accès au serveur ${request.requestedGuildId}.\n${available}` };
  }
  if (guilds.length > 1 && request.apply) {
    return { ok: false, error: `Le bot voit ${guilds.length} serveurs : précise --guild <id> pour appliquer, afin de ne pas toucher au mauvais serveur.\n${available}` };
  }
  if (request.envGuildId) {
    const guild = byId(request.envGuildId);
    return guild ? { ok: true, guild } : { ok: false, error: `GUILD_ID (${request.envGuildId}) ne correspond à aucun serveur du bot.\n${available}` };
  }
  if (guilds.length === 1) return { ok: true, guild: guilds[0] };
  return { ok: false, error: `Le bot voit ${guilds.length} serveurs : précise --guild <id>.\n${available}` };
}

export type SetupChannelKind = 'category' | 'text' | 'thread' | 'other';

export interface SetupOverwrite {
  id: string;
  type: 'role' | 'member';
  allow: PermissionsString[];
  deny: PermissionsString[];
}

export interface SetupChannel {
  id: string;
  name: string;
  kind: SetupChannelKind;
  parentId: string | null;
  overwrites: SetupOverwrite[];
}

export interface GuildSnapshot extends GuildSummary {
  botUserId: string;
  botPermissions: PermissionsString[];
  channels: SetupChannel[];
}

export interface RefugeSetupInputs {
  guild: GuildSnapshot;
  config: RefugeConfig;
  configuredChannels: Partial<Record<RefugeTargetChannel, string | null>>;
  options: Pick<RefugeSetupOptions, 'renameActivity' | 'forceConfig'>;
}

const REFUGE_EVERYONE_ALLOW: PermissionsString[] = ['ViewChannel', 'ReadMessageHistory', 'UseEmbeddedActivities'];
const REFUGE_EVERYONE_DENY: PermissionsString[] = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads', 'AddReactions'];
const REFUGE_BOT_ALLOW: PermissionsString[] = ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory'];

/** Discord refuse qu'un bot accorde ou retire dans un salon une permission qu'il n'a pas lui-même. */
export const REQUIRED_BOT_PERMISSIONS: PermissionsString[] = [
  ...new Set<PermissionsString>(['ManageChannels', 'ManageRoles', 'ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', ...REFUGE_EVERYONE_ALLOW, ...REFUGE_EVERYONE_DENY, ...REFUGE_BOT_ALLOW]),
];

const PERMISSION_LABELS: Partial<Record<PermissionsString, string>> = {
  ManageChannels: 'Gérer les salons',
  ManageRoles: 'Gérer les rôles (permissions des salons)',
  ViewChannel: 'Voir les salons',
  SendMessages: 'Envoyer des messages',
  EmbedLinks: 'Intégrer des liens',
  AttachFiles: 'Joindre des fichiers',
  ReadMessageHistory: 'Voir les anciens messages',
  UseEmbeddedActivities: 'Utiliser les Activités',
  SendMessagesInThreads: 'Envoyer des messages dans les fils',
  CreatePublicThreads: 'Créer des fils publics',
  CreatePrivateThreads: 'Créer des fils privés',
  AddReactions: 'Ajouter des réactions',
};

export const permissionLabel = (permission: PermissionsString) => PERMISSION_LABELS[permission] ?? permission;

export function missingBotPermissions(granted: readonly PermissionsString[]): PermissionsString[] {
  if (granted.includes('Administrator')) return [];
  return REQUIRED_BOT_PERMISSIONS.filter(permission => !granted.includes(permission));
}

export type PlannedChannelKey = 'welcome-category' | 'refuge' | 'activity';
export type ExistingChannelRef = { id: string; name: string };
export type ChannelRef = ExistingChannelRef | { planned: PlannedChannelKey; name: string };

export const isPlanned = (ref: ChannelRef): ref is { planned: PlannedChannelKey; name: string } => 'planned' in ref;

export interface PlannedOverwrite {
  targetId: string;
  type: 'role' | 'member';
  label: string;
  allow: PermissionsString[];
  deny: PermissionsString[];
}

export type SetupStep =
  | { kind: 'create-category'; key: 'welcome-category'; name: string }
  | { kind: 'create-text-channel'; key: 'refuge' | 'activity'; name: string; parent: ChannelRef | null }
  | { kind: 'rename-channel'; channel: ExistingChannelRef; name: string }
  | { kind: 'edit-overwrites'; channel: ChannelRef; overwrites: PlannedOverwrite[] };

export type SetupConfigField = 'panelChannelId' | RefugeTargetChannel;
export const SETUP_CONFIG_FIELDS: readonly SetupConfigField[] = ['panelChannelId', ...REFUGE_TARGET_CHANNELS];

export type ConfigDecisionReason = 'unchanged' | 'kept' | 'filled' | 'replaced-stale' | 'forced' | 'not-found' | 'stale';

export interface ConfigDecision {
  field: SetupConfigField;
  current: string | null;
  /** Null : le champ n'est pas réécrit. */
  next: ChannelRef | null;
  reason: ConfigDecisionReason;
  source: string | null;
}

export interface PanelPlan {
  channel: ChannelRef;
  action: 'create' | 'update' | 'move';
  previousChannelId: string | null;
}

export interface RefugeSetupPlan {
  guild: GuildSummary;
  steps: SetupStep[];
  config: ConfigDecision[];
  panel: PanelPlan;
  notes: string[];
}

export type SetupPlanResult = { ok: true; plan: RefugeSetupPlan } | { ok: false; errors: string[] };

export function normalizeChannelName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const nameMatches = (name: string, keyword: string) => new RegExp(`(^|-)${keyword}(-|$)`).test(normalizeChannelName(name));

const refugeKeywords = (): string[] => [normalizeChannelName(getBranding().refugeDefaultName) || 'le-refuge'];
const ACTIVITY_KEYWORDS = ['activite', 'vie-du-serveur', 'commandes'];
const welcomeCategoryKeywords = (): string[] => [normalizeChannelName(getBranding().brandName) || 'the-ridge'];
const WELCOME_CHANNEL_KEYWORDS = ['annonces?', 'patchnotes?'];
const SPECIALIZED_KEYWORDS: Record<Exclude<RefugeTargetChannel, 'activityChannelId'>, string[]> = {
  rocketLeagueChannelId: ['rocket-league'],
  collectionChannelId: ['collection'],
  challengesChannelId: ['challenges'],
};
const CONFIGURED_SOURCES: Record<RefugeTargetChannel, string> = {
  activityChannelId: 'salon « commandes » de la config Discord',
  rocketLeagueChannelId: 'config Rocket League',
  collectionChannelId: 'config Peak Hunters (packs)',
  challengesChannelId: 'salon « challenges » de la config Discord',
};

interface Detection {
  ref: ChannelRef;
  source: string;
}

const refOf = (channel: SetupChannel): ExistingChannelRef => ({ id: channel.id, name: channel.name });

class GuildChannels {
  private readonly byId: Map<string, SetupChannel>;

  constructor(readonly channels: readonly SetupChannel[]) {
    this.byId = new Map(channels.map(channel => [channel.id, channel]));
  }

  get(id: string | null | undefined): SetupChannel | undefined {
    return id ? this.byId.get(id) : undefined;
  }

  isPostable(id: string | null | undefined): boolean {
    const kind = this.get(id)?.kind;
    return kind === 'text' || kind === 'thread';
  }

  textByKeywords(keywords: readonly string[], preferredId?: string | null): SetupChannel | undefined {
    const texts = this.channels.filter(channel => channel.kind === 'text');
    const preferred = this.get(preferredId);
    if (preferred?.kind === 'text' && keywords.some(keyword => nameMatches(preferred.name, keyword))) return preferred;
    for (const keyword of keywords) {
      const found = texts.find(channel => nameMatches(channel.name, keyword));
      if (found) return found;
    }
    return undefined;
  }

  detect(keywords: readonly string[], configuredId: string | null | undefined, configuredSource: string): Detection | null {
    if (this.isPostable(configuredId)) return { ref: refOf(this.get(configuredId)!), source: configuredSource };
    const byName = this.textByKeywords(keywords);
    return byName ? { ref: refOf(byName), source: `nom #${byName.name}` } : null;
  }

  welcomeCategory(): SetupChannel | undefined {
    const categories = this.channels.filter(channel => channel.kind === 'category');
    const named = (keywords: readonly string[]) => categories.find(category => keywords.some(keyword => nameMatches(category.name, keyword)));
    const holding = categories.find(category =>
      this.channels.some(channel => channel.parentId === category.id && WELCOME_CHANNEL_KEYWORDS.some(keyword => nameMatches(channel.name, keyword))),
    );
    return named(welcomeCategoryKeywords()) ?? named(WELCOME_CHANNEL_KEYWORDS) ?? holding;
  }
}

const sameChannel = (ref: ChannelRef | null, id: string | null) => Boolean(ref && id && !isPlanned(ref) && ref.id === id);

function decideField(field: SetupConfigField, current: string | null, channels: GuildChannels, detected: Detection | null, force: boolean): ConfigDecision {
  const currentValid = channels.isPostable(current);
  const keep = (reason: ConfigDecisionReason): ConfigDecision => ({ field, current, next: null, reason, source: null });
  if (currentValid && !force) return keep('kept');
  if (!detected) return keep(currentValid ? 'kept' : current ? 'stale' : 'not-found');
  if (sameChannel(detected.ref, current)) return keep('unchanged');
  const reason: ConfigDecisionReason = !current ? 'filled' : currentValid ? 'forced' : 'replaced-stale';
  return { field, current, next: detected.ref, reason, source: detected.source };
}

function overwriteChange(channel: SetupChannel | undefined, wanted: Omit<PlannedOverwrite, 'allow' | 'deny'>, allow: PermissionsString[], deny: PermissionsString[]): PlannedOverwrite | null {
  const existing = channel?.overwrites.find(overwrite => overwrite.id === wanted.targetId);
  const missingAllow = allow.filter(permission => !existing?.allow.includes(permission));
  const missingDeny = deny.filter(permission => !existing?.deny.includes(permission));
  return missingAllow.length || missingDeny.length ? { ...wanted, allow: missingAllow, deny: missingDeny } : null;
}

function refugeOverwrites(guild: GuildSnapshot, channel: SetupChannel | undefined): PlannedOverwrite[] {
  return [
    overwriteChange(channel, { targetId: guild.id, type: 'role', label: '@everyone' }, REFUGE_EVERYONE_ALLOW, REFUGE_EVERYONE_DENY),
    overwriteChange(channel, { targetId: guild.botUserId, type: 'member', label: 'bot' }, REFUGE_BOT_ALLOW, []),
  ].filter((overwrite): overwrite is PlannedOverwrite => overwrite !== null);
}

function activityRename(channels: GuildChannels, decision: ConfigDecision): ExistingChannelRef | null {
  const target = decision.next ?? (decision.current ? channels.get(decision.current) : undefined);
  if (!target || isPlanned(target) || target.name === ACTIVITY_CHANNEL_NAME) return null;
  return ACTIVITY_KEYWORDS.some(keyword => nameMatches(target.name, keyword)) ? { id: target.id, name: target.name } : null;
}

export function planDiscordRefugeSetup({ guild, config, configuredChannels, options }: RefugeSetupInputs): SetupPlanResult {
  const missing = missingBotPermissions(guild.botPermissions);
  if (missing.length) {
    return { ok: false, errors: [`Permissions manquantes pour le bot sur ${guild.name} : ${missing.map(permissionLabel).join(', ')}.`] };
  }

  const channels = new GuildChannels(guild.channels);
  const { settings, panel } = config;
  const notes: string[] = [];
  const steps: SetupStep[] = [];

  const targetRefugeName = refugeChannelName();
  const targetCategoryName = welcomeCategoryName();
  const existingRefuge = channels.textByKeywords(refugeKeywords(), settings.panelChannelId);
  const refuge: ChannelRef = existingRefuge ? refOf(existingRefuge) : { planned: 'refuge', name: targetRefugeName };

  const activityDetection = channels.detect(ACTIVITY_KEYWORDS, configuredChannels.activityChannelId, CONFIGURED_SOURCES.activityChannelId);
  let activity = decideField('activityChannelId', settings.activityChannelId, channels, activityDetection, options.forceConfig);
  if (!activity.next && !channels.isPostable(activity.current)) {
    activity = {
      ...activity,
      next: { planned: 'activity', name: ACTIVITY_CHANNEL_NAME },
      reason: activity.current ? 'replaced-stale' : 'filled',
      source: 'salon créé',
    };
  }

  const specializedFields = (Object.keys(SPECIALIZED_KEYWORDS) as (keyof typeof SPECIALIZED_KEYWORDS)[])
    .filter(field => isRocketLeagueEnabled() || field !== 'rocketLeagueChannelId');
  const specialized = specializedFields.map(field =>
    decideField(field, settings[field], channels, channels.detect(SPECIALIZED_KEYWORDS[field], configuredChannels[field], CONFIGURED_SOURCES[field]), options.forceConfig),
  );

  const creations = [refuge, activity.next].filter((ref): ref is ChannelRef => Boolean(ref && isPlanned(ref)));
  let parent: ChannelRef | null = null;
  if (creations.length) {
    const category = channels.welcomeCategory();
    parent = category ? refOf(category) : { planned: 'welcome-category', name: targetCategoryName };
    if (!category) steps.push({ kind: 'create-category', key: 'welcome-category', name: targetCategoryName });
  }
  if (isPlanned(refuge)) steps.push({ kind: 'create-text-channel', key: 'refuge', name: targetRefugeName, parent });
  if (activity.next && isPlanned(activity.next)) steps.push({ kind: 'create-text-channel', key: 'activity', name: ACTIVITY_CHANNEL_NAME, parent });

  if (options.renameActivity) {
    const rename = activityRename(channels, activity);
    if (rename) steps.push({ kind: 'rename-channel', channel: rename, name: ACTIVITY_CHANNEL_NAME });
    else notes.push('--rename-activity : aucun salon d’activité existant à renommer.');
  }

  const overwrites = refugeOverwrites(guild, existingRefuge);
  if (overwrites.length) steps.push({ kind: 'edit-overwrites', channel: refuge, overwrites });

  const panelDecision: ConfigDecision = sameChannel(refuge, settings.panelChannelId)
    ? { field: 'panelChannelId', current: settings.panelChannelId, next: null, reason: 'unchanged', source: null }
    : { field: 'panelChannelId', current: settings.panelChannelId, next: refuge, reason: settings.panelChannelId ? 'forced' : 'filled', source: 'salon du Refuge' };

  const published = Boolean(panel.messageId && panel.channelId);
  const panelPlan: PanelPlan = {
    channel: refuge,
    action: !published ? 'create' : sameChannel(refuge, panel.channelId) ? 'update' : 'move',
    previousChannelId: published ? panel.channelId : null,
  };
  if (panelPlan.action === 'move') notes.push(`Le panneau déjà publié dans <#${panel.channelId}> sera déplacé : le Refuge retire son ancien message pour ne pas laisser de doublon.`);
  if (existingRefuge) notes.push(`Salon du Refuge réutilisé : #${existingRefuge.name}.`);

  return {
    ok: true,
    plan: {
      guild: { id: guild.id, name: guild.name },
      steps,
      config: [panelDecision, activity, ...specialized],
      panel: panelPlan,
      notes,
    },
  };
}

export const configPatchFields = (plan: RefugeSetupPlan) => plan.config.filter(decision => decision.next !== null);
