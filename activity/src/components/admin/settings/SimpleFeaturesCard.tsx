import { Cake, Lightbulb, Save, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminFeaturesConfigView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Input, StatusPill, type NoticeTone } from '../shared/AdminControls';
import { ChannelSelect } from '../shared/ChannelSelect';

export function SimpleFeaturesCard({
  api,
  config,
  meta,
  onReload,
  onRequestCreateChannel,
  notify,
}: {
  api: AdminApi;
  config: AdminFeaturesConfigView;
  meta: GuildMeta;
  onReload: () => Promise<void>;
  onRequestCreateChannel: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  notify: (tone: NoticeTone, text: string) => void;
}) {
  const [bdEnabled, setBdEnabled] = useState(config.birthday.enabled);
  const [bdChannel, setBdChannel] = useState<string | null>(config.birthday.channelId);

  const [sugEnabled, setSugEnabled] = useState(config.suggestion.enabled);
  const [sugChannels, setSugChannels] = useState<string[]>(config.suggestion.channelIds);

  const [lvlEnabled, setLvlEnabled] = useState(config.leveling.enabled);
  const [lvlNotif, setLvlNotif] = useState(config.leveling.notifLevelUp);
  const [lvlTaux, setLvlTaux] = useState(String(config.leveling.taux));

  const [busy, setBusy] = useState<'birthday' | 'suggestion' | 'leveling' | null>(null);

  useEffect(() => {
    setBdEnabled(config.birthday.enabled);
    setBdChannel(config.birthday.channelId);
    setSugEnabled(config.suggestion.enabled);
    setSugChannels(config.suggestion.channelIds);
    setLvlEnabled(config.leveling.enabled);
    setLvlNotif(config.leveling.notifLevelUp);
    setLvlTaux(String(config.leveling.taux));
  }, [config]);

  const saveBirthday = async () => {
    setBusy('birthday');
    try {
      await api.saveFeatureConfig('birthday', { enabled: bdEnabled, channelId: bdChannel });
      await onReload();
      notify('success', 'Anniversaires enregistrés.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const saveSuggestion = async () => {
    setBusy('suggestion');
    try {
      await api.saveFeatureConfig('suggestion', { enabled: sugEnabled, channelIds: sugChannels });
      await onReload();
      notify('success', 'Suggestions enregistrées.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const saveLeveling = async () => {
    setBusy('leveling');
    try {
      await api.saveFeatureConfig('leveling', { enabled: lvlEnabled, notifLevelUp: lvlNotif, taux: lvlTaux });
      await onReload();
      notify('success', 'Leveling enregistré.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const toggleSugChannel = (id: string, checked: boolean) => {
    setSugChannels((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id)));
  };

  return (
    <>
      <Card delay={160}>
        <CardTitle
          icon={<Cake size={16} />}
          aside={
            <div className="flex items-center gap-2">
              <StatusPill tone={config.birthday.enabled ? 'ok' : 'off'}>{config.birthday.enabled ? 'Activé' : 'Désactivé'}</StatusPill>
              <ActionButton variant="primary" size="sm" busy={busy === 'birthday'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveBirthday()}>
                Enregistrer
              </ActionButton>
            </div>
          }
        >
          Anniversaires
        </CardTitle>
        <div className="flex flex-col gap-3">
          <CheckRow checked={bdEnabled} onChange={setBdEnabled}>
            Annonces d’anniversaire activées
          </CheckRow>
          <ChannelSelect
            label="Channel des anniversaires"
            options={meta.channels}
            value={bdChannel}
            createType="text"
            onChange={setBdChannel}
            onRequestCreate={onRequestCreateChannel}
          />
        </div>
      </Card>

      <Card delay={200}>
        <CardTitle
          icon={<Lightbulb size={16} />}
          aside={
            <div className="flex items-center gap-2">
              <StatusPill tone={config.suggestion.enabled ? 'ok' : 'off'}>{config.suggestion.enabled ? 'Activé' : 'Désactivé'}</StatusPill>
              <ActionButton variant="primary" size="sm" busy={busy === 'suggestion'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveSuggestion()}>
                Enregistrer
              </ActionButton>
            </div>
          }
        >
          Suggestions
        </CardTitle>
        <div className="flex flex-col gap-3">
          <CheckRow checked={sugEnabled} onChange={setSugEnabled}>
            Surveillance des suggestions activée
          </CheckRow>
          <div>
            <div className="text-xs font-medium text-white/65">Channels surveillés ({sugChannels.length} sélectionné(s))</div>
            <div className="mt-2 grid max-h-48 grid-cols-1 gap-2 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.02] p-3 sm:grid-cols-2 md:grid-cols-3">
              {meta.channels.map((channel) => (
                <CheckRow key={channel.id} checked={sugChannels.includes(channel.id)} onChange={(checked) => toggleSugChannel(channel.id, checked)}>
                  #{channel.name}
                </CheckRow>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <Card delay={240}>
        <CardTitle
          icon={<TrendingUp size={16} />}
          aside={
            <div className="flex items-center gap-2">
              <StatusPill tone={config.leveling.enabled ? 'ok' : 'off'}>{config.leveling.enabled ? 'Activé' : 'Désactivé'}</StatusPill>
              <ActionButton variant="primary" size="sm" busy={busy === 'leveling'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveLeveling()}>
                Enregistrer
              </ActionButton>
            </div>
          }
        >
          Leveling
        </CardTitle>
        <div className="grid gap-4 md:grid-cols-2 md:items-end">
          <div className="flex flex-col gap-3">
            <CheckRow checked={lvlEnabled} onChange={setLvlEnabled}>
              Système de niveaux activé
            </CheckRow>
            <CheckRow checked={lvlNotif} onChange={setLvlNotif}>
              Notification de level up
            </CheckRow>
          </div>
          <Field label="Taux XP">
            <Input type="number" step="0.1" min="0.1" value={lvlTaux} onChange={(e) => setLvlTaux(e.target.value)} />
          </Field>
        </div>
      </Card>
    </>
  );
}
