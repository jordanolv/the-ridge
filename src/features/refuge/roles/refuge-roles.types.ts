export const SELF_ROLE_CATEGORIES = ['notifications', 'gaming', 'groups'] as const;
export type SelfRoleCategory = (typeof SELF_ROLE_CATEGORIES)[number];

export const SELF_ROLE_CATEGORY_LABELS: Record<SelfRoleCategory, { emoji: string; title: string; hint: string }> = {
  notifications: { emoji: '🔔', title: 'Notifications', hint: 'Être pingé au lancement des jeux du jour.' },
  gaming: { emoji: '🎮', title: 'Gaming', hint: 'Rejoindre les salons de tes jeux.' },
  groups: { emoji: '👥', title: 'Groupes de jeu', hint: 'Être pingé quand un groupe se monte sur ton jeu.' },
};

/** Effet de bord d'un système existant, rejoué quand le rôle change depuis le Refuge (ex. le fil d'un jeu). */
export interface SelfRoleSideEffect {
  granted(userId: string): Promise<void>;
  revoked(userId: string): Promise<void>;
}

/** Un rôle déclaré en libre-service par une feature existante, avant tout contrôle Discord. */
export interface SelfRoleCandidate {
  category: SelfRoleCategory;
  roleId: string;
  label: string;
  emoji?: string | null;
  sideEffect?: SelfRoleSideEffect;
}

export interface SelfRoleDirectory {
  /** Le seul serveur dont les réglages déclarent ces rôles. */
  guildId(): string;
  candidates(): Promise<SelfRoleCandidate[]>;
  /** Rôles achetés, gagnés ou réservés : jamais proposés, même déclarés par erreur comme candidats. */
  protectedRoleIds(): Promise<ReadonlySet<string>>;
}

export interface GuildRoleInfo {
  id: string;
  name: string;
  managed: boolean;
  permissions: bigint;
  position: number;
}

export interface SelfRoleGuild {
  id: string;
  everyonePermissions: bigint;
  botCanManageRoles: boolean;
  botTopPosition: number;
  role(roleId: string): GuildRoleInfo | null;
}

export interface SelfRoleMember {
  has(roleId: string): boolean;
  add(roleId: string): Promise<void>;
  remove(roleId: string): Promise<void>;
}

export interface SelfRole {
  category: SelfRoleCategory;
  roleId: string;
  label: string;
  emoji: string | null;
  sideEffect?: SelfRoleSideEffect;
}

export type SelfRolePages = Record<SelfRoleCategory, number>;

export interface SelfRoleCatalog {
  roles: Record<SelfRoleCategory, SelfRole[]>;
  /** Rôles autorisés mais hors de portée du bot (hiérarchie, permission *Gérer les rôles*). */
  unmanageable: number;
}
