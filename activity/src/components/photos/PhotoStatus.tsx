import { CircleCheck, CircleX, Clock, ImageOff } from 'lucide-react';
import type { MemberPhotosStatus } from '../../../../src/features/member-photos/member-photos.types';
import { Badge } from '../ui';

const STATUS: Record<MemberPhotosStatus, { label: string; icon: typeof Clock; className: string }> = {
  empty: { label: 'Aucune photo', icon: ImageOff, className: 'text-white/60' },
  incomplete: { label: 'Ajoute au moins 2 photos', icon: Clock, className: 'border-amber-300/30 bg-amber-300/10 text-amber-200' },
  pending: { label: 'En attente de validation', icon: Clock, className: 'border-sky-300/30 bg-sky-300/10 text-sky-200' },
  approved: { label: 'Validées', icon: CircleCheck, className: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200' },
  rejected: { label: 'Refusées : remplace-les', icon: CircleX, className: 'border-rose-300/30 bg-rose-300/10 text-rose-200' },
};

export function PhotoStatusBadge({ status }: { status: MemberPhotosStatus }) {
  const { label, icon: Icon, className } = STATUS[status];
  return (
    <Badge className={className}>
      <Icon size={12} /> <span data-testid="photo-status">{label}</span>
    </Badge>
  );
}
