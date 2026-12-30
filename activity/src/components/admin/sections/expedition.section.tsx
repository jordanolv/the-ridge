import { Mountain } from 'lucide-react';
import { ExpeditionSection } from '../expedition/ExpeditionSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'expedition',
  aliases: ['peak-hunters'],
  label: 'Expédition',
  description: 'Durées, raretés tirées, fragments TCG et chance de booster de chaque catégorie.',
  icon: Mountain,
  order: 7,
  render: ({ session }) => <ExpeditionSection session={session} />,
});
