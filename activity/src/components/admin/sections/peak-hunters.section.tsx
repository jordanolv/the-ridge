import { Mountain } from 'lucide-react';
import { PeakHuntersSection } from '../peak-hunters/PeakHuntersSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'peak-hunters',
  label: 'Peak Hunters',
  description: 'Spawns de montagnes, salons Peak Hunters et distribution d’expéditions.',
  icon: Mountain,
  order: 7,
  render: ({ session }) => <PeakHuntersSection session={session} />,
});
