import { Activity } from 'lucide-react';
import { OverviewSection } from '../overview/OverviewSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'overview',
  label: "Vue d'ensemble",
  description: 'Santé du bot, chiffres du serveur et derniers logs.',
  icon: Activity,
  order: 0,
  render: ({ session }) => <OverviewSection session={session} />,
});
