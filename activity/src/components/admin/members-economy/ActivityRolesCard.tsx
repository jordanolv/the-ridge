import { Award, Play, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ActivityRolesView } from '../../../../../src/web/admin/admin-parity.types';
import type { NamedOption } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Input, Select, StatusPill, type NoticeTone } from '../shared/AdminControls';
import type { ConfirmState } from '../shared/AdminDialogs';

export function ActivityRolesCard({
  api,
  rolesConfig,
  guildRoles,
  onReload,
  notify,
  onConfirm,
}: {
  api: AdminApi;
  rolesConfig: ActivityRolesView;
  guildRoles: NamedOption[];
  onReload: () => Promise<void>;
  notify: (tone: NoticeTone, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [enabled, setEnabled] = useState(rolesConfig.enabled);
  const [activePct, setActivePct] = useState(String(rolesConfig.activeThresholdPercent));
  const [regularPct, setRegularPct] = useState(String(rolesConfig.regularThresholdPercent));
  const [podium, setPodium] = useState(rolesConfig.roleIds.podium ?? '');
  const [active, setActive] = useState(rolesConfig.roleIds.active ?? '');
  const [regular, setRegular] = useState(rolesConfig.roleIds.regular ?? '');
  const [inactive, setInactive] = useState(rolesConfig.roleIds.inactive ?? '');
  const [busy, setBusy] = useState<'save' | 'run' | null>(null);

  useEffect(() => {
    setEnabled(rolesConfig.enabled);
    setActivePct(String(rolesConfig.activeThresholdPercent));
    setRegularPct(String(rolesConfig.regularThresholdPercent));
    setPodium(rolesConfig.roleIds.podium ?? '');
    setActive(rolesConfig.roleIds.active ?? '');
    setRegular(rolesConfig.roleIds.regular ?? '');
    setInactive(rolesConfig.roleIds.inactive ?? '');
  }, [rolesConfig]);

  const save = async () => {
    setBusy('save');
    try {
      await api.saveActivityRoles({
        enabled,
        activeThresholdPercent: Number(activePct),
        regularThresholdPercent: Number(regularPct),
        podiumRoleId: podium,
        activeRoleId: active,
        regularRoleId: regular,
        inactiveRoleId: inactive,
      });
      await onReload();
      notify('success', 'Rôles et seuils d’activité enregistrés.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestRun = () => {
    onConfirm({
      title: 'Lancer la rotation hebdomadaire maintenant ?',
      message: 'La paie sera versée, les rôles réattribués et les points d’activité remis à zéro.',
      confirmLabel: 'Lancer la rotation',
      tone: 'danger',
      onConfirm: async () => {
        setBusy('run');
        try {
          await api.runWeeklyRotation();
          notify('success', 'Rotation hebdomadaire lancée.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const roleOptions = (
    <>
      <option value="">— aucun —</option>
      {guildRoles.map((r) => (
        <option key={r.id} value={r.id}>
          @{r.name}
        </option>
      ))}
    </>
  );

  return (
    <Card delay={120}>
      <CardTitle
        icon={<Award size={16} />}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={rolesConfig.enabled ? 'ok' : 'off'}>{rolesConfig.enabled ? 'Activés' : 'Désactivés'}</StatusPill>
            <ActionButton variant="ghost" size="sm" busy={busy === 'run'} disabled={busy !== null} icon={<Play size={13} />} onClick={requestRun}>
              Lancer maintenant
            </ActionButton>
          </div>
        }
      >
        Rôles d’activité & rotation hebdomadaire
      </CardTitle>

      <div className="mt-1">
        <CheckRow checked={enabled} onChange={setEnabled}>
          Attribution automatique chaque lundi à minuit (Paris)
        </CheckRow>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="🥇 Podium">
          <Select value={podium} onChange={(e) => setPodium(e.target.value)}>
            {roleOptions}
          </Select>
        </Field>
        <Field label="🏕️ Campeur">
          <Select value={active} onChange={(e) => setActive(e.target.value)}>
            {roleOptions}
          </Select>
        </Field>
        <Field label="🧭 Explorateur">
          <Select value={regular} onChange={(e) => setRegular(e.target.value)}>
            {roleOptions}
          </Select>
        </Field>
        <Field label="🌑 Void">
          <Select value={inactive} onChange={(e) => setInactive(e.target.value)}>
            {roleOptions}
          </Select>
        </Field>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Seuil Campeur (top %)">
          <Input type="number" min={1} max={100} value={activePct} onChange={(e) => setActivePct(e.target.value)} />
        </Field>
        <Field label="Seuil Explorateur (top %)">
          <Input type="number" min={1} max={100} value={regularPct} onChange={(e) => setRegularPct(e.target.value)} />
        </Field>
      </div>

      <div className="mt-4">
        <ActionButton variant="primary" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={15} />} onClick={() => void save()}>
          Enregistrer
        </ActionButton>
      </div>
    </Card>
  );
}
