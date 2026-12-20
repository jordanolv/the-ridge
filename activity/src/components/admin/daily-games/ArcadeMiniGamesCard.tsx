import { Joystick, Power } from 'lucide-react';
import { useState } from 'react';
import type { AdminArcadeView, ArcadeGameKey } from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import { Card, CardTitle } from '../../ui';
import { ActionButton, StatusPill, type NoticeTone } from '../shared/AdminControls';
import { GAME_LABELS } from './DailyGamesControlsCard';

const MINI_KEYS: readonly ArcadeGameKey[] = ['shifumi', 'puissance4', 'morpion', 'battle'];

export function ArcadeMiniGamesCard({
  api,
  arcade,
  onReload,
  notify,
}: {
  api: AdminApi;
  arcade: AdminArcadeView;
  onReload: () => Promise<void>;
  notify: (tone: NoticeTone, text: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  const toggleAll = async () => {
    setBusy('all');
    try {
      await api.toggleAllArcade(!arcade.enabled);
      await onReload();
      notify('success', !arcade.enabled ? 'Tous les jeux Arcade activés.' : 'Tous les jeux Arcade désactivés.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const toggleOne = async (key: ArcadeGameKey) => {
    setBusy(key);
    try {
      const res = await api.toggleArcadeGame(key);
      await onReload();
      notify('success', `${GAME_LABELS[key]} ${res.enabled ? 'activé' : 'désactivé'}.`);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const miniGames = arcade.games.filter((g) => MINI_KEYS.includes(g.key));

  return (
    <Card delay={120}>
      <CardTitle
        icon={<Joystick size={16} />}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={arcade.enabled ? 'ok' : 'warn'}>{arcade.enabled ? 'Tout actif' : 'Partiel / Inactif'}</StatusPill>
            <ActionButton variant="ghost" size="sm" busy={busy === 'all'} disabled={busy !== null} icon={<Power size={13} />} onClick={() => void toggleAll()}>
              {arcade.enabled ? 'Tout désactiver' : 'Tout activer'}
            </ActionButton>
          </div>
        }
      >
        Arcade (mini-jeux à la demande)
      </CardTitle>

      <p className="text-sm text-white/60">Mini-jeux à la demande (Shifumi, Puissance 4, Morpion, Battle). Tu peux tout basculer d’un clic ou jeu par jeu.</p>

      <div className="mt-4 overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[340px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-white/10 text-white/50">
              <th className="px-3 py-2 font-semibold">Jeu</th>
              <th className="px-3 py-2 text-right font-semibold">Parties jouées</th>
              <th className="px-3 py-2 text-right font-semibold">État</th>
              <th className="px-3 py-2 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {miniGames.map((game) => (
              <tr key={game.key}>
                <td className="px-3 py-2 font-medium text-white">{GAME_LABELS[game.key]}</td>
                <td className="px-3 py-2 text-right text-white/75">{formatNumber(game.totalGames)}</td>
                <td className="px-3 py-2 text-right">
                  <StatusPill tone={game.enabled ? 'ok' : 'off'}>{game.enabled ? 'Activé' : 'Désactivé'}</StatusPill>
                </td>
                <td className="px-3 py-2 text-right">
                  <ActionButton variant="ghost" size="sm" busy={busy === game.key} disabled={busy !== null} onClick={() => void toggleOne(game.key)}>
                    {game.enabled ? 'Couper' : 'Activer'}
                  </ActionButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
