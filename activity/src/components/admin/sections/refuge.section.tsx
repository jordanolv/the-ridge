import { Compass } from 'lucide-react';
import { RefugeSection } from '../refuge/RefugeSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'refuge',
  label: 'Le Refuge',
  description: 'Panneau permanent, salons publics, échos anti-spam et annonces automatiques.',
  icon: Compass,
  order: 1,
  render: ({ session }) => <RefugeSection session={session} />,
});
