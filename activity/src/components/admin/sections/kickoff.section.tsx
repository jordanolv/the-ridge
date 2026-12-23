import { Trophy } from 'lucide-react';
import { KickoffAdminSection } from '../kickoff/KickoffAdminSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'kickoff',
  label: 'Kickoff 1v1',
  description: 'Tournoi Rocket League simulé : lancement, tours forcés, récompenses et annonces.',
  icon: Trophy,
  order: 4.5,
  render: ({ session }) => <KickoffAdminSection session={session} />,
});
