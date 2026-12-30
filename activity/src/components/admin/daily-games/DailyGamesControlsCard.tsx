import { CalendarDays, Flag, Newspaper, RefreshCw, Save, Wrench, Zap } from 'lucide-react';
import { useState } from 'react';
import type { AdminArcadeView, AdminBingoAttemptsRepairView, ArcadeGameKey } from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Input, StatusPill, type NoticeTone } from '../shared/AdminControls';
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
  const [bingoRepair, setBingoRepair] = useState<AdminBingoAttemptsRepairView | null>(null);
  const [bingoRepairSelection, setBingoRepairSelection] = useState<ReadonlySet<string>>(new Set());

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

  const previewBingoRepair = async () => {
    setBusy('bingo-repair');
    try {
      const preview = await api.previewBingoAttemptsRepair();
      if (!preview.fixes.length) {
        setBingoRepair(null);
        notify(
          'info',
          preview.history.wonGames > 0
            ? `Aucune participation Bingo impossible : toutes restent sous ${formatNumber(bingoGamesCeiling(preview))} parties possibles.`
            : 'Aucun Bingo gagné enregistré en base : rien ne permet de prouver une participation gonflée, aucune ligne à recaler.',
        );
        return;
      }
      setBingoRepair(preview);
      setBingoRepairSelection(new Set());
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const toggleBingoRepairRow = (userId: string, checked: boolean) => {
    setBingoRepairSelection((current) => {
      const next = new Set(current);
      if (checked) next.add(userId);
      else next.delete(userId);
      return next;
    });
  };

  const applyBingoRepair = () => {
    if (!bingoRepair) return;
    const chosen = bingoRepair.fixes.filter((f) => bingoRepairSelection.has(f.userId));
    if (!chosen.length) return;
    runAction(
      'bingo-repair',
      `Recaler ${chosen.length} participation(s) Bingo ?`,
      chosen.map((f) => `${f.name} : ${f.before} → ${f.after}`).join('\n'),
      'Recaler',
      'danger',
      async () => {
        await api.applyBingoAttemptsRepair(chosen.map(({ userId, before }) => ({ userId, before })));
        setBingoRepair(null);
        setBingoRepairSelection(new Set());
      },
      'Participations Bingo recalées.',
    );
  };

  const dailyGames = arcade.games.filter((g) => DAILY_KEYS.includes(g.key));

  const bingoLine = [
    arcade.bingo.active ? `Partie en cours — ${arcade.bingo.guessCount} tentative(s)` : 'Pas de partie en cours',
    formatHour(arcade.bingo.nextSpawnAt) ? `Prochain spawn : ${formatHour(arcade.bingo.nextSpawnAt)}` : null,
    'Essais illimités · numéros bonus cachés · pas de slowmode, le bot gère le temps de recharge',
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
            <BingoCooldownField
              key={arcade.bingo.cooldownSeconds}
              saved={arcade.bingo.cooldownSeconds}
              max={arcade.bingo.maxCooldownSeconds}
              busy={busy === 'bingo-cooldown'}
              disabled={busy !== null}
              onSave={async (seconds) => {
                setBusy('bingo-cooldown');
                try {
                  await api.setBingoCooldown(seconds);
                  await onReload();
                  notify('success', `Temps de recharge du Bingo : ${seconds} s.`);
                } catch (error) {
                  notify('error', errorText(error));
                } finally {
                  setBusy(null);
                }
              }}
            />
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
              onClick={() => void previewBingoRepair()}
            >
              Recaler participations Bingo
            </ActionButton>
          </div>
        </div>

        {bingoRepair && (
          <BingoRepairPreview
            preview={bingoRepair}
            selection={bingoRepairSelection}
            busy={busy !== null}
            onToggle={toggleBingoRepairRow}
            onApply={applyBingoRepair}
            onCancel={() => setBingoRepair(null)}
          />
        )}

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

function bingoGamesCeiling({ history }: AdminBingoAttemptsRepairView): number {
  return history.wonGames + history.unwonGamesBound;
}

function BingoRepairPreview({
  preview,
  selection,
  busy,
  onToggle,
  onApply,
  onCancel,
}: {
  preview: AdminBingoAttemptsRepairView;
  selection: ReadonlySet<string>;
  busy: boolean;
  onToggle: (userId: string, checked: boolean) => void;
  onApply: () => void;
  onCancel: () => void;
}) {
  const { history, fixes } = preview;
  const since = new Date(history.unwonSince).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  return (
    <div className="rounded-xl border border-rose-400/25 bg-rose-400/[0.04] p-3.5">
      <strong className="text-sm">Participations Bingo impossibles</strong>
      <p className="mt-1 text-xs text-white/60">
        {formatNumber(history.wonGames)} Bingo(s) gagné(s) en base + au plus {formatNumber(history.unwonGamesBound)} partie(s) sans gagnant
        (une par jour depuis le {since}) = {formatNumber(bingoGamesCeiling(preview))} parties possibles. Seuls les compteurs au-delà sont
        listés ; la nouvelle valeur reste entre les victoires du joueur et les Bingos gagnés. Coche chaque ligne à appliquer.
      </p>
      <div className="mt-3 flex flex-col gap-2">
        {fixes.map((fix) => (
          <CheckRow key={fix.userId} checked={selection.has(fix.userId)} disabled={busy} onChange={(checked) => onToggle(fix.userId, checked)}>
            <span className="font-medium text-white">{fix.name}</span>
            <span className="text-white/60">
              {' '}
              — {formatNumber(fix.before)} participations pour {formatNumber(fix.ceiling)} parties possibles · {formatNumber(fix.wins)} victoire(s) →{' '}
              <strong className="text-white">{formatNumber(fix.after)}</strong>
            </span>
          </CheckRow>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <ActionButton variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
          Fermer
        </ActionButton>
        <ActionButton variant="danger" size="sm" disabled={busy || selection.size === 0} onClick={onApply}>
          Recaler {selection.size} ligne(s)
        </ActionButton>
      </div>
    </div>
  );
}

function BingoCooldownField({
  saved,
  max,
  busy,
  disabled,
  onSave,
}: {
  saved: number;
  max: number;
  busy: boolean;
  disabled: boolean;
  onSave: (seconds: number) => Promise<void>;
}) {
  const [value, setValue] = useState(String(saved));
  const seconds = Number(value);
  const valid = value.trim() !== '' && Number.isInteger(seconds) && seconds >= 0 && seconds <= max;

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-white/60">
      <label htmlFor="bingo-cooldown">Temps de recharge entre deux coups valides</label>
      <Input
        id="bingo-cooldown"
        type="number"
        min={0}
        max={max}
        step={1}
        inputMode="numeric"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="w-24"
      />
      <span>s</span>
      <ActionButton
        variant="ghost"
        size="sm"
        busy={busy}
        disabled={disabled || !valid || seconds === saved}
        icon={<Save size={13} />}
        onClick={() => void onSave(seconds)}
      >
        Enregistrer
      </ActionButton>
      {!valid && <span className="text-rose-300">Entre 0 et {max} s.</span>}
    </div>
  );
}
