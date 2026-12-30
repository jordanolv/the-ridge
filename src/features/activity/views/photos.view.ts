import { defineActivityView } from '../activity-views';

export default defineActivityView({ id: 'photos', label: 'Mes photos', emoji: '📸', order: 50, params: ['section'], panel: false });
