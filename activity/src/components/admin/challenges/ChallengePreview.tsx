import type { ReactNode } from 'react';
import type { MessageView } from '../../../../../src/features/challenges/challenge.types';
import type { ChallengePreviewView, NamedOption } from '../../../../../src/web/admin/admin-sections.types';

const INLINE_TOKEN = /(\*\*.+?\*\*|<@!?\w+>|<#\w+>|<@&\d+>)/g;

function renderInline(line: string, roles: NamedOption[]): ReactNode[] {
  return line.split(INLINE_TOKEN).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={index} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const roleMatch = part.match(/^<@&(\d+)>$/);
    if (roleMatch) {
      const roleName = roles.find(role => role.id === roleMatch[1])?.name ?? 'rôle';
      return (
        <span key={index} className="text-indigo-300">
          @{roleName}
        </span>
      );
    }
    const userMatch = part.match(/^<@!?(\w+)>$/);
    if (userMatch) {
      return (
        <span key={index} className="text-indigo-300">
          @{userMatch[1]}
        </span>
      );
    }
    const channelMatch = part.match(/^<#(\w+)>$/);
    if (channelMatch) {
      return (
        <span key={index} className="text-indigo-300">
          #{channelMatch[1]}
        </span>
      );
    }
    return part;
  });
}

export function ChallengeMarkdown({ text, roles }: { text: string; roles: NamedOption[] }) {
  return (
    <div className="flex flex-col gap-1 text-sm text-white/80">
      {text.split('\n').map((line, index) => {
        if (line.startsWith('## ') || line.startsWith('### ')) {
          return (
            <div key={index} className="text-sm font-bold text-white">
              {renderInline(line.replace(/^#+ /, ''), roles)}
            </div>
          );
        }
        if (line.startsWith('-# ')) {
          return (
            <div key={index} className="text-xs text-white/50">
              {renderInline(line.slice(3), roles)}
            </div>
          );
        }
        if (line === '') return <div key={index} className="h-1" />;
        return <div key={index}>{renderInline(line, roles)}</div>;
      })}
    </div>
  );
}

function DiscordMessageCard({ view, label, roles }: { view: MessageView; label: string; roles: NamedOption[] }) {
  const accent = `#${Number(view.accent).toString(16).padStart(6, '0')}`;
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-xs font-medium text-white/55">{label}</p>
      <div className="rounded-xl border border-white/10 border-l-4 bg-night-900/90 p-3.5" style={{ borderLeftColor: accent }}>
        <div className="flex flex-col gap-2.5 divide-y divide-white/10">
          {view.blocks.map((block, index) => (
            <div key={index} className={index > 0 ? 'pt-2.5' : ''}>
              <ChallengeMarkdown text={block} roles={roles} />
            </div>
          ))}
        </div>
        {view.buttons.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {view.buttons.map(button => (
              <span
                key={button.id}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  button.style === 'success' ? 'bg-emerald-500/25 text-emerald-200' : 'bg-rose-500/25 text-rose-200'
                }`}
              >
                {button.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ChallengePreview({ preview, roles }: { preview: ChallengePreviewView; roles: NamedOption[] }) {
  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <h4 className="text-sm font-bold text-white">Aperçu Discord</h4>
      <div className="mt-2">
        <ChallengeMarkdown text={preview.plan} roles={roles} />
      </div>
      <DiscordMessageCard view={preview.header} label="Entête du défi, dans #challenges" roles={roles} />
      <DiscordMessageCard view={preview.proofCard} label="Réponse du bot sous une preuve déposée dans le fil" roles={roles} />
      <DiscordMessageCard view={preview.recap} label="Récap quotidien (exemple après un premier palier)" roles={roles} />
      {preview.milestoneRecap && (
        <DiscordMessageCard view={preview.milestoneRecap} label="Récap qui annonce un palier de récompense atteint (exemple)" roles={roles} />
      )}
      {preview.finalRecap && (
        <DiscordMessageCard view={preview.finalRecap} label="Récap final, une fois la cible finale validée — le défi se clôt ensuite" roles={roles} />
      )}
    </div>
  );
}
