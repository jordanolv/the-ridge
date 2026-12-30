import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HomeSummary } from '../../../src/features/activity/activity.types';
import type { ActivityViewDefinition } from '../../../src/features/activity/activity-views';
import type { GuardLeave } from '../lib/leave-guard';
import type { Session } from '../lib/session';

export type Navigate = (view: string, params?: Record<string, string>) => void;

export interface ViewContext {
  session: Session;
  home: HomeSummary;
  params: Record<string, string>;
  navigate: Navigate;
  /** Un bouton Discord qui ouvre une autre vue passe d'abord par ce garde, le temps qu'il est posé. */
  guardLeave: GuardLeave;
}

export interface ActivityView extends ActivityViewDefinition {
  icon: LucideIcon;
  render: (context: ViewContext) => ReactNode;
  /** Un jeu plein écran : ni barre latérale, ni barre du bas. */
  fullscreen?: boolean;
  wide?: boolean;
  /** `false` : vue devenue sous-onglet d’une autre, encore ouverte par ses liens mais absente du menu. */
  menu?: false;
  /** Libellé de la barre du bas, où la place manque. */
  shortLabel?: string;
}

type ViewOptions = Pick<ActivityView, 'fullscreen' | 'wide' | 'menu' | 'shortLabel'>;

export const defineView = (definition: ActivityViewDefinition, icon: LucideIcon, render: ActivityView['render'], options: ViewOptions = {}): ActivityView => ({
  ...definition,
  icon,
  render,
  ...options,
});
