import { Dna, Rocket, Save, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminPersonalityTestView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, Field, Input, type NoticeTone } from '../shared/AdminControls';
import type { ConfirmState } from '../shared/AdminDialogs';
import { ChannelSelect } from '../shared/ChannelSelect';

export function PersonalityTestCard({
  api,
  ptest,
  meta,
  onReload,
  onRequestCreateChannel,
  notify,
  onConfirm,
}: {
  api: AdminApi;
  ptest: AdminPersonalityTestView;
  meta: GuildMeta;
  onReload: () => Promise<void>;
  onRequestCreateChannel: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  notify: (tone: NoticeTone, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [channelId, setChannelId] = useState<string | null>(ptest.channelId);
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setChannelId(ptest.channelId);
  }, [ptest]);

  const saveConfig = async () => {
    setBusy('config');
    try {
      await api.saveFeatureConfig('personality-test', { channelId });
      await onReload();
      notify('success', 'Channel des tests enregistré.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const launch = async () => {
    const trimmed = subject.trim();
    if (!trimmed) {
      notify('error', 'Entre un sujet.');
      return;
    }
    setBusy('launch');
    try {
      await api.launchPersonalityTest(trimmed);
      setSubject('');
      await onReload();
      notify('success', 'Test de personnalité lancé.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestClose = (testId: string, label: string) => {
    onConfirm({
      title: 'Fermer ce test ?',
      message: `Fermer le test « ${label} » ?`,
      confirmLabel: 'Fermer',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(`close:${testId}`);
        try {
          await api.closePersonalityTest(testId);
          await onReload();
          notify('success', 'Test fermé.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  return (
    <Card delay={120}>
      <CardTitle icon={<Dna size={16} />}>Test de personnalité</CardTitle>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <ChannelSelect
          label="Channel des tests"
          options={meta.channels}
          value={channelId}
          createType="text"
          onChange={setChannelId}
          onRequestCreate={onRequestCreateChannel}
        />
        <ActionButton variant="primary" size="sm" busy={busy === 'config'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveConfig()}>
          Enregistrer
        </ActionButton>
      </div>

      <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
        <strong className="text-sm">Lancer un test</strong>
        <p className="mt-1 text-xs text-white/55">Le bot génère les questions par IA et crée le fil dans le channel configuré.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Field label="Sujet">
            <Input maxLength={500} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Ex : Quel type de montagnard es-tu ?" />
          </Field>
          <ActionButton variant="success" size="sm" busy={busy === 'launch'} disabled={busy !== null} icon={<Rocket size={13} />} onClick={() => void launch()}>
            Lancer
          </ActionButton>
        </div>
      </div>

      <div className="mt-5">
        <strong className="text-sm">Tests en cours ({ptest.sessions.length})</strong>
        {ptest.sessions.length === 0 ? (
          <p className="mt-2 text-xs text-white/50">Aucun test en cours.</p>
        ) : (
          <div className="mt-2 flex flex-col divide-y divide-white/[0.08] rounded-xl border border-white/10 bg-white/[0.02]">
            {ptest.sessions.map((s) => (
              <div key={s.testId} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-semibold text-white">{s.subject}</div>
                  <div className="text-xs text-white/50">{new Date(s.createdAt).toLocaleString('fr-FR')}</div>
                </div>
                <ActionButton
                  variant="danger"
                  size="sm"
                  busy={busy === `close:${s.testId}`}
                  disabled={busy !== null}
                  icon={<XCircle size={13} />}
                  onClick={() => requestClose(s.testId, s.subject)}
                >
                  Fermer
                </ActionButton>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
