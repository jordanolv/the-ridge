import { Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AdminUserRow, AdminUsersSort } from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { formatDuration, formatNumber } from '../../../lib/format';
import { useBranding } from '../../../lib/branding';
import { Card, CardTitle, Skeleton } from '../../ui';
import { Select, type NoticeTone } from '../shared/AdminControls';

export function UsersCard({ api, notify }: { api: AdminApi; notify: (tone: NoticeTone, text: string) => void }) {
  const { currencySymbol } = useBranding();
  const [sort, setSort] = useState<AdminUsersSort>('activity');
  const [users, setUsers] = useState<AdminUserRow[] | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.users(sort, 25);
      setUsers(response.users);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setLoading(false);
    }
  }, [api, notify, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card delay={160}>
      <CardTitle
        icon={<Users size={16} />}
        aside={
          <Select aria-label="Trier les joueurs par" value={sort} onChange={(e) => setSort(e.target.value as AdminUsersSort)} className="!w-auto !py-1 text-xs">
            <option value="activity">Points d’activité</option>
            <option value="messages">Messages</option>
            <option value="voice">Temps vocal</option>
            <option value="level">Niveau</option>
            <option value="money">Argent</option>
          </Select>
        }
      >
        Joueurs (top 25)
      </CardTitle>

      {loading && !users ? (
        <Skeleton className="h-44" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[520px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-white/50">
                <th className="px-3 py-2 font-semibold">#</th>
                <th className="px-3 py-2 font-semibold">Joueur</th>
                <th className="px-3 py-2 text-right font-semibold">Niv.</th>
                <th className="px-3 py-2 text-right font-semibold">Points</th>
                <th className="px-3 py-2 text-right font-semibold">Messages</th>
                <th className="px-3 py-2 text-right font-semibold">Vocal</th>
                <th className="px-3 py-2 text-right font-semibold">Streak</th>
                <th className="px-3 py-2 text-right font-semibold">{currencySymbol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {!users || users.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-4 text-center text-white/50">
                    Aucun joueur enregistré.
                  </td>
                </tr>
              ) : (
                users.map((user, index) => (
                  <tr key={user.discordId}>
                    <td className="px-3 py-2 text-white/50">{index + 1}</td>
                    <td className="px-3 py-2 font-medium text-white">{user.name}</td>
                    <td className="px-3 py-2 text-right text-white/75">{user.lvl}</td>
                    <td className="px-3 py-2 text-right font-semibold text-white">{formatNumber(user.activityPoints)}</td>
                    <td className="px-3 py-2 text-right text-white/75">{formatNumber(user.totalMsg)}</td>
                    <td className="px-3 py-2 text-right text-white/75">{formatDuration(user.voiceTime)}</td>
                    <td className="px-3 py-2 text-right text-white/75">{user.dailyStreak}</td>
                    <td className="px-3 py-2 text-right font-semibold text-amber-200">{formatNumber(user.money)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
