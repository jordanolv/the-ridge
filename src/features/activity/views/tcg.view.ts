import { defineActivityView } from '../activity-views';

export default defineActivityView({ id: 'tcg', label: 'Cartes', emoji: '🃏', order: 9, params: ['section', 'user'] });
