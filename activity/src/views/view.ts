import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HomeSummary } from '../../../src/features/activity/activity.types';
import type { ActivityViewDefinition } from '../../../src/features/activity/activity-views';
import type { Session } from '../lib/session';

export type Navigate = (view: string, params?: Record<string, string>) => void;

export interface ViewContext {
  session: Session;
  home: HomeSummary;
  params: Record<string, string>;
  navigate: Navigate;
}

export interface ActivityView extends ActivityViewDefinition {
  icon: LucideIcon;
  render: (context: ViewContext) => ReactNode;
}

export const defineView = (definition: ActivityViewDefinition, icon: LucideIcon, render: ActivityView['render']): ActivityView => ({
  ...definition,
  icon,
  render,
});
