import { Gamepad2 } from 'lucide-react';
import { GamesHubSection } from '../games-hub/GamesHubSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'games-hub',
  label: 'Salon Jeux',
  description: 'Salon unique des jeux du midi et du Quiz, panneau permanent et nettoyage à minuit.',
  icon: Gamepad2,
  order: 2,
  render: ({ session }) => <GamesHubSection session={session} />,
});
