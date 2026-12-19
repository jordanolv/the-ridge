import { Check, Eye, IdCard, Loader2, Lock, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ActivityUser } from '../../../../src/features/activity/activity.types';
import type { EquipThemeFailure, InventorySummary, InventoryTheme } from '../../../../src/features/activity/inventory.types';
import { formatDate } from '../../lib/format';
import { equipTheme, fetchThemePreviewBlobUrl } from '../../lib/inventory-api';
import type { Session } from '../../lib/session';
import type { Navigate } from '../../views/view';
import { Badge, Card, CardTitle } from '../ui';
import { ShopLink } from './ShopLink';

const FAILURE_MESSAGES: Record<EquipThemeFailure, string> = {
  'unknown-theme': 'Ce thème n’est plus disponible.',
  'not-owned': 'Tu ne possèdes pas ce thème. Il est disponible dans la Boutique.',
  'no-account': 'Ton compte doit exister sur le serveur avant de choisir un thème.',
  'not-member': 'Tu dois être membre du serveur pour modifier ton thème /me.',
};

function SampleCardMockup({ theme, user }: { theme: InventoryTheme; user: ActivityUser }) {
  const { panelColor, panelOpacity, accent } = theme.style;
  return (
    <div
      className="relative flex aspect-[5/3] w-full flex-col justify-between overflow-hidden rounded-xl border border-white/15 p-4"
      style={{
        background: `radial-gradient(circle at 20% 20%, ${accent}55, transparent 60%), linear-gradient(135deg, ${panelColor}, #070814)`,
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div
          className="rounded-lg border border-white/15 px-3 py-1.5 backdrop-blur-md"
          style={{ backgroundColor: `${panelColor}`, opacity: Math.max(0.75, panelOpacity + 0.25) }}
        >
          <p className="text-xs font-bold uppercase tracking-wider" style={{ color: accent }}>
            Carte /me · {theme.label}
          </p>
          <p className="truncate text-sm font-black text-white">{user.displayName}</p>
        </div>
        <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-night-950" style={{ backgroundColor: accent }}>
          Aperçu
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {['RidgeCoins', 'Niveau', 'Sommets'].map(label => (
          <div
            key={label}
            className="rounded-lg border border-white/10 p-2 backdrop-blur-md"
            style={{ backgroundColor: `${panelColor}aa` }}
          >
            <p className="text-[10px] uppercase tracking-wider text-white/60">{label}</p>
            <div className="mt-1.5 h-1.5 w-3/4 rounded-full" style={{ backgroundColor: accent }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function ThemePreviewBox({
  session,
  theme,
  user,
}: {
  session: Session;
  theme: InventoryTheme;
  user: ActivityUser;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(session.mode === 'discord');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (session.mode !== 'discord') {
      setUrl(null);
      setLoading(false);
      setFailed(false);
      return;
    }

    const controller = new AbortController();
    let objectUrl: string | null = null;
    setLoading(true);
    setFailed(false);
    setUrl(null);

    fetchThemePreviewBlobUrl(session, theme.id, controller.signal)
      .then(nextUrl => {
        if (controller.signal.aborted) {
          if (nextUrl) URL.revokeObjectURL(nextUrl);
          return;
        }
        objectUrl = nextUrl;
        setUrl(nextUrl);
        setLoading(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [session, theme.id]);

  if (session.mode !== 'discord' || failed) {
    return <SampleCardMockup theme={theme} user={user} />;
  }

  return (
    <div className="relative aspect-[5/3] w-full overflow-hidden rounded-xl border border-white/15 bg-night-950/60">
      {loading && (
        <div className="flex h-full w-full items-center justify-center gap-2 text-sm text-white/60">
          <Loader2 size={18} className="animate-spin text-glow-cyan" />
          Rendu de ta carte /me…
        </div>
      )}
      {url && <img src={url} alt={`Aperçu du thème ${theme.label}`} className="h-full w-full object-cover" />}
    </div>
  );
}

export function ThemesCard({
  session,
  user,
  themes,
  onEquipped,
  onNavigate,
}: {
  session: Session;
  user: ActivityUser;
  themes: InventorySummary['themes'];
  onEquipped: (activeId: string) => void;
  onNavigate: Navigate;
}) {
  const [previewId, setPreviewId] = useState<string>(themes.activeId);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const previewTheme = themes.items.find(theme => theme.id === previewId && theme.owned)
    ?? themes.items.find(theme => theme.owned)
    ?? null;

  async function handleEquip(theme: InventoryTheme) {
    if (!theme.owned || theme.equipped || savingId) return;
    setSavingId(theme.id);
    setFeedback(null);
    try {
      const result = await equipTheme(session, theme.id);
      if (result.ok) {
        onEquipped(result.activeThemeId);
        setPreviewId(result.activeThemeId);
        setFeedback({ kind: 'ok', text: `Thème « ${theme.label} » équipé : actif immédiatement sur /me.` });
      } else {
        setFeedback({ kind: 'error', text: FAILURE_MESSAGES[result.reason] });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Impossible de changer le thème pour le moment.' });
    } finally {
      setSavingId(null);
    }
  }

  const ownedThemes = themes.items.filter(theme => theme.owned);
  const lockedThemes = themes.items.filter(theme => !theme.owned);

  return (
    <Card delay={200} className="flex flex-col gap-5">
      <CardTitle
        icon={<IdCard size={16} />}
        aside={
          <Badge className="text-white/70">
            Actif : {themes.items.find(t => t.id === themes.activeId)?.label ?? 'Classique'}
          </Badge>
        }
      >
        Thèmes de carte /me
      </CardTitle>

      {!themes.hasOwnedPaidThemes && (
        <div className="flex flex-col gap-3 rounded-xl border border-glow-violet/25 bg-glow-violet/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles size={15} className="text-glow-violet" />
              Personnalise ta carte /me publique
            </p>
            <p className="text-xs text-white/65">
              Aucun design payant en cours : tu utilises le thème Classique gratuit. Les designs de carte habillent
              tous les onglets de <code className="text-white/85">/me</code> visibles dans le salon.
            </p>
          </div>
          <div className="shrink-0">
            <ShopLink onNavigate={onNavigate} label="Découvrir la Boutique" />
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="flex flex-col gap-3 lg:col-span-3">
          {ownedThemes.map(theme => {
            const isPreviewed = previewTheme?.id === theme.id;
            const isSaving = savingId === theme.id;
            return (
              <div
                key={theme.id}
                className={`flex flex-col gap-3 rounded-xl border p-3 transition sm:flex-row sm:items-center ${
                  theme.equipped
                    ? 'border-glow-cyan/40 bg-glow-cyan/[0.07]'
                    : isPreviewed
                      ? 'border-white/25 bg-white/[0.06]'
                      : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className="h-10 w-10 shrink-0 rounded-lg border border-white/20"
                    style={{
                      background: `linear-gradient(135deg, ${theme.style.panelColor}, ${theme.style.accent})`,
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold">{theme.label}</p>
                      {theme.isDefault && <Badge className="text-white/60">Gratuit</Badge>}
                      {theme.equipped && (
                        <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">
                          <Check size={12} /> Équipé
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-white/50">
                      {theme.expiresAt ? `Actif jusqu'au ${formatDate(theme.expiresAt)}` : 'Toujours disponible'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewId(theme.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      isPreviewed
                        ? 'border-white/30 bg-white/12 text-white'
                        : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Eye size={13} /> Aperçu
                  </button>
                  <button
                    type="button"
                    disabled={theme.equipped || savingId !== null}
                    onClick={() => void handleEquip(theme)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      theme.equipped
                        ? 'cursor-default border border-white/10 bg-white/[0.04] text-white/45'
                        : 'bg-gradient-to-r from-glow-violet to-glow-cyan text-night-950 hover:brightness-110 disabled:opacity-50'
                    }`}
                  >
                    {isSaving && <Loader2 size={12} className="animate-spin" />}
                    {theme.equipped ? 'Actif' : 'Équiper'}
                  </button>
                </div>
              </div>
            );
          })}

          {lockedThemes.length > 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-white/45">Non possédés</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {lockedThemes.map(theme => (
                  <div
                    key={theme.id}
                    className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-2.5 opacity-75"
                  >
                    <span
                      className="h-8 w-8 shrink-0 rounded-lg border border-white/15"
                      style={{
                        background: `linear-gradient(135deg, ${theme.style.panelColor}, ${theme.style.accent})`,
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{theme.label}</p>
                      <p className="flex items-center gap-1 text-[11px] text-white/45">
                        <Lock size={11} /> Boutique
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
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
        </div>

        <div className="flex flex-col gap-2 lg:col-span-2">
          <div className="flex items-center justify-between gap-2 text-xs text-white/55">
            <span>Aperçu de ta carte /me</span>
            {previewTheme && <span className="font-semibold text-white/80">{previewTheme.label}</span>}
          </div>
          {previewTheme && <ThemePreviewBox session={session} theme={previewTheme} user={user} />}
          <p className="text-xs text-white/45">Le thème équipé s’applique immédiatement sur tous les onglets de /me.</p>
        </div>
      </div>
    </Card>
  );
}
