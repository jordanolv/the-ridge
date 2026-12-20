import { Save, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminFeaturesConfigView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, Field, Input, type NoticeTone } from '../shared/AdminControls';
import { ChannelSelect } from '../shared/ChannelSelect';

export function GeneralSettingsCard({
  api,
  general,
  meta,
  onReload,
  onRequestCreateChannel,
  notify,
}: {
  api: AdminApi;
  general: AdminFeaturesConfigView['general'];
  meta: GuildMeta;
  onReload: () => Promise<void>;
  onRequestCreateChannel: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  notify: (tone: NoticeTone, text: string) => void;
}) {
  const [prefix, setPrefix] = useState(general.prefix);
  const [color, setColor] = useState(/^#[0-9a-fA-F]{6}$/.test(general.primaryColor) ? general.primaryColor : '#dac1ff');
  const [welcome, setWelcome] = useState<string | null>(general.welcomeChannelId);
  const [commandes, setCommandes] = useState<string | null>(general.commandesChannelId);
  const [arcade, setArcade] = useState<string | null>(general.arcadeChannelId);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPrefix(general.prefix);
    setColor(/^#[0-9a-fA-F]{6}$/.test(general.primaryColor) ? general.primaryColor : '#dac1ff');
    setWelcome(general.welcomeChannelId);
    setCommandes(general.commandesChannelId);
    setArcade(general.arcadeChannelId);
  }, [general]);

  const save = async () => {
    setBusy(true);
    try {
      await api.saveFeatureConfig('general', {
        prefix,
        primaryColor: color,
        welcomeChannelId: welcome,
        commandesChannelId: commandes,
        arcadeChannelId: arcade,
      });
      await onReload();
      notify('success', 'Configuration générale enregistrée.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card delay={80}>
      <CardTitle
        icon={<Settings size={16} />}
        aside={
          <ActionButton variant="primary" size="sm" busy={busy} icon={<Save size={13} />} onClick={() => void save()}>
            Enregistrer
          </ActionButton>
        }
      >
        Général
      </CardTitle>

      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Préfixe (max 5 caractères)">
          <Input maxLength={5} value={prefix} onChange={(e) => setPrefix(e.target.value)} />
        </Field>
        <Field label="Couleur primaire">
          <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 !p-1" />
        </Field>
        <ChannelSelect
          label="Salon bienvenue"
          options={meta.channels}
          value={welcome}
          createType="text"
          onChange={setWelcome}
          onRequestCreate={onRequestCreateChannel}
        />
        <ChannelSelect
          label="Salon commandes"
          options={meta.channels}
          value={commandes}
          createType="text"
          onChange={setCommandes}
          onRequestCreate={onRequestCreateChannel}
        />
        <ChannelSelect
          label="Salon arcade (fallback bingo)"
          options={meta.channels}
          value={arcade}
          createType="text"
          onChange={setArcade}
          onRequestCreate={onRequestCreateChannel}
        />
      </div>
    </Card>
  );
}
