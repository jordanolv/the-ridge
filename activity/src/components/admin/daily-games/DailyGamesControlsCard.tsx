import { CalendarDays, Flag, Newspaper, RefreshCw, Wrench, Zap } from 'lucide-react';
import { useState } from 'react';
import type { AdminArcadeView, ArcadeGameKey } from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import { Card, CardTitle } from '../../ui';
import { ActionButton, StatusPill, type NoticeTone } from '../shared/AdminControls';
import type { ConfirmState } from '../shared/AdminDialogs';

export const GAME_LABELS: Record<ArcadeGameKey, string> = {
  shifumi: '✊ Shifumi',
  puissance4: '🔴 Puissance 4',
  morpion: '❌ Morpion',
  battle: '⚔️ Battle',
  bingo: '🎯 Bingo',
  justePrix: '💰 Juste Prix',
  avalanche: '🏔️ Avalanche',
  enigme: '🧩 Énigme',
};

const DAILY_KEYS: readonly ArcadeGameKey[] = ['bingo', 'justePrix', 'avalanche', 'enigme'];
const REPAIR_PREVIEW_LIMIT = 25;
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function formatHour(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function DailyGamesControlsCard({
  api,
  arcade,
  onReload,
  notify,
  onConfirm,
}: {
  api: AdminApi;
  arcade: AdminArcadeView;
  onReload: () => Promise<void>;
  notify: (tone: NoticeTone, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  const runAction = (key: string, title: string, message: string, confirmLabel: string, tone: 'primary' | 'success' | 'danger', task: () => Promise<unknown>, successText: string) => {
    onConfirm({
      title,
      message,
      confirmLabel,
      tone,
      onConfirm: async () => {
        setBusy(key);
        try {
          await task();
          await onReload();
          notify('success', successText);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const repairBingoAttempts = async () => {
    setBusy('bingo-repair');
    try {
      const { fixes } = await api.previewBingoAttemptsRepair();
      if (!fixes.length) {
        notify('info', 'Aucune participation Bingo à recaler.');
        return;
      }
      const lines = fixes.slice(0, REPAIR_PREVIEW_LIMIT).map((f) => `${f.name} (${f.wins} victoire(s)) : ${f.before} → ${f.after}`);
      if (fixes.length > REPAIR_PREVIEW_LIMIT) lines.push(`… et ${fixes.length - REPAIR_PREVIEW_LIMIT} autre(s)`);
      runAction(
        'bingo-repair',
        `Recaler ${fixes.length} participation(s) Bingo ?`,
        `Participations ramenées au plus haut entre les victoires Bingo et les participations aux autres jeux du midi. Les victoires ne changent pas.\n\n${lines.join('\n')}`,
        'Recaler',
        'danger',
        () => api.applyBingoAttemptsRepair(fixes.map(({ userId, before }) => ({ userId, before }))),
        'Participations Bingo recalées.',
      );
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const dailyGames = arcade.games.filter((g) => DAILY_KEYS.includes(g.key));

  const bingoLine = [
    arcade.bingo.active ? `Partie en cours — ${arcade.bingo.guessCount} tentative(s)` : 'Pas de partie en cours',
    formatHour(arcade.bingo.nextSpawnAt) ? `Prochain spawn : ${formatHour(arcade.bingo.nextSpawnAt)}` : null,
    'Essais illimités · numéros bonus cachés',
  ]
    .filter(Boolean)
    .join(' · ');

  const jpLine = [
    arcade.justePrix.active
      ? `Manche en cours — ${arcade.justePrix.guessCount} proposition(s), révélation ${formatHour(arcade.justePrix.endsAt) ?? '21h'}`
      : 'Pas de manche en cours',
    formatHour(arcade.justePrix.nextSpawnAt) ? `Prochain spawn : ${formatHour(arcade.justePrix.nextSpawnAt)}` : null,
    'Une proposition/joueur · le plus proche gagne · exact = jackpot',
  ]
    .filter(Boolean)
    .join(' · ');

  const avalancheLine = [
    arcade.avalanche.active
      ? arcade.avalanche.eliminatedCount > 0
        ? `Avalanche en cours — ${arcade.avalanche.playerCount} grimpeurs, ${arcade.avalanche.eliminatedCount} emporté(s)`
        : `Inscriptions ouvertes — ${arcade.avalanche.playerCount} grimpeur(s)${formatHour(arcade.avalanche.registrationEndsAt) ? `, clôture ${formatHour(arcade.avalanche.registrationEndsAt)}` : ''}`
      : 'Pas de partie en cours',
    "Une position/joueur avant 13h · éliminations jusqu'à 21h · dernier debout gagne",
  ].join(' · ');

  const enigmeLine = [
    arcade.enigme.active
      ? `Énigme en cours (${arcade.enigme.type ?? '—'}) — ${arcade.enigme.solverCount} trouvée(s) / ${arcade.enigme.attemptCount} participant(s), révélation ${formatHour(arcade.enigme.endsAt) ?? '21h'}`
      : "Pas d'énigme en cours",
    formatHour(arcade.enigme.nextSpawnAt) ? `Prochain spawn : ${formatHour(arcade.enigme.nextSpawnAt)}` : null,
    'Réponse secrète par bouton · 3 essais · podium des 3 premiers · indice 15h',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card delay={80}>
      <CardTitle icon={<CalendarDays size={16} />}>Jeux du jour, planning & spawns manuels</CardTitle>

      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[320px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-white/50">
              <th className="px-3 py-2 font-semibold">Jeu</th>
              <th className="px-3 py-2 text-right font-semibold">Parties jouées</th>
              <th className="px-3 py-2 text-right font-semibold">État</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {dailyGames.map((game) => (
              <tr key={game.key}>
                <td className="px-3 py-2 font-medium text-white">{GAME_LABELS[game.key]}</td>
                <td className="px-3 py-2 text-right text-white/75">{formatNumber(game.totalGames)}</td>
                <td className="px-3 py-2 text-right">
                  <StatusPill tone={game.enabled ? 'ok' : 'off'}>{game.enabled ? 'Activé' : 'Désactivé'}</StatusPill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-sm">Planning de la semaine</strong>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="ghost"
              size="sm"
              busy={busy === 'schedule'}
              disabled={busy !== null}
              icon={<RefreshCw size={13} />}
              onClick={() =>
                runAction(
                  'schedule',
                  'Regénérer le planning ?',
                  "Regénérer le planning d'aujourd'hui à dimanche ? L'annonce sera repostée.",
                  'Regénérer',
                  'primary',
                  () => api.regenerateSchedule(),
                  'Planning regénéré et posté.',
                )
              }
            >
              Regénérer
            </ActionButton>
            <ActionButton
              variant="ghost"
              size="sm"
              busy={busy === 'recap'}
              disabled={busy !== null}
              icon={<Newspaper size={13} />}
              onClick={() =>
                runAction(
                  'recap',
                  'Poster le récap du lundi ?',
                  "Points d'activité actuels, sans reset ni changement de rôles.",
                  'Poster le récap',
                  'primary',
                  () => api.previewRecap(),
                  'Récap hebdomadaire posté.',
                )
              }
            >
              Poster le récap du lundi
            </ActionButton>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {arcade.schedule.days.map((day, idx) => {
            const gameKey = arcade.schedule.games[day] as ArcadeGameKey | undefined;
            return (
              <div key={day} className="rounded-lg border border-white/10 bg-night-900/50 px-2.5 py-2 text-xs">
                <div className="font-semibold text-white/60">{WEEKDAYS[idx] ?? day}</div>
                <div className="mt-0.5 truncate font-medium text-white">{gameKey ? GAME_LABELS[gameKey] ?? gameKey : '—'}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <strong className="text-sm">🎯 Bingo</strong>
              <StatusPill tone={arcade.bingo.active ? 'ok' : 'info'}>{arcade.bingo.active ? 'En cours' : 'Inactif'}</StatusPill>
            </div>
            <p className="mt-1 text-xs text-white/60">{bingoLine}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="success"
              size="sm"
              busy={busy === 'bingo'}
              disabled={busy !== null}
              icon={<Zap size={13} />}
              onClick={() =>
                runAction('bingo', 'Lancer un bingo ?', 'Lancer un bingo maintenant dans le salon des jeux ?', 'Lancer', 'success', () => api.spawnBingo(), 'Bingo lancé.')
              }
            >
              Lancer un bingo
            </ActionButton>
            <ActionButton
              variant="ghost"
              size="sm"
              busy={busy === 'bingo-repair'}
              disabled={busy !== null}
              icon={<Wrench size={13} />}
              onClick={() => void repairBingoAttempts()}
            >
              Recaler participations Bingo
            </ActionButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <strong className="text-sm">💰 Juste Prix</strong>
              <StatusPill tone={arcade.justePrix.active ? 'ok' : 'info'}>{arcade.justePrix.active ? 'En cours' : 'Inactif'}</StatusPill>
            </div>
            <p className="mt-1 text-xs text-white/60">{jpLine}</p>
          </div>
          <ActionButton
            variant="success"
            size="sm"
            busy={busy === 'jp'}
            disabled={busy !== null}
            icon={<Zap size={13} />}
            onClick={() =>
              runAction('jp', 'Lancer une manche du Juste Prix ?', 'Lancer une manche du Juste Prix maintenant ?', 'Lancer', 'success', () => api.spawnJustePrix(), 'Manche du Juste Prix lancée.')
            }
          >
            Lancer une manche
          </ActionButton>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <strong className="text-sm">🏔️ L’Avalanche</strong>
              <StatusPill tone={arcade.avalanche.active ? 'ok' : 'info'}>{arcade.avalanche.active ? 'En cours' : 'Inactif'}</StatusPill>
            </div>
            <p className="mt-1 text-xs text-white/60">{avalancheLine}</p>
          </div>
          <ActionButton
            variant="success"
            size="sm"
            busy={busy === 'avalanche'}
            disabled={busy !== null}
            icon={<Zap size={13} />}
            onClick={() =>
              runAction('avalanche', 'Lancer une avalanche ?', 'Lancer une avalanche maintenant ?', 'Lancer', 'success', () => api.spawnAvalanche(), 'Avalanche lancée.')
            }
          >
            Lancer une avalanche
          </ActionButton>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <strong className="text-sm">🧩 Énigme</strong>
              <StatusPill tone={arcade.enigme.active ? 'ok' : 'info'}>{arcade.enigme.active ? 'En cours' : 'Inactif'}</StatusPill>
            </div>
            <p className="mt-1 text-xs text-white/60">{enigmeLine}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant="success"
              size="sm"
              busy={busy === 'enigme-spawn'}
              disabled={busy !== null}
              icon={<Zap size={13} />}
              onClick={() =>
                runAction('enigme-spawn', 'Lancer une énigme ?', 'Lancer une énigme maintenant ?', 'Lancer', 'success', () => api.spawnEnigme(), 'Énigme lancée.')
              }
            >
              Lancer une énigme
            </ActionButton>
            <ActionButton
              variant="primary"
              size="sm"
              busy={busy === 'enigme-resolve'}
              disabled={busy !== null || !arcade.enigme.active}
              icon={<Flag size={13} />}
              onClick={() =>
                runAction(
                  'enigme-resolve',
                  "Terminer l'énigme en cours ?",
                  'La réponse sera révélée et les récompenses distribuées, comme à 21h.',
                  'Terminer maintenant',
                  'primary',
                  () => api.resolveEnigme(),
                  'Énigme terminée.',
                )
              }
            >
              Terminer maintenant
            </ActionButton>
          </div>
        </div>
      </div>
    </Card>
  );
}
