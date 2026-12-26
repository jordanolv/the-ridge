import type { Request, Response, Router } from 'express';
import { adminDiscipline, type AnyDiscipline } from '../../../../features/arena/discipline';
import { ARENA_DISCIPLINES } from '../../../../features/arena/disciplines';
import type { ArenaAdminCatalog } from '../../../../features/arena/arena.types';
import { FORMAT_PRESETS } from '../../../../features/arena/formats/format.rules';
import type { ArenaAdminService } from '../../../../features/arena/services/arena-admin.service';
import { ArenaEditionConflictError } from '../../../../features/arena/services/arena-lifecycle.service';
import { arenaAdmin, arenaDiscipline } from '../../../../features/arena/services/arena.runtime';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export interface ArenaAdminRouteDeps {
  disciplines: () => readonly AnyDiscipline[];
  discipline: (id: string) => AnyDiscipline | null;
  service: (discipline: AnyDiscipline) => ArenaAdminService;
}

type Handler = (req: Request, res: Response, service: ArenaAdminService) => Promise<void>;

export function registerArenaAdminRoutes(router: Router, base: string, deps: ArenaAdminRouteDeps): void {
  const scoped = (handler: Handler, { live = false } = {}) => async (req: Request, res: Response) => {
    const discipline = deps.discipline(String(req.params.discipline));
    if (!discipline) {
      res.status(404).json({ error: 'Discipline inconnue.' });
      return;
    }
    if (live && !discipline.enabled()) {
      res.status(409).json({ error: `${discipline.view.name} est désactivée sur ce serveur.` });
      return;
    }
    try {
      await handler(req, res, deps.service(discipline));
    } catch (error) {
      if (!(error instanceof ArenaEditionConflictError)) throw error;
      res.status(409).json({ error: error.message });
    }
  };

  router.get(base, async (_req, res) => {
    const catalog: ArenaAdminCatalog = {
      disciplines: deps.disciplines().map(discipline => ({ ...adminDiscipline(discipline), enabled: discipline.enabled() })),
      presets: FORMAT_PRESETS,
    };
    res.json(catalog);
  });

  router.get(`${base}/:discipline`, scoped(async (_req, res, service) => {
    res.json(await service.view());
  }));

  router.put(`${base}/:discipline/settings`, scoped(async (req, res, service) => {
    const settings = await service.saveSettings(req.body);
    if (!settings) {
      res.status(400).json({ error: 'Réglages invalides.' });
      return;
    }
    res.json(settings);
  }));

  router.post(`${base}/:discipline/launch`, scoped(async (req, res, service) => {
    const result = await service.launch(req.body);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json(result.edition);
  }, { live: true }));

  router.post(`${base}/:discipline/force`, scoped(async (_req, res, service) => {
    res.json({ step: await service.forceNext() });
  }, { live: true }));

  router.post(`${base}/:discipline/cancel`, scoped(async (_req, res, service) => {
    res.json({ cancelled: await service.cancel() });
  }));

  router.delete(`${base}/:discipline/editions/:edition`, scoped(async (req, res, service) => {
    const result = await service.deleteEdition(String(req.params.edition));
    if ('error' in result) {
      res.status(409).json({ error: result.error });
      return;
    }
    res.json({ alreadyDeleted: result.alreadyDeleted, channels: result.channels });
  }));
}

export default defineActivityAdminEndpoints((router, { client }) =>
  registerArenaAdminRoutes(router, '/arena', {
    disciplines: () => ARENA_DISCIPLINES,
    discipline: arenaDiscipline,
    service: discipline => arenaAdmin(client, discipline),
  }),
);
