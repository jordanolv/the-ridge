import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder } from 'discord.js';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { revealKey, type ArenaEditionRecord, type ArenaReplayPost } from '../arena.ports';
import type { ArenaSlotView } from '../arena.types';
import type { AnyDiscipline } from '../discipline';
import { isGrandFinalReset } from '../formats/elimination';
import type { ArenaMatch } from '../formats/format.types';
import { phaseMatches } from '../formats/phases';
import { matchButtonId, type ArenaMessage } from './arena-channel.views';
import { bestOfLabel, byDayOrder, capitalize, groupByRound, headline, matchNumber, matchReference, roundTitle, sharedBestOf, type RoundGroup } from './arena-match-labels';
import { matchView, scheduleView, type Viewer } from './arena-view';
import { editionTitle, entrantLabel, text, unix } from './arena.views';

export const REVEAL_DELAY_MS = 24 * 60 * 60 * 1000;
export const ARENA_INFO_CHANNEL_NAME = '📢・infos';
export const ARENA_DISCUSSION_CHANNEL_NAME = '💬・discussion';
const MESSAGE_TEXT_BUDGET = 3500;
export const REPLAYS_PER_MESSAGE = 8;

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
  const source = match.from[side];
  if (source?.take === 'played') return '*Qualifié de la phase précédente*';
  const feeder = source && edition.matches.find(candidate => candidate.id === source.match);
  if (feeder) return `*${source.take === 'winner' ? 'Vainqueur' : 'Perdant'} (${matchReference(edition, feeder)})*`;
  return `*${slot.from}*`;
}

export function publicPairing(edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer): string | null {
  if (swissPairingHidden(edition, match, viewer)) return null;
  const view = matchView(edition, match, viewer);
  return `${slotLabel(edition, match, 0, view.a)} contre ${slotLabel(edition, match, 1, view.b)}`;
}

export function isPubliclyPostable(edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer): boolean {
  if (match.bye || match.skipped || !match.winner) return false;
  return matchView(edition, match, viewer).state !== 'scheduled';
}

const resolvesAt = (edition: ArenaEditionRecord, step: number) => edition.rounds.find(round => round.index === step)!.resolvesAt;

const sentence = (parts: readonly (string | null | false)[]) => parts.filter(Boolean).join(' · ');

function fixtureLine(edition: ArenaEditionRecord, discipline: AnyDiscipline, match: ArenaMatch, viewer: Viewer, withBestOf: boolean): string {
  const number = matchNumber(edition, match);
  const pairing = publicPairing(edition, match, viewer);
  const head = pairing ?? `**Match ${match.slot + 1}** · *affiche tirée d’après des résultats encore cachés*`;
  return sentence([head, pairing && number && `Match ${number}`, withBestOf && bestOfLabel(discipline, match.bestOf)]);
}

function groupLabel(discipline: AnyDiscipline, group: RoundGroup, dayBestOf: number | null): string {
  const bestOf = dayBestOf ? null : sharedBestOf(group.matches);
  return sentence([group.title, bestOf && capitalize(bestOfLabel(discipline, bestOf))]);
}

function calendarListed(edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer): boolean {
  if (match.bye) return false;
  return !match.skipped || resetPending(edition, match, viewer);
}

const resetPending = (edition: ArenaEditionRecord, match: ArenaMatch, viewer: Viewer) => isGrandFinalReset(match) && matchView(edition, match, viewer).state === 'scheduled';

function calendarGroupLines(edition: ArenaEditionRecord, discipline: AnyDiscipline, group: RoundGroup, viewer: Viewer, dayBestOf: number | null): string[] {
  if (swissPairingHidden(edition, group.matches[0], viewer)) {
    const count = group.matches.length;
    return [`*${count} rencontre${count > 1 ? 's' : ''}, tirée${count > 1 ? 's' : ''} d’après des résultats encore cachés.*`];
  }
  const withBestOf = !dayBestOf && !sharedBestOf(group.matches);
  return group.matches.map(match => sentence([fixtureLine(edition, discipline, match, viewer, withBestOf), resetPending(edition, match, viewer) && '*si nécessaire*']));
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
  const listed = edition.matches.filter(match => day.steps.includes(match.step) && calendarListed(edition, match, viewer)).sort(byDayOrder);
  const dayBestOf = sharedBestOf(listed);
  const blocks = [`## 📅 Programme du <t:${unix(day.startsAt)}:D>\n-# ${sentence([editionTitle(edition, discipline), dayBestOf && capitalize(bestOfLabel(discipline, dayBestOf))])}`];
  for (const step of day.steps) {
    const time = `⏰ <t:${unix(resolvesAt(edition, step))}:t>`;
    const groups = groupByRound(edition, listed.filter(match => match.step === step));
    if (groups.length === 0) blocks.push(`### ${time} · ${headline(names.get(step) ?? `Passage ${step + 1}`)}\n*Les rencontres se tirent après les résultats du passage précédent.*`);
    else if (groups.length === 1) blocks.push([`### ${time} · ${groupLabel(discipline, groups[0], dayBestOf)}`, ...calendarGroupLines(edition, discipline, groups[0], viewer, dayBestOf)].join('\n'));
    else blocks.push([`### ${time}`, ...groups.flatMap(group => [`**${groupLabel(discipline, group, dayBestOf)}**`, ...calendarGroupLines(edition, discipline, group, viewer, dayBestOf)])].join('\n'));
  }
  blocks.push('-# Les replays sortent en fin de journée, les résultats deviennent publics 24 h plus tard.');
  return chunkLines(blocks).map(content => [new ContainerBuilder().setAccentColor(discipline.accentColor).addTextDisplayComponents(text(content))]);
}

const replayButton = (edition: ArenaEditionRecord, match: ArenaMatch, discipline: AnyDiscipline) =>
  new ButtonBuilder().setCustomId(matchButtonId(edition, match, discipline)).setLabel('Replay').setEmoji('▶️').setStyle(ButtonStyle.Primary);

const privateResultButton = (edition: ArenaEditionRecord, match: ArenaMatch) =>
  new ButtonBuilder().setCustomId(revealButtonId(edition.id, match.id)).setLabel('Résultat').setEmoji('🔒').setStyle(ButtonStyle.Secondary);

function card(discipline: AnyDiscipline, content: string, buttons: readonly ButtonBuilder[]): ContainerBuilder {
  const result = new ContainerBuilder().setAccentColor(discipline.accentColor).addTextDisplayComponents(text(content));
  if (buttons.length === 0) return result;
  return result.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
}

interface ReplayEntry {
  match: ArenaMatch;
  heading: string | null;
  withBestOf: boolean;
}

function replayLayout(edition: ArenaEditionRecord, discipline: AnyDiscipline, matches: readonly ArenaMatch[]): { header: string; entries: ReplayEntry[] } {
  const sorted = [...matches].sort(byDayOrder);
  const groups = groupByRound(edition, sorted);
  const steps = [...new Set(sorted.map(match => match.step))];
  const at = resolvesAt(edition, steps[0]);
  const pageBestOf = sharedBestOf(sorted);
  const header = [
    `## ⚔️ ${groups.length === 1 ? groups[0].title : 'Replays de la journée'}`,
    `-# ${editionTitle(edition, discipline)}`,
    sentence([`📅 <t:${unix(at)}:${steps.length === 1 ? 'f' : 'D'}>`, pageBestOf && capitalize(bestOfLabel(discipline, pageBestOf))]),
  ].join('\n');
  const entries = groups.flatMap(group => {
    const groupBestOf = pageBestOf ? null : sharedBestOf(group.matches);
    const heading = groups.length === 1 ? null : `### ${sentence([group.title, steps.length > 1 && `<t:${unix(resolvesAt(edition, group.step))}:t>`, groupBestOf && capitalize(bestOfLabel(discipline, groupBestOf))])}`;
    return group.matches.map((match, index) => ({ match, heading: index === 0 ? heading : null, withBestOf: !pageBestOf && !groupBestOf }));
  });
  return { header, entries };
}

const withHeading = (entry: ReplayEntry, line: string) => (entry.heading ? `${entry.heading}\n${line}` : line);

export function hiddenReplayPage(edition: ArenaEditionRecord, discipline: AnyDiscipline, matches: readonly ArenaMatch[], viewer: Viewer, revealAt: Date): ArenaMessage {
  const { header, entries } = replayLayout(edition, discipline, matches);
  const container = new ContainerBuilder().setAccentColor(discipline.accentColor).addTextDisplayComponents(text(header)).addSeparatorComponents(new SeparatorBuilder());
  for (const entry of entries) {
    container
      .addTextDisplayComponents(text(withHeading(entry, fixtureLine(edition, discipline, entry.match, viewer, entry.withBestOf))))
      .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(replayButton(edition, entry.match, discipline), privateResultButton(edition, entry.match)));
  }
  container.addTextDisplayComponents(text(`-# 🔒 Scores publics <t:${unix(revealAt)}:R>. « Résultat » te montre un score avant, à toi seul.`));
  return [container];
}

function resultLines(edition: ArenaEditionRecord, discipline: AnyDiscipline, match: ArenaMatch, withBestOf: boolean): string[] {
  const winner = entrantLabel(edition, match.winner === 'a' ? match.a : match.b);
  const [single] = match.bestOf === 1 && match.games.length === 1 ? match.games : [];
  const [left, right] = single ? single.score : (match.wins ?? [0, 0]);
  const number = matchNumber(edition, match);
  const games = single ? [] : match.games.map(game => `${game.score[0]}-${game.score[1]}${game.overtime ? ' (prol.)' : ''}`);
  return [
    sentence([`${entrantLabel(edition, match.a)} **${left} – ${right}** ${entrantLabel(edition, match.b)}${single?.overtime ? ' (prol.)' : ''}`, number && `Match ${number}`, withBestOf && bestOfLabel(discipline, match.bestOf)]),
    `-# ${sentence([`🏆 Vainqueur : ${winner}`, games.length > 0 && `${discipline.view.gameLabel}s ${games.join(' · ')}`])}`,
  ];
}

export function revealedReplayPage(edition: ArenaEditionRecord, discipline: AnyDiscipline, matches: readonly ArenaMatch[]): ArenaMessage {
  const { header, entries } = replayLayout(edition, discipline, matches);
  const container = new ContainerBuilder().setAccentColor(discipline.accentColor).addTextDisplayComponents(text(header)).addSeparatorComponents(new SeparatorBuilder());
  for (const entry of entries) {
    container
      .addTextDisplayComponents(text(withHeading(entry, resultLines(edition, discipline, entry.match, entry.withBestOf).join('\n'))))
      .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(replayButton(edition, entry.match, discipline)));
  }
  return [container];
}

export function revealReply(edition: ArenaEditionRecord, discipline: AnyDiscipline, match: ArenaMatch, post: ArenaReplayPost, now: Date): ContainerBuilder {
  const publicLine = post.revealAt > now ? `-# Visible par toi seul. Le résultat devient public <t:${unix(post.revealAt)}:R>.` : '-# Visible par toi seul.';
  return card(discipline, [`### 🔓 ${roundTitle(edition, match)}`, ...resultLines(edition, discipline, match, false), publicLine].join('\n'), []);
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
