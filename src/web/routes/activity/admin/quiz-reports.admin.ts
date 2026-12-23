import { registerQuizReportsRoutes } from '../../quiz-reports.route';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services }) => registerQuizReportsRoutes(router, '/quiz-reports', services.quizReports));
