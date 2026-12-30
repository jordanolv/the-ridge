import { Monitor, RefreshCw, Smartphone } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import type { DiscordPreview, DiscordPreviewsView } from '../../../../../src/web/admin/discord-previews/discord-previews.types';
import { brandUrl } from '../../../lib/api';
import { useBranding } from '../../../lib/branding';
import { fetchDiscordPreviews, useAttachmentUrls } from '../../../lib/discord-previews-api';
import type { Session } from '../../../lib/session';
import { useResource } from '../../../lib/use-resource';
import { Card, CardTitle, Skeleton } from '../../ui';
import { ActionButton } from '../shared/AdminControls';
import { DiscordMessage, type PreviewDevice } from './DiscordMessage';

const DEVICES: { id: PreviewDevice; label: string; icon: typeof Monitor }[] = [
  { id: 'desktop', label: 'Bureau', icon: Monitor },
  { id: 'mobile', label: 'Mobile', icon: Smartphone },
];

function PreviewFrame({ session, view, preview, device }: { session: Session; view: DiscordPreviewsView; preview: DiscordPreview; device: PreviewDevice }) {
  const { displayName } = useBranding();
  const attachments = useMemo(() => preview.messages.flatMap(message => message.attachments), [preview]);
  const urls = useAttachmentUrls(session, attachments);
  const markdown = useMemo(() => ({ mentions: view.mentions, now: new Date(view.now) }), [view]);

  return (
    <div
      data-preview={preview.id}
      data-device={device}
      className={`mx-auto overflow-hidden bg-[#313338] font-[system-ui] ${device === 'mobile' ? 'w-[390px] max-w-full rounded-[28px] border-[6px] border-black/70' : 'w-full rounded-xl'}`}
    >
      <div className="flex h-12 items-center gap-2 border-b border-black/30 px-4 text-[15px] font-semibold text-[#f2f3f5]">
        <span className="text-xl text-[#80848e]">#</span>
        <span className="truncate">{preview.location}</span>
      </div>
      <div className="pb-4">
        {preview.messages.map((message, index) => (
          <DiscordMessage
            key={index}
            message={message}
            author={displayName}
            avatar={session.mode === 'preview' ? null : brandUrl('avatar')}
            context={{ markdown, attachments: urls, device }}
            continued={index > 0}
          />
        ))}
        {preview.messages.length === 0 && <p className="px-4 pt-4 text-sm text-[#949ba4]">Rien à afficher pour l’instant.</p>}
      </div>
    </div>
  );
}

export function DiscordPreviewsSection({ session }: { session: Session }) {
  const load = useCallback(() => fetchDiscordPreviews(session), [session]);
  const { resource, reload, pending } = useResource(load);
  const [selected, setSelected] = useState<string | null>(null);
  const [device, setDevice] = useState<PreviewDevice>('desktop');

  if (resource.status === 'loading') return <Skeleton className="h-96" />;
  if (resource.status === 'error') {
    return (
      <Card>
        <p className="text-sm text-white/70">Impossible de charger les aperçus.</p>
        <ActionButton onClick={reload} className="mt-3">Réessayer</ActionButton>
      </Card>
    );
  }

  const view = resource.data;
  const preview = view.previews.find(candidate => candidate.id === selected) ?? view.previews[0];

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle
          aside={
            <ActionButton onClick={reload} busy={pending} variant="ghost" size="sm" icon={<RefreshCw size={13} />}>
              Actualiser
            </ActionButton>
          }
        >
          Aperçus Discord
        </CardTitle>
        <p className="mb-4 text-sm text-white/60">
          Messages construits par les vrais modèles du bot, avec des données d’exemple. Rien n’est publié ni modifié sur Discord.
        </p>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Message">
          {view.previews.map(candidate => (
            <button
              key={candidate.id}
              type="button"
              role="tab"
              aria-selected={candidate.id === preview?.id}
              onClick={() => setSelected(candidate.id)}
              className={`rounded-full px-3 py-1.5 text-sm transition ${candidate.id === preview?.id ? 'bg-white/90 font-semibold text-black' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'}`}
            >
              {candidate.label}
            </button>
          ))}
        </div>
      </Card>

      {preview && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-sm text-white/65">
              <div className="font-semibold text-white">{preview.label}</div>
              <div>{preview.trigger} · {preview.location}</div>
            </div>
            <div className="flex gap-1 rounded-full bg-white/[0.06] p-1" role="group" aria-label="Affichage">
              {DEVICES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={device === id}
                  onClick={() => setDevice(id)}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${device === id ? 'bg-white/90 font-semibold text-black' : 'text-white/70 hover:text-white'}`}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
          </div>
          <PreviewFrame key={`${preview.id}-${device}`} session={session} view={view} preview={preview} device={device} />
        </Card>
      )}
    </div>
  );
}
