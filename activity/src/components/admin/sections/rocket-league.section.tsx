import { Rocket } from 'lucide-react';
import { RocketLeagueSection } from '../rocket-league/RocketLeagueSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'rocket-league',
  label: 'Rocket League',
  description: 'Tournois, boutique quotidienne, podium hebdomadaire et rôles de rank.',
  icon: Rocket,
  order: 4,
  render: ({ session }) => <RocketLeagueSection session={session} />,
});
