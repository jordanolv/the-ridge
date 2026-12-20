import { CalendarPlus, CheckSquare, Image, PartyPopper, Play, Power, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminChatGamingItem, AdminPartyEventView, AdminPartyView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { useBranding } from '../../../lib/branding';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Input, Select, StatusPill, Textarea, type NoticeTone } from '../shared/AdminControls';
import type { ConfirmState, PromptState } from '../shared/AdminDialogs';
import { ChannelSelect } from '../shared/ChannelSelect';

function PartyEndForm({
  event,
  busy,
  onSubmit,
}: {
  event: AdminPartyEventView;
  busy: boolean;
  onSubmit: (payload: { attendedIds: string[]; money: number; xp: number; expeditions: number }) => Promise<void>;
}) {
  const { currencySymbol } = useBranding();
  const [attended, setAttended] = useState<string[]>(() => event.participants.map((p) => p.id));
  const [money, setMoney] = useState('0');
  const [xp, setXp] = useState('0');
  const [expeditions, setExpeditions] = useState('0');

  const toggleMember = (id: string, checked: boolean) => {
    setAttended((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id)));
  };

  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-night-900/70 p-3.5">
      <div className="text-xs font-medium text-white/65">Qui était présent ?</div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
        {event.participants.length === 0 ? (
          <span className="text-xs text-white/45">Aucun inscrit</span>
        ) : (
          event.participants.map((participant) => (
            <CheckRow key={participant.id} checked={attended.includes(participant.id)} onChange={(checked) => toggleMember(participant.id, checked)}>
              {participant.name}
            </CheckRow>
          ))
        )}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label={`${currencySymbol} / présent (10–40 conseillé, max 100)`}>
          <Input type="number" min={0} max={100} value={money} onChange={(e) => setMoney(e.target.value)} />
        </Field>
        <Field label="XP / présent">
          <Input type="number" min={0} value={xp} onChange={(e) => setXp(e.target.value)} />
        </Field>
        <Field label="Expéditions / présent">
          <Input type="number" min={0} value={expeditions} onChange={(e) => setExpeditions(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3">
        <ActionButton
          variant="success"
          size="sm"
          busy={busy}
          icon={<CheckSquare size={13} />}
          onClick={() =>
            void onSubmit({
              attendedIds: attended,
              money: parseInt(money, 10) || 0,
              xp: parseInt(xp, 10) || 0,
              expeditions: parseInt(expeditions, 10) || 0,
            })
          }
        >
          Confirmer la clôture
        </ActionButton>
      </div>
    </div>
  );
}

export function PartyCard({
  api,
  party,
  enabled,
  chatGames,
  meta,
  onReload,
  onRequestCreateChannel,
  notify,
  onConfirm,
  onPrompt,
}: {
  api: AdminApi;
  party: AdminPartyView;
  enabled: boolean;
  chatGames: AdminChatGamingItem[];
  meta: GuildMeta;
  onReload: () => Promise<void>;
  onRequestCreateChannel: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  notify: (tone: NoticeTone, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
  onPrompt: (state: PromptState) => void;
}) {
  const [channelId, setChannelId] = useState<string | null>(party.channelId);
  const [defaultRoleId, setDefaultRoleId] = useState<string>(party.defaultRoleId ?? '');
  const [name, setName] = useState('');
  const [game, setGame] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [maxSlots, setMaxSlots] = useState('10');
  const [color, setColor] = useState('#ff6b6b');
  const [image, setImage] = useState('');
  const [description, setDescription] = useState('');
  const [endingId, setEndingId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setChannelId(party.channelId);
    setDefaultRoleId(party.defaultRoleId ?? '');
  }, [party]);

  const toggle = async () => {
    setBusy('toggle');
    try {
      await api.saveFeatureConfig('party', { enabled: !enabled });
      await onReload();
      notify('success', !enabled ? 'Soirées activées.' : 'Soirées désactivées.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const saveConfig = async () => {
    setBusy('config');
    try {
      await api.saveFeatureConfig('party', { channelId, defaultRoleId: defaultRoleId || null });
      await onReload();
      notify('success', 'Configuration des soirées enregistrée.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const createEvent = async () => {
    setBusy('create');
    try {
      await api.createParty({ name, game, dateTime, maxSlots, description, color, image });
      setName('');
      setGame('');
      setDateTime('');
      setDescription('');
      setImage('');
      await onReload();
      notify('success', 'Soirée créée.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const startEvent = async (id: string) => {
    setBusy(`start:${id}`);
    try {
      await api.startParty(id);
      await onReload();
      notify('success', 'Soirée démarrée.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const endEvent = async (id: string, payload: { attendedIds: string[]; money: number; xp: number; expeditions: number }) => {
    setBusy(`end:${id}`);
    try {
      await api.endParty(id, payload);
      setEndingId(null);
      await onReload();
      notify('success', 'Soirée clôturée.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const editImage = (event: AdminPartyEventView) => {
    onPrompt({
      title: `Image — ${event.name}`,
      label: "URL de l'image",
      placeholder: 'https://…',
      defaultValue: event.image ?? '',
      maxLength: 2048,
      confirmLabel: 'Mettre à jour',
      onSubmit: async (url) => {
        await api.updatePartyImage(event.id, url);
        await onReload();
        notify('success', 'Image mise à jour.');
      },
    });
  };

  const requestDelete = (event: AdminPartyEventView) => {
    onConfirm({
      title: `Supprimer « ${event.name} » ?`,
      message: 'Le post Discord associé à cette soirée sera supprimé.',
      confirmLabel: 'Supprimer',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(`del:${event.id}`);
        try {
          await api.deleteParty(event.id);
          await onReload();
          notify('success', 'Soirée supprimée.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  return (
    <Card delay={40}>
      <CardTitle
        icon={<PartyPopper size={16} />}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={enabled ? 'ok' : 'off'}>{enabled ? 'Activées' : 'Désactivées'}</StatusPill>
            <ActionButton variant="ghost" size="sm" busy={busy === 'toggle'} disabled={busy !== null} icon={<Power size={13} />} onClick={() => void toggle()}>
              {enabled ? 'Désactiver' : 'Activer'}
            </ActionButton>
          </div>
        }
      >
        Soirées communautaires
      </CardTitle>

      <div className="grid gap-3 md:grid-cols-2">
        <ChannelSelect
          label="Forum des soirées"
          options={meta.forums}
          value={channelId}
          prefix="🗂️ "
          createType="forum"
          onChange={setChannelId}
          onRequestCreate={onRequestCreateChannel}
        />
        <Field label="Rôle à notifier">
          <Select value={defaultRoleId} onChange={(e) => setDefaultRoleId(e.target.value)}>
            <option value="">— aucun —</option>
            {meta.roles.map((role) => (
              <option key={role.id} value={role.id}>
                @{role.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="mt-3">
        <ActionButton variant="primary" size="sm" busy={busy === 'config'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveConfig()}>
          Enregistrer la config
        </ActionButton>
      </div>

      <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
        <strong className="text-sm">Nouvelle soirée</strong>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Field label="Nom *">
            <Input maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="Soirée Rocket League" />
          </Field>
          <Field label="Jeu *">
            <Input list="admin-cg-games-list" value={game} onChange={(e) => setGame(e.target.value)} placeholder="Jeu Chat Gaming ou libre" />
            <datalist id="admin-cg-games-list">
              {chatGames.map((g) => (
                <option key={g.id} value={g.name} />
              ))}
            </datalist>
          </Field>
          <Field label="Date et heure *">
            <Input type="datetime-local" value={dateTime} onChange={(e) => setDateTime(e.target.value)} />
          </Field>
          <Field label="Places *">
            <Input type="number" min={1} max={100} value={maxSlots} onChange={(e) => setMaxSlots(e.target.value)} />
          </Field>
          <Field label="Couleur">
            <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 !p-1" />
          </Field>
          <Field label="Image (URL)">
            <Input value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://…" />
          </Field>
        </div>
        <div className="mt-3">
          <Field label="Description">
            <Textarea rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        <div className="mt-3">
          <ActionButton variant="success" size="sm" busy={busy === 'create'} disabled={busy !== null} icon={<CalendarPlus size={14} />} onClick={() => void createEvent()}>
            Créer la soirée
          </ActionButton>
        </div>
      </div>

      <div className="mt-5">
        <strong className="text-sm">Soirées actives ({party.events.length})</strong>
        {party.events.length === 0 ? (
          <p className="mt-2 text-xs text-white/50">Aucune soirée active.</p>
        ) : (
          <div className="mt-2 flex flex-col gap-3">
            {party.events.map((event) => {
              const formattedDate = new Date(event.dateTime).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
              const players = event.participants.map((p) => p.name).join(', ') || 'personne';
              return (
                <div key={event.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-white">{event.name}</strong>
                        <StatusPill tone={event.status === 'started' ? 'ok' : 'warn'}>
                          {event.status === 'started' ? 'En cours' : 'Prévue'}
                        </StatusPill>
                      </div>
                      <p className="mt-1 break-words text-xs text-white/60">
                        🎮 {event.game} · 📅 {formattedDate} · 👥 {event.participants.length}/{event.maxSlots} — {players}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {event.status === 'pending' && (
                        <ActionButton
                          variant="success"
                          size="sm"
                          busy={busy === `start:${event.id}`}
                          disabled={busy !== null}
                          icon={<Play size={12} />}
                          onClick={() => void startEvent(event.id)}
                        >
                          Démarrer
                        </ActionButton>
                      )}
                      {event.status === 'started' && (
                        <ActionButton
                          variant="primary"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => setEndingId((cur) => (cur === event.id ? null : event.id))}
                        >
                          Clôturer
                        </ActionButton>
                      )}
                      <ActionButton variant="ghost" size="sm" disabled={busy !== null} aria-label="Modifier l’image" icon={<Image size={12} />} onClick={() => editImage(event)}>
                        Image
                      </ActionButton>
                      <ActionButton variant="danger" size="sm" busy={busy === `del:${event.id}`} disabled={busy !== null} aria-label="Supprimer la soirée" icon={<Trash2 size={12} />} onClick={() => requestDelete(event)}>
                        Supprimer
                      </ActionButton>
                    </div>
                  </div>
                  {endingId === event.id && (
                    <PartyEndForm event={event} busy={busy === `end:${event.id}`} onSubmit={(payload) => endEvent(event.id, payload)} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
