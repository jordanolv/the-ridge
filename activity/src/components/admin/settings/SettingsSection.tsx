import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ActivityRolesView,
  AdminArcadeView,
  AdminFeaturesConfigView,
  AdminVoiceView,
  PayrollConfigView,
} from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { LoadFailure, Skeleton } from '../../ui';
import { NoticeBanner, useNotice } from '../shared/AdminControls';
import { PromptDialog, type PromptState } from '../shared/AdminDialogs';
import { FeatureModulesCard } from './FeatureModulesCard';
import { GeneralSettingsCard } from './GeneralSettingsCard';
import { SimpleFeaturesCard } from './SimpleFeaturesCard';
import { VoiceSettingsCard } from './VoiceSettingsCard';

export function SettingsSection({ session, onNavigateSection }: { session: Session; onNavigateSection: (section: string) => void }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [config, setConfig] = useState<AdminFeaturesConfigView | null>(null);
  const [arcade, setArcade] = useState<AdminArcadeView | null>(null);
  const [roles, setRoles] = useState<ActivityRolesView | null>(null);
  const [voice, setVoice] = useState<AdminVoiceView | null>(null);
  const [payroll, setPayroll] = useState<PayrollConfigView | null>(null);
  const [meta, setMeta] = useState<GuildMeta | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [prompt, setPrompt] = useState<PromptState | null>(null);

  const load = useCallback(async () => {
    setStatus((current) => (current === 'ready' ? 'ready' : 'loading'));
    try {
      const [cfgData, arcadeData, rolesData, voiceData, payrollData, metaData] = await Promise.all([
        api.featuresConfig(),
        api.arcade(),
        api.activityRoles(),
        api.voice(),
        api.payroll(),
        api.guildMeta(),
      ]);
      setConfig(cfgData);
      setArcade(arcadeData);
      setRoles(rolesData);
      setVoice(voiceData);
      setPayroll(payrollData);
      setMeta(metaData);
      setStatus('ready');
    } catch (error) {
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const requestCreateChannel = (type: CreatableChannelType, onCreated: (id: string) => void) => {
    setPrompt({
      title: type === 'forum' ? 'Créer un forum' : 'Créer un salon textuel',
      label: 'Nom du salon',
      placeholder: 'nouveau-salon',
      confirmLabel: 'Créer',
      onSubmit: async (name) => {
        const created = await api.createChannel(name, type);
        setMeta(await api.guildMeta());
        onCreated(created.id);
        notify('success', `Channel « ${created.name} » créé.`);
      },
    });
  };

  if (status === 'loading') return <Skeleton className="h-72" />;
  if (status === 'error' || !config || !arcade || !roles || !voice || !payroll || !meta) return <LoadFailure onRetry={() => void load()} />;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <FeatureModulesCard
        api={api}
        config={config}
        arcade={arcade}
        roles={roles}
        voice={voice}
        payroll={payroll}
        onReload={load}
        onNavigateSection={onNavigateSection}
        notify={notify}
      />
      <GeneralSettingsCard api={api} general={config.general} meta={meta} onReload={load} onRequestCreateChannel={requestCreateChannel} notify={notify} />
      <VoiceSettingsCard api={api} voice={voice} meta={meta} onReload={load} onRequestCreateChannel={requestCreateChannel} notify={notify} />
      <SimpleFeaturesCard api={api} config={config} meta={meta} onReload={load} onRequestCreateChannel={requestCreateChannel} notify={notify} />
      <PromptDialog state={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}
