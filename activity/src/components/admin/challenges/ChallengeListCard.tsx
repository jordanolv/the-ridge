import { BarChart3, Flag, Pencil, RefreshCw, Rocket, Square, Trash2 } from 'lucide-react';
import type { ChallengeListItem } from '../../../../../src/web/admin/admin-sections.types';
import { Card, CardTitle } from '../../ui';
import { ActionButton, StatusPill } from '../shared/AdminControls';
import { CH_STATUS, formatMeasure, formatTargetSummary } from './challenges.helpers';

interface ChallengeListCardProps {
  challenges: ChallengeListItem[];
  activeId: string | null;
  busyId: string | null;
  onRefresh: () => void;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onPublish: (item: ChallengeListItem) => void;
  onClose: (item: ChallengeListItem) => void;
  onDelete: (item: ChallengeListItem) => void;
}

export function ChallengeListCard({ challenges, activeId, busyId, onRefresh, onOpen, onEdit, onPublish, onClose, onDelete }: ChallengeListCardProps) {
  return (
    <Card delay={40}>
      <CardTitle
        icon={<Flag size={16} />}
        aside={
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Actualiser les défis"
            className="rounded-lg p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <RefreshCw size={14} />
          </button>
        }
      >
        Challenges ({challenges.length})
      </CardTitle>

      <p className="mb-4 text-sm text-white/60">
        Relais quotidien : un fil par défi dans #challenges (réutilisé, ou créé s’il n’existe pas). Les preuves se valident ici ou directement dans le fil Discord, dans l’ordre de dépôt.
      </p>

      {challenges.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/12 py-6 text-center text-sm text-white/50">Aucun défi pour l’instant.</p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {challenges.map(item => {
            const status = CH_STATUS[item.status];
            const isBusy = busyId === item.id;
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 transition ${
                  activeId === item.id ? 'border-glow-violet/45 bg-glow-violet/[0.08]' : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="truncate text-sm font-bold text-white">{item.title}</strong>
                      <StatusPill tone={status.tone}>{status.label}</StatusPill>
                    </div>
                    <p className="mt-1 text-xs text-white/60">
                      {formatTargetSummary(item)} · 🔥 série {item.state.streak} · 🏆 record {formatMeasure(item.state.recordTarget, item.unit)} · 🙌 {item.contributions} palier(s)
                      {item.channel ? ` · ${item.channel}` : ''}
                    </p>
                    {item.lastError && <p className="mt-1 text-xs text-rose-300">⚠️ {item.lastError}</p>}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <ActionButton size="sm" variant="primary" disabled={isBusy} icon={<BarChart3 size={13} />} onClick={() => onOpen(item.id)}>
                      Suivi
                    </ActionButton>
                    {item.status !== 'closed' && (
                      <ActionButton size="sm" variant="ghost" disabled={isBusy} icon={<Pencil size={13} />} onClick={() => onEdit(item.id)}>
                        Modifier
                      </ActionButton>
                    )}
                    {(item.status === 'draft' || item.status === 'publishing') && (
                      <ActionButton size="sm" variant="success" busy={isBusy} icon={<Rocket size={13} />} onClick={() => onPublish(item)}>
                        Publier
                      </ActionButton>
                    )}
                    {item.status === 'published' && (
                      <ActionButton size="sm" variant="danger" busy={isBusy} icon={<Square size={12} />} onClick={() => onClose(item)}>
                        Terminer
                      </ActionButton>
                    )}
                    {item.status === 'draft' && (
                      <ActionButton size="sm" variant="danger" busy={isBusy} aria-label={`Supprimer ${item.title}`} icon={<Trash2 size={13} />} onClick={() => onDelete(item)} />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
