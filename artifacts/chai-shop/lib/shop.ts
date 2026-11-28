import type { MenuItem, Worker } from '@workspace/api-client-react';

export type Role = 'owner' | 'worker';
export type PayMode = 'cash' | 'upi';

export interface DemoSale {
  id: string;
  itemId: number;
  item: string;
  qty: number;
  amount: number;
  mode: PayMode;
  workerId: number;
  worker: string;
  soldAt: string;
}
export interface DemoShift {
  id: string;
  workerId: number;
  clockIn: string;
  clockOut: string | null;
}
export interface DemoExpense {
  id: string;
  category: string;
  amount: number;
  note: string | null;
  by: string;
  at: string;
}
export type PhotoStatus =
  | 'unverified'
  | 'verified'
  | 'unsure'
  | 'outside'
  | 'no_location'
  | 'no_shop'
  | 'passed'
  | 'failed';

export interface ShopPhoto {
  id: string | number;
  workerId?: number;
  worker: string;
  kind: string;
  takenAt: string;
  uri?: string | null;
  status: PhotoStatus;
  verified?: boolean | null;
  distance?: number | null;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  demo?: boolean;
}
export interface ShopLocation {
  configured: boolean;
  lat?: number;
  lng?: number;
  radius_m?: number;
}
export interface DemoState {
  version: 1;
  day: string;
  menu: MenuItem[];
  workers: Worker[];
  sales: DemoSale[];
  shifts: DemoShift[];
  expenses: DemoExpense[];
  photos: ShopPhoto[];
  target: number;
  location: { lat: number; lng: number; radius_m: number } | null;
}

export interface TeamCard {
  id: number;
  name: string;
  onShift: boolean;
  status: 'ok' | 'watch' | 'late' | 'outside' | 'off';
  minutesSincePhoto: number | null;
  hours: number;
  sales: number;
  qty: number;
}
export interface HomeAlert {
  type: 'missed_photo' | 'flagged_photo';
  worker: string;
  minutesAgo?: number | null;
  status?: string;
  distance?: number | null;
  photoId?: number | string;
  at?: string;
}
export interface RecentSale {
  item: string;
  worker: string;
  amount: number;
  qty: number;
  mode: string;
  soldAt: string;
}
export interface HomeView {
  totalSales: number;
  totalQty: number;
  orders: number;
  cash: number;
  upi: number;
  cashDrawer: number;
  expenses: number;
  salary: number;
  profit: number;
  target: number;
  headline: string;
  bestSeller: string | null;
  workers: TeamCard[];
  alerts: HomeAlert[];
  recent: RecentSale[];
}
export interface MySales {
  total_qty: number;
  total_amount: number;
  by_item: Record<string, number>;
}
export interface MySalary {
  hours: number;
  rate: number;
  earned: number;
  on_shift: boolean;
}
export interface PhotoState {
  on_shift: boolean;
  due: boolean;
  interval_min: number;
  minutes_since: number | null;
  minutes_left: number;
  last_photo_at: string | null;
}
export interface TeamRow {
  worker: Worker;
  hours: number;
  earned: number;
  onShift: boolean;
}
export interface ExpenseRow {
  id: number | string;
  category: string;
  amount: number;
  note: string | null;
  by: string;
  at: string;
}

export const DEMO_OWNER: Worker = {
  id: 1,
  name: 'Mohan Sharma',
  username: 'mohan',
  role: 'owner',
  hourly_rate: 0,
  active: true,
};
export const DEMO_WORKER_ID = 2;
export const DEMO_SHOP_NAME = 'Sharma Ji Ki Tapri';

const DEFAULT_MENU: MenuItem[] = [
  { id: 1, name: 'Cutting Chai', price: 12, active: true },
  { id: 2, name: 'Masala Chai', price: 18, active: true },
  { id: 3, name: 'Adrak Chai', price: 15, active: true },
  { id: 4, name: 'Elaichi Chai', price: 18, active: true },
  { id: 5, name: 'Kulhad Chai', price: 25, active: true },
  { id: 6, name: 'Bun Maska', price: 30, active: true },
  { id: 7, name: 'Samosa', price: 16, active: true },
  { id: 8, name: 'Poha', price: 35, active: true },
  { id: 9, name: 'Parle-G Packet', price: 10, active: true },
  { id: 10, name: 'Lemon Tea', price: 20, active: false },
];
const WEIGHTS: Record<number, number> = { 1: 30, 2: 22, 3: 12, 4: 8, 5: 6, 6: 9, 7: 8, 8: 4, 9: 5 };

const DEFAULT_WORKERS: Worker[] = [
  { id: 2, name: 'Ravi Kumar', username: 'ravi', role: 'worker', hourly_rate: 85, active: true },
  { id: 3, name: 'Salim Shaikh', username: 'salim', role: 'worker', hourly_rate: 90, active: true },
  { id: 4, name: 'Deepak Yadav', username: 'deepak', role: 'worker', hourly_rate: 75, active: true },
  { id: 5, name: 'Pooja Nair', username: 'pooja', role: 'worker', hourly_rate: 80, active: false },
];

export const MAX_SHIFT_HOURS = 16;
export const PHOTO_EVERY_MIN = 60;

export function uid(prefix = 'm'): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 40);
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function inr(n: number | null | undefined, decimals = false): string {
  const v = Number(n ?? 0);
  const neg = v < 0;
  const abs = Math.abs(v);
  const fixed = decimals ? abs.toFixed(2) : Math.round(abs).toString();
  const [int, dec] = fixed.split('.');
  let out = int;
  if (int.length > 3) {
    const last3 = int.slice(-3);
    const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    out = `${rest},${last3}`;
  }
  return `${neg ? '-' : ''}₹${out}${dec ? '.' + dec : ''}`;
}

export function timeLabel(iso: string | null | undefined): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '--';
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

export function minsAgo(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  return Math.max(0, Math.floor((now - t) / 60000));
}

export function agoLabel(mins: number | null | undefined): string {
  if (mins == null) return 'no photo yet';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  return `${h}h ${mins % 60}m ago`;
}

export function initials(name: string): string {
  const p = name.trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p[1]?.[0] ?? '')).toUpperCase() || '?';
}

function rng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function shiftHours(sh: DemoShift, now = Date.now()): number {
  const start = new Date(sh.clockIn).getTime();
  const end = sh.clockOut ? new Date(sh.clockOut).getTime() : now;
  return Math.min(MAX_SHIFT_HOURS, Math.max(0, (end - start) / 3600000));
}

/** Builds a fresh sample day. Keeps menu, team and settings the user already edited. */
export function seedDemo(prev?: DemoState | null): DemoState {
  const now = new Date();
  const nowMs = now.getTime();
  const day = todayKey(now);
  const menu = prev?.menu ?? DEFAULT_MENU;
  const workers = prev?.workers ?? DEFAULT_WORKERS;
  const at = (h: number, m: number) => {
    const d = new Date(now);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  const rand = rng(Number(day.replace(/-/g, '')));

  const shiftDefs = [
    { w: 2, in: at(6, 30), out: null as number | null },
    { w: 3, in: at(8, 5), out: null as number | null },
    { w: 4, in: at(6, 0), out: at(11, 10) as number | null },
  ];
  const shifts: DemoShift[] = shiftDefs
    .filter((s) => s.in <= nowMs && workers.find((w) => w.id === s.w)?.active)
    .map((s, i) => ({
      id: `seed-sh${i}`,
      workerId: s.w,
      clockIn: new Date(s.in).toISOString(),
      clockOut: s.out && s.out <= nowMs ? new Date(s.out).toISOString() : null,
    }));

  const activeMenu = menu.filter((m) => m.active);
  const weightTotal = activeMenu.reduce((a, m) => a + (WEIGHTS[m.id] ?? 5), 0);
  const pick = () => {
    let r = rand() * weightTotal;
    for (const m of activeMenu) {
      r -= WEIGHTS[m.id] ?? 5;
      if (r <= 0) return m;
    }
    return activeMenu[0];
  };
  const people = [DEMO_OWNER, ...workers];
  const sales: DemoSale[] = [];
  let t = at(6, 12);
  let n = 0;
  while (t < nowMs - 60000 && activeMenu.length) {
    const covering = shifts.filter((s) => {
      const a = new Date(s.clockIn).getTime();
      const b = s.clockOut ? new Date(s.clockOut).getTime() : nowMs;
      return t >= a && t <= b;
    });
    const sellerIds = [1, ...covering.map((s) => s.workerId)];
    const sid = sellerIds[Math.floor(rand() * sellerIds.length)];
    const seller = people.find((p) => p.id === sid) ?? DEMO_OWNER;
    const item = pick();
    const r = rand();
    const qty = r < 0.68 ? 1 : r < 0.9 ? 2 : r < 0.97 ? 3 : 4;
    sales.push({
      id: `seed-s${n++}`,
      itemId: item.id,
      item: item.name,
      qty,
      amount: item.price * qty,
      mode: rand() < 0.46 ? 'upi' : 'cash',
      workerId: seller.id,
      worker: seller.name,
      soldAt: new Date(t).toISOString(),
    });
    const hour = new Date(t).getHours();
    const busy = (hour >= 7 && hour < 10) || (hour >= 16 && hour < 19);
    t += (busy ? 2 + rand() * 5 : 5 + rand() * 12) * 60000;
  }

  const photos: ShopPhoto[] = [];
  shifts.forEach((s) => {
    const w = workers.find((x) => x.id === s.workerId);
    if (!w) return;
    const start = new Date(s.clockIn).getTime();
    const end = s.clockOut ? new Date(s.clockOut).getTime() : nowMs;
    photos.push({
      id: `seed-p${s.id}-0`,
      workerId: w.id,
      worker: w.name,
      kind: 'clockin',
      takenAt: new Date(start - 2 * 60000).toISOString(),
      status: 'unverified',
      verified: null,
      demo: true,
    });
    const stopAt = w.id === 3 ? end - 74 * 60000 : end - 8 * 60000;
    let p = start + 57 * 60000;
    let k = 1;
    while (p < stopAt) {
      photos.push({
        id: `seed-p${s.id}-${k++}`,
        workerId: w.id,
        worker: w.name,
        kind: 'hourly',
        takenAt: new Date(p).toISOString(),
        status: 'unverified',
        verified: null,
        demo: true,
      });
      p += (54 + rand() * 8) * 60000;
    }
  });
  photos.sort((a, b) => b.takenAt.localeCompare(a.takenAt));

  const expenses: DemoExpense[] = [
    { h: 6, m: 5, category: 'Milk', amount: 1180, note: '24 L from the dairy van' },
    { h: 9, m: 40, category: 'Sugar', amount: 210, note: '5 kg' },
    { h: 12, m: 15, category: 'Cups', amount: 340, note: 'Kulhads, 200 pcs' },
  ]
    .filter((e) => at(e.h, e.m) <= nowMs)
    .map((e, i) => ({
      id: `seed-e${i}`,
      category: e.category,
      amount: e.amount,
      note: e.note,
      by: DEMO_OWNER.name,
      at: new Date(at(e.h, e.m)).toISOString(),
    }));

  return {
    version: 1,
    day,
    menu,
    workers,
    sales: sales.reverse(),
    shifts,
    expenses,
    photos,
    target: prev?.target ?? 5000,
    location: prev?.location ?? null,
  };
}

const dayStart = (now: number) => {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

function todays<T>(list: T[], get: (x: T) => string, now: number): T[] {
  const d0 = dayStart(now);
  return list.filter((x) => new Date(get(x)).getTime() >= d0);
}

export function openShift(state: DemoState, workerId: number, now = Date.now()): DemoShift | null {
  const s = state.shifts.find((x) => x.workerId === workerId && !x.clockOut);
  if (!s) return null;
  if (shiftHours(s, now) >= MAX_SHIFT_HOURS) return null;
  return s;
}

function teamCard(state: DemoState, w: Worker, now: number, sales: DemoSale[]): TeamCard {
  const sh = openShift(state, w.id, now);
  const mine = todays(state.photos, (p) => p.takenAt, now)
    .filter((p) => p.workerId === w.id && (p.kind === 'clockin' || p.kind === 'hourly'))
    .sort((a, b) => b.takenAt.localeCompare(a.takenAt));
  const last = mine[0];
  const shStart = sh ? new Date(sh.clockIn).getTime() - 10 * 60000 : 0;
  const ok = mine.filter((p) => p.verified !== false && (!sh || new Date(p.takenAt).getTime() >= shStart));
  const ref = ok[0]?.takenAt ?? sh?.clockIn ?? null;
  const mins = sh && ref ? minsAgo(ref, now) : null;
  let status: TeamCard['status'] = 'off';
  if (sh) {
    status = 'ok';
    if (last && new Date(last.takenAt).getTime() >= shStart && last.status === 'outside') status = 'outside';
    else if (mins != null && mins >= 70) status = 'late';
    else if (mins != null && mins >= 55) status = 'watch';
  }
  const mySales = sales.filter((s) => s.workerId === w.id);
  const hours = todays(state.shifts, (s) => s.clockIn, now)
    .filter((s) => s.workerId === w.id)
    .reduce((a, s) => a + shiftHours(s, now), 0);
  return {
    id: w.id,
    name: w.name,
    onShift: !!sh,
    status,
    minutesSincePhoto: mins,
    hours: Math.round(hours * 10) / 10,
    sales: mySales.reduce((a, s) => a + s.amount, 0),
    qty: mySales.reduce((a, s) => a + s.qty, 0),
  };
}

export function demoHome(state: DemoState, now = Date.now()): HomeView {
  const sales = todays(state.sales, (s) => s.soldAt, now).sort((a, b) => b.soldAt.localeCompare(a.soldAt));
  const exps = todays(state.expenses, (e) => e.at, now);
  const total = sales.reduce((a, s) => a + s.amount, 0);
  const cash = sales.filter((s) => s.mode === 'cash').reduce((a, s) => a + s.amount, 0);
  const upi = total - cash;
  const spent = exps.reduce((a, e) => a + e.amount, 0);
  const rate: Record<number, number> = {};
  state.workers.filter((w) => w.active).forEach((w) => (rate[w.id] = w.hourly_rate));
  const salary = todays(state.shifts, (s) => s.clockIn, now).reduce(
    (a, s) => a + shiftHours(s, now) * (rate[s.workerId] ?? 0),
    0,
  );
  const byItem: Record<string, number> = {};
  sales.forEach((s) => (byItem[s.item] = (byItem[s.item] ?? 0) + s.qty));
  const best = Object.keys(byItem).sort((a, b) => byItem[b] - byItem[a])[0] ?? null;
  const cards = state.workers.filter((w) => w.active).map((w) => teamCard(state, w, now, sales));
  const alerts: HomeAlert[] = cards
    .filter((c) => c.status === 'late')
    .map((c) => ({ type: 'missed_photo' as const, worker: c.name, minutesAgo: c.minutesSincePhoto }));
  const onNow = cards.filter((c) => c.onShift);
  const bySeller: Record<string, number> = {};
  sales.forEach((s) => (bySeller[s.worker] = (bySeller[s.worker] ?? 0) + s.amount));
  const sellers = Object.entries(bySeller).sort((a, b) => b[1] - a[1]);
  let headline: string;
  if (!sales.length) {
    headline = 'No sales yet today.' + (onNow.length ? ` ${onNow.length} on shift.` : ' Nobody is on shift yet.');
  } else {
    headline = `${inr(total)} in sales so far.`;
    if (sellers.length > 1) headline += ` ${sellers[0][0]} is leading with ${inr(sellers[0][1])}.`;
    else if (best) headline += ` ${best} is the top seller.`;
  }
  return {
    totalSales: total,
    totalQty: sales.reduce((a, s) => a + s.qty, 0),
    orders: sales.length,
    cash,
    upi,
    cashDrawer: cash - spent,
    expenses: spent,
    salary,
    profit: total - spent - salary,
    target: state.target,
    headline,
    bestSeller: best,
    workers: cards,
    alerts,
    recent: sales.slice(0, 5).map((s) => ({
      item: s.item,
      worker: s.worker,
      amount: s.amount,
      qty: s.qty,
      mode: s.mode,
      soldAt: s.soldAt,
    })),
  };
}

export function demoMySales(state: DemoState, workerId: number, now = Date.now()): MySales {
  const sales = todays(state.sales, (s) => s.soldAt, now).filter((s) => s.workerId === workerId);
  const by: Record<string, number> = {};
  sales.forEach((s) => (by[s.item] = (by[s.item] ?? 0) + s.qty));
  return {
    total_qty: sales.reduce((a, s) => a + s.qty, 0),
    total_amount: sales.reduce((a, s) => a + s.amount, 0),
    by_item: by,
  };
}

export function demoSalary(state: DemoState, workerId: number, now = Date.now()): MySalary {
  const w = state.workers.find((x) => x.id === workerId);
  const rate = w?.hourly_rate ?? 0;
  const hours = todays(state.shifts, (s) => s.clockIn, now)
    .filter((s) => s.workerId === workerId)
    .reduce((a, s) => a + shiftHours(s, now), 0);
  return {
    hours: Math.round(hours * 100) / 100,
    rate,
    earned: Math.round(hours * rate * 100) / 100,
    on_shift: !!openShift(state, workerId, now),
  };
}

export function demoPhotoStatus(state: DemoState, workerId: number, now = Date.now()): PhotoState {
  const sh = openShift(state, workerId, now);
  let last: ShopPhoto | undefined;
  if (sh) {
    const since = new Date(sh.clockIn).getTime() - 10 * 60000;
    last = state.photos
      .filter(
        (p) =>
          p.workerId === workerId &&
          (p.kind === 'clockin' || p.kind === 'hourly') &&
          p.verified !== false &&
          new Date(p.takenAt).getTime() >= since,
      )
      .sort((a, b) => b.takenAt.localeCompare(a.takenAt))[0];
  }
  const mins = last ? minsAgo(last.takenAt, now) : null;
  return {
    on_shift: !!sh,
    due: !!sh && (mins == null || mins >= PHOTO_EVERY_MIN),
    interval_min: PHOTO_EVERY_MIN,
    minutes_since: mins,
    minutes_left: mins == null ? 0 : Math.max(0, PHOTO_EVERY_MIN - mins),
    last_photo_at: last?.takenAt ?? null,
  };
}

export function demoTeam(state: DemoState, now = Date.now()): TeamRow[] {
  return state.workers.map((w) => {
    const s = demoSalary(state, w.id, now);
    return { worker: w, hours: s.hours, earned: s.earned, onShift: s.on_shift };
  });
}

export function hasRecentClockinPhoto(state: DemoState, workerId: number, now = Date.now()): boolean {
  return state.photos.some(
    (p) =>
      p.workerId === workerId &&
      p.kind === 'clockin' &&
      p.verified !== false &&
      now - new Date(p.takenAt).getTime() <= 10 * 60000,
  );
}

export function photoStatusLabel(p: { status: PhotoStatus | string; demo?: boolean }): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'accent';
} {
  switch (p.status) {
    case 'verified':
      return { label: 'At shop', tone: 'success' };
    case 'passed':
      return { label: 'Passed check', tone: 'success' };
    case 'unsure':
      return { label: 'Unsure, review', tone: 'warning' };
    case 'outside':
      return { label: 'Outside shop', tone: 'danger' };
    case 'failed':
      return { label: 'Failed check', tone: 'danger' };
    case 'no_location':
      return { label: 'No location', tone: 'danger' };
    case 'no_shop':
      return { label: 'Not checked', tone: 'neutral' };
    default:
      return { label: p.demo ? 'Sample, unverified' : 'Unverified', tone: 'accent' };
  }
}
