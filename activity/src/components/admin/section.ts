import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { HomeSummary } from '../../../../src/features/activity/activity.types';
import type { Session } from '../../lib/session';
import type { Navigate } from '../../views/view';

export interface AdminSectionContext {
  session: Session;
  home: HomeSummary;
  navigate: Navigate;
  page?: string;
}

export interface AdminSection {
  id: string;
  aliases?: readonly string[];
  label: string;
  description: string;
  icon: LucideIcon;
  order: number;
  render: (context: AdminSectionContext) => ReactNode;
}

export const defineAdminSection = (section: AdminSection): AdminSection => section;
