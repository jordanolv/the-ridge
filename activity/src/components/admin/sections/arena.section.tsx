import { Trophy } from 'lucide-react';
import { ArenaAdminSection } from '../arena/ArenaAdminSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'arena',
  aliases: ['kickoff'],
  label: 'Arène',
  description: 'Tournois simulés par discipline : format, lancement, étapes forcées, récompenses et salons.',
  icon: Trophy,
  order: 4.5,
  render: ({ session }) => <ArenaAdminSection session={session} />,
});
