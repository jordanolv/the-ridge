import { Lock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import type { ColorRoleState, DailyStatus, InventorySummary } from '../../../src/features/activity/inventory.types';
import { ColorRoleCard } from '../components/inventory/ColorRoleCard';
import { DailyStrip } from '../components/inventory/DailyStrip';
import { StockCard } from '../components/inventory/StockCard';
import { ThemesCard } from '../components/inventory/ThemesCard';
import { Badge, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { fetchInventory } from '../lib/inventory-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import type { Navigate } from '../views/view';

function InventoryContent({
  initial,
  session,
  user,
  onNavigate,
  onReload,
}: {
  initial: InventorySummary;
  session: Session;
  user: ActivityUser;
  onNavigate: Navigate;
  onReload: () => void;
}) {
  const [data, setData] = useState<InventorySummary>(initial);

  useEffect(() => {
    setData(initial);
  }, [initial]);

  const handleDailyClaimed = useCallback(
    (daily: DailyStatus) => {
      setData(current => ({ ...current, daily }));
      onReload();
    },
    [onReload],
  );

  const handleThemeEquipped = useCallback(
    (activeId: string) => {
      setData(current => ({
        ...current,
        themes: {
          ...current.themes,
          activeId,
          items: current.themes.items.map(theme => ({ ...theme, equipped: theme.id === activeId })),
        },
      }));
      onReload();
    },
    [onReload],
  );

  const handleColorRoleUpdated = useCallback(
    (colorRole: ColorRoleState) => {
      setData(current => ({ ...current, colorRole }));
      onReload();
    },
    [onReload],
  );

  return (
    <>
      <DailyStrip session={session} daily={data.daily} onClaimed={handleDailyClaimed} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <StockCard peakHunters={data.peakHunters} onNavigate={onNavigate} />
        <div className="lg:order-last lg:col-span-2">
          <ThemesCard
            session={session}
            user={user}
            themes={data.themes}
            onEquipped={handleThemeEquipped}
            onNavigate={onNavigate}
          />
        </div>
        <ColorRoleCard
          session={session}
          user={user}
          colorRole={data.colorRole}
          onUpdated={handleColorRoleUpdated}
          onNavigate={onNavigate}
        />
      </div>
    </>
  );
}

export function Inventory({
  session,
  user,
  onNavigate,
}: {
  session: Session;
  user: ActivityUser;
  onNavigate: Navigate;
}) {
  const load = useCallback(() => fetchInventory(session), [session]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Mon inventaire"
        subtitle="Ce que tu possèdes, prêt à ouvrir ou à équiper."
        aside={
          <Badge className="text-white/60">
            <Lock size={12} /> Visible par toi seul
          </Badge>
        }
      />

      {resource.status === 'loading' && (
        <>
          <Skeleton className="h-16" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
          </div>
          <Skeleton className="h-72" />
        </>
      )}

      {resource.status === 'error' && <LoadFailure onRetry={reload} />}

      {resource.status === 'ready' && (
        <InventoryContent
          initial={resource.data}
          session={session}
          user={user}
          onNavigate={onNavigate}
          onReload={reload}
        />
      )}
    </div>
  );
}
