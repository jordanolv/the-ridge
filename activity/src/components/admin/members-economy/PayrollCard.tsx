import { Calculator, Save, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PayrollConfigView, PayrollPreviewView } from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import { useBranding } from '../../../lib/branding';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Input, StatusPill, type NoticeTone } from '../shared/AdminControls';

export function PayrollCard({
  api,
  payroll,
  onReload,
  notify,
}: {
  api: AdminApi;
  payroll: PayrollConfigView;
  onReload: () => Promise<void>;
  notify: (tone: NoticeTone, text: string) => void;
}) {
  const { currencySymbol } = useBranding();
  const [enabled, setEnabled] = useState(payroll.enabled);
  const [budget, setBudget] = useState(String(payroll.budgetPerActive));
  const [smic, setSmic] = useState(String(payroll.smicPercent));
  const [threshold, setThreshold] = useState(String(payroll.qualificationThreshold));
  const [preview, setPreview] = useState<PayrollPreviewView | null>(null);
  const [busy, setBusy] = useState<'save' | 'preview' | null>(null);

  useEffect(() => {
    setEnabled(payroll.enabled);
    setBudget(String(payroll.budgetPerActive));
    setSmic(String(payroll.smicPercent));
    setThreshold(String(payroll.qualificationThreshold));
  }, [payroll]);

  const save = async () => {
    setBusy('save');
    try {
      await api.savePayroll({
        enabled,
        budgetPerActive: Number(budget),
        smicPercent: Number(smic),
        qualificationThreshold: Number(threshold),
      });
      await onReload();
      notify('success', 'Paramètres de paie enregistrés.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const simulate = async () => {
    setBusy('preview');
    try {
      const result = await api.previewPayroll({
        budgetPerActive: Number(budget) || payroll.budgetPerActive,
        smicPercent: Number(smic) || 0,
        qualificationThreshold: Number(threshold) || 0,
      });
      setPreview(result);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card delay={80}>
      <CardTitle
        icon={<Wallet size={16} />}
        aside={<StatusPill tone={payroll.enabled ? 'ok' : 'off'}>{payroll.enabled ? 'Activée' : 'Désactivée'}</StatusPill>}
      >
        Paie hebdomadaire
      </CardTitle>

      <p className="text-sm text-white/60">
        Versée le lundi à minuit sur les points d’activité de la semaine écoulée. La simulation rejoue le calcul sur les vrais points de la semaine dernière sans rien verser.
      </p>

      <div className="mt-4">
        <CheckRow checked={enabled} onChange={setEnabled}>
          Paie hebdomadaire activée
        </CheckRow>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Field label={`Budget par actif (${currencySymbol}/sem)`}>
          <Input type="number" min={1} max={100000} value={budget} onChange={(e) => setBudget(e.target.value)} />
        </Field>
        <Field label="Part SMIC (%)">
          <Input type="number" min={0} max={100} value={smic} onChange={(e) => setSmic(e.target.value)} />
        </Field>
        <Field label="Seuil de qualification (pts)">
          <Input type="number" min={0} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={15} />} onClick={() => void save()}>
          Enregistrer
        </ActionButton>
        <ActionButton variant="ghost" busy={busy === 'preview'} disabled={busy !== null} icon={<Calculator size={15} />} onClick={() => void simulate()}>
          Simuler sur la semaine écoulée
        </ActionButton>
      </div>

      {preview && (
        <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <strong className="text-sm">Simulation</strong>
            <span className="text-xs text-white/65">
              {preview.qualified} qualifiés sur {preview.scored} · masse {formatNumber(preview.totalPaid)} {currencySymbol} · médiane {formatNumber(preview.median)} · min {formatNumber(preview.min)} · max {formatNumber(preview.max)}
            </span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[440px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-white/50">
                  <th className="px-2 py-1.5 font-semibold">#</th>
                  <th className="px-2 py-1.5 font-semibold">Joueur</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Points</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Part</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Base</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Variable</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Paie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {preview.slips.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-2 py-4 text-center text-white/50">
                      Aucun qualifié — seuil trop haut, ou aucune semaine enregistrée.
                    </td>
                  </tr>
                ) : (
                  preview.slips.map((slip, index) => (
                    <tr key={slip.userId}>
                      <td className="px-2 py-1.5 text-white/55">{index + 1}</td>
                      <td className="px-2 py-1.5 font-medium text-white">{slip.name}</td>
                      <td className="px-2 py-1.5 text-right text-white/75">{formatNumber(slip.points)}</td>
                      <td className="px-2 py-1.5 text-right text-white/65">{(slip.share * 100).toFixed(1)} %</td>
                      <td className="px-2 py-1.5 text-right text-white/75">{formatNumber(slip.base)}</td>
                      <td className="px-2 py-1.5 text-right text-white/75">{formatNumber(slip.variable)}</td>
                      <td className="px-2 py-1.5 text-right font-bold text-emerald-300">{formatNumber(slip.total)} {currencySymbol}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
