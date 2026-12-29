import {
  DISCORD_CATEGORY_LIMIT,
  ArenaChannelGoneError,
  type ArenaAnnouncement,
  type ArenaAnnouncer,
  type ArenaChannelGateway,
  type ArenaChannelLayout,
  type ArenaChannelPatch,
  type ArenaChannelPurge,
  type ArenaChannelRecord,
  type ArenaChannelStore,
  type ArenaEditionRecord,
  type ArenaReplayPost,
  type ArenaTrackerRecord,
} from '../arena.ports';
import { DEFAULT_CHANNEL_SETTINGS } from '../arena.rules';
import type { ArenaAdminChannel, ArenaAdminSettings, ArenaChannelCleanup, ArenaEditionStatus } from '../arena.types';
import type { AnyDiscipline } from '../discipline';
import type { ArenaMatch } from '../formats/format.types';
import {
  ARENA_DISCUSSION_CHANNEL_NAME,
  ARENA_INFO_CHANNEL_NAME,
  arenaCategoryName,
  calendarMessages,
  discussionWelcome,
  hiddenReplayPage,
  isPubliclyPostable,
  matchDays,
  publicViewer,
  REPLAYS_PER_MESSAGE,
  REVEAL_DELAY_MS,
  revealButtonId,
  revealedReplayPage,
} from './arena-matchday.views';
import { byDayOrder } from './arena-match-labels';
import { awardsMessage, boardButtonId, drawMessage, arenaChannelName, stepMessages, trackerMessage, type ArenaMessage } from './arena-channel.views';
import { arenaAnnouncement } from './arena.views';

export interface ArenaChannelContext {
  edition: ArenaEditionRecord;
  discipline: AnyDiscipline;
  settings: ArenaAdminSettings;
}

export interface ArenaChannelDeps {
  store: ArenaChannelStore;
  resolve: (editionId: string) => Promise<ArenaChannelContext | null>;
  disciplineOf: (id: string) => AnyDiscipline | null;
  gateway: ArenaChannelGateway<ArenaMessage>;
  now: () => Date;
  warn: (message: string) => Promise<void> | void;
  layout?: ArenaChannelLayout;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_ARCHIVE_ATTEMPTS = 3;
const TERMINAL: readonly ArenaEditionStatus[] = ['finished', 'cancelled'];

const signatureOf = (message: ArenaMessage) => JSON.stringify(message.map(container => container.toJSON()));

export interface ChannelAnnouncement {
  key: string;
  message: ArenaMessage;
}

type ChannelItem = ChannelAnnouncement | { key: string; replays: ArenaMatch[] };

const chunked = (key: string, messages: readonly ArenaMessage[]): ChannelAnnouncement[] =>
  messages.map((message, index) => ({ key: index === 0 ? key : `${key}:${index + 1}`, message }));

const OPEN_KEY = 'open';
const TRACKER_KEY = 'tracker';

export function channelAnnouncements(edition: ArenaEditionRecord, discipline: AnyDiscipline): ChannelAnnouncement[] {
  const announcements: ChannelAnnouncement[] = [];
  if (edition.rounds.length > 0) announcements.push({ key: 'draw', message: drawMessage(edition, discipline) });
  for (const round of edition.rounds.filter(candidate => candidate.resolved)) announcements.push(...chunked(`step:${round.index}`, stepMessages(edition, discipline, round.index)));
  if (edition.status === 'finished') announcements.push({ key: 'awards', message: awardsMessage(edition, discipline) });
  if (edition.status === 'cancelled') announcements.push({ key: 'cancelled', message: [arenaAnnouncement('cancelled', edition, discipline)] });
  return announcements;
}

const replayKey = (match: Pick<ArenaMatch, 'id'>) => `replay:${match.id}`;

function messagesOf(posts: readonly ArenaReplayPost[]): ArenaReplayPost[][] {
  const byMessage = new Map<string, ArenaReplayPost[]>();
  for (const post of posts) {
    const key = `${post.channelId}:${post.messageId}`;
    byMessage.set(key, [...(byMessage.get(key) ?? []), post]);
  }
  return [...byMessage.values()];
}

function replayableMatches(edition: ArenaEditionRecord, record: ArenaChannelRecord, now: Date): ArenaMatch[] {
  const viewer = publicViewer(edition, record.replays, now);
  const completedSteps = new Set(matchDays(edition).filter(day => day.complete).flatMap(day => day.steps));
  return edition.matches.filter(match => completedSteps.has(match.step) && isPubliclyPostable(edition, match, viewer)).sort(byDayOrder);
}

export function resultsSettled(edition: ArenaEditionRecord, record: ArenaChannelRecord): boolean {
  const posted = new Map(record.replays.map(post => [post.matchId, post]));
  const pending = edition.matches.filter(match => !match.bye && !match.skipped && match.winner);
  return pending.every(match => Boolean(posted.get(match.id)?.revealedAt));
}

export function categoryAnnouncements(edition: ArenaEditionRecord, discipline: AnyDiscipline, record: ArenaChannelRecord, now: Date): ChannelItem[] {
  const items: ChannelItem[] = [];
  if (edition.rounds.length > 0) items.push({ key: 'draw', message: drawMessage(edition, discipline) });
  const viewer = publicViewer(edition, record.replays, now);
  const replayable = new Set(replayableMatches(edition, record, now).map(match => match.id));
  let earlierDaysComplete = true;
  for (const day of matchDays(edition)) {
    if (earlierDaysComplete && !day.complete && edition.status !== 'cancelled') items.push(...chunked(`calendar:${day.key}`, calendarMessages(edition, discipline, day, viewer)));
    const daySteps = new Set(day.steps);
    const replays = edition.matches.filter(candidate => daySteps.has(candidate.step) && replayable.has(candidate.id)).sort(byDayOrder);
    if (replays.length > 0) items.push({ key: `replays:${day.key}`, replays });
    earlierDaysComplete &&= day.complete;
  }
  if (edition.status === 'finished' && resultsSettled(edition, record)) items.push({ key: 'awards', message: awardsMessage(edition, discipline) });
  if (edition.status === 'cancelled') items.push({ key: 'cancelled', message: [arenaAnnouncement('cancelled', edition, discipline)] });
  return items;
}

export function sharedChannelIds(settings: Pick<ArenaAdminSettings, 'announceChannelId' | 'channel'>): string[] {
  return [settings.announceChannelId, settings.channel.categoryId, settings.channel.archiveCategoryId].filter((id): id is string => Boolean(id));
}

export function adminChannel(record: ArenaChannelRecord | null): ArenaAdminChannel | null {
  if (!record) return null;
  const channelId = record.mode === 'dedicated' ? record.channelId : null;
  const reason = record.fallbackReason;
  if (record.deletedAt) return { status: 'deleted', channelId, reason };
  if (record.archivedAt) return { status: 'archived', channelId, reason };
  if (record.lostAt) return { status: 'lost', channelId, reason };
  return { status: record.mode, channelId, reason };
}

export function channelDeleteAt(record: ArenaChannelRecord, settings: Pick<ArenaAdminSettings, 'channel'>): Date | null {
  if (record.mode !== 'dedicated' || !record.archivedAt || record.deletedAt) return null;
  if (record.lostAt && record.layout !== 'category') return null;
  const days = settings.channel.deleteAfterDays;
  return days > 0 ? new Date(record.archivedAt.getTime() + days * DAY_MS) : null;
}

class ChannelSession {
  constructor(
    public record: ArenaChannelRecord,
    readonly discipline: AnyDiscipline,
    readonly settings: ArenaAdminSettings,
  ) {}

  get ownsChannel(): boolean {
    return this.record.mode === 'dedicated' && !this.record.lostAt && Boolean(this.record.channelId);
  }

  get target(): string | null {
    return this.ownsChannel ? this.record.channelId : this.settings.announceChannelId;
  }

  get byCategory(): boolean {
    return this.record.layout === 'category';
  }
}

export class ArenaChannelService implements ArenaAnnouncer {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly warned = new Set<string>();

  constructor(private readonly deps: ArenaChannelDeps) {}

  announce(kind: ArenaAnnouncement, edition: ArenaEditionRecord, settings: ArenaAdminSettings): Promise<void> {
    const discipline = this.deps.disciplineOf(edition.discipline);
    if (!discipline) return Promise.reject(new Error(`Discipline inconnue : ${edition.discipline}`));
    return this.serialized(edition.id, () => this.publish(kind, edition, discipline, settings));
  }

  async sync(): Promise<void> {
    for (const record of await this.deps.store.maintained()) {
      await this.serialized(record.editionId, () => this.maintain(record.editionId)).catch(error =>
        this.warnOnce(`sync:${record.editionId}:${(error as Error).message}`, `Salon de l’Arène non mis à jour, nouvel essai dans 5 minutes : ${(error as Error).message}`),
      );
    }
  }

  requestPurge(editionId: string, settings: ArenaAdminSettings): Promise<void> {
    return this.serialized(editionId, async () => {
      await this.savePurgeRequest(editionId, settings);
    });
  }

  purge(editionId: string, settings: ArenaAdminSettings): Promise<ArenaChannelCleanup> {
    return this.serialized(editionId, async () => {
      const requested = await this.savePurgeRequest(editionId, settings);
      if (!requested) return { status: 'none', reason: null, keptCategory: false };
      if (requested.record.deletedAt) return { status: 'done', reason: null, keptCategory: false };
      return this.purgeChannels(requested.record, requested.purge);
    });
  }

  private async savePurgeRequest(editionId: string, settings: ArenaAdminSettings): Promise<{ record: ArenaChannelRecord; purge: ArenaChannelPurge } | null> {
    const record = await this.deps.store.byEdition(editionId);
    if (!record) return null;
    const purge: ArenaChannelPurge = { requestedAt: record.purge?.requestedAt ?? this.deps.now(), keep: [...new Set([...(record.purge?.keep ?? []), ...sharedChannelIds(settings)])] };
    if (!record.deletedAt) await this.deps.store.update(editionId, { purge });
    return { record, purge };
  }

  private async purgeChannels(record: ArenaChannelRecord, purge: ArenaChannelPurge): Promise<ArenaChannelCleanup> {
    const keep = new Set(purge.keep);
    const owned = [record.channelId, record.discussionId].filter((id): id is string => Boolean(id) && !keep.has(id!));
    const categoryId = record.layout === 'category' && record.categoryId && !keep.has(record.categoryId) ? record.categoryId : null;
    let keptCategory = false;
    try {
      for (const id of owned) await this.deps.gateway.delete(id);
      if (categoryId) {
        keptCategory = (await this.deps.gateway.channelsIn(categoryId)).length > 0;
        if (!keptCategory) await this.deps.gateway.delete(categoryId);
      }
    } catch (error) {
      const reason = (error as Error).message;
      await this.warnOnce(`purge:${record.editionId}:${reason}`, `Salons d’une édition supprimée de l’Arène non effacés (${reason}) : nouvel essai dans 5 minutes, ou depuis l’admin.`);
      return { status: 'pending', reason, keptCategory: false };
    }
    if (keptCategory) await this.deps.warn(`Catégorie <#${categoryId}> d’une édition supprimée de l’Arène gardée : elle contient des salons qui ne viennent pas de l’Arène.`);
    await this.deps.store.update(record.editionId, { deletedAt: this.deps.now() });
    return { status: owned.length > 0 || categoryId ? 'done' : 'none', reason: null, keptCategory };
  }

  private async publish(kind: ArenaAnnouncement, edition: ArenaEditionRecord, discipline: AnyDiscipline, settings: ArenaAdminSettings): Promise<void> {
    const record = (await this.deps.store.byEdition(edition.id)) ?? (kind === 'open' ? await this.setup(edition, discipline, settings) : null);
    if (record?.purge) return;
    if (!record) {
      if (settings.announceChannelId) await this.deps.gateway.post(settings.announceChannelId, [arenaAnnouncement(kind, edition, discipline)]);
      return;
    }
    await this.bringUpToDate(new ChannelSession(record, discipline, settings), edition);
  }

  private async bringUpToDate(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    if (session.record.mode === 'creating') await this.createChannel(session, edition, true);
    if (!session.record.tracker) await this.refreshTrackerSafely(session, edition);
    if (session.byCategory) await this.revealDue(session, edition);
    await this.postMissing(session, edition);
    if (!TERMINAL.includes(edition.status)) return this.refreshTracker(session, edition);
    await this.refreshTrackerSafely(session, edition);
    const revealed = session.record.replays.every(post => post.revealedAt);
    const closed = !session.target || (revealed && ['awards', 'cancelled'].some(key => session.record.posted.includes(key)));
    if (session.byCategory && !closed) return;
    await this.archive(session, edition);
  }

  private items(session: ChannelSession, edition: ArenaEditionRecord): ChannelItem[] {
    return session.byCategory ? categoryAnnouncements(edition, session.discipline, session.record, this.deps.now()) : channelAnnouncements(edition, session.discipline);
  }

  private refreshTrackerSafely(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    return this.refreshTracker(session, edition).catch(error => this.warnOnce(`tracker:${edition.id}`, `Suivi de l’édition #${edition.number} non publié : ${(error as Error).message}`));
  }

  private async postMissing(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    const { editionId } = session.record;
    await this.pointToChannelOnce(session, edition);
    for (const item of this.items(session, edition)) {
      if ('replays' in item) {
        await this.postReplays(session, edition, item.replays);
        continue;
      }
      const { key, message } = item;
      if (session.record.posted.includes(key) || !(await this.deps.store.claim(editionId, key))) continue;
      try {
        await this.post(session, message);
      } catch (error) {
        await this.deps.store.release(editionId, key);
        throw error;
      }
      session.record = { ...session.record, posted: [...session.record.posted, key] };
    }
  }

  private async pointToChannelOnce(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    if (!(await this.claimOnce(session, OPEN_KEY))) return;
    await this.pointToChannel(session, edition);
  }

  private async claimOnce(session: ChannelSession, key: string): Promise<boolean> {
    if (session.record.posted.includes(key)) return false;
    const claimed = await this.deps.store.claim(session.record.editionId, key);
    session.record = { ...session.record, posted: [...session.record.posted, key] };
    return claimed;
  }

  private async postReplays(session: ChannelSession, edition: ArenaEditionRecord, matches: readonly ArenaMatch[]): Promise<void> {
    if (session.record.deletedAt) return;
    const fresh: ArenaMatch[] = [];
    const adopted = new Map<string, { channelId: string; messageId: string; postedAt: Date; matches: ArenaMatch[] }>();
    for (const match of matches.filter(candidate => !session.record.replays.some(post => post.matchId === candidate.id))) {
      const target = session.target;
      if (!target) return;
      const key = replayKey(match);
      if (!session.record.posted.includes(key)) {
        if (!(await this.deps.store.claim(session.record.editionId, key))) continue;
        session.record = { ...session.record, posted: [...session.record.posted, key] };
        fresh.push(match);
        continue;
      }
      const found = await this.onChannel(session, () => this.deps.gateway.findMessageWithButton(target, revealButtonId(edition.id, match.id)));
      if (!found || found === 'gone') {
        fresh.push(match);
        continue;
      }
      const message = adopted.get(found.messageId) ?? { channelId: target, messageId: found.messageId, postedAt: found.postedAt, matches: [] };
      message.matches.push(match);
      adopted.set(found.messageId, message);
    }
    for (const { matches: page, postedAt, ...message } of adopted.values()) await this.recordReplays(session, page, message, postedAt);
    for (let start = 0; start < fresh.length; start += REPLAYS_PER_MESSAGE) {
      const page = fresh.slice(start, start + REPLAYS_PER_MESSAGE);
      const postedAt = this.deps.now();
      const viewer = publicViewer(edition, session.record.replays, postedAt);
      const posted = await this.post(session, hiddenReplayPage(edition, session.discipline, page, viewer, new Date(postedAt.getTime() + REVEAL_DELAY_MS)));
      if (!posted || posted === 'gone') return;
      await this.recordReplays(session, page, posted, postedAt);
    }
  }

  private async recordReplays(session: ChannelSession, matches: readonly ArenaMatch[], message: { channelId: string; messageId: string }, postedAt: Date): Promise<void> {
    const revealAt = new Date(postedAt.getTime() + REVEAL_DELAY_MS);
    const posts = matches.map((match): ArenaReplayPost => ({ matchId: match.id, ...message, postedAt, revealAt, revealedAt: null }));
    await this.deps.store.addReplays(session.record.editionId, posts);
    session.record = { ...session.record, replays: [...session.record.replays, ...posts] };
  }

  private async revealDue(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    const now = this.deps.now();
    const due = session.record.replays.filter(candidate => !candidate.revealedAt && candidate.revealAt <= now);
    for (const posts of messagesOf(due)) {
      const [first] = posts;
      const shown = session.record.replays.filter(post => post.channelId === first.channelId && post.messageId === first.messageId);
      const matches = shown.map(post => edition.matches.find(candidate => candidate.id === post.matchId)).filter((match): match is ArenaMatch => Boolean(match));
      const outcome = matches.length > 0 ? await this.editReplay(first, revealedReplayPage(edition, session.discipline, matches)) : 'missing';
      if (outcome === 'retry') continue;
      const ids = posts.map(post => post.matchId).join(', ');
      if (outcome !== 'edited') await this.warnOnce(`reveal:${edition.id}:${first.messageId}`, `Résultats (${ids}) de l’édition #${edition.number} non révélés dans <#${first.channelId}> : message ou salon supprimé.`);
      for (const post of posts) await this.deps.store.markRevealed(session.record.editionId, post.matchId, now);
      const revealed = new Set(posts.map(post => post.matchId));
      session.record = { ...session.record, replays: session.record.replays.map(candidate => (revealed.has(candidate.matchId) ? { ...candidate, revealedAt: now } : candidate)) };
    }
  }

  private async editReplay(post: ArenaReplayPost, message: ArenaMessage): Promise<'edited' | 'missing' | 'retry'> {
    try {
      return (await this.deps.gateway.edit(post.channelId, post.messageId, message)) ? 'edited' : 'missing';
    } catch (error) {
      if (error instanceof ArenaChannelGoneError) return 'missing';
      await this.warnOnce(`reveal-retry:${post.messageId}:${(error as Error).message}`, `Résultats du message ${post.messageId} non révélés, nouvel essai dans 5 minutes : ${(error as Error).message}`);
      return 'retry';
    }
  }

  private async setup(edition: ArenaEditionRecord, discipline: AnyDiscipline, settings: ArenaAdminSettings): Promise<ArenaChannelRecord | null> {
    if (!settings.channel.enabled) return null;
    const record: ArenaChannelRecord = {
      editionId: edition.id,
      mode: 'creating',
      layout: this.deps.layout ?? 'category',
      channelId: null,
      categoryId: null,
      discussionId: null,
      replays: [],
      tracker: null,
      posted: [],
      fallbackReason: null,
      archiveAttempts: 0,
      lostAt: null,
      archivedAt: null,
      deletedAt: null,
      purge: null,
      createdAt: this.deps.now(),
    };
    if (!(await this.deps.store.create(record))) return this.deps.store.byEdition(edition.id);
    const session = new ChannelSession(record, discipline, settings);
    await this.createChannel(session, edition, false);
    return session.record;
  }

  private async createChannel(session: ChannelSession, edition: ArenaEditionRecord, resuming: boolean): Promise<void> {
    try {
      const channelId = session.byCategory ? await this.createCategoryLayout(session, edition, resuming) : await this.createSingleChannel(session, edition, resuming);
      await this.patch(session, { mode: 'dedicated', channelId });
    } catch (error) {
      const reason = (error as Error).message;
      const fallback = session.settings.announceChannelId ? 'le tournoi se suit dans le salon des annonces' : 'aucun salon d’annonce n’est réglé, rien ne sera publié';
      await this.deps.warn(`Salon de l’édition #${edition.number} non créé (${reason}) : ${fallback}.`);
      await this.patch(session, { mode: 'fallback', fallbackReason: reason });
      await this.dropEmptyCategory(session);
      return;
    }
    if (session.record.discussionId) await this.welcomeDiscussion(session, edition, session.record.discussionId);
  }

  private async createSingleChannel(session: ChannelSession, edition: ArenaEditionRecord, resuming: boolean): Promise<string> {
    const name = arenaChannelName(edition, session.discipline);
    const adopted = resuming ? await this.deps.gateway.findChannel(name) : null;
    return adopted ?? (await this.createInCategory(session, name));
  }

  private async createCategoryLayout(session: ChannelSession, edition: ArenaEditionRecord, resuming: boolean): Promise<string> {
    const { gateway } = this.deps;
    const name = arenaCategoryName(edition, session.discipline);
    const adopted = session.record.categoryId ?? (resuming ? await gateway.findCategory(name) : null);
    const categoryId = adopted ?? (await gateway.createCategory(name, await gateway.resolveCategory(session.settings.channel.categoryId)));
    if (categoryId !== session.record.categoryId) await this.patch(session, { categoryId });
    const infoId = (resuming ? await gateway.findChannel(ARENA_INFO_CHANNEL_NAME, categoryId) : null) ?? (await gateway.createChannel(ARENA_INFO_CHANNEL_NAME, categoryId, 'readonly'));
    await this.openDiscussion(session, edition, categoryId, infoId, resuming);
    return infoId;
  }

  private async openDiscussion(session: ChannelSession, edition: ArenaEditionRecord, categoryId: string, infoId: string, resuming: boolean): Promise<void> {
    if (session.record.discussionId) return;
    const { gateway } = this.deps;
    try {
      const adopted = resuming ? await gateway.findChannel(ARENA_DISCUSSION_CHANNEL_NAME, categoryId) : null;
      await this.patch(session, { discussionId: adopted ?? (await gateway.createChannel(ARENA_DISCUSSION_CHANNEL_NAME, categoryId, 'discussion')) });
    } catch (error) {
      await this.deps.warn(`Salon de discussion de l’édition #${edition.number} non ouvert (${(error as Error).message}) : le tournoi se suit quand même dans <#${infoId}>.`);
    }
  }

  private async welcomeDiscussion(session: ChannelSession, edition: ArenaEditionRecord, discussionId: string): Promise<void> {
    if (session.record.posted.includes('discussion') || !(await this.deps.store.claim(session.record.editionId, 'discussion'))) return;
    try {
      await this.deps.gateway.post(discussionId, discussionWelcome(edition, session.discipline, session.record.channelId!));
    } catch (error) {
      await this.deps.warn(`Message d’accueil de la discussion de l’édition #${edition.number} non publié : ${(error as Error).message}`);
    }
  }

  private async dropEmptyCategory(session: ChannelSession): Promise<void> {
    const { categoryId } = session.record;
    if (!categoryId) return;
    try {
      await this.deps.gateway.delete(categoryId);
      await this.patch(session, { categoryId: null });
    } catch (error) {
      await this.deps.warn(`Catégorie vide <#${categoryId}> non supprimée : ${(error as Error).message}`);
    }
  }

  private async createInCategory(session: ChannelSession, name: string): Promise<string> {
    const categoryId = await this.deps.gateway.resolveCategory(session.settings.channel.categoryId);
    if (categoryId) await this.makeRoom(categoryId);
    return this.deps.gateway.createChannel(name, categoryId);
  }

  private async makeRoom(categoryId: string): Promise<void> {
    const inCategory = new Set(await this.deps.gateway.channelsIn(categoryId));
    let excess = inCategory.size - DISCORD_CATEGORY_LIMIT + 1;
    if (excess <= 0) return;
    const oldest = (await this.deps.store.maintained())
      .filter(record => record.archivedAt && record.mode === 'dedicated' && record.channelId && inCategory.has(record.channelId))
      .sort((left, right) => left.archivedAt!.getTime() - right.archivedAt!.getTime());
    for (const record of oldest) {
      if (excess <= 0) break;
      await this.deps.gateway.delete(record.channelId!);
      await this.deps.store.update(record.editionId, { deletedAt: this.deps.now() });
      await this.deps.warn(`Catégorie pleine (${DISCORD_CATEGORY_LIMIT} salons) : l’ancien salon <#${record.channelId}> d’une édition de l’Arène est supprimé pour faire de la place.`);
      excess--;
    }
    if (excess > 0) throw new Error(`la catégorie est pleine (${DISCORD_CATEGORY_LIMIT} salons) et aucun ancien salon de l’Arène n’y est archivé`);
  }

  private async maintain(editionId: string): Promise<void> {
    const record = await this.deps.store.byEdition(editionId);
    if (!record || record.deletedAt) return;
    if (record.purge) {
      await this.purgeChannels(record, record.purge);
      return;
    }
    const context = await this.deps.resolve(editionId);
    if (record.archivedAt || !context) {
      const deleteAt = channelDeleteAt(record, context?.settings ?? { channel: DEFAULT_CHANNEL_SETTINGS });
      if (deleteAt && this.deps.now() >= deleteAt) await this.deleteChannel(record);
      return;
    }
    await this.bringUpToDate(new ChannelSession(record, context.discipline, context.settings), context.edition);
  }

  private async refreshTracker(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    const championShown = !session.byCategory || session.record.posted.includes('awards');
    const message = trackerMessage(edition, session.discipline, Boolean(session.record.archivedAt), championShown);
    const signature = signatureOf(message);
    const target = session.target;
    if (!target || session.record.deletedAt) return;
    const tracker = session.record.tracker ?? (await this.adoptTracker(session, target));
    if (tracker?.channelId === target) {
      if (tracker.signature === signature) return;
      const edited = await this.onChannel(session, () => this.deps.gateway.edit(target, tracker.messageId, message));
      if (edited === true) {
        await this.patch(session, { tracker: { ...tracker, signature } });
        return;
      }
      if (session.record.archivedAt) return;
      if (edited === 'gone') return this.refreshTracker(session, edition);
    }
    const posted = await this.post(session, message);
    if (posted) await this.patch(session, { tracker: posted === 'gone' ? null : { channelId: posted.channelId, messageId: posted.messageId, signature } });
  }

  private async adoptTracker(session: ChannelSession, target: string): Promise<ArenaTrackerRecord | null> {
    if (!session.ownsChannel || (await this.claimOnce(session, TRACKER_KEY)) || session.record.posted.includes('awards')) return null;
    const found = await this.onChannel(session, () => this.deps.gateway.findMessageWithButton(target, boardButtonId(session.discipline, 'classements')));
    return found && found !== 'gone' ? { channelId: target, messageId: found.messageId, signature: '' } : null;
  }

  private async post(session: ChannelSession, message: ArenaMessage): Promise<{ channelId: string; messageId: string } | 'gone' | null> {
    const target = session.target;
    if (!target || session.record.deletedAt) return null;
    const messageId = await this.onChannel(session, () => this.deps.gateway.post(target, message));
    if (messageId !== 'gone') return { channelId: target, messageId };
    return (await this.post(session, message)) ?? 'gone';
  }

  private async onChannel<T>(session: ChannelSession, action: () => Promise<T>): Promise<T | 'gone'> {
    const owned = session.ownsChannel;
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof ArenaChannelGoneError) || !owned) throw error;
      await this.markLost(session);
      return 'gone';
    }
  }

  private async markLost(session: ChannelSession): Promise<void> {
    const now = this.deps.now();
    const patch: ArenaChannelPatch = session.record.archivedAt && !session.byCategory ? { lostAt: now, deletedAt: now } : { lostAt: now, tracker: null };
    await this.patch(session, patch);
    if (session.record.deletedAt) return;
    await this.deps.warn(
      session.settings.announceChannelId
        ? `Le salon du tournoi <#${session.record.channelId}> a été supprimé : la suite part dans <#${session.settings.announceChannelId}>.`
        : `Le salon du tournoi <#${session.record.channelId}> a été supprimé et aucun salon d’annonce n’est réglé : plus rien n’est publié.`,
    );
  }

  private async pointToChannel(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    const announceId = session.settings.announceChannelId;
    if (!session.ownsChannel || !announceId || announceId === session.record.channelId) return;
    try {
      await this.deps.gateway.post(announceId, [arenaAnnouncement('open', edition, session.discipline, session.record.channelId!)]);
    } catch (error) {
      await this.deps.warn(`Annonce de l’édition #${edition.number} non publiée dans <#${announceId}> : ${(error as Error).message}`);
    }
  }

  private async archive(session: ChannelSession, edition: ArenaEditionRecord): Promise<void> {
    if (session.record.archivedAt) return;
    const channelId = session.record.channelId!;
    if (session.ownsChannel) {
      await this.onChannel(session, () => this.deps.gateway.lock(channelId)).catch(error =>
        this.warnOnce(`lock:${edition.id}`, `Salon <#${channelId}> non reverrouillé à la fin de l’édition #${edition.number} (${(error as Error).message}) : il reste en lecture seule depuis sa création.`),
      );
    }
    if (session.record.discussionId && !(await this.lockDiscussion(session, edition, session.record.discussionId))) return;
    const archiveCategoryId = session.byCategory ? null : session.settings.channel.archiveCategoryId;
    if (session.ownsChannel && archiveCategoryId && !(await this.moveToArchive(session, edition, archiveCategoryId))) return;
    await this.patch(session, { archivedAt: this.deps.now() });
    await this.refreshTracker(session, edition);
  }

  private async lockDiscussion(session: ChannelSession, edition: ArenaEditionRecord, discussionId: string): Promise<boolean> {
    try {
      await this.deps.gateway.lock(discussionId);
      return true;
    } catch (error) {
      if (error instanceof ArenaChannelGoneError) return true;
      const attempts = session.record.archiveAttempts + 1;
      await this.patch(session, { archiveAttempts: attempts });
      const reason = (error as Error).message;
      if (attempts < MAX_ARCHIVE_ATTEMPTS) {
        await this.warnOnce(`lock-discussion:${edition.id}`, `Salon de discussion <#${discussionId}> non verrouillé à la fin de l’édition #${edition.number} (${reason}), nouvel essai dans 5 minutes.`);
        return false;
      }
      await this.deps.warn(`Salon de discussion <#${discussionId}> toujours ouvert après ${attempts} essais (${reason}) : édition #${edition.number} archivée quand même, à verrouiller à la main.`);
      return true;
    }
  }

  private async moveToArchive(session: ChannelSession, edition: ArenaEditionRecord, categoryId: string): Promise<boolean> {
    const channelId = session.record.channelId!;
    try {
      await this.makeRoom(categoryId);
      await this.onChannel(session, () => this.deps.gateway.move(channelId, categoryId));
      return true;
    } catch (error) {
      const attempts = session.record.archiveAttempts + 1;
      await this.patch(session, { archiveAttempts: attempts });
      const reason = (error as Error).message;
      if (attempts < MAX_ARCHIVE_ATTEMPTS) {
        await this.warnOnce(`archive:${edition.id}`, `Salon <#${channelId}> de l’édition #${edition.number} non déplacé dans la catégorie d’archive (${reason}), nouvel essai dans 5 minutes.`);
        return false;
      }
      await this.deps.warn(`Salon <#${channelId}> de l’édition #${edition.number} non déplacé après ${attempts} essais (${reason}) : archivé sur place.`);
      return true;
    }
  }

  private async deleteChannel(record: ArenaChannelRecord): Promise<void> {
    const owned = [record.channelId, record.discussionId, record.categoryId].filter((id): id is string => Boolean(id));
    try {
      for (const id of owned) await this.deps.gateway.delete(id);
    } catch (error) {
      await this.warnOnce(`delete:${record.editionId}`, `Salon <#${record.channelId}> non supprimé, nouvel essai dans 5 minutes : ${(error as Error).message}`);
      return;
    }
    await this.deps.store.update(record.editionId, { deletedAt: this.deps.now() });
  }

  private async patch(session: ChannelSession, patch: ArenaChannelPatch): Promise<void> {
    session.record = { ...session.record, ...patch };
    await this.deps.store.update(session.record.editionId, patch);
  }

  private async warnOnce(key: string, message: string): Promise<void> {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    await this.deps.warn(message);
  }

  private serialized<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(task);
    const settled = run.catch(() => undefined);
    this.queues.set(key, settled);
    void settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key);
    });
    return run;
  }
}
