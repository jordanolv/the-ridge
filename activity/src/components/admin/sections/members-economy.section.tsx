import { Coins } from 'lucide-react';
import { MembersEconomySection } from '../members-economy/MembersEconomySection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'members-economy',
  label: 'Membres & Éco',
  description: 'Économie, paie hebdomadaire, simulation, rôles d’activité et classement des joueurs.',
  icon: Coins,
  order: 5,
  render: ({ session }) => <MembersEconomySection session={session} />,
});
