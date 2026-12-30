import express from 'express';
import path from 'path';
import chalk from 'chalk';
import mountainMapRoute from './routes/mountain-map.route';
import adminRoute from './routes/admin.route';
import logsRoute from './routes/logs.route';
import activityRoute from './routes/activity.route';
import challengesRoute from './routes/challenges.route';
import rocketLeagueRoute from './routes/rocket-league.route';
import refugeRoute from './routes/refuge.route';
import gamesHubRoute from './routes/games-hub.route';
import { ActivityLiveService } from '../features/activity/services/activity-live.service';
import fs from 'fs';
import { BotClient } from '../bot/client';
import { isActivityHost } from '../shared/config/features';
import { jsonErrorHandler } from './middleware/json-error-handler';
import { brandActivityIndex } from './activity-index';
import { getBranding } from '../shared/config/branding';

export function startWebServer(client: BotClient): void {
  const port = parseInt(process.env.WEB_PORT ?? '3001', 10);
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.use(mountainMapRoute);
  app.use(adminRoute(client));
  app.use(logsRoute(client));
  app.use(activityRoute(client));
  app.use(challengesRoute(client));
  app.use(rocketLeagueRoute());
  app.use(refugeRoute(client));
  app.use(gamesHubRoute(client));

  const activityDist = path.join(process.cwd(), 'activity', 'dist');
  const hasActivity = fs.existsSync(activityDist);
  const activityIndex = hasActivity ? brandActivityIndex(fs.readFileSync(path.join(activityDist, 'index.html'), 'utf8'), getBranding().brandName) : null;
  if (hasActivity) app.use(express.static(activityDist, { index: false }));
  app.get('/', (req, res) => {
    if (activityIndex && isActivityHost(req.hostname)) res.type('html').send(activityIndex);
    else res.redirect('/admin');
  });

  // Page globe — sert l'HTML pour toute route /map/*
  app.get('/map', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'mountain-map.html'));
  });

  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
  });

  app.use(jsonErrorHandler);

  const server = app.listen(port, () => {
    console.log(
      chalk.yellow('   ├─ 🌐 Web server') +
        chalk.gray(` • port ${port} • /admin actif`),
    );
  });
  ActivityLiveService.attach(server, client);
}
