import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ActivityUser } from '../../../../src/features/activity/activity.types';
import type { InventoryTheme } from '../../../../src/features/activity/inventory.types';
import { useBranding } from '../../lib/branding';
import { fetchThemePreviewBlobUrl } from '../../lib/inventory-api';
import type { Session } from '../../lib/session';

function SampleCardMockup({ theme, user }: { theme: InventoryTheme; user: ActivityUser }) {
  const { currencyName } = useBranding();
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
        {[currencyName, 'Niveau', 'Sommets'].map(label => (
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

export function ThemePreview({
  session,
  theme,
  user,
  revision = 0,
}: {
  session: Session;
  theme: InventoryTheme;
  user: ActivityUser;
  revision?: number;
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
  }, [session, theme.id, revision]);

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
