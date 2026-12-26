import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder } from 'discord.js';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { revealKey, type ArenaEditionRecord, type ArenaReplayPost } from '../arena.ports';
import type { ArenaSlotView } from '../arena.types';
import type { AnyDiscipline } from '../discipline';
import { isGrandFinalReset } from '../formats/elimination';
import type { ArenaMatch } from '../formats/format.types';
import { phaseMatches } from '../formats/phases';
import { matchCode, matchRoundName } from '../formats/tournament';
import { matchButtonId, type ArenaMessage } from './arena-channel.views';
import { matchView, scheduleView, tournamentOf, type Viewer } from './arena-view';
import { editionTitle, entrantLabel, text, unix } from './arena.views';

export const REVEAL_DELAY_MS = 24 * 60 * 60 * 1000;
export const ARENA_INFO_CHANNEL_NAME = '📢・infos';
export const ARENA_DISCUSSION_CHANNEL_NAME = '💬・discussion';
const MESSAGE_TEXT_BUDGET = 3500;

export const arenaCategoryName = (edition: Pick<ArenaEditionRecord, 'number'>, discipline: AnyDiscipline) => `🏆 ${discipline.view.name} #${edition.number}`;

const REVEAL_PREFIX = 'arena:reveal';
export const revealButtonId = (editionId: string, matchId: string) => `${REVEAL_PREFIX}:${editionId}:${matchId}`;

export function parseRevealButtonId(customId: string): { editionId: string; matchId: string } | null {
  if (!customId.startsWith(`${REVEAL_PREFIX}:`)) return null;
  const [editionId, ...match] = customId.slice(REVEAL_PREFIX.length + 1).split(':');
  const matchId = match.join(':');
  return editionId && matchId ? { editionId, matchId } : null;
}

export interface MatchDay {
  key: string;
  steps: number[];
  startsAt: Date;
  complete: boolean;
}

export function matchDays(edition: Pick<ArenaEditionRecord, 'rounds'>): MatchDay[] {
  const days = new Map<string, MatchDay>();
  for (const round of [...edition.rounds].sort((left, right) => left.index - right.index)) {
    const key = toParisDayYMD(round.resolvesAt);
    const day = days.get(key) ?? { key, steps: [], startsAt: round.resolvesAt, complete: true };
    day.steps.push(round.index);
    day.complete &&= round.resolved;
    if (round.resolvesAt < day.startsAt) day.startsAt = round.resolvesAt;
    days.set(key, day);
  }
  return [...days.values()].sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime());
}

export function publicViewer(edition: Pick<ArenaEditionRecord, 'id'>, replays: readonly ArenaReplayPost[], now: Date): Viewer {
  const revealed = replays.filter(post => post.revealAt <= now).map(post => revealKey(edition.id, post.matchId));
  return { userId: '', antiSpoiler: true, revealed: new Set(revealed) };
}

function swissPairingHidden(edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer): boolean {
  if (match.stage !== 'swiss' || match.round === 0) return false;
  return phaseMatches(edition.matches, match.phase).some(
    earlier => earlier.round < match.round && !earlier.bye && Boolean(earlier.winner) && !viewer.revealed.has(revealKey(edition.id, earlier.id)),
  );
}

function slotLabel(edition: ArenaEditionRecord, match: ArenaMatch, side: 0 | 1, slot: ArenaSlotView): string {
  if (slot.kind === 'entrant') return entrantLabel(edition, slot.entrant.id);
  return match.from[side]?.take === 'played' ? '*Qualifié de la phase précédente*' : `*${slot.from}*`;
}

export function publicPairing(edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer): string {
  if (swissPairingHidden(edition, match, viewer)) return '*Appariement tiré d’après les résultats encore cachés*';
  const view = matchView(edition, match, viewer);
  return `${slotLabel(edition, match, 0, view.a)} contre ${slotLabel(edition, match, 1, view.b)}`;
}

export function isPubliclyPostable(edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer): boolean {
  if (match.bye || match.skipped || !match.winner) return false;
  return matchView(edition, match, viewer).state !== 'scheduled';
}

const matchHeading = (edition: ArenaEditionRecord, match: ArenaMatch) => `**${matchCode(match)}** · ${matchRoundName(tournamentOf(edition), match)} · BO${match.bestOf}`;

function calendarLine(edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer): string | null {
  if (match.bye) return null;
  const resetPending = isGrandFinalReset(match) && matchView(edition, match, viewer).state === 'scheduled';
  if (match.skipped && !resetPending) return null;
  return `${matchHeading(edition, match)} · ${publicPairing(edition, match, viewer)}${resetPending ? ' · *si nécessaire*' : ''}`;
}

function chunkLines(blocks: readonly string[]): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const block of blocks) {
    if (current && current.length + block.length + 2 > MESSAGE_TEXT_BUDGET) {
      chunks.push(current);
      current = '';
    }
    current = current ? `${current}\n\n${block}` : block;
  }
  if (current) chunks.push(current);
  return chunks;
}

export function calendarMessages(edition: ArenaEditionRecord, discipline: AnyDiscipline, day: MatchDay, viewer: Viewer): ArenaMessage[] {
  const names = new Map(scheduleView(edition).map(step => [step.index, step.name]));
  const blocks = [`## 📅 Programme du <t:${unix(day.startsAt)}:D>\n-# ${editionTitle(edition, discipline)}`];
  for (const step of day.steps) {
    const round = edition.rounds.find(candidate => candidate.index === step)!;
    const lines = edition.matches.filter(match => match.step === step).map(match => calendarLine(edition, match, viewer));
    const listed = lines.filter((line): line is string => Boolean(line));
    const body = listed.length > 0 ? listed.join('\n') : '*Les rencontres se tirent après les résultats du passage précédent.*';
    blocks.push(`### ⏰ <t:${unix(round.resolvesAt)}:t> · ${names.get(step) ?? `Passage ${step + 1}`}\n${body}`);
  }
  blocks.push('-# Les replays sortent en fin de journée, les résultats deviennent publics 24 h plus tard.');
  return chunkLines(blocks).map(content => [new ContainerBuilder().setAccentColor(discipline.accentColor).addTextDisplayComponents(text(content))]);
}

const replayButton = (edition: ArenaEditionRecord, match: ArenaMatch, discipline: AnyDiscipline) =>
  new ButtonBuilder().setCustomId(matchButtonId(edition, match, discipline)).setLabel('Regarder le replay').setEmoji('▶️').setStyle(ButtonStyle.Primary);

function card(discipline: AnyDiscipline, content: string, buttons: readonly ButtonBuilder[]): ContainerBuilder {
  const result = new ContainerBuilder().setAccentColor(discipline.accentColor).addTextDisplayComponents(text(content));
  if (buttons.length === 0) return result;
  return result.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
}

export function hiddenReplayCard(edition: ArenaEditionRecord, discipline: AnyDiscipline, match: ArenaMatch, viewer: Viewer, revealAt: Date): ArenaMessage {
  const reveal = new ButtonBuilder().setCustomId(revealButtonId(edition.id, match.id)).setLabel('Révéler les résultats').setEmoji('🔓').setStyle(ButtonStyle.Secondary);
  const content = [`### ⚔️ ${matchHeading(edition, match)}`, publicPairing(edition, match, viewer), `-# Résultat public <t:${unix(revealAt)}:R>. « Révéler les résultats » te le montre avant, à toi seul.`].join('\n');
  return [card(discipline, content, [replayButton(edition, match, discipline), reveal])];
}

function scoreLines(edition: ArenaEditionRecord, match: ArenaMatch): string[] {
  const [left, right] = match.wins ?? [0, 0];
  const winner = entrantLabel(edition, match.winner === 'a' ? match.a : match.b);
  const games = match.games.map(game => `${game.score[0]}-${game.score[1]}${game.overtime ? ' (prol.)' : ''}`);
  return [
    `${entrantLabel(edition, match.a)} **${left} – ${right}** ${entrantLabel(edition, match.b)}`,
    `🏆 Vainqueur : ${winner}`,
    games.length > 0 ? `Manches : ${games.join(' · ')}` : '',
  ].filter(Boolean);
}

export function revealedReplayCard(edition: ArenaEditionRecord, discipline: AnyDiscipline, match: ArenaMatch): ArenaMessage {
  return [card(discipline, [`### ⚔️ ${matchHeading(edition, match)}`, ...scoreLines(edition, match)].join('\n'), [replayButton(edition, match, discipline)])];
}

export function revealReply(edition: ArenaEditionRecord, discipline: AnyDiscipline, match: ArenaMatch, post: ArenaReplayPost, now: Date): ContainerBuilder {
  const publicLine = post.revealAt > now ? `-# Visible par toi seul. Le résultat devient public <t:${unix(post.revealAt)}:R>.` : '-# Visible par toi seul.';
  return card(discipline, [`### 🔓 ${matchHeading(edition, match)}`, ...scoreLines(edition, match), publicLine].join('\n'), []);
}

export const revealUnavailable = () =>
  new ContainerBuilder().addTextDisplayComponents(text('Ce résultat n’est pas disponible. Les résultats se révèlent une fois le replay publié dans le salon du tournoi.'));

export function discussionWelcome(edition: ArenaEditionRecord, discipline: AnyDiscipline, infoChannelId: string): ArenaMessage {
  const content = [
    `## 💬 ${editionTitle(edition, discipline)}`,
    `Le salon des ${discipline.view.participant.many} et de leurs supporters. Programme, replays et résultats sont dans <#${infoChannelId}>.`,
    'Les résultats restent cachés 24 h après chaque replay : pense aux balises spoiler (`||texte||`) avant d’en parler.',
  ].join('\n\n');
  return [card(discipline, content, [])];
}
