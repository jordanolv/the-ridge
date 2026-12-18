import { IdCard, Lock, Palette, ShoppingBag } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import type { ColorRoleState, DailyStatus, InventorySummary } from '../../../src/features/activity/inventory.types';
import { ColorRoleCard } from '../components/inventory/ColorRoleCard';
import { DailyCard } from '../components/inventory/DailyCard';
import { StockCard } from '../components/inventory/StockCard';
import { ThemesCard } from '../components/inventory/ThemesCard';
import { Badge, Card, CardTitle, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { formatDate } from '../lib/format';
import { fetchInventory } from '../lib/inventory-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import type { Navigate } from '../views/view';

function ActiveRentalsCard({ rentals }: { rentals: InventorySummary['rentals'] }) {
  if (rentals.length === 0) return null;
  return (
    <Card delay={240} className="flex flex-col gap-3">
      <CardTitle icon={<ShoppingBag size={16} />}>Locations actives</CardTitle>
      <ul className="grid gap-2.5 sm:grid-cols-2">
        {rentals.map(rental => (
          <li
            key={rental.itemId}
            className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
          >
            {rental.swatch ? (
              <span
                className="h-7 w-7 shrink-0 rounded-full border border-white/25"
                style={{ background: rental.swatch }}
              />
            ) : (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-glow-cyan">
                {rental.itemId === 'profile-theme' ? <IdCard size={15} /> : rental.itemId === 'role-color' ? <Palette size={15} /> : <ShoppingBag size={15} />}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{rental.label}</p>
              {rental.variantLabel && <p className="truncate text-xs text-white/55">{rental.variantLabel}</p>}
            </div>
            <span className="shrink-0 text-xs text-white/55">jusqu’au {formatDate(rental.expiresAt)}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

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
      <DailyCard session={session} daily={data.daily} onClaimed={handleDailyClaimed} />

      <div className="grid gap-4 lg:grid-cols-2">
        <StockCard peakHunters={data.peakHunters} onNavigate={onNavigate} />
        <ColorRoleCard
          session={session}
          user={user}
          colorRole={data.colorRole}
          onUpdated={handleColorRoleUpdated}
          onNavigate={onNavigate}
        />
      </div>

      <ThemesCard
        session={session}
        user={user}
        themes={data.themes}
        onEquipped={handleThemeEquipped}
        onNavigate={onNavigate}
      />

      <ActiveRentalsCard rentals={data.rentals} />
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
        title="Inventaire & Daily"
        subtitle="Ta récompense quotidienne, tes stocks et ta personnalisation /me."
        aside={
          <Badge className="text-white/60">
            <Lock size={12} /> Visible par toi seul
          </Badge>
        }
      />

      {resource.status === 'loading' && (
        <>
          <Skeleton className="h-36" />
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
