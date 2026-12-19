import { Check, Loader2, Palette, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ActivityUser } from '../../../../src/features/activity/activity.types';
import type { ColorRoleState, UpdateColorRoleFailure } from '../../../../src/features/activity/inventory.types';
import { formatDate } from '../../lib/format';
import { updateColorRole } from '../../lib/inventory-api';
import type { Session } from '../../lib/session';
import type { Navigate } from '../../views/view';
import { Badge, Card, CardTitle } from '../ui';
import { ShopLink } from './ShopLink';

const FAILURE_MESSAGES: Record<UpdateColorRoleFailure, string> = {
  'no-rental': 'Tu n’as pas de location Rôle coloré active.',
  'not-member': 'Tu dois être membre du serveur pour modifier ton rôle coloré.',
  'missing-permission': 'Le bot n’a pas la permission de modifier ce rôle sur le serveur.',
  'invalid-color': 'Code couleur invalide. Utilise un format hexa comme #FF8800.',
  'gradient-unavailable': 'Les dégradés ne sont pas activés sur ce serveur.',
  'discord-error': 'Discord a refusé la mise à jour du rôle. Réessaie dans un instant.',
};

const HEX_6 = /^#[0-9A-Fa-f]{6}$/;

export function ColorRoleCard({
  session,
  user,
  colorRole,
  onUpdated,
  onNavigate,
}: {
  session: Session;
  user: ActivityUser;
  colorRole: ColorRoleState;
  onUpdated: (next: ColorRoleState) => void;
  onNavigate: Navigate;
}) {
  const [primary, setPrimary] = useState(colorRole.primaryHex ?? '#3498DB');
  const [useGradient, setUseGradient] = useState(colorRole.secondaryHex !== null && colorRole.supportsGradient);
  const [secondary, setSecondary] = useState(colorRole.secondaryHex ?? '#9B59B6');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (colorRole.primaryHex) setPrimary(colorRole.primaryHex);
    setUseGradient(colorRole.secondaryHex !== null && colorRole.supportsGradient);
    if (colorRole.secondaryHex) setSecondary(colorRole.secondaryHex);
  }, [colorRole.primaryHex, colorRole.secondaryHex, colorRole.supportsGradient]);

  const previewPrimary = HEX_6.test(primary) ? primary : colorRole.primaryHex ?? '#3498DB';
  const previewSecondary = useGradient && colorRole.supportsGradient && HEX_6.test(secondary) ? secondary : null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!colorRole.canEdit || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await updateColorRole(session, {
        primary,
        secondary: useGradient && colorRole.supportsGradient ? secondary : null,
      });
      if (result.ok) {
        onUpdated(result.colorRole);
        setFeedback({ kind: 'ok', text: 'Couleur du rôle mise à jour sur Discord.' });
      } else {
        setFeedback({ kind: 'error', text: FAILURE_MESSAGES[result.reason] });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Impossible de mettre à jour le rôle pour le moment.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card delay={140} className="flex flex-col gap-4">
      <CardTitle
        icon={<Palette size={16} />}
        aside={
          colorRole.active && colorRole.expiresAt ? (
            <Badge className="text-white/65">jusqu’au {formatDate(colorRole.expiresAt)}</Badge>
          ) : (
            <Badge className="text-white/45">Inactif</Badge>
          )
        }
      >
        Rôle coloré personnalisé
      </CardTitle>

      {!colorRole.active ? (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-sm font-semibold">Ton propre rôle coloré sur le serveur</p>
            <p className="text-xs text-white/60">
              Choisis une couleur libre{colorRole.supportsGradient ? ' ou un dégradé' : ''} pour ton pseudo dans la
              liste des membres. Une fois loué en Boutique, tu pourras ajuster sa couleur ici sans frais supplémentaires.
            </p>
          </div>
          <div>
            <ShopLink onNavigate={onNavigate} label="Voir dans la Boutique" />
          </div>
        </div>
      ) : (
        <form onSubmit={event => void handleSubmit(event)} className="flex flex-1 flex-col gap-4">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-night-950/50 px-3.5 py-3">
            <span
              className="h-8 w-8 shrink-0 rounded-full border border-white/25"
              style={{
                background: previewSecondary
                  ? `linear-gradient(90deg, ${previewPrimary}, ${previewSecondary})`
                  : previewPrimary,
              }}
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-wider text-white/45">Aperçu du pseudo</p>
              <p
                className="truncate text-base font-bold"
                style={
                  previewSecondary
                    ? {
                        backgroundImage: `linear-gradient(90deg, ${previewPrimary}, ${previewSecondary})`,
                        WebkitBackgroundClip: 'text',
                        color: 'transparent',
                      }
                    : { color: previewPrimary }
                }
              >
                {user.displayName}
              </p>
            </div>
          </div>

          {colorRole.canEdit ? (
            <>
              <div className="space-y-2">
                <p className="text-xs font-medium text-white/55">Couleurs rapides</p>
                <div className="flex flex-wrap gap-2">
                  {colorRole.presets.map(preset => {
                    const selected = !useGradient && primary.toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.label}
                        onClick={() => {
                          setPrimary(preset.hex);
                          setUseGradient(false);
                        }}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                          selected ? 'scale-110 border-white ring-2 ring-white/40' : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                        aria-label={preset.label}
                      >
                        {selected && <Check size={14} className="text-night-950 drop-shadow" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs text-white/60">
                  Couleur principale
                  <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
                    <input
                      type="color"
                      value={previewPrimary}
                      onChange={event => setPrimary(event.target.value.toUpperCase())}
                      className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      value={primary}
                      onChange={event => setPrimary(event.target.value)}
                      placeholder="#FF8800"
                      maxLength={7}
                      className="w-full min-w-0 bg-transparent font-mono text-sm text-white outline-none"
                    />
                  </div>
                </label>

                {colorRole.supportsGradient && (
                  <div className="flex flex-col gap-1.5 text-xs text-white/60">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useGradient}
                        onChange={event => setUseGradient(event.target.checked)}
                        className="accent-glow-cyan"
                      />
                      <span className="flex items-center gap-1">
                        <Sparkles size={12} className="text-glow-violet" /> Dégradé (2e couleur)
                      </span>
                    </label>
                    {useGradient && (
                      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
                        <input
                          type="color"
                          value={HEX_6.test(secondary) ? secondary : '#9B59B6'}
                          onChange={event => setSecondary(event.target.value.toUpperCase())}
                          className="h-7 w-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                        <input
                          type="text"
                          value={secondary}
                          onChange={event => setSecondary(event.target.value)}
                          placeholder="#3498DB"
                          maxLength={7}
                          className="w-full min-w-0 bg-transparent font-mono text-sm text-white outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                <p className="text-xs text-white/45">Modification gratuite pendant ta location.</p>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-glow-violet to-glow-cyan px-4 py-2 text-xs font-bold text-night-950 transition hover:brightness-110 disabled:opacity-50"
                >
                  {busy && <Loader2 size={13} className="animate-spin" />}
                  {busy ? 'Application…' : 'Appliquer la couleur'}
                </button>
              </div>
            </>
          ) : (
            <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-white/65">
              {colorRole.blockedReason === 'missing-permission'
                ? FAILURE_MESSAGES['missing-permission']
                : FAILURE_MESSAGES['not-member']}
            </p>
          )}

          {feedback && (
            <p
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`rounded-xl border px-3 py-2 text-xs ${
                feedback.kind === 'ok'
                  ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
                  : 'border-rose-400/25 bg-rose-400/10 text-rose-200'
              }`}
            >
              {feedback.text}
            </p>
          )}
        </form>
      )}
    </Card>
  );
}
