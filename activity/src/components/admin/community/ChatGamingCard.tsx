import { Gamepad, Plus, Power, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminChatGamingItem, AdminChatGamingView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, Field, Input, StatusPill, type NoticeTone } from '../shared/AdminControls';
import type { ConfirmState } from '../shared/AdminDialogs';
import { ChannelSelect } from '../shared/ChannelSelect';

function EditableGameRow({
  game,
  busy,
  onSave,
  onDelete,
}: {
  game: AdminChatGamingItem;
  busy: boolean;
  onSave: (patch: { name: string; description: string; color: string; image: string }) => Promise<void>;
  onDelete: () => void;
}) {
  const [name, setName] = useState(game.name);
  const [color, setColor] = useState(game.color && /^#[0-9a-fA-F]{6}$/.test(game.color) ? game.color : '#5865f2');
  const [image, setImage] = useState(game.image ?? '');
  const [description, setDescription] = useState(game.description ?? '');

  useEffect(() => {
    setName(game.name);
    setColor(game.color && /^#[0-9a-fA-F]{6}$/.test(game.color) ? game.color : '#5865f2');
    setImage(game.image ?? '');
    setDescription(game.description ?? '');
  }, [game]);

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Nom">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Couleur">
          <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 !p-1" />
        </Field>
        <Field label="Image (URL)">
          <Input value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://…" />
        </Field>
        <Field label="Description">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton variant="primary" size="sm" busy={busy} icon={<Save size={13} />} onClick={() => void onSave({ name, description, color, image })}>
          Enregistrer
        </ActionButton>
        <ActionButton variant="danger" size="sm" disabled={busy} icon={<Trash2 size={13} />} onClick={onDelete}>
          Supprimer
        </ActionButton>
      </div>
    </div>
  );
}

export function ChatGamingCard({
  api,
  chatGaming,
  meta,
  onReload,
  onRequestCreateChannel,
  notify,
  onConfirm,
}: {
  api: AdminApi;
  chatGaming: AdminChatGamingView;
  meta: GuildMeta;
  onReload: () => Promise<void>;
  onRequestCreateChannel: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  notify: (tone: NoticeTone, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [channelId, setChannelId] = useState<string | null>(chatGaming.channelId);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#5865f2');
  const [image, setImage] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setChannelId(chatGaming.channelId);
  }, [chatGaming]);

  const toggle = async () => {
    setBusy('toggle');
    try {
      await api.saveFeatureConfig('chat-gaming', { enabled: !chatGaming.enabled });
      await onReload();
      notify('success', !chatGaming.enabled ? 'Chat Gaming activé.' : 'Chat Gaming désactivé.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const saveConfig = async () => {
    setBusy('config');
    try {
      await api.saveFeatureConfig('chat-gaming', { channelId });
      await onReload();
      notify('success', 'Configuration Chat Gaming enregistrée.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const createGame = async () => {
    setBusy('create');
    try {
      await api.createChatGamingGame({ name, description, color, image });
      setName('');
      setDescription('');
      setImage('');
      await onReload();
      notify('success', 'Jeu Chat Gaming créé.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const updateGame = async (id: string, patch: { name: string; description: string; color: string; image: string }) => {
    setBusy(`save:${id}`);
    try {
      await api.updateChatGamingGame(id, patch);
      await onReload();
      notify('success', 'Jeu mis à jour.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestDelete = (game: AdminChatGamingItem) => {
    onConfirm({
      title: `Supprimer le jeu « ${game.name} » ?`,
      message: 'Son contenu Discord associé sera nettoyé.',
      confirmLabel: 'Supprimer',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(`del:${game.id}`);
        try {
          await api.deleteChatGamingGame(game.id);
          await onReload();
          notify('success', 'Jeu supprimé.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  return (
    <Card delay={80}>
      <CardTitle
        icon={<Gamepad size={16} />}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={chatGaming.enabled ? 'ok' : 'off'}>{chatGaming.enabled ? 'Activé' : 'Désactivé'}</StatusPill>
            <ActionButton variant="ghost" size="sm" busy={busy === 'toggle'} disabled={busy !== null} icon={<Power size={13} />} onClick={() => void toggle()}>
              {chatGaming.enabled ? 'Désactiver' : 'Activer'}
            </ActionButton>
          </div>
        }
      >
        Chat Gaming
      </CardTitle>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <ChannelSelect
          label="Forum des jeux"
          options={meta.forums}
          value={channelId}
          prefix="🗂️ "
          createType="forum"
          onChange={setChannelId}
          onRequestCreate={onRequestCreateChannel}
        />
        <ActionButton variant="primary" size="sm" busy={busy === 'config'} disabled={busy !== null} icon={<Save size={13} />} onClick={() => void saveConfig()}>
          Enregistrer
        </ActionButton>
      </div>

      <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
        <strong className="text-sm">Nouveau jeu</strong>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <Field label="Nom *">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom du jeu" />
          </Field>
          <Field label="Couleur">
            <Input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 !p-1" />
          </Field>
          <Field label="Image (URL)">
            <Input value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="Description">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
        <div className="mt-3">
          <ActionButton variant="success" size="sm" busy={busy === 'create'} disabled={busy !== null} icon={<Plus size={14} />} onClick={() => void createGame()}>
            Créer le jeu
          </ActionButton>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3">
        <strong className="text-sm">Jeux configurés ({chatGaming.games.length})</strong>
        {chatGaming.games.length === 0 ? (
          <p className="text-xs text-white/50">Aucun jeu configuré.</p>
        ) : (
          chatGaming.games.map((game) => (
            <EditableGameRow
              key={game.id}
              game={game}
              busy={busy === `save:${game.id}` || busy === `del:${game.id}`}
              onSave={(patch) => updateGame(game.id, patch)}
              onDelete={() => requestDelete(game)}
            />
          ))
        )}
      </div>
    </Card>
  );
}
