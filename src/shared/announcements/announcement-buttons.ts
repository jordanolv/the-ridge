import { refugeActionButtonId } from '../../features/refuge/refuge-action-id';
import { activityLaunchButtonId } from '../activity/launch-button';

export interface AnnouncementButtonTarget {
  id: string;
  label: string;
  emoji: string;
  customId: string;
}

const activity = (id: string, emoji: string, label: string, view: string): AnnouncementButtonTarget => ({
  id,
  emoji,
  label,
  customId: activityLaunchButtonId(view),
});

const refuge = (id: string, emoji: string, label: string, action: Parameters<typeof refugeActionButtonId>[0]): AnnouncementButtonTarget => ({
  id,
  emoji,
  label,
  customId: refugeActionButtonId(action),
});

export const ANNOUNCEMENT_BUTTONS: readonly AnnouncementButtonTarget[] = [
  refuge('expedition', '🏔️', 'Partir en expédition', 'expedition'),
  activity('photos', '📸', 'Envoyer mes photos', 'photos'),
  activity('ascension', '🧗', 'Jouer à Ascension', 'ascension'),
  activity('camp', '🚀', 'Ouvrir le camp de base', 'home'),
  activity('tcg', '🃏', 'Ridge TCG', 'tcg'),
  activity('shop', '🛒', 'Boutique', 'shop'),
  activity('inventory', '🎒', 'Inventaire', 'inventory'),
  activity('arena', '🏟️', 'Ouvrir l’Arène', 'arena'),
  refuge('daily', '🎁', 'Daily', 'daily'),
];

export const announcementButton = (id: string | null | undefined) => ANNOUNCEMENT_BUTTONS.find(button => button.id === id) ?? null;
