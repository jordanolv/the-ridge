import { Dices } from 'lucide-react';
import { DailyGamesSection } from '../daily-games/DailyGamesSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'daily-games',
  label: 'Jeux & Quiz',
  description: 'Quiz du jour, planning des jeux du midi, spawns manuels, mini-jeux Arcade et forum des jeux.',
  icon: Dices,
  order: 6,
  render: ({ session }) => <DailyGamesSection session={session} />,
});
