import { PermissionFlagsBits } from 'discord.js';

export type RlChannelUse = 'reminders' | 'shop' | 'podium';
export type RlChannelKind = 'text' | 'thread' | 'forum' | 'other';
export type RlPermission = keyof typeof PermissionFlagsBits;

export interface RlChannelFacts {
  kind: RlChannelKind;
  name: string;
  locked: boolean;
  granted(permission: RlPermission): boolean;
}

const PERMISSION_LABELS: Partial<Record<RlPermission, string>> = {
  ViewChannel: 'Voir le salon',
  SendMessages: 'Envoyer des messages',
  SendMessagesInThreads: 'Envoyer des messages dans les fils',
  ManageThreads: 'Gérer les fils',
  AttachFiles: 'Joindre des fichiers',
  EmbedLinks: 'Intégrer des liens',
};

function requiredPermissions(facts: Pick<RlChannelFacts, 'kind' | 'locked'>, use: RlChannelUse): RlPermission[] {
  const thread = facts.kind === 'thread';
  return [
    'ViewChannel',
    thread ? 'SendMessagesInThreads' : 'SendMessages',
    ...(thread && facts.locked ? ['ManageThreads' as const] : []),
    ...(use !== 'reminders' ? ['AttachFiles' as const, 'EmbedLinks' as const] : []),
  ];
}

export function postingProblem(facts: RlChannelFacts, use: RlChannelUse): string | null {
  if (facts.kind === 'forum') {
    return `#${facts.name} est un forum : le bot ne peut écrire que dans un de ses posts. Choisis un post (ou crées-en un) au dashboard.`;
  }
  if (facts.kind === 'other') return `#${facts.name} n'accepte pas de messages : choisis un salon texte ou un post de forum.`;

  const missing = requiredPermissions(facts, use).filter((permission) => !facts.granted(permission));
  if (missing.length === 0) return null;
  const where = facts.kind === 'thread' ? `le post « ${facts.name} »${facts.locked ? ' (verrouillé)' : ''}` : `#${facts.name}`;
  const labels = missing.map((permission) => `« ${PERMISSION_LABELS[permission] ?? permission} »`).join(', ');
  return `Il manque au bot ${missing.length > 1 ? 'les permissions' : 'la permission'} ${labels} dans ${where}.`;
}
