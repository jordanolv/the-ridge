import type { DiscordPreviewMentions } from '../../../../../src/web/admin/discord-previews/discord-previews.types';

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold' | 'italic' | 'underline' | 'strike'; children: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'mention'; text: string }
  | { kind: 'timestamp'; text: string }
  | { kind: 'emoji'; text: string }
  | { kind: 'link'; children: Inline[]; href: string };

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; inline: Inline[] }
  | { kind: 'subtext' | 'quote' | 'paragraph'; inline: Inline[] }
  | { kind: 'list'; items: Inline[][] }
  | { kind: 'blank' };

export interface MarkdownContext {
  mentions: DiscordPreviewMentions;
  now: Date;
  timeZone?: string;
}

const INLINE =
  /\\([\\*_~`|])|`([^`]+)`|<t:(-?\d+)(?::([tTdDfFR]))?>|<@!?(\d+)>|<@&(\d+)>|<#(\d+)>|<a?:(\w+):\d+>|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86_400],
  ['month', 30 * 86_400],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
];

export function formatTimestamp(seconds: number, style: string, context: MarkdownContext): string {
  const date = new Date(seconds * 1000);
  const timeZone = context.timeZone ?? 'Europe/Paris';
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone, ...options }).format(date);
  switch (style) {
    case 't':
      return format({ hour: '2-digit', minute: '2-digit' });
    case 'T':
      return format({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
    case 'd':
      return format({ day: '2-digit', month: '2-digit', year: 'numeric' });
    case 'D':
      return format({ day: 'numeric', month: 'long', year: 'numeric' });
    case 'F':
      return format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    case 'R': {
      const delta = (date.getTime() - context.now.getTime()) / 1000;
      const [unit, size] = RELATIVE_UNITS.find(([, length]) => Math.abs(delta) >= length) ?? RELATIVE_UNITS[RELATIVE_UNITS.length - 1];
      return new Intl.RelativeTimeFormat('fr', { numeric: 'always' }).format(Math.round(delta / size), unit);
    }
    default:
      return format({ day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
}

export function parseInline(text: string, context: MarkdownContext): Inline[] {
  const result: Inline[] = [];
  let cursor = 0;
  for (const match of text.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > cursor) result.push({ kind: 'text', text: text.slice(cursor, index) });
    cursor = index + match[0].length;
    const [, escaped, code, stamp, stampStyle, user, role, channel, emoji, bold, underline, strike, star, underscore, linkText, href] = match;
    const nested = (inner: string) => parseInline(inner, context);
    if (escaped !== undefined) result.push({ kind: 'text', text: escaped });
    else if (code !== undefined) result.push({ kind: 'code', text: code });
    else if (stamp !== undefined) result.push({ kind: 'timestamp', text: formatTimestamp(Number(stamp), stampStyle ?? 'f', context) });
    else if (user !== undefined) result.push({ kind: 'mention', text: `@${context.mentions.users[user] ?? 'membre'}` });
    else if (role !== undefined) result.push({ kind: 'mention', text: `@${context.mentions.roles[role] ?? 'rôle'}` });
    else if (channel !== undefined) result.push({ kind: 'mention', text: `#${context.mentions.channels[channel] ?? 'salon'}` });
    else if (emoji !== undefined) result.push({ kind: 'emoji', text: `:${emoji}:` });
    else if (bold !== undefined) result.push({ kind: 'bold', children: nested(bold) });
    else if (underline !== undefined) result.push({ kind: 'underline', children: nested(underline) });
    else if (strike !== undefined) result.push({ kind: 'strike', children: nested(strike) });
    else if (star !== undefined) result.push({ kind: 'italic', children: nested(star) });
    else if (underscore !== undefined) result.push({ kind: 'italic', children: nested(underscore) });
    else if (linkText !== undefined && href !== undefined) result.push({ kind: 'link', children: nested(linkText), href });
  }
  if (cursor < text.length) result.push({ kind: 'text', text: text.slice(cursor) });
  return result;
}

const HEADING = /^(#{1,3}) (.+)$/;
const LIST_ITEM = /^\s*[-*] (.+)$/;

export function parseMarkdown(content: string, context: MarkdownContext): Block[] {
  const blocks: Block[] = [];
  for (const line of content.split('\n')) {
    const heading = HEADING.exec(line);
    const item = LIST_ITEM.exec(line);
    const previous = blocks[blocks.length - 1];
    if (line.startsWith('-# ')) blocks.push({ kind: 'subtext', inline: parseInline(line.slice(3), context) });
    else if (heading) blocks.push({ kind: 'heading', level: heading[1].length as 1 | 2 | 3, inline: parseInline(heading[2], context) });
    else if (line.startsWith('> ')) blocks.push({ kind: 'quote', inline: parseInline(line.slice(2), context) });
    else if (item && previous?.kind === 'list') previous.items.push(parseInline(item[1], context));
    else if (item) blocks.push({ kind: 'list', items: [parseInline(item[1], context)] });
    else if (line.trim() === '') blocks.push({ kind: 'blank' });
    else blocks.push({ kind: 'paragraph', inline: parseInline(line, context) });
  }
  return blocks;
}
