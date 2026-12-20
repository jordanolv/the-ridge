import type { BotClient } from '../../bot/client';
import { getBranding } from '../../shared/config/branding';
import { ChatGamingService } from '../../features/chat-gaming/services/chat-gaming.service';
import { AppConfigService } from '../../features/discord/services/app-config.service';
import { PartyService } from '../../features/party/services/party.service';
import { PersonalityTestConfigRepository } from '../../features/personality-test/repositories/personality-test-config.repository';
import { PersonalityTestSessionRepository } from '../../features/personality-test/repositories/personality-test-session.repository';
import { PersonalityTestService } from '../../features/personality-test/services/personality-test.service';
import type {
  AdminChatGamingView,
  AdminPartyView,
  AdminPersonalityTestView,
  AdminResult,
} from './admin-parity.types';

const HEX_COLOR_6 = /^#[0-9a-fA-F]{6}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{3,6}$/;
const errorMessage = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export async function loadPartyAdmin(client: BotClient): Promise<AdminPartyView> {
  const app = await AppConfigService.getOrCreateConfig();
  const party = (app.features?.party ?? {}) as any;
  const guild = client.guilds.cache.get(process.env.GUILD_ID!);
  const events = await PartyService.getActiveEvents();
  return {
    channelId: party.channelId || null,
    defaultRoleId: party.defaultRoleId ?? null,
    events: events.map((e: any) => ({
      id: String(e._id),
      name: e.eventInfo.name,
      game: e.eventInfo.game,
      dateTime: e.eventInfo.dateTime instanceof Date ? e.eventInfo.dateTime.toISOString() : String(e.eventInfo.dateTime),
      maxSlots: e.eventInfo.maxSlots,
      status: e.status,
      image: e.eventInfo.image ?? null,
      participants: (e.participants ?? []).map((id: string) => ({
        id,
        name: guild?.members.cache.get(id)?.displayName ?? id,
      })),
    })),
  };
}

export async function createPartyEvent(client: BotClient, body: Record<string, unknown>, actorId?: string): Promise<AdminResult> {
  const app = await AppConfigService.getOrCreateConfig();
  const channelId = (app.features?.party as any)?.channelId;
  if (!channelId) return { ok: false, status: 409, error: "Configure d'abord le channel des soirées" };

  const name = String(body.name ?? '').trim();
  const game = String(body.game ?? '').trim();
  const dateTime = new Date(String(body.dateTime ?? ''));
  const maxSlots = parseInt(String(body.maxSlots), 10);
  if (!name || !game) return { ok: false, status: 400, error: 'Nom et jeu requis' };
  if (Number.isNaN(dateTime.getTime()) || dateTime.getTime() < Date.now()) {
    return { ok: false, status: 400, error: 'Date invalide ou passée' };
  }
  if (!Number.isFinite(maxSlots) || maxSlots < 1 || maxSlots > 100) {
    return { ok: false, status: 400, error: 'Places : entre 1 et 100' };
  }
  const color = typeof body.color === 'string' && HEX_COLOR_6.test(body.color) ? body.color : undefined;

  try {
    await PartyService.createEvent(client, {
      name,
      game,
      description: String(body.description ?? '').trim() || undefined,
      dateTime,
      maxSlots,
      color,
      image: typeof body.image === 'string' && body.image.startsWith('http') ? body.image : undefined,
      channelId,
      createdBy: actorId ?? client.user?.id ?? 'dashboard',
    });
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Création impossible') };
  }
}

export async function startPartyEvent(client: BotClient, id: string): Promise<AdminResult> {
  try {
    await PartyService.startEvent(client, id);
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Démarrage impossible') };
  }
}

export async function endPartyEvent(client: BotClient, id: string, body: Record<string, unknown>): Promise<AdminResult> {
  const attended = Array.isArray(body.attendedIds) ? body.attendedIds.filter((x): x is string => typeof x === 'string') : [];
  const money = parseInt(String(body.money ?? '0'), 10) || 0;
  const xp = parseInt(String(body.xp ?? '0'), 10) || 0;
  const expeditions = parseInt(String(body.expeditions ?? '0'), 10) || 0;
  if (money < 0 || money > 100) {
    return { ok: false, status: 400, error: `Prime de soirée : entre 0 et 100 ${getBranding().currencySymbol}` };
  }
  try {
    await PartyService.endEvent(client, id, {
      attendedParticipants: attended,
      rewardAmount: money > 0 ? money : undefined,
      xpAmount: xp > 0 ? xp : undefined,
      expeditionAmount: expeditions > 0 ? expeditions : undefined,
    });
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Clôture impossible') };
  }
}

export async function updatePartyEventImage(client: BotClient, id: string, rawImage: unknown): Promise<AdminResult> {
  const image = String(rawImage ?? '').trim();
  if (!image.startsWith('http')) return { ok: false, status: 400, error: "URL d'image invalide" };
  try {
    await PartyService.updateEventImage(client, id, image);
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Mise à jour impossible') };
  }
}

export async function deletePartyEvent(client: BotClient, id: string): Promise<AdminResult> {
  try {
    await PartyService.deleteEvent(client, id);
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Suppression impossible') };
  }
}

export async function loadChatGamingAdmin(): Promise<AdminChatGamingView> {
  const app = await AppConfigService.getOrCreateConfig();
  const cg = (app.features?.chatGaming ?? {}) as any;
  const games = await ChatGamingService.getAllGames();
  return {
    enabled: cg.enabled ?? false,
    channelId: cg.channelId || null,
    games: games.map((g: any) => ({
      id: String(g._id),
      name: g.name,
      description: g.description ?? null,
      color: g.color ?? null,
      image: g.image ?? null,
    })),
  };
}

export async function createChatGamingGame(client: BotClient, body: Record<string, unknown>): Promise<AdminResult> {
  const name = String(body.name ?? '').trim();
  if (name.length < 2) return { ok: false, status: 400, error: 'Nom trop court' };
  try {
    await ChatGamingService.createGame(client, {
      name,
      description: String(body.description ?? '').trim() || undefined,
      color: typeof body.color === 'string' && HEX_COLOR.test(body.color) ? body.color : undefined,
      image: typeof body.image === 'string' && body.image.startsWith('http') ? body.image : undefined,
    });
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Création impossible') };
  }
}

export async function updateChatGamingGame(client: BotClient, id: string, body: Record<string, unknown>): Promise<AdminResult> {
  try {
    await ChatGamingService.updateGame(client, id, {
      ...(body.name ? { name: String(body.name).trim() } : {}),
      ...('description' in body ? { description: String(body.description ?? '').trim() || undefined } : {}),
      ...(typeof body.color === 'string' && HEX_COLOR.test(body.color) ? { color: body.color } : {}),
      ...('image' in body ? { image: typeof body.image === 'string' && body.image.startsWith('http') ? body.image : undefined } : {}),
    });
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Mise à jour impossible') };
  }
}

export async function deleteChatGamingGame(client: BotClient, id: string): Promise<void> {
  await ChatGamingService.deleteGame(client, id);
}

export async function loadPersonalityTestAdmin(): Promise<AdminPersonalityTestView> {
  const [config, sessions] = await Promise.all([
    PersonalityTestConfigRepository.getOrCreate(),
    PersonalityTestSessionRepository.findAll(),
  ]);
  return {
    channelId: config.channelId ?? null,
    sessions: sessions.map((s) => ({
      testId: s.testId,
      subject: s.subject,
      createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : String(s.createdAt),
    })),
  };
}

export async function launchPersonalityTest(client: BotClient, rawSubject: unknown): Promise<AdminResult> {
  const subject = String(rawSubject ?? '').trim().slice(0, 500);
  if (!subject) return { ok: false, status: 400, error: 'Sujet requis' };
  try {
    await PersonalityTestService.launch(client, subject);
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: errorMessage(err, 'Lancement impossible') };
  }
}

export async function closePersonalityTest(rawTestId: unknown): Promise<AdminResult> {
  const testId = String(rawTestId ?? '');
  if (!testId) return { ok: false, status: 400, error: 'testId requis' };
  await PersonalityTestService.closeTest(testId);
  return { ok: true, data: { ok: true } };
}
