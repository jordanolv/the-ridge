import { FolderKanban, Gamepad2, Wand2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminGameForumView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, type NoticeTone } from '../shared/AdminControls';
import { ChannelSelect } from '../shared/ChannelSelect';

const NOTIF_KEYS = ['quiz', 'bingo', 'justePrix', 'avalanche', 'enigme'] as const;

export function GameForumCard({
  api,
  forum,
  meta,
  onReload,
  onRequestCreateChannel,
  notify,
}: {
  api: AdminApi;
  forum: AdminGameForumView;
  meta: GuildMeta;
  onReload: () => Promise<void>;
  onRequestCreateChannel: (type: CreatableChannelType, onCreated: (id: string) => void) => void;
  notify: (tone: NoticeTone, text: string) => void;
}) {
  const [forumId, setForumId] = useState<string | null>(forum.forumChannelId);
  const [announceId, setAnnounceId] = useState<string | null>(forum.announceChannelId);
  const [scheduleId, setScheduleId] = useState<string | null>(forum.scheduleChannelId);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForumId(forum.forumChannelId);
    setAnnounceId(forum.announceChannelId);
    setScheduleId(forum.scheduleChannelId);
  }, [forum]);

  const hubMode = Boolean(forum.hubChannelId);

  const setup = async () => {
    setBusy(true);
    try {
      await api.setupGameForum({
        forumChannelId: hubMode ? null : forumId,
        announceChannelId: announceId,
        scheduleChannelId: scheduleId,
      });
      await onReload();
      notify('success', hubMode ? 'Annonces et planning mis à jour.' : 'Forum des jeux prêt.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const allRolesPresent = NOTIF_KEYS.every((key) => forum.pingRoleNames?.[key]);

  const announceStatus = (
    <>
      <span>
        {allRolesPresent
          ? `🔔 Rôles notif : ${NOTIF_KEYS.map((k) => `@${forum.pingRoleNames[k]}`).join(', ')}`
          : '⚠️ rôles notif manquants'}
      </span>
      <span>{forum.announceChannelName ? `📣 Annonces : #${forum.announceChannelName}` : '📣 Annonces : désactivées'}</span>
      <span>{forum.scheduleChannelName ? `📅 Planning : #${forum.scheduleChannelName}` : '📅 Planning : désactivé'}</span>
    </>
  );

  return (
    <Card delay={160}>
      <CardTitle icon={hubMode ? <Gamepad2 size={16} /> : <FolderKanban size={16} />}>
        {hubMode ? 'Salon des jeux, annonces et notifications' : 'Forum, annonces et notifications'}
      </CardTitle>

      <p className="text-sm text-white/60">
        {hubMode
          ? 'Tous les jeux se jouent dans le salon unique. Les annonces, le planning hebdo et les rôles de notification se règlent ici ; aucun forum n’est créé. Les membres choisissent leurs pings avec le bouton « 🔔 Notifications » du panneau du salon.'
          : 'Un post permanent par jeu (Quiz, Bingo, Juste Prix, Avalanche, Énigme, Arcade). Chaque post notifiable porte une réaction 🔔 pour gérer le rôle de notification.'}
      </p>

      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs text-white/75">
        {hubMode ? (
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            <span>Salon des jeux : <strong className="text-white">#{forum.hubChannelName ?? '?'}</strong></span>
            {announceStatus}
          </div>
        ) : !forum.forumChannelId ? (
          <span>Rien n’est configuré — clique sur « Tout créer » pour fabriquer le forum, les rôles et les posts.</span>
        ) : (
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            <span>Forum : <strong className="text-white">{forum.forumName ?? '?'}</strong></span>
            <span>{forum.quizThreadName ? `❓ ${forum.quizThreadName}` : '⚠️ post quiz manquant'}</span>
            <span>{forum.bingoThreadName ? `🎯 ${forum.bingoThreadName}` : '⚠️ post bingo manquant'}</span>
            <span>{forum.arcadeThreadName ? `🕹️ ${forum.arcadeThreadName}` : '⚠️ post arcade manquant'}</span>
            <span>{forum.justePrixThreadName ? `💰 ${forum.justePrixThreadName}` : '⚠️ post Juste Prix manquant'}</span>
            <span>{forum.avalancheThreadName ? `🏔️ ${forum.avalancheThreadName}` : '⚠️ post Avalanche manquant'}</span>
            <span>{forum.enigmeThreadName ? `🧩 ${forum.enigmeThreadName}` : '⚠️ post Énigme manquant'}</span>
            {announceStatus}
          </div>
        )}
      </div>

      <div className={`mt-4 grid gap-3 ${hubMode ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
        {!hubMode && (
          <ChannelSelect
            label="Channel forum (vide = créé par le bot)"
            options={meta.forums}
            value={forumId}
            prefix="🗂️ "
            createType="forum"
            onChange={setForumId}
            onRequestCreate={onRequestCreateChannel}
          />
        )}
        <ChannelSelect
          label="Channel d’annonces (général)"
          options={meta.channels}
          value={announceId}
          createType="text"
          onChange={setAnnounceId}
          onRequestCreate={onRequestCreateChannel}
        />
        <ChannelSelect
          label="Channel du planning hebdo (vide = annonces)"
          options={meta.channels}
          value={scheduleId}
          createType="text"
          onChange={setScheduleId}
          onRequestCreate={onRequestCreateChannel}
        />
      </div>

      <div className="mt-4">
        <ActionButton variant="success" busy={busy} icon={<Wand2 size={15} />} onClick={() => void setup()}>
          {hubMode || forum.forumChannelId ? 'Mettre à jour' : 'Tout créer'}
        </ActionButton>
      </div>
    </Card>
  );
}
