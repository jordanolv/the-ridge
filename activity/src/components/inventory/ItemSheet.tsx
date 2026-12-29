import { ArrowRight, Loader2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { ActivityUser } from '../../../../src/features/activity/activity.types';
import type { ColorRoleState, EquipThemeFailure, InventoryTheme } from '../../../../src/features/activity/inventory.types';
import { PEAK_HUNTERS_VIEW_ID } from '../../../../src/features/activity/views/peak-hunters.view';
import { useBranding } from '../../lib/branding';
import { formatDate, formatNumber, plural } from '../../lib/format';
import { equipTheme } from '../../lib/inventory-api';
import type { Session } from '../../lib/session';
import { hasView } from '../../views/registry';
import type { Navigate } from '../../views/view';
import { ProgressBar } from '../ui';
import { ColorRoleEditor } from './ColorRoleEditor';
import { itemVisual, roleGradient } from './item-visuals';
import { TIERS, remainingLabel, type LockerItem } from './locker';
import { tintedBackground } from './Slot';
import { ThemePreview } from './ThemePreview';

const EQUIP_FAILURES: Record<EquipThemeFailure, string> = {
  'unknown-theme': 'Ce thème n’est plus disponible.',
  'not-owned': 'Tu ne possèdes plus ce thème. Il est disponible dans la Boutique.',
  'no-account': 'Ton compte doit exister sur le serveur avant de choisir un thème.',
  'not-member': 'Tu dois être membre du serveur pour modifier ton thème /me.',
};

type Feedback = { kind: 'ok' | 'error'; text: string };

function ActionButton({
  children,
  onClick,
  busy = false,
  disabled = false,
  secondary = false,
}: {
  children: ReactNode;
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:opacity-50 ${
        secondary
          ? 'border border-white/15 text-white/85 hover:bg-white/10'
          : 'bg-gradient-to-r from-glow-violet to-glow-cyan text-night-950 hover:brightness-110'
      }`}
    >
      {busy && <Loader2 size={15} className="animate-spin" />}
      {children}
    </button>
  );
}

function FeedbackLine({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  return (
    <p
      role={feedback.kind === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-3 py-2 text-xs ${
        feedback.kind === 'ok' ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200' : 'border-rose-400/25 bg-rose-400/10 text-rose-200'
      }`}
    >
      {feedback.text}
    </p>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] px-3 py-2 text-sm">
      <span className="text-white/55">{label}</span>
      <span className="font-bold tabular-nums">{value}</span>
    </div>
  );
}

function ThemeDetails({
  theme,
  defaultThemeId,
  session,
  user,
  canShop,
  onEquipped,
  onNavigate,
}: {
  theme: InventoryTheme;
  defaultThemeId: string;
  session: Session;
  user: ActivityUser;
  canShop: boolean;
  onEquipped: (activeId: string) => void;
  onNavigate: Navigate;
}) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  async function equip(themeId: string, success: string) {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const result = await equipTheme(session, themeId);
      if (result.ok) {
        onEquipped(result.activeThemeId);
        setFeedback({ kind: 'ok', text: success });
      } else {
        setFeedback({ kind: 'error', text: EQUIP_FAILURES[result.reason] });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Impossible de changer le thème pour le moment.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <ThemePreview session={session} theme={theme} user={user} />
      {theme.expiresAt && <Stat label="Actif jusqu’au" value={formatDate(theme.expiresAt)} />}
      {theme.forever && <Stat label="Durée" value="À vie" />}
      <FeedbackLine feedback={feedback} />
      <div className="flex gap-2">
        {theme.isDefault ? (
          canShop && (
            <ActionButton onClick={() => onNavigate('shop')}>
              Voir les thèmes <ArrowRight size={15} />
            </ActionButton>
          )
        ) : theme.equipped ? (
          <ActionButton secondary busy={saving} onClick={() => void equip(defaultThemeId, 'Design 2027 remis sur /me et /rl.')}>
            Retirer
          </ActionButton>
        ) : (
          <ActionButton busy={saving} onClick={() => void equip(theme.id, `« ${theme.label} » équipé sur /me et /rl.`)}>
            Équiper
          </ActionButton>
        )}
      </div>
    </>
  );
}

function ColorRoleDetails({
  colorRole,
  session,
  user,
  canShop,
  onUpdated,
  onNavigate,
}: {
  colorRole: ColorRoleState;
  session: Session;
  user: ActivityUser;
  canShop: boolean;
  onUpdated: (next: ColorRoleState) => void;
  onNavigate: Navigate;
}) {
  if (!colorRole.active) {
    return (
      <>
        <p className="text-sm text-white/60">Ton pseudo garde sa couleur par défaut.</p>
        {canShop && (
          <div className="flex">
            <ActionButton onClick={() => onNavigate('shop')}>
              Voir dans la Boutique <ArrowRight size={15} />
            </ActionButton>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Couleur" value={<span className="inline-block h-4 w-8 rounded-full border border-white/30" style={{ background: roleGradient(colorRole) }} />} />
        {colorRole.expiresAt && <Stat label="Reste" value={remainingLabel(colorRole.expiresAt)} />}
      </div>
      <ColorRoleEditor session={session} user={user} colorRole={colorRole} onUpdated={onUpdated} />
    </>
  );
}

function ItemDetails(props: ItemSheetProps & { canShop: boolean }) {
  const { item, onNavigate, canShop } = props;
  const { currencyName, currencySymbol } = useBranding();

  switch (item.kind) {
    case 'pack':
      return (
        <>
          <p className="text-sm text-white/65">Des sommets {TIERS[item.tier].label} à ajouter à ta collection.</p>
          <Stat label="En stock" value={`×${formatNumber(item.count)}`} />
          <div className="flex">
            <ActionButton onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID, { section: 'packs' })}>Ouvrir</ActionButton>
          </div>
        </>
      );
    case 'ticket':
      return (
        <>
          <p className="text-sm text-white/65">Un départ en expédition {TIERS[item.tier].label} vers un sommet de ce palier.</p>
          <Stat label="En stock" value={`×${formatNumber(item.count)}`} />
          <div className="flex">
            <ActionButton onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID, { section: 'expeditions' })}>Lancer une expédition</ActionButton>
          </div>
        </>
      );
    case 'theme':
      return (
        <ThemeDetails
          theme={item.theme}
          defaultThemeId={props.defaultThemeId}
          session={props.session}
          user={props.user}
          canShop={canShop}
          onEquipped={props.onThemeEquipped}
          onNavigate={onNavigate}
        />
      );
    case 'color-role':
      return (
        <ColorRoleDetails
          colorRole={item.colorRole}
          session={props.session}
          user={props.user}
          canShop={canShop}
          onUpdated={props.onColorRoleUpdated}
          onNavigate={onNavigate}
        />
      );
    case 'currency':
      return (
        <>
          <p className="text-3xl font-black tabular-nums">
            {formatNumber(item.balance)} <span className="text-lg text-amber-200">{currencySymbol}</span>
          </p>
          <p className="text-sm text-white/55">Tes {currencyName}, à dépenser en boutique.</p>
          {canShop && (
            <div className="flex">
              <ActionButton onClick={() => onNavigate('shop')}>
                Aller à la Boutique <ArrowRight size={15} />
              </ActionButton>
            </div>
          )}
        </>
      );
    case 'fragments': {
      const missing = Math.max(0, item.perTicket - item.fragments);
      return (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-white/55">Prochain ticket</span>
              <span className="font-bold tabular-nums">
                {formatNumber(item.fragments)} / {formatNumber(item.perTicket)}
              </span>
            </div>
            <ProgressBar value={item.fragments} max={item.perTicket} className="from-emerald-300 to-glow-cyan" />
          </div>
          <p className="text-sm text-white/55">
            {missing > 0 ? `Encore ${plural(missing, 'fragment')} : les doublons de packs en donnent.` : 'Assez de fragments pour un ticket.'}
          </p>
          <div className="flex">
            <ActionButton onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID)}>
              Peak Hunters <ArrowRight size={15} />
            </ActionButton>
          </div>
        </>
      );
    }
  }
}

interface ItemSheetProps {
  item: LockerItem;
  session: Session;
  user: ActivityUser;
  defaultThemeId: string;
  onClose: () => void;
  onNavigate: Navigate;
  onThemeEquipped: (activeId: string) => void;
  onColorRoleUpdated: (next: ColorRoleState) => void;
}

export function ItemSheet(props: ItemSheetProps) {
  const { item, onClose } = props;
  const branding = useBranding();
  const visual = itemVisual(item, branding);
  const canShop = hasView('shop');

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-[2px] md:items-center md:p-6" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={visual.name}
        onClick={event => event.stopPropagation()}
        className="animate-rise relative flex max-h-[82dvh] w-full flex-col gap-3.5 overflow-y-auto rounded-t-2xl border border-white/12 bg-night-900/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-[0_-12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl md:max-w-md md:rounded-2xl md:pb-4"
      >
        <span className="mx-auto -mt-1 h-1 w-10 shrink-0 rounded-full bg-white/15 md:hidden" aria-hidden />
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-white/55 transition hover:bg-white/10 hover:text-white"
        >
          <X size={16} />
        </button>

        <header className="flex items-center gap-3 pr-10">
          <span
            className={`grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl p-2.5 ${visual.tint ? '' : 'border border-dashed border-white/15 bg-white/[0.03]'}`}
            style={visual.tint ? tintedBackground(visual.tint) : undefined}
          >
            {visual.art}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">{visual.kindLabel}</p>
            <h2 className="text-lg font-black leading-tight">{visual.name}</h2>
          </div>
        </header>

        <ItemDetails key={item.key} {...props} canShop={canShop} />
      </section>
    </div>
  );
}
