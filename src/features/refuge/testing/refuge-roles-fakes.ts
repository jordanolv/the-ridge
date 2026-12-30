import { ComponentType, PermissionFlagsBits, type APIStringSelectComponent, type ContainerBuilder } from 'discord.js';
import { RefugeRolesService } from '../roles/refuge-roles.service';
import type { GuildRoleInfo, SelfRoleCandidate, SelfRoleCategory, SelfRoleGuild, SelfRoleMember } from '../roles/refuge-roles.types';

export const ROLES_GUILD = '100000000000000001';
export const OTHER_GUILD = '100000000000000002';
export const EVERYONE_PERMISSIONS = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.MentionEveryone;
export const BOT_TOP_POSITION = 50;

let nextId = 200000000000000000n;
export const roleId = () => String(nextId++);

export function guildRole(id: string, overrides: Partial<GuildRoleInfo> = {}): GuildRoleInfo {
  return { id, name: `rôle ${id.slice(-4)}`, managed: false, permissions: EVERYONE_PERMISSIONS, position: 10, ...overrides };
}

export class FakeGuild implements SelfRoleGuild {
  readonly id = ROLES_GUILD;
  readonly everyonePermissions = EVERYONE_PERMISSIONS;
  botCanManageRoles = true;
  botTopPosition = BOT_TOP_POSITION;
  readonly roles = new Map<string, GuildRoleInfo>();

  constructor(roles: GuildRoleInfo[] = []) {
    for (const role of roles) this.roles.set(role.id, role);
  }

  role(id: string): GuildRoleInfo | null {
    return this.roles.get(id) ?? null;
  }
}

/** Les rôles côté Discord : chaque `member()` en relit un instantané, comme un fetch forcé. */
export class FakeRoleServer {
  readonly held = new Set<string>();
  readonly calls: string[] = [];
  readonly failing = new Set<string>();
  active = 0;
  maxActive = 0;
  delayMs = 0;

  snapshot(): SelfRoleMember {
    const local = new Set(this.held);
    const write = async (kind: 'add' | 'remove', id: string) => {
      this.active += 1;
      this.maxActive = Math.max(this.maxActive, this.active);
      try {
        if (this.delayMs) await new Promise(resolve => setTimeout(resolve, this.delayMs));
        this.calls.push(`${kind}:${id}`);
        if (this.failing.has(id)) throw new Error('Missing Permissions');
        if (kind === 'add') this.held.add(id);
        else this.held.delete(id);
        if (kind === 'add') local.add(id);
        else local.delete(id);
      } finally {
        this.active -= 1;
      }
    };
    return { has: id => local.has(id), add: id => write('add', id), remove: id => write('remove', id) };
  }
}

export interface RolesHarness {
  guild: FakeGuild;
  server: FakeRoleServer;
  candidates: SelfRoleCandidate[];
  protectedIds: Set<string>;
  service: RefugeRolesService;
  memberMissing: boolean;
}

export function rolesHarness(candidates: SelfRoleCandidate[] = [], guildRoles?: GuildRoleInfo[]): RolesHarness {
  const harness = {
    guild: new FakeGuild(guildRoles ?? candidates.map(candidate => guildRole(candidate.roleId))),
    server: new FakeRoleServer(),
    candidates,
    protectedIds: new Set<string>(),
    memberMissing: false,
  } as RolesHarness;
  harness.service = new RefugeRolesService({
    directory: { guildId: () => ROLES_GUILD, candidates: async () => harness.candidates, protectedRoleIds: async () => harness.protectedIds },
    guild: async id => (id === ROLES_GUILD ? harness.guild : null),
    member: async () => (harness.memberMissing ? null : harness.server.snapshot()),
  });
  return harness;
}

export const candidate = (category: SelfRoleCategory, id: string, label = `Rôle ${id.slice(-4)}`, extra: Partial<SelfRoleCandidate> = {}): SelfRoleCandidate => ({
  category,
  roleId: id,
  label,
  ...extra,
});

export function selectsOf(card: ContainerBuilder): APIStringSelectComponent[] {
  const json = card.toJSON();
  return json.components.flatMap(component =>
    component.type === ComponentType.ActionRow ? component.components.filter((child): child is APIStringSelectComponent => child.type === ComponentType.StringSelect) : [],
  );
}

export function textOf(card: ContainerBuilder): string {
  return card
    .toJSON()
    .components.flatMap(component => (component.type === ComponentType.TextDisplay ? [component.content] : []))
    .join('\n');
}
