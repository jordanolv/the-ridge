import { ChevronDown, ExternalLink, ImageOff } from 'lucide-react';
import { useState } from 'react';
import type { DiscordPreviewMessage } from '../../../../../src/web/admin/discord-previews/discord-previews.types';
import type { MarkdownContext } from './discord-markdown';
import { DiscordMarkdown } from './DiscordMarkdown';

export type PreviewDevice = 'desktop' | 'mobile';

interface Media {
  url: string;
}

interface ComponentJson {
  type: number;
  content?: string;
  accent_color?: number | null;
  components?: ComponentJson[];
  accessory?: ComponentJson;
  items?: { media: Media; description?: string | null }[];
  media?: Media;
  description?: string | null;
  divider?: boolean;
  spacing?: number;
  style?: number;
  label?: string;
  placeholder?: string;
  emoji?: { name?: string | null; id?: string | null } | null;
  disabled?: boolean;
}

interface EmbedJson {
  author?: { name: string };
  title?: string;
  description?: string;
  color?: number;
  image?: Media;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
}

interface RenderContext {
  markdown: MarkdownContext;
  attachments: Record<string, string>;
  device: PreviewDevice;
}

const BUTTON_STYLES: Record<number, string> = {
  1: 'bg-[#5865f2] hover:bg-[#4752c4]',
  2: 'bg-[#4e5058] hover:bg-[#6d6f78]',
  3: 'bg-[#248046] hover:bg-[#1a6334]',
  4: 'bg-[#da373c] hover:bg-[#a12828]',
  5: 'bg-[#4e5058] hover:bg-[#6d6f78]',
};

const hexColor = (color: number | null | undefined) => (color == null ? undefined : `#${color.toString(16).padStart(6, '0')}`);

function Attachment({ url, description, context, className }: { url: string; description?: string | null; context: RenderContext; className: string }) {
  const name = url.startsWith('attachment://') ? url.slice('attachment://'.length) : null;
  const source = name ? context.attachments[name] : undefined;
  if (!source) {
    return (
      <div className={`flex aspect-[10/3] items-center justify-center gap-2 bg-[#1e1f22] text-xs text-[#949ba4] ${className}`}>
        <ImageOff size={16} /> {name ? 'Image en cours de chargement' : 'Image externe, non affichée dans l’aperçu'}
      </div>
    );
  }
  return <img src={source} alt={description ?? ''} data-attachment={name} className={`block w-full ${className}`} />;
}

function Button({ button }: { button: ComponentJson }) {
  const emoji = button.emoji?.id ? `:${button.emoji.name}:` : button.emoji?.name;
  return (
    <span
      className={`inline-flex h-8 min-w-[60px] items-center justify-center gap-1.5 rounded-lg px-4 text-[14px] font-medium text-white ${BUTTON_STYLES[button.style ?? 2]} ${button.disabled ? 'opacity-50' : ''}`}
    >
      {emoji && <span>{emoji}</span>}
      {button.label && <span className="truncate">{button.label}</span>}
      {button.style === 5 && <ExternalLink size={14} />}
    </span>
  );
}

function SelectMenu({ menu }: { menu: ComponentJson }) {
  return (
    <span data-select className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[#1e1f22] bg-[#1e1f22] px-3 text-[14px] text-[#b5bac1]">
      <span className="truncate">{menu.placeholder ?? ''}</span>
      <ChevronDown size={18} className="shrink-0" />
    </span>
  );
}

function Component({ component, context }: { component: ComponentJson; context: RenderContext }) {
  switch (component.type) {
    case 1:
      return (
        <div className="flex flex-wrap gap-2">
          {(component.components ?? []).map((child, index) => (child.type === 3 ? <SelectMenu key={index} menu={child} /> : <Button key={index} button={child} />))}
        </div>
      );
    case 9:
      return (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            {(component.components ?? []).map((child, index) => (
              <Component key={index} component={child} context={context} />
            ))}
          </div>
          {component.accessory?.type === 11 && component.accessory.media ? (
            <Attachment url={component.accessory.media.url} description={component.accessory.description} context={context} className="!w-[85px] rounded-lg" />
          ) : component.accessory ? (
            <Button button={component.accessory} />
          ) : null}
        </div>
      );
    case 10:
      return <DiscordMarkdown content={component.content ?? ''} context={context.markdown} />;
    case 12:
      return (
        <div className="grid gap-1 overflow-hidden rounded-lg" data-gallery>
          {(component.items ?? []).map((item, index) => (
            <Attachment key={index} url={item.media.url} description={item.description} context={context} className="" />
          ))}
        </div>
      );
    case 14:
      return (
        <div className={component.spacing === 2 ? 'py-2' : 'py-0.5'}>
          {component.divider !== false ? <div className="h-px bg-[#4e5058]/60" /> : <div className="h-px" />}
        </div>
      );
    case 17:
      return (
        <div
          data-container
          className={`overflow-hidden rounded-lg border border-white/[0.06] bg-[#2b2d31] ${context.device === 'desktop' ? 'max-w-[600px]' : ''}`}
          style={{ borderLeft: component.accent_color != null ? `4px solid ${hexColor(component.accent_color)}` : undefined }}
        >
          <div className="space-y-2 p-4">
            {(component.components ?? []).map((child, index) => (
              <Component key={index} component={child} context={context} />
            ))}
          </div>
        </div>
      );
    default:
      return null;
  }
}

function Embed({ embed, context }: { embed: EmbedJson; context: RenderContext }) {
  const onlyImage = embed.image && !embed.title && !embed.description;
  return (
    <div
      data-embed
      className={`grid gap-2 rounded-[4px] bg-[#2b2d31] ${onlyImage ? 'p-3' : 'py-2 pl-3 pr-4 pb-4'} ${context.device === 'desktop' ? 'max-w-[520px]' : ''}`}
      style={{ borderLeft: `4px solid ${hexColor(embed.color) ?? '#1e1f22'}` }}
    >
      {embed.author && <div className="mt-1 text-[14px] font-semibold text-[#f2f3f5]">{embed.author.name}</div>}
      {embed.title && <div className="mt-1 text-[16px] font-semibold text-[#f2f3f5]">{embed.title}</div>}
      {embed.description && <div className="text-[14px]"><DiscordMarkdown content={embed.description} context={context.markdown} /></div>}
      {(embed.fields ?? []).map((field, index) => (
        <div key={index} className="text-[14px]">
          <div className="font-semibold text-[#f2f3f5]">{field.name}</div>
          <DiscordMarkdown content={field.value} context={context.markdown} />
        </div>
      ))}
      {embed.image && <Attachment url={embed.image.url} context={context} className="max-w-[400px] rounded-[4px]" />}
      {embed.footer && <div className="text-[12px] text-[#949ba4]">{embed.footer.text}</div>}
    </div>
  );
}

export function DiscordMessage({
  message,
  author,
  avatar,
  context,
  continued,
}: {
  message: DiscordPreviewMessage;
  author: string;
  avatar: string | null;
  context: RenderContext;
  continued: boolean;
}) {
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(context.markdown.now);
  const avatarSize = context.device === 'desktop' ? 'size-10' : 'size-9';
  const [avatarFailed, setAvatarFailed] = useState(false);
  return (
    <div data-message className={`flex gap-3 px-4 ${continued ? 'pt-1' : 'pt-4'} hover:bg-black/[0.06]`}>
      <div className={`${avatarSize} shrink-0`}>
        {!continued && (
          <div className={`${avatarSize} flex items-center justify-center overflow-hidden rounded-full bg-[#5865f2] text-sm font-bold text-white`}>
            {avatar && !avatarFailed ? <img src={avatar} alt="" onError={() => setAvatarFailed(true)} className="size-full object-cover" /> : author.charAt(0)}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2 pb-1">
        {!continued && (
          <div className="flex items-center gap-1.5 leading-[1.375]">
            <span className="text-[15px] font-medium text-[#f2f3f5]">{author}</span>
            <span className="rounded-[3px] bg-[#5865f2] px-1 text-[10px] font-semibold leading-[15px] text-white">APP</span>
            <span className="ml-1 text-[12px] text-[#949ba4]">Aujourd’hui à {time}</span>
          </div>
        )}
        {message.componentsV2
          ? (message.components as ComponentJson[]).map((component, index) => <Component key={index} component={component} context={context} />)
          : (
            <>
              {(message.embeds as EmbedJson[]).map((embed, index) => (
                <Embed key={index} embed={embed} context={context} />
              ))}
              {(message.components as ComponentJson[]).map((component, index) => (
                <Component key={index} component={component} context={context} />
              ))}
            </>
          )}
      </div>
    </div>
  );
}
