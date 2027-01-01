import {
  getGetShopExpensesQueryKey,
  getGetShopHomeQueryKey,
  getGetShopLocationQueryKey,
  getGetShopMenuQueryKey,
  getGetShopMySalesQueryKey,
  getGetShopPhotosQueryKey,
  getGetShopPhotoStatusQueryKey,
  getGetShopSalaryQueryKey,
  getGetShopTargetQueryKey,
  getGetShopTeamSalaryQueryKey,
  getGetShopWorkersQueryKey,
  useGetShopExpenses,
  useGetShopHome,
  useGetShopLocation,
  useGetShopMenu,
  useGetShopMySales,
  useGetShopPhotos,
  useGetShopPhotoStatus,
  useGetShopSalary,
  useGetShopTarget,
  useGetShopTeamSalary,
  useGetShopWorkers,
  type MenuItem,
} from '@workspace/api-client-react';
import { useEffect, useMemo } from 'react';

import { errMsg, useShop } from '@/context/ShopContext';
import {
  demoHome,
  demoMySales,
  demoPhotoStatus,
  demoSalary,
  demoTeam,
  type ExpenseRow,
  type HomeView,
  type MySales,
  type MySalary,
  type PhotoState,
  type ShopLocation,
  type ShopPhoto,
  type TeamRow,
} from '@/lib/shop';

export interface Loadable<T> {
  data: T | undefined;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  refetch: () => void;
}

interface Q {
  data?: unknown;
  isLoading: boolean;
  isRefetching: boolean;
  error: unknown;
  refetch: () => unknown;
}

function fromQuery<T>(q: Q, map: (d: unknown) => T): Loadable<T> {
  return {
    data: q.data === undefined ? undefined : map(q.data),
    loading: q.isLoading,
    refreshing: q.isRefetching,
    error: q.error ? errMsg(q.error) : null,
    refetch: () => {
      q.refetch();
    },
  };
}

function demoLoad<T>(data: T): Loadable<T> {
  return { data, loading: false, refreshing: false, error: null, refetch: () => {} };
}

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0) || 0);

export function useHomeData(): Loadable<HomeView> {
  const s = useShop();
  const on = s.isLive && s.role === 'owner';
  const q = useGetShopHome({ query: { enabled: on, queryKey: getGetShopHomeQueryKey(), refetchInterval: 60000 } });
  const demo = useMemo(() => demoHome(s.demo), [s.demo]);
  if (s.mode === 'demo') return demoLoad(demo);
  return fromQuery(q, (raw) => {
    const h = raw as Record<string, unknown>;
    const workers = (h.workers as Record<string, unknown>[] | undefined) ?? [];
    const alerts = (h.alerts as Record<string, unknown>[] | undefined) ?? [];
    const recent = (h.last5_sales as Record<string, unknown>[] | undefined) ?? [];
    return {
      totalSales: num(h.total_sales),
      totalQty: num(h.total_qty),
      orders: num(h.orders),
      cash: num(h.cash_sales),
      upi: num(h.upi_sales),
      cashDrawer: num(h.cash_drawer),
      expenses: num(h.total_expenses),
      salary: num(h.salary_today),
      profit: num(h.profit_today),
      target: num(h.daily_target),
      headline: String(h.headline ?? ''),
      bestSeller: (h.best_seller as string | null) ?? null,
      workers: workers.map((w) => ({
        id: num(w.id),
        name: String(w.name),
        onShift: !!w.on_shift,
        status: (w.status as HomeView['workers'][number]['status']) ?? 'off',
        minutesSincePhoto: w.minutes_since_photo == null ? null : num(w.minutes_since_photo),
        hours: num(w.hours),
        sales: num(w.sales),
        qty: num(w.qty),
      })),
      alerts: alerts.map((a) => ({
        type: a.type === 'flagged_photo' ? 'flagged_photo' : 'missed_photo',
        worker: String(a.worker ?? 'Worker'),
        minutesAgo: a.minutes_ago == null ? null : num(a.minutes_ago),
        status: a.status as string | undefined,
        distance: a.distance_m == null ? null : num(a.distance_m),
        photoId: a.photo_id as number | undefined,
        at: a.at as string | undefined,
      })),
      recent: recent.map((r) => ({
        item: String(r.item),
        worker: String(r.worker),
        amount: num(r.amount),
        qty: num(r.qty),
        mode: String(r.payment_mode),
        soldAt: String(r.sold_at),
      })),
    };
  });
}

export function useMenuData(): Loadable<MenuItem[]> {
  const s = useShop();
  const q = useGetShopMenu({ query: { enabled: s.isLive, queryKey: getGetShopMenuQueryKey() } });
  const { cacheMenu } = s;
  useEffect(() => {
    if (q.data && s.isLive) cacheMenu(q.data);
  }, [q.data, s.isLive, cacheMenu]);
  if (s.mode === 'demo') return demoLoad(s.demo.menu);
  // Offline after restart: sell from this account's cached menu rather than blocking the counter.
  if (!q.data && s.cachedMenu && s.isLive && !q.isLoading)
    return { data: s.cachedMenu, loading: false, refreshing: q.isRefetching, error: null, refetch: () => { q.refetch(); } };
  if (!q.data && s.cachedMenu && s.isLive && q.isLoading) return demoLoad(s.cachedMenu);
  return fromQuery(q, (d) => d as MenuItem[]);
}

export function useMySales(): Loadable<MySales> {
  const s = useShop();
  const q = useGetShopMySales({ query: { enabled: s.isLive, queryKey: getGetShopMySalesQueryKey() } });
  const demo = useMemo(() => demoMySales(s.demo, s.me.id), [s.demo, s.me.id]);
  if (s.mode === 'demo') return demoLoad(demo);
  return fromQuery(q, (d) => {
    const o = d as Partial<MySales>;
    return { total_qty: num(o.total_qty), total_amount: num(o.total_amount), by_item: o.by_item ?? {} };
  });
}

export function useMySalary(): Loadable<MySalary> {
  const s = useShop();
  const q = useGetShopSalary({ query: { enabled: s.isLive, queryKey: getGetShopSalaryQueryKey(), refetchInterval: 60000 } });
  const demo = useMemo(() => demoSalary(s.demo, s.me.id), [s.demo, s.me.id]);
  if (s.mode === 'demo') return demoLoad(demo);
  return fromQuery(q, (d) => {
    const o = d as Partial<MySalary>;
    return { hours: num(o.hours), rate: num(o.rate), earned: num(o.earned), on_shift: !!o.on_shift };
  });
}

export function usePhotoState(): Loadable<PhotoState> {
  const s = useShop();
  const q = useGetShopPhotoStatus({
    query: { enabled: s.isLive, queryKey: getGetShopPhotoStatusQueryKey(), refetchInterval: 60000 },
  });
  const demo = useMemo(() => demoPhotoStatus(s.demo, s.me.id), [s.demo, s.me.id]);
  if (s.mode === 'demo') return demoLoad(demo);
  return fromQuery(q, (d) => d as PhotoState);
}

export function useTeamData(): Loadable<TeamRow[]> {
  const s = useShop();
  const on = s.isLive && s.role === 'owner';
  const wq = useGetShopWorkers({ query: { enabled: on, queryKey: getGetShopWorkersQueryKey() } });
  const sq = useGetShopTeamSalary({ query: { enabled: on, queryKey: getGetShopTeamSalaryQueryKey() } });
  const demo = useMemo(() => demoTeam(s.demo), [s.demo]);
  if (s.mode === 'demo') return demoLoad(demo);
  const rows = ((sq.data as { workers?: Record<string, unknown>[] } | undefined)?.workers ?? []) as Record<string, unknown>[];
  return {
    data: wq.data
      ? wq.data.map((w) => {
          const r = rows.find((x) => x.worker === w.name);
          return { worker: w, hours: num(r?.hours), earned: num(r?.earned), onShift: !!r?.on_shift };
        })
      : undefined,
    loading: wq.isLoading || sq.isLoading,
    refreshing: wq.isRefetching || sq.isRefetching,
    error: wq.error ? errMsg(wq.error) : sq.error ? errMsg(sq.error) : null,
    refetch: () => {
      wq.refetch();
      sq.refetch();
    },
  };
}

export function usePhotosData(): Loadable<ShopPhoto[]> {
  const s = useShop();
  const on = s.isLive && s.role === 'owner';
  const q = useGetShopPhotos({ query: { enabled: on, queryKey: getGetShopPhotosQueryKey() } });
  if (s.mode === 'demo') return demoLoad(s.demo.photos);
  return fromQuery(q, (d) =>
    (d as { id: number; worker: string; kind: string; taken_at: string; accuracy?: number; status?: ShopPhoto['status']; verified?: boolean | null; distance_m?: number | null; lat?: number | null; lng?: number | null }[]).map(
      (p) => ({
        id: p.id,
        worker: p.worker,
        kind: p.kind,
        takenAt: p.taken_at,
        verified: p.verified ?? null,
        distance: p.distance_m ?? null,
        lat: p.lat ?? null,
        lng: p.lng ?? null,
        accuracy: p.accuracy ?? null,
        status: p.status ?? (p.verified === true ? 'passed' : p.verified === false ? 'failed' : 'no_shop'),
      }),
    ),
  );
}

export function useExpensesData(): Loadable<ExpenseRow[]> {
  const s = useShop();
  const on = s.isLive && s.role === 'owner';
  const q = useGetShopExpenses({ query: { enabled: on, queryKey: getGetShopExpensesQueryKey() } });
  if (s.mode === 'demo') return demoLoad(s.demo.expenses);
  return fromQuery(q, (d) =>
    (d as Record<string, unknown>[]).map((e) => ({
      id: e.id as number,
      category: String(e.category ?? ''),
      amount: num(e.amount),
      note: (e.note as string | null) ?? null,
      by: String(e.by ?? ''),
      at: String(e.at ?? ''),
    })),
  );
}

export function useLocationData(): Loadable<ShopLocation> {
  const s = useShop();
  const q = useGetShopLocation({ query: { enabled: s.isLive, queryKey: getGetShopLocationQueryKey() } });
  if (s.mode === 'demo')
    return demoLoad(s.demo.location ? { configured: true, ...s.demo.location } : { configured: false });
  return fromQuery(q, (d) => d as ShopLocation);
}

export function useTargetData(): Loadable<number> {
  const s = useShop();
  const on = s.isLive && s.role === 'owner';
  const q = useGetShopTarget({ query: { enabled: on, queryKey: getGetShopTargetQueryKey() } });
  if (s.mode === 'demo') return demoLoad(s.demo.target);
  return fromQuery(q, (d) => num((d as { daily_target?: number }).daily_target));
}
