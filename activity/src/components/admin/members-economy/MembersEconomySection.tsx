import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActivityRolesView, PayrollConfigView } from '../../../../../src/web/admin/admin-parity.types';
import type { GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { LoadFailure, Skeleton } from '../../ui';
import { NoticeBanner, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../shared/AdminDialogs';
import { ActivityRolesCard } from './ActivityRolesCard';
import { EconomyCard } from './EconomyCard';
import { PayrollCard } from './PayrollCard';
import { UsersCard } from './UsersCard';

export function MembersEconomySection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [payroll, setPayroll] = useState<PayrollConfigView | null>(null);
  const [roles, setRoles] = useState<ActivityRolesView | null>(null);
  const [meta, setMeta] = useState<GuildMeta | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    setStatus((current) => (current === 'ready' ? 'ready' : 'loading'));
    try {
      const [payrollData, rolesData, guildMeta] = await Promise.all([api.payroll(), api.activityRoles(), api.guildMeta()]);
      setPayroll(payrollData);
      setRoles(rolesData);
      setMeta(guildMeta);
      setStatus('ready');
    } catch (error) {
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  if (status === 'loading') return <Skeleton className="h-72" />;
  if (status === 'error' || !payroll || !roles || !meta) return <LoadFailure onRetry={() => void load()} />;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <EconomyCard api={api} notify={notify} />
      <PayrollCard api={api} payroll={payroll} onReload={load} notify={notify} />
      <ActivityRolesCard api={api} rolesConfig={roles} guildRoles={meta.roles} onReload={load} notify={notify} onConfirm={setConfirm} />
      <UsersCard api={api} notify={notify} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
