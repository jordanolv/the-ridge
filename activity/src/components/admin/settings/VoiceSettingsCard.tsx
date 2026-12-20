import { Plus, Power, Save, Trash2, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminVoiceView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, Field, Select, StatusPill, type NoticeTone } from '../shared/AdminControls';
import { ChannelSelect } from '../shared/ChannelSelect';

export function VoiceSettingsCard({
  api,
  voice,
  meta,
  onReload,
  onRequestCreateChannel,
  notify,
}: {
  api: AdminApi;
  voice: AdminVoiceView;
  meta: GuildMeta;
  onReload: () => Promise<void>;
  onRequestCreateChannel: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  notify: (tone: NoticeTone, text: string) => void;
}) {
  const [notifChannel, setNotifChannel] = useState<string | null>(voice.notificationChannelId);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setNotifChannel(voice.notificationChannelId);
  }, [voice]);

  const toggle = async () => {
    setBusy('toggle');
    try {
      await api.saveVoice({ enabled: !voice.enabled });
      await onReload();
      notify('success', !voice.enabled ? 'Module vocaux activé.' : 'Module vocaux désactivé.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const saveNotif = async () => {
    setBusy('save');
    try {
      await api.saveVoice({ notificationChannelId: notifChannel ?? '' });
      await onReload();
      notify('success', 'Configuration vocaux enregistrée.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const addJoin = async () => {
    if (!selectedVoice) {
      notify('error', 'Choisis un salon vocal.');
      return;
    }
    setBusy('add');
    try {
      await api.addVoiceJoinChannel(selectedVoice);
      setSelectedVoice('');
      await onReload();
      notify('success', 'Salon vocal ajouté.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const removeJoin = async (id: string) => {
    setBusy(`del:${id}`);
    try {
      await api.removeVoiceJoinChannel(id);
      await onReload();
      notify('success', 'Salon vocal retiré.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card delay={120}>
      <CardTitle
        icon={<Volume2 size={16} />}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={voice.enabled ? 'ok' : 'off'}>{voice.enabled ? 'Activés' : 'Désactivés'}</StatusPill>
            <ActionButton variant="ghost" size="sm" busy={busy === 'toggle'} disabled={busy !== null} icon={<Power size={13} />} onClick={() => void toggle()}>
              {voice.enabled ? 'Désactiver' : 'Activer'}
            </ActionButton>
          </div>
        }
      >
        Vocaux & salons « rejoindre pour créer »
      </CardTitle>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <ChannelSelect
          label="Channel des récaps de session"
          options={meta.channels}
          value={notifChannel}
          createType="text"
          onChange={setNotifChannel}
          onRequestCreate={onRequestCreateChannel}
        />
        <ActionButton variant="primary" size="sm" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveNotif()}>
          Enregistrer
        </ActionButton>
      </div>

      <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
        <strong className="text-sm">Salons « rejoindre pour créer »</strong>
        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Field label="Salon vocal">
            <Select value={selectedVoice} onChange={(e) => setSelectedVoice(e.target.value)}>
              <option value="">— choisir un salon vocal —</option>
              {meta.voiceChannels.map((v) => (
                <option key={v.id} value={v.id}>
                  🔊 {v.name}
                </option>
              ))}
            </Select>
          </Field>
          <ActionButton variant="primary" size="sm" busy={busy === 'add'} disabled={busy !== null} icon={<Plus size={13} />} onClick={() => void addJoin()}>
            Ajouter
          </ActionButton>
        </div>

        <div className="mt-3 flex flex-col divide-y divide-white/[0.06]">
          {voice.joinChannels.length === 0 ? (
            <p className="py-2 text-xs text-white/50">Aucun salon configuré.</p>
          ) : (
            voice.joinChannels.map((join) => (
              <div key={join.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1 text-sm">
                  <strong className="text-white">🔊 {join.name}</strong>
                  <span className="ml-2 text-xs text-white/50">modèle : {join.nameTemplate}</span>
                </div>
                <ActionButton
                  variant="danger"
                  size="sm"
                  busy={busy === `del:${join.id}`}
                  disabled={busy !== null}
                  icon={<Trash2 size={12} />}
                  onClick={() => void removeJoin(join.id)}
                >
                  Retirer
                </ActionButton>
              </div>
            ))
          )}
        </div>
      </div>
    </Card>
  );
}
