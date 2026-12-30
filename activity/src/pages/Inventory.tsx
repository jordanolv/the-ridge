import { Lock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import type { BagSlot, ColorRoleState, InventorySummary } from '../../../src/features/activity/inventory.types';
import { canDragFrom, planDrop, sameSpot, type DragSpot, type DropPlan, type EquippedTheme } from '../components/inventory/bag-moves';
import { EQUIP_FAILURES, LAYOUT_FAILURES } from '../components/inventory/equip-messages';
import { ItemSheet } from '../components/inventory/ItemSheet';
import { itemVisual } from '../components/inventory/item-visuals';
import { EQUIPPED_THEME_KEY, arrangeBag, bagItems, equippedTheme, layoutOf, lockerItems, type LockerItem } from '../components/inventory/locker';
import { EmptySlot, Slot, SlotGhost, type DropHint } from '../components/inventory/Slot';
import { spotAttribute, useBagDrag, type BagDrag } from '../components/inventory/use-bag-drag';
import { Badge, LoadFailure, PageHeader, Skeleton } from '../components/ui';
import { useBranding } from '../lib/branding';
import { useDaily } from '../lib/daily';
import { equipTheme, fetchInventory, saveBagLayout } from '../lib/inventory-api';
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

type Notice = { kind: 'ok' | 'error'; text: string };
type SlotProps = ComponentProps<typeof Slot>;

const MOVE_KEYS: Record<string, (columns: number) => number> = {
  ArrowLeft: () => -1,
  ArrowRight: () => 1,
  ArrowUp: columns => -columns,
  ArrowDown: columns => columns,
};

function gridColumns(grid: HTMLElement | null): number {
  return grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 1;
}

function LockerSlot({
  item,
  selectedKey,
  onSelect,
  drop,
  dragProps,
  onKeyDown,
  keyShortcuts,
}: {
  item: LockerItem;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  drop?: DropHint;
  dragProps?: SlotProps['dragProps'];
  onKeyDown?: SlotProps['onKeyDown'];
  keyShortcuts?: string;
}) {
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
      drop={drop}
      dragProps={dragProps}
      onKeyDown={onKeyDown}
      keyShortcuts={keyShortcuts}
    />
  );
}

function DragGhost({ item, drag }: { item: LockerItem; drag: BagDrag }) {
  const branding = useBranding();
  const visual = itemVisual(item, branding);
  return (
    <SlotGhost
      tint={visual.tint}
      art={visual.art}
      width={drag.width}
      height={drag.height}
      x={drag.x - drag.grabX}
      y={drag.y - drag.grabY}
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
  onBagLayoutChanged,
}: {
  data: InventorySummary;
  session: Session;
  user: ActivityUser;
  onNavigate: Navigate;
  onThemeEquipped: (activeId: string) => void;
  onColorRoleUpdated: (next: ColorRoleState) => void;
  onBagLayoutChanged: (layout: BagSlot[]) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const bagGrid = useRef<HTMLDivElement>(null);
  const items = useMemo(() => lockerItems(data), [data]);
  const byKey = useMemo(() => new Map(items.map(item => [item.key, item])), [items]);
  const bag = useMemo(() => bagItems(data), [data]);
  const cells = useMemo(() => arrangeBag(bag, data.bagLayout), [bag, data.bagLayout]);
  const defaultThemeId = data.themes.items.find(theme => theme.isDefault)?.id ?? data.themes.activeId;
  const equipped: EquippedTheme = useMemo(() => ({ theme: equippedTheme(data), defaultThemeId }), [data, defaultThemeId]);
  const selected = selectedKey ? byKey.get(selectedKey) ?? null : null;
  const close = useCallback(() => setSelectedKey(null), []);

  const focusSpot = (spot: DragSpot) =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`button[data-bag-spot="${spotAttribute(spot)}"]`)?.focus());

  const pendingSaves = useRef<Promise<unknown>>(Promise.resolve());
  const lastSave = useRef(0);

  function saveLayout(layout: BagSlot[]): Promise<string | null> {
    const ticket = ++lastSave.current;
    const saved = pendingSaves.current.then(async () => {
      try {
        const result = await saveBagLayout(session, layout);
        if (!result.ok) return LAYOUT_FAILURES[result.reason];
        if (ticket === lastSave.current) onBagLayoutChanged(result.bagLayout);
        return null;
      } catch {
        return 'Impossible d’enregistrer le rangement pour le moment.';
      }
    });
    pendingSaves.current = saved;
    return saved;
  }

  async function apply(plan: DropPlan, focusAfter?: DragSpot) {
    if (plan.kind === 'none' || busy) return;
    if (plan.kind === 'refuse') {
      setNotice({ kind: 'error', text: plan.message });
      return;
    }
    const before = data.bagLayout;
    const next = layoutOf(plan.cells);
    setBusy(true);
    setNotice(null);
    try {
      if (plan.kind === 'arrange') {
        onBagLayoutChanged(next);
        const failure = await saveLayout(next);
        if (failure) {
          onBagLayoutChanged(before);
          setNotice({ kind: 'error', text: `${failure} Ton sac n’a pas bougé.` });
        } else {
          setNotice({ kind: 'ok', text: 'Sac rangé.' });
        }
        return;
      }

      const result = await equipTheme(session, plan.themeId);
      if (!result.ok) {
        setNotice({ kind: 'error', text: EQUIP_FAILURES[result.reason] });
        return;
      }
      onThemeEquipped(result.activeThemeId);
      onBagLayoutChanged(next);
      const failure = await saveLayout(next);
      setNotice(failure ? { kind: 'error', text: `${plan.message} Le rangement du sac n’a pas été enregistré.` } : { kind: 'ok', text: plan.message });
    } catch {
      setNotice({ kind: 'error', text: 'Impossible de changer le thème pour le moment.' });
    } finally {
      setBusy(false);
      if (focusAfter) focusSpot(focusAfter);
    }
  }

  const equippedFromSheet = (activeId: string) => {
    const index = cells.findIndex(cell => cell?.kind === 'theme' && cell.theme.id === activeId);
    const plan = index >= 0 ? planDrop(cells, equipped, { zone: 'bag', index }, { zone: 'equipped-theme' }) : null;
    onThemeEquipped(activeId);
    setSelectedKey(current => (current === `theme:${activeId}` ? EQUIPPED_THEME_KEY : current));
    if (plan?.kind !== 'equip') return;
    const next = layoutOf(plan.cells);
    onBagLayoutChanged(next);
    setBusy(true);
    void saveLayout(next)
      .then(failure => failure && setNotice({ kind: 'error', text: `${failure} L’ancien design a repris une case libre.` }))
      .finally(() => setBusy(false));
  };

  const { drag, sourceProps, targetProps } = useBagDrag({
    enabled: !busy,
    canDrag: source => canDragFrom(cells, equipped, source),
    onDrop: (source, target) => void apply(planDrop(cells, equipped, source, target)),
  });

  const hintFor = (spot: DragSpot): DropHint => {
    if (!drag) return null;
    if (sameSpot(drag.source, spot)) return 'source';
    if (!drag.over || !sameSpot(drag.over, spot)) return null;
    const plan = planDrop(cells, equipped, drag.source, spot);
    return plan.kind === 'refuse' ? 'refuse' : plan.kind === 'none' ? null : 'accept';
  };

  const moveWithKeys = (index: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = MOVE_KEYS[event.key];
    if (!event.altKey || !step) return;
    event.preventDefault();
    const target = index + step(gridColumns(bagGrid.current));
    if (target < 0 || target >= cells.length) return;
    const spot: DragSpot = { zone: 'bag', index: target };
    void apply(planDrop(cells, equipped, { zone: 'bag', index }, spot), spot);
  };

  const fixedSlot = (key: string) => {
    const item = byKey.get(key);
    return item ? <LockerSlot item={item} selectedKey={selectedKey} onSelect={setSelectedKey} /> : <EmptySlot />;
  };

  const themeSpot: DragSpot = { zone: 'equipped-theme' };
  const themeItem = byKey.get(EQUIPPED_THEME_KEY);
  const draggedItem = drag ? (drag.source.zone === 'bag' ? cells[drag.source.index] : themeItem) : null;
  const filled = cells.filter(Boolean).length;

  return (
    <>
      <div className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-4">
        <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-1 md:gap-4">
          <Zone title="Équipé">
            <div className="grid grid-cols-2 gap-1.5 md:gap-2">
              {themeItem ? (
                <LockerSlot
                  item={themeItem}
                  selectedKey={selectedKey}
                  onSelect={setSelectedKey}
                  drop={hintFor(themeSpot)}
                  dragProps={sourceProps(themeSpot)}
                />
              ) : (
                <EmptySlot drop={hintFor(themeSpot)} dropProps={targetProps(themeSpot)} />
              )}
              {fixedSlot('color-role')}
            </div>
          </Zone>
          <Zone title="Pochette">
            <div className="grid grid-cols-2 gap-1.5 md:gap-2">
              {fixedSlot('currency')}
              {fixedSlot('fragments')}
            </div>
          </Zone>
        </div>

        <Zone
          title="Sac à dos"
          className="md:order-first"
          aside={
            <span className="text-xs font-bold tabular-nums text-white/40">
              {filled}/{cells.length}
            </span>
          }
        >
          <div ref={bagGrid} aria-busy={busy} className="grid grid-cols-4 gap-1.5 md:grid-cols-5 md:gap-2">
            {cells.map((item, index) => {
              const spot: DragSpot = { zone: 'bag', index };
              return item ? (
                <LockerSlot
                  key={item.key}
                  item={item}
                  selectedKey={selectedKey}
                  onSelect={setSelectedKey}
                  drop={hintFor(spot)}
                  dragProps={sourceProps(spot)}
                  onKeyDown={moveWithKeys(index)}
                  keyShortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
                />
              ) : (
                <EmptySlot key={`vide-${index}`} drop={hintFor(spot)} dropProps={targetProps(spot)} />
              );
            })}
          </div>
          <p
            data-bag-notice
            role={notice?.kind === 'error' ? 'alert' : 'status'}
            className={`min-h-4 px-0.5 text-[11px] leading-4 ${notice?.kind === 'error' ? 'text-rose-300' : notice ? 'text-emerald-300' : 'text-white/40'}`}
          >
            {notice?.text ?? 'Glisse un objet pour le ranger ou l’équiper · Alt + flèches au clavier'}
          </p>
        </Zone>
      </div>

      {drag && draggedItem && <DragGhost item={draggedItem} drag={drag} />}

      {selected && (
        <ItemSheet
          item={selected}
          session={session}
          user={user}
          defaultThemeId={defaultThemeId}
          onClose={close}
          onNavigate={onNavigate}
          onThemeEquipped={equippedFromSheet}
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

  const handleBagLayoutChanged = useCallback((bagLayout: BagSlot[]) => {
    setData(current => ({ ...current, bagLayout }));
  }, []);

  return (
    <Locker
      data={data}
      session={session}
      user={user}
      onNavigate={onNavigate}
      onThemeEquipped={handleThemeEquipped}
      onColorRoleUpdated={handleColorRoleUpdated}
      onBagLayoutChanged={handleBagLayoutChanged}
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
