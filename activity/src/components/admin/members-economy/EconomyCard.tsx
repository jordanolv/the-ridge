import { Coins, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { EconomyOverviewView } from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import { useBranding } from '../../../lib/branding';
import { Card, CardTitle, Skeleton } from '../../ui';
import { Select, type NoticeTone } from '../shared/AdminControls';

const FLOW_LABELS: Record<string, string> = {
  mint: 'Création',
  burn: 'Destruction',
  transfer: 'Transfert',
};

export function EconomyCard({ api, notify }: { api: AdminApi; notify: (tone: NoticeTone, text: string) => void }) {
  const { currencySymbol } = useBranding();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<EconomyOverviewView | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.economy(days));
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setLoading(false);
    }
  }, [api, days, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const mint = data?.byDay.reduce((sum, d) => sum + d.mint, 0) ?? 0;
  const burn = data?.byDay.reduce((sum, d) => sum + d.burn, 0) ?? 0;
  const transfer = data?.byDay.reduce((sum, d) => sum + d.transfer, 0) ?? 0;
  const net = mint + burn;

  return (
    <Card delay={40}>
      <CardTitle
        icon={<Coins size={16} />}
        aside={
          <div className="flex items-center gap-2">
            <Select aria-label="Période économique" value={String(days)} onChange={(event) => setDays(Number(event.target.value))} className="!w-auto !py-1 text-xs">
              <option value="7">7 jours</option>
              <option value="30">30 jours</option>
              <option value="90">90 jours</option>
            </Select>
            <button
              type="button"
              onClick={() => void load()}
              aria-label="Actualiser l’économie"
              className="rounded-lg p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        }
      >
        Économie
      </CardTitle>

      {loading && !data ? (
        <Skeleton className="h-44" />
      ) : data ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="text-lg font-bold">{formatNumber(data.supply)}</div>
              <div className="text-[11px] text-white/55">Masse monétaire</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="text-lg font-bold text-emerald-300">+{formatNumber(mint)}</div>
              <div className="text-[11px] text-white/55">Créé ({data.days} j)</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="text-lg font-bold text-rose-300">{formatNumber(burn)}</div>
              <div className="text-[11px] text-white/55">Détruit ({data.days} j)</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className={`text-lg font-bold ${net > 0 ? 'text-emerald-300' : net < 0 ? 'text-rose-300' : ''}`}>
                {net > 0 ? '+' : ''}
                {formatNumber(net)}
              </div>
              <div className="text-[11px] text-white/55">Inflation nette</div>
            </div>
            <div className="col-span-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:col-span-1">
              <div className="text-lg font-bold text-cyan-200">{formatNumber(transfer)}</div>
              <div className="text-[11px] text-white/55">Échangé entre joueurs</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2 text-xs text-white/65">
            <span>Détenteurs : <strong className="text-white">{formatNumber(data.distribution.holders)}</strong></span>
            <span>Médiane : <strong className="text-white">{formatNumber(data.distribution.median)} {currencySymbol}</strong></span>
            <span>P90 : <strong className="text-white">{formatNumber(data.distribution.p90)} {currencySymbol}</strong></span>
            <span>Max : <strong className="text-white">{formatNumber(data.distribution.max)} {currencySymbol}</strong></span>
            <span>Top 10 % : <strong className="text-white">{(data.distribution.topDecileShare * 100).toFixed(1)} %</strong></span>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full min-w-[320px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-white/50">
                    <th className="px-3 py-2 font-semibold">Source</th>
                    <th className="px-3 py-2 font-semibold">Flux</th>
                    <th className="px-3 py-2 text-right font-semibold">Total</th>
                    <th className="px-3 py-2 text-right font-semibold">Op.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.byReason.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-white/50">
                        Aucun mouvement sur la période.
                      </td>
                    </tr>
                  ) : (
                    data.byReason.map((row, index) => (
                      <tr key={`${row.reason}-${row.flow}-${index}`}>
                        <td className="px-3 py-2 font-medium text-white/90">{row.reason}</td>
                        <td className="px-3 py-2 text-white/55">{FLOW_LABELS[row.flow] ?? row.flow}</td>
                        <td className={`px-3 py-2 text-right font-semibold ${row.total < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                          {row.total > 0 ? '+' : ''}
                          {formatNumber(row.total)}
                        </td>
                        <td className="px-3 py-2 text-right text-white/60">{formatNumber(row.count)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="min-w-0 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full min-w-[320px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-white/50">
                    <th className="px-3 py-2 font-semibold">Jour</th>
                    <th className="px-3 py-2 text-right font-semibold">Créé</th>
                    <th className="px-3 py-2 text-right font-semibold">Détruit</th>
                    <th className="px-3 py-2 text-right font-semibold">Net</th>
                    <th className="px-3 py-2 text-right font-semibold">Échangé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.byDay.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-white/50">
                        Aucune donnée quotidienne.
                      </td>
                    </tr>
                  ) : (
                    data.byDay.map((row) => (
                      <tr key={row.date}>
                        <td className="px-3 py-2 font-mono text-white/80">{row.date}</td>
                        <td className="px-3 py-2 text-right text-emerald-300">+{formatNumber(row.mint)}</td>
                        <td className="px-3 py-2 text-right text-rose-300">{formatNumber(row.burn)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatNumber(row.mint + row.burn)}</td>
                        <td className="px-3 py-2 text-right text-white/55">{formatNumber(row.transfer)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
