import { Lock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import type { ColorRoleState, InventorySummary } from '../../../src/features/activity/inventory.types';
import { ItemSheet } from '../components/inventory/ItemSheet';
import { itemVisual } from '../components/inventory/item-visuals';
import { EQUIPPED_THEME_KEY, bagCapacity, bagItems, lockerItems, type LockerItem } from '../components/inventory/locker';
import { EmptySlot, Slot } from '../components/inventory/Slot';
import { Badge, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { useBranding } from '../lib/branding';
import { useDaily } from '../lib/daily';
import { fetchInventory } from '../lib/inventory-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import type { Navigate } from '../views/view';

function Zone({ title, aside, children, className = '' }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`glass animate-rise flex min-w-0 flex-col gap-2.5 p-2.5 md:p-3 ${className}`}>
      <header className="flex items-baseline justify-between gap-2 px-0.5">
        <h2 className="text-[13px] font-black uppercase italic tracking-[0.06em] text-white/85 md:text-[15px]">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

function LockerSlot({ item, selectedKey, onSelect }: { item: LockerItem; selectedKey: string | null; onSelect: (key: string) => void }) {
  const branding = useBranding();
  const visual = itemVisual(item, branding);
  return (
    <Slot
      label={`${visual.kindLabel} : ${visual.name}`}
      tint={visual.tint}
      art={visual.art}
      caption={visual.caption}
      count={visual.count}
      badge={visual.badge}
      meter={visual.meter}
      selected={selectedKey === item.key}
      onSelect={() => onSelect(item.key)}
    />
  );
}

function Locker({
  data,
  session,
  user,
  onNavigate,
  onThemeEquipped,
  onColorRoleUpdated,
}: {
  data: InventorySummary;
  session: Session;
  user: ActivityUser;
  onNavigate: Navigate;
  onThemeEquipped: (activeId: string) => void;
  onColorRoleUpdated: (next: ColorRoleState) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const items = useMemo(() => lockerItems(data), [data]);
  const byKey = useMemo(() => new Map(items.map(item => [item.key, item])), [items]);
  const bag = useMemo(() => bagItems(data), [data]);
  const defaultThemeId = data.themes.items.find(theme => theme.isDefault)?.id ?? data.themes.activeId;
  const selected = selectedKey ? byKey.get(selectedKey) ?? null : null;
  const close = useCallback(() => setSelectedKey(null), []);

  const slot = (key: string) => {
    const item = byKey.get(key);
    return item ? <LockerSlot item={item} selectedKey={selectedKey} onSelect={setSelectedKey} /> : <EmptySlot />;
  };

  return (
    <>
      <div className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-4">
        <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-1 md:gap-4">
          <Zone title="Équipé">
            <div className="grid grid-cols-2 gap-1.5 md:gap-2">
              {slot(EQUIPPED_THEME_KEY)}
              {slot('color-role')}
            </div>
          </Zone>
          <Zone title="Pochette">
            <div className="grid grid-cols-2 gap-1.5 md:gap-2">
              {slot('currency')}
              {slot('fragments')}
            </div>
          </Zone>
        </div>

        <Zone
          title="Sac à dos"
          className="md:order-first"
          aside={
            <span className="text-xs font-bold tabular-nums text-white/40">
              {bag.length}/{bagCapacity(bag.length)}
            </span>
          }
        >
          <div className="grid grid-cols-4 gap-1.5 md:grid-cols-5 md:gap-2">
            {bag.map(item => (
              <LockerSlot key={item.key} item={item} selectedKey={selectedKey} onSelect={setSelectedKey} />
            ))}
            {Array.from({ length: bagCapacity(bag.length) - bag.length }, (_, index) => (
              <EmptySlot key={index} />
            ))}
          </div>
        </Zone>
      </div>

      {selected && (
        <ItemSheet
          item={selected}
          session={session}
          user={user}
          defaultThemeId={defaultThemeId}
          onClose={close}
          onNavigate={onNavigate}
          onThemeEquipped={onThemeEquipped}
          onColorRoleUpdated={onColorRoleUpdated}
        />
      )}
    </>
  );
}

function InventoryContent({
  initial,
  session,
  user,
  onNavigate,
}: {
  initial: InventorySummary;
  session: Session;
  user: ActivityUser;
  onNavigate: Navigate;
}) {
  const [data, setData] = useState<InventorySummary>(initial);

  useEffect(() => {
    setData(initial);
  }, [initial]);

  const handleThemeEquipped = useCallback((activeId: string) => {
    setData(current => ({
      ...current,
      themes: {
        ...current.themes,
        activeId,
        items: current.themes.items.map(theme => ({ ...theme, equipped: theme.id === activeId })),
      },
    }));
  }, []);

  const handleColorRoleUpdated = useCallback((colorRole: ColorRoleState) => {
    setData(current => ({ ...current, colorRole }));
  }, []);

  return (
    <Locker
      data={data}
      session={session}
      user={user}
      onNavigate={onNavigate}
      onThemeEquipped={handleThemeEquipped}
      onColorRoleUpdated={handleColorRoleUpdated}
    />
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
  const { claimedThisSession } = useDaily();
  const load = useCallback(() => fetchInventory(session), [session, claimedThisSession]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <PageHeader
        title="Mon inventaire"
        subtitle="Ton casier : sac, équipement et pochette."
        aside={
          <Badge className="text-white/60">
            <Lock size={12} /> Visible par toi seul
          </Badge>
        }
      />

      {resource.status === 'loading' && (
        <div className="grid gap-3 md:grid-cols-[3fr_2fr] md:gap-4">
          <Skeleton className="h-40 md:order-last md:h-96" />
          <Skeleton className="h-96" />
        </div>
      )}

      {resource.status === 'error' && <LoadFailure onRetry={reload} />}

      {resource.status === 'ready' && (
        <InventoryContent initial={resource.data} session={session} user={user} onNavigate={onNavigate} />
      )}
    </div>
  );
}
