import { useEffect, useState } from 'react';
import type { GuildMeta, RlChannelReportView, RlForumPostView } from '../../../../../src/web/admin/admin-sections.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Field, Select } from '../shared/AdminControls';
import type { PromptState } from '../shared/AdminDialogs';

const CREATE_CHANNEL = '__create_channel__';
const CREATE_POST = '__create_post__';

interface RlChannelPickerProps {
  label: string;
  value: string | null;
  report: RlChannelReportView | null;
  meta: GuildMeta;
  api: AdminApi;
  onChange: (channelId: string | null) => void;
  onChannelCreated: (channel: { id: string; name: string }) => void;
  onPrompt: (prompt: PromptState) => void;
  onNotice: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function RlChannelPicker({ label, value, report, meta, api, onChange, onChannelCreated, onPrompt, onNotice }: RlChannelPickerProps) {
  const isForum = (id: string | null) => Boolean(id && meta.forums.some(forum => forum.id === id));
  const reportForumId = report?.kind === 'thread' && isForum(report.parentId) ? report.parentId : null;
  const looseThread = report?.kind === 'thread' && !reportForumId ? [{ id: report.id, name: report.name ?? report.id }] : [];

  const [selectedForum, setSelectedForum] = useState<string | null>(() => (isForum(value) ? value : reportForumId));
  const [posts, setPosts] = useState<RlForumPostView[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  useEffect(() => {
    if (isForum(value)) {
      setSelectedForum(value);
    } else if (reportForumId && value === report?.id) {
      setSelectedForum(reportForumId);
    } else if (!selectedForum || (value && meta.channels.some(channel => channel.id === value))) {
      setSelectedForum(null);
    }
  }, [value, report?.id, reportForumId, meta.channels, meta.forums]);

  useEffect(() => {
    if (!selectedForum) {
      setPosts([]);
      return;
    }
    let cancelled = false;
    setLoadingPosts(true);
    api
      .forumPosts(selectedForum)
      .then(list => {
        if (cancelled) return;
        const merged = [...list];
        if (report?.kind === 'thread' && report.parentId === selectedForum && !merged.some(post => post.id === report.id)) {
          merged.push({ id: report.id, name: report.name ?? report.id, archived: report.archived });
        }
        setPosts(merged);
      })
      .catch(error => {
        if (!cancelled) onNotice('error', errorText(error));
      })
      .finally(() => {
        if (!cancelled) setLoadingPosts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, selectedForum, report?.id, report?.parentId, report?.kind, report?.name, report?.archived, onNotice]);

  const primaryValue = selectedForum ?? value ?? '';
  const selectedPostValue = selectedForum && value !== selectedForum ? value ?? '' : '';

  const handlePrimaryChange = (next: string) => {
    if (next === CREATE_CHANNEL) {
      onPrompt({
        title: 'Créer un salon textuel',
        label: 'Nom du nouveau salon',
        placeholder: 'rocket-league',
        confirmLabel: 'Créer le salon',
        onSubmit: async name => {
          try {
            const created = await api.createChannel(name, 'text');
            onChannelCreated(created);
            setSelectedForum(null);
            onChange(created.id);
            onNotice('success', `Salon #${created.name} créé — pense à enregistrer.`);
          } catch (error) {
            onNotice('error', errorText(error));
          }
        },
      });
      return;
    }
    if (isForum(next)) {
      setSelectedForum(next);
      onChange(next);
      return;
    }
    setSelectedForum(null);
    onChange(next || null);
  };

  const handlePostChange = (next: string) => {
    if (!selectedForum) return;
    if (next === CREATE_POST) {
      const forumId = selectedForum;
      onPrompt({
        title: 'Créer un post de forum',
        label: 'Titre du nouveau post',
        defaultValue: '🚀 Rocket League',
        confirmLabel: 'Créer le post',
        onSubmit: async title => {
          try {
            const created = await api.createForumPost(forumId, title);
            setPosts(current => [...current, created]);
            onChange(created.id);
            onNotice('success', `Post « ${created.name} » créé — pense à enregistrer.`);
          } catch (error) {
            onNotice('error', errorText(error));
          }
        },
      });
      return;
    }
    onChange(next || selectedForum);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Field label={label}>
        <Select value={primaryValue} onChange={event => handlePrimaryChange(event.target.value)}>
          <option value="">— aucun —</option>
          <optgroup label="Salons">
            {meta.channels.map(channel => (
              <option key={channel.id} value={channel.id}>
                #{channel.name}
              </option>
            ))}
            {looseThread.map(thread => (
              <option key={thread.id} value={thread.id}>
                🧵 {thread.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Forums (puis choisir un post)">
            {meta.forums.map(forum => (
              <option key={forum.id} value={forum.id}>
                🗂️ {forum.name}
              </option>
            ))}
          </optgroup>
          <option value={CREATE_CHANNEL}>➕ Créer un channel…</option>
        </Select>
      </Field>

      {selectedForum && (
        <Field label="Post du forum">
          <Select value={selectedPostValue} disabled={loadingPosts} onChange={event => handlePostChange(event.target.value)}>
            <option value="">{loadingPosts ? 'Chargement…' : '— choisir un post —'}</option>
            {posts.map(post => (
              <option key={post.id} value={post.id}>
                {post.name}
                {post.archived ? ' (archivé)' : ''}
              </option>
            ))}
            <option value={CREATE_POST}>➕ Créer un post…</option>
          </Select>
        </Field>
      )}

      {report?.problem && <p className="text-xs text-rose-300">⚠️ {report.problem}</p>}
      {!report?.problem && report?.archived && <p className="text-xs text-white/50">Post archivé : le bot le rouvrira au prochain message.</p>}
    </div>
  );
}
