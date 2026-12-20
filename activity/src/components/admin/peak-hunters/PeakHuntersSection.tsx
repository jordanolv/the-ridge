import { Gift, Mountain, Power, Save, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminFeaturesConfigView, AdminPeakHuntersView, ExpeditionTier } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import type { Session } from '../../../lib/session';
import { Card, CardTitle, LoadFailure, Skeleton } from '../../ui';
import { ActionButton, Field, Input, NoticeBanner, Select, StatusPill, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, PromptDialog, type ConfirmState, type PromptState } from '../shared/AdminDialogs';
import { ChannelSelect } from '../shared/ChannelSelect';

export function PeakHuntersSection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [overview, setOverview] = useState<AdminPeakHuntersView | null>(null);
  const [config, setConfig] = useState<AdminFeaturesConfigView['peak-hunters'] | null>(null);
  const [meta, setMeta] = useState<GuildMeta | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [busy, setBusy] = useState<'toggle' | 'spawn' | 'save' | 'give' | null>(null);
  const [tier, setTier] = useState<ExpeditionTier>('sentier');
  const [amount, setAmount] = useState('1');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [prompt, setPrompt] = useState<PromptState | null>(null);

  const load = useCallback(async () => {
    setStatus((current) => (current === 'ready' ? 'ready' : 'loading'));
    try {
      const [phData, cfgData, metaData] = await Promise.all([api.peakHunters(), api.featuresConfig(), api.guildMeta()]);
      setOverview(phData);
      setConfig(cfgData['peak-hunters']);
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
      title: 'Créer un salon textuel',
      label: 'Nom du salon',
      placeholder: 'sommets',
      confirmLabel: 'Créer',
      onSubmit: async (name) => {
        const created = await api.createChannel(name, type);
        setMeta(await api.guildMeta());
        onCreated(created.id);
        notify('success', `Salon « #${created.name} » créé.`);
      },
    });
  };

  const toggle = async () => {
    setBusy('toggle');
    try {
      const res = await api.togglePeakHunters();
      await load();
      notify('success', res.enabled ? 'Peak Hunters activé.' : 'Peak Hunters désactivé.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestSpawn = () => {
    setConfirm({
      title: 'Forcer un spawn de montagne ?',
      message: 'Une montagne apparaîtra immédiatement dans le channel de spawn configuré.',
      confirmLabel: 'Forcer le spawn',
      tone: 'success',
      onConfirm: async () => {
        setBusy('spawn');
        try {
          await api.spawnPeakHunters();
          await load();
          notify('success', 'Montagne spawnée.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const saveChannels = async () => {
    if (!config) return;
    setBusy('save');
    try {
      await api.saveFeatureConfig('peak-hunters', {
        spawnChannelId: config.spawnChannelId,
        notificationChannelId: config.notificationChannelId,
        raidChannelId: config.raidChannelId,
        activityPacksChannelId: config.activityPacksChannelId,
      });
      await load();
      notify('success', 'Salons Peak Hunters enregistrés.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestGive = () => {
    const qty = parseInt(amount, 10);
    if (!Number.isFinite(qty) || qty < 1 || qty > 999) {
      notify('error', 'Quantité invalide (entre 1 et 999).');
      return;
    }
    setConfirm({
      title: 'Distribuer des expéditions à tous les joueurs ?',
      message: `Distribuer ${qty} expédition(s) « ${tier} » à tous les joueurs enregistrés ?`,
      confirmLabel: 'Distribuer',
      tone: 'primary',
      onConfirm: async () => {
        setBusy('give');
        try {
          const res = await api.giveExpeditions(tier, qty);
          notify('success', `Distribué à ${res.count} joueur(s).`);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  if (status === 'loading') return <Skeleton className="h-72" />;
  if (status === 'error' || !overview || !config || !meta) return <LoadFailure onRetry={() => void load()} />;

  const nextSpawn = overview.nextSpawns.length
    ? new Date(overview.nextSpawns[0]).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : '—';
  const dailyLabel = overview.dailyMountain ? decodeURIComponent(overview.dailyMountain.mountainId).replace(/_/g, ' ') : null;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />

      <Card delay={40}>
        <CardTitle
          icon={<Mountain size={16} />}
          aside={
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={overview.enabled ? 'ok' : 'off'}>{overview.enabled ? 'Actif' : 'Inactif'}</StatusPill>
              <ActionButton variant="ghost" size="sm" busy={busy === 'toggle'} disabled={busy !== null} icon={<Power size={13} />} onClick={() => void toggle()}>
                {overview.enabled ? 'Désactiver' : 'Activer'}
              </ActionButton>
              <ActionButton variant="success" size="sm" busy={busy === 'spawn'} disabled={busy !== null} icon={<Zap size={13} />} onClick={requestSpawn}>
                Forcer un spawn
              </ActionButton>
            </div>
          }
        >
          Peak Hunters
        </CardTitle>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-lg font-bold">{formatNumber(overview.mountainsCount)}</div>
            <div className="text-[11px] text-white/55">Montagnes</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-lg font-bold">{overview.spawnsToday}</div>
            <div className="text-[11px] text-white/55">Spawns aujourd’hui</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-lg font-bold">{nextSpawn}</div>
            <div className="text-[11px] text-white/55">Prochain spawn</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-lg font-bold">{overview.activeSpawns}</div>
            <div className="text-[11px] text-white/55">Spawns en cours</div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/65">
          <span>{overview.spawnChannel ? `Spawn : ${overview.spawnChannel}` : '⚠️ Aucun channel de spawn configuré'}</span>
          {overview.notificationChannel && <span>Notifications : {overview.notificationChannel}</span>}
          {overview.raidChannel && <span>Raid : {overview.raidChannel}</span>}
          {dailyLabel && <span>Montagne du jour : <strong className="text-white">{dailyLabel}</strong></span>}
        </div>
      </Card>

      <Card delay={80}>
        <CardTitle
          icon={<Save size={16} />}
          aside={
            <ActionButton variant="primary" size="sm" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveChannels()}>
              Enregistrer
            </ActionButton>
          }
        >
          Salons Peak Hunters
        </CardTitle>

        <div className="grid gap-3 md:grid-cols-2">
          <ChannelSelect
            label="Channel spawn"
            options={meta.channels}
            value={config.spawnChannelId}
            createType="text"
            onChange={(spawnChannelId) => setConfig((c) => (c ? { ...c, spawnChannelId } : c))}
            onRequestCreate={requestCreateChannel}
          />
          <ChannelSelect
            label="Channel notifications"
            options={meta.channels}
            value={config.notificationChannelId}
            createType="text"
            onChange={(notificationChannelId) => setConfig((c) => (c ? { ...c, notificationChannelId } : c))}
            onRequestCreate={requestCreateChannel}
          />
          <ChannelSelect
            label="Channel raid"
            options={meta.channels}
            value={config.raidChannelId}
            createType="text"
            onChange={(raidChannelId) => setConfig((c) => (c ? { ...c, raidChannelId } : c))}
            onRequestCreate={requestCreateChannel}
          />
          <ChannelSelect
            label="Channel des packs ouverts dans l’Activity"
            options={meta.channels}
            value={config.activityPacksChannelId}
            createType="text"
            onChange={(activityPacksChannelId) => setConfig((c) => (c ? { ...c, activityPacksChannelId } : c))}
            onRequestCreate={requestCreateChannel}
          />
        </div>
      </Card>

      <Card delay={120}>
        <CardTitle icon={<Gift size={16} />}>Distribuer des expéditions à tout le monde</CardTitle>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-end">
          <Field label="Palier">
            <Select value={tier} onChange={(e) => setTier(e.target.value as ExpeditionTier)}>
              <option value="sentier">⛰️ Sentier</option>
              <option value="falaise">🧗 Falaise</option>
              <option value="sommet">🏔️ Sommet</option>
            </Select>
          </Field>
          <Field label="Quantité">
            <Input type="number" min={1} max={999} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <ActionButton variant="primary" busy={busy === 'give'} disabled={busy !== null} icon={<Gift size={15} />} onClick={requestGive}>
            Distribuer
          </ActionButton>
        </div>
      </Card>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <PromptDialog state={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}
