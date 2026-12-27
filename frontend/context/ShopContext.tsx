import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import {
  clockInShop,
  clockOutShop,
  createShopExpense,
  createShopMenu,
  createShopWorker,
  getShopMe,
  loginShop,
  setAuthTokenGetter,
  setBaseUrl,
  setShopLocation,
  setShopTarget,
  syncShopSales,
  undoShopSale,
  updateShopMenu,
  updateShopWorker,
  uploadShopPhoto,
  type MenuItem,
  type UpdateShopWorkerBody,
  type UploadShopPhotoBodyKind,
} from '@workspace/api-client-react';
import * as Haptics from 'expo-haptics';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import {
  DEMO_OWNER,
  DEMO_WORKER_ID,
  hasRecentClockinPhoto,
  openShift,
  seedDemo,
  shiftHours,
  todayKey,
  uid,
  type DemoState,
  type PayMode,
  type Role,
} from '@/lib/shop';
import { clearSession, loadSession, saveSession } from '@/lib/session';

export interface Account {
  serverUrl: string;
  username: string;
  name: string;
  role: Role;
  userId: number | null;
}
export interface QueuedSale {
  client_id: string;
  item_id: number;
  qty: number;
  payment_mode: PayMode;
  sold_at: string;
  item: string;
  amount: number;
  state: 'pending' | 'failed';
  error?: string;
  attempts: number;
}
export interface Result {
  ok: boolean;
  message: string;
  tone?: 'success' | 'warning' | 'danger' | 'neutral';
}
export interface PhotoInput {
  kind: UploadShopPhotoBodyKind;
  uri: string;
  mimeType?: string | null;
  loc: { lat: number; lng: number; accuracy: number | null } | null;
}

interface ShopValue {
  ready: boolean;
  mode: 'demo' | 'live';
  account: Account | null;
  token: string | null;
  needsLogin: boolean;
  isLive: boolean;
  role: Role;
  me: { id: number; name: string };
  previewRole: Role;
  setPreviewRole: (r: Role) => void;
  demo: DemoState;
  resetDemo: () => void;
  queue: QueuedSale[];
  syncing: boolean;
  lastSyncAt: string | null;
  syncNote: string | null;
  syncNow: () => Promise<void>;
  retryFailed: () => Promise<void>;
  discardQueued: (clientId: string) => Promise<void>;
  recordSale: (lines: { item: MenuItem; qty: number }[], mode: PayMode) => Promise<Result>;
  undoLast: () => Promise<Result>;
  login: (url: string, username: string, password: string) => Promise<Result>;
  logout: () => Promise<Result>;
  retiredMenu: MenuItem[];
  cachedMenu: MenuItem[] | null;
  cacheMenu: (m: MenuItem[]) => void;
  reportAuthError: (e: unknown) => void;
  addMenu: (name: string, price: number) => Promise<Result>;
  updateMenu: (item: MenuItem, patch: { name?: string; price?: number; active?: boolean }) => Promise<Result>;
  addWorker: (b: { name: string; username: string; password: string; hourly_rate: number }) => Promise<Result>;
  updateWorker: (id: number, patch: UpdateShopWorkerBody) => Promise<Result>;
  clockIn: () => Promise<Result>;
  clockOut: () => Promise<Result>;
  setTarget: (n: number) => Promise<Result>;
  setLocation: (lat: number, lng: number, radius: number) => Promise<Result>;
  addExpense: (category: string, amount: number, note: string) => Promise<Result>;
  savePhoto: (p: PhotoInput) => Promise<Result>;
}

const Ctx = createContext<ShopValue | null>(null);

const K_DEMO = 'chai.demo.v1';
const K_MODE = 'chai.mode';
const K_ACCOUNT = 'chai.account';
const K_PREVIEW = 'chai.previewRole';
const qKey = (a: Account) => `chai.queue:${a.serverUrl}|${a.username}`;
const menuKey = (a: Account) => `chai.menu:${a.serverUrl}|${a.username}`;
const retiredKey = (a: Account) => `chai.retired:${a.serverUrl}|${a.username}`;

// Session token: memory for requests, mirrored to SecureStore (native) / sessionStorage (web).
let memoryToken: string | null = null;
setAuthTokenGetter(() => memoryToken);

function status(e: unknown): number | null {
  if (e && typeof e === 'object' && 'status' in e && typeof (e as { status: unknown }).status === 'number')
    return (e as { status: number }).status;
  return null;
}

export function errMsg(e: unknown): string {
  const st = status(e);
  if (st != null) {
    const data = (e as { data?: unknown }).data;
    if (data && typeof data === 'object' && 'detail' in data) {
      const d = (data as { detail: unknown }).detail;
      if (typeof d === 'string') return d;
      if (Array.isArray(d) && d[0] && typeof d[0] === 'object' && 'msg' in d[0]) return String(d[0].msg);
    }
    if (st === 401) return 'Session expired or wrong login. Sign in again.';
    if (st === 403) return 'Only the owner can do that.';
    if (st >= 500) return `Server error (${st}). Try again shortly.`;
    return `Request failed (${st}).`;
  }
  return "Couldn't reach the server. Check the address and your internet.";
}

function haptic(kind: 'ok' | 'warn' = 'ok') {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(
    kind === 'ok' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
  ).catch(() => {});
}

export function normalizeServerUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !u.hostname) return null;
  if (u.username || u.password || u.search || u.hash) return null;
  const path = u.pathname.replace(/\/+$/, '');
  return `https://${u.host}${path}`;
}

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [account, setAccount] = useState<Account | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [previewRole, setPreviewRoleState] = useState<Role>('owner');
  const [demo, setDemo] = useState<DemoState>(() => seedDemo());
  const demoRef = useRef(demo);
  const [queue, setQueue] = useState<QueuedSale[]>([]);
  const queueRef = useRef<QueuedSale[]>([]);
  const queueKeyRef = useRef<string | null>(null);
  const opChain = useRef<Promise<unknown>>(Promise.resolve());
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [retiredMenu, setRetiredMenuState] = useState<MenuItem[]>([]);
  const [cachedMenu, setCachedMenu] = useState<MenuItem[] | null>(null);
  const accountRef = useRef<Account | null>(null);
  accountRef.current = account;
  const setRetiredMenu = useCallback((fn: (x: MenuItem[]) => MenuItem[]) => {
    setRetiredMenuState((prev) => {
      const next = fn(prev);
      const a = accountRef.current;
      if (a) AsyncStorage.setItem(retiredKey(a), JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  const cacheMenu = useCallback((m: MenuItem[]) => {
    const a = accountRef.current;
    if (!a || !memoryToken) return;
    setCachedMenu(m);
    AsyncStorage.setItem(menuKey(a), JSON.stringify(m)).catch(() => {});
  }, []);

  const isLive = mode === 'live' && !!token;
  const needsLogin = mode === 'live' && !token;

  // ---------- boot ----------
  useEffect(() => {
    (async () => {
      try {
        const [d, m, a, p] = await Promise.all([
          AsyncStorage.getItem(K_DEMO),
          AsyncStorage.getItem(K_MODE),
          AsyncStorage.getItem(K_ACCOUNT),
          AsyncStorage.getItem(K_PREVIEW),
        ]);
        let state: DemoState | null = d ? (JSON.parse(d) as DemoState) : null;
        if (!state || state.day !== todayKey()) {
          state = seedDemo(state);
          await AsyncStorage.setItem(K_DEMO, JSON.stringify(state));
        }
        demoRef.current = state;
        setDemo(state);
        if (p === 'worker' || p === 'owner') setPreviewRoleState(p);
        const acct = a ? (JSON.parse(a) as Account) : null;
        if (acct) {
          setAccount(acct);
          setBaseUrl(acct.serverUrl);
        }
        if (m === 'live' && acct) {
          const sess = await loadSession();
          if (sess && sess.serverUrl === acct.serverUrl && sess.username === acct.username) {
            memoryToken = sess.token;
            setToken(sess.token);
          }
          setMode('live');
        }
      } catch {
        // corrupt storage: fall back to a fresh sample day
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const updateDemo = useCallback((fn: (d: DemoState) => DemoState) => {
    const next = fn(demoRef.current);
    demoRef.current = next;
    setDemo(next);
    AsyncStorage.setItem(K_DEMO, JSON.stringify(next)).catch(() => {});
  }, []);

  // ---------- queue (serialized, persisted before UI acknowledges) ----------
  const queueOp = useCallback(<T,>(fn: (cur: QueuedSale[]) => { next: QueuedSale[]; out: T }): Promise<T> => {
    const run = opChain.current.then(async () => {
      const { next, out } = fn(queueRef.current);
      const key = queueKeyRef.current;
      if (key) await AsyncStorage.setItem(key, JSON.stringify(next));
      queueRef.current = next;
      setQueue(next);
      return out;
    });
    opChain.current = run.catch(() => {});
    return run;
  }, []);

  useEffect(() => {
    if (!account) {
      queueKeyRef.current = null;
      queueRef.current = [];
      setQueue([]);
      return;
    }
    const key = qKey(account);
    queueKeyRef.current = key;
    let cancelled = false;
    opChain.current = opChain.current.then(async () => {
      const raw = await AsyncStorage.getItem(key);
      if (cancelled) return;
      const q = raw ? (JSON.parse(raw) as QueuedSale[]) : [];
      const [mRaw, rRaw] = await Promise.all([AsyncStorage.getItem(menuKey(account)), AsyncStorage.getItem(retiredKey(account))]);
      if (cancelled) return;
      queueRef.current = q;
      setQueue(q);
      setCachedMenu(mRaw ? (JSON.parse(mRaw) as MenuItem[]) : null);
      setRetiredMenuState(rRaw ? (JSON.parse(rRaw) as MenuItem[]) : []);
    });
    return () => {
      cancelled = true;
    };
  }, [account]);

  const handleAuthLoss = useCallback((e: unknown) => {
    if (status(e) === 401 && memoryToken) {
      memoryToken = null;
      setToken(null);
      clearSession();
      setSyncNote('The server ended your session. Sign in again; unsent sales are kept on this phone.');
    }
  }, []);

  // Any query rejected with 401 locks the session (and wipes the stored token).
  useEffect(() => {
    return qc.getQueryCache().subscribe((ev) => {
      if (ev.type === 'updated' && ev.action.type === 'error') handleAuthLoss(ev.action.error);
    });
  }, [qc, handleAuthLoss]);

  const syncNow = useCallback(async () => {
    if (!memoryToken || syncingRef.current) return;
    await opChain.current;
    const batch = queueRef.current.filter((s) => s.state === 'pending').slice(0, 200);
    if (!batch.length) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const res = await syncShopSales({
        sales: batch.map((s) => ({
          item_id: s.item_id,
          qty: s.qty,
          payment_mode: s.payment_mode,
          client_id: s.client_id,
          sold_at: s.sold_at,
        })),
      });
      const byId = new Map<string, { status: string; detail?: string; error?: string }>();
      for (const r of res.results as { client_id?: string; status: string; detail?: string; error?: string }[]) {
        if (r.client_id) byId.set(r.client_id, r);
      }
      const failed = await queueOp((cur) => {
        let f = 0;
        const next = cur.flatMap((s) => {
          const r = byId.get(s.client_id);
          if (!r) return [s];
          if (r.status === 'ok' || r.status === 'duplicate') return [];
          f++;
          return [{ ...s, state: 'failed' as const, error: r.detail ?? r.error ?? r.status, attempts: s.attempts + 1 }];
        });
        return { next, out: f };
      });
      setLastSyncAt(new Date().toISOString());
      setSyncNote(failed ? `${failed} sale${failed > 1 ? 's' : ''} rejected by the server. Review below.` : null);
      qc.invalidateQueries();
    } catch (e) {
      handleAuthLoss(e);
      if (status(e) !== 401) setSyncNote(`${errMsg(e)} Sales stay queued and will retry.`);
      await queueOp((cur) => ({
        next: cur.map((s) => (batch.some((b) => b.client_id === s.client_id) ? { ...s, attempts: s.attempts + 1 } : s)),
        out: null,
      }));
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [qc, queueOp, handleAuthLoss]);

  const syncRef = useRef(syncNow);
  syncRef.current = syncNow;

  useEffect(() => {
    if (!isLive) return;
    syncRef.current();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') syncRef.current();
    });
    const iv = setInterval(() => {
      if (queueRef.current.some((q) => q.state === 'pending')) syncRef.current();
    }, 30000);
    return () => {
      sub.remove();
      clearInterval(iv);
    };
  }, [isLive, queue.length]);

  const retryFailed = useCallback(async () => {
    await queueOp((cur) => ({
      next: cur.map((s) => (s.state === 'failed' ? { ...s, state: 'pending' as const, error: undefined } : s)),
      out: null,
    }));
    await syncRef.current();
  }, [queueOp]);

  const discardQueued = useCallback(
    async (clientId: string) => {
      await queueOp((cur) => ({ next: cur.filter((s) => s.client_id !== clientId), out: null }));
    },
    [queueOp],
  );

  // ---------- identity ----------
  const role: Role = mode === 'live' ? (account?.role ?? 'worker') : previewRole;
  const demoMe =
    previewRole === 'owner'
      ? { id: DEMO_OWNER.id, name: DEMO_OWNER.name }
      : { id: DEMO_WORKER_ID, name: demo.workers.find((w) => w.id === DEMO_WORKER_ID)?.name ?? 'Ravi Kumar' };
  const me = mode === 'live' ? { id: account?.userId ?? 0, name: account?.name ?? '' } : demoMe;
  const meRef = useRef(me);
  meRef.current = me;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const setPreviewRole = useCallback((r: Role) => {
    setPreviewRoleState(r);
    AsyncStorage.setItem(K_PREVIEW, r).catch(() => {});
  }, []);

  const resetDemo = useCallback(() => {
    const fresh = seedDemo();
    demoRef.current = fresh;
    setDemo(fresh);
    AsyncStorage.setItem(K_DEMO, JSON.stringify(fresh)).catch(() => {});
  }, []);

  // ---------- auth ----------
  const login = useCallback(
    async (url: string, username: string, password: string): Promise<Result> => {
      const base = normalizeServerUrl(url);
      if (!base) return { ok: false, message: 'Enter a full https:// address for your shop server.' };
      if (account && queueRef.current.length && (account.serverUrl !== base || account.username !== username.trim())) {
        return {
          ok: false,
          message: `${account.username} still has ${queueRef.current.length} unsent sale(s). Sign in as ${account.username} and sync first.`,
        };
      }
      const prevToken = memoryToken;
      const prevBase = accountRef.current?.serverUrl ?? null;
      // Never send an existing bearer token to a (possibly different) server during login.
      memoryToken = null;
      setBaseUrl(base);
      try {
        const res = await loginShop({ username: username.trim(), password });
        memoryToken = res.access_token;
        let userId: number | null = null;
        try {
          userId = (await getShopMe()).id;
        } catch {
          userId = null;
        }
        const acct: Account = { serverUrl: base, username: username.trim(), name: res.name, role: res.role, userId };
        await saveSession({ serverUrl: base, username: acct.username, token: res.access_token });
        await AsyncStorage.multiSet([
          [K_ACCOUNT, JSON.stringify(acct)],
          [K_MODE, 'live'],
        ]);
        qc.clear();
        setAccount(acct);
        setToken(res.access_token);
        setSyncNote(null);
        setMode('live');
        return { ok: true, message: `Signed in as ${res.name} (${res.role}).` };
      } catch (e) {
        // Restore exactly the previous connection; never leave the wrong base URL behind.
        setBaseUrl(prevBase);
        memoryToken = prevToken;
        if (status(e) === 401) return { ok: false, message: 'Wrong username or password.' };
        return { ok: false, message: errMsg(e) };
      }
    },
    [account, qc],
  );

  const logout = useCallback(async (): Promise<Result> => {
    await opChain.current;
    const n = queueRef.current.length;
    if (n) {
      return {
        ok: false,
        message: `${n} sale${n > 1 ? 's are' : ' is'} not on the server yet. Sync or resolve them before signing out.`,
        tone: 'warning',
      };
    }
    memoryToken = null;
    setToken(null);
    await clearSession();
    qc.clear();
    setMode('demo');
    setSyncNote(null);
    await AsyncStorage.setItem(K_MODE, 'demo');
    return { ok: true, message: 'Signed out. Back to the demo shop.' };
  }, [qc]);

  // ---------- generic live runner ----------
  const live = useCallback(
    async (fn: () => Promise<unknown>, ok: string | ((r: unknown) => string)): Promise<Result> => {
      if (!memoryToken) return { ok: false, message: 'Sign in to your shop first.' };
      try {
        const r = await fn();
        await qc.invalidateQueries();
        return { ok: true, message: typeof ok === 'string' ? ok : ok(r), tone: 'success' };
      } catch (e) {
        handleAuthLoss(e);
        return { ok: false, message: errMsg(e), tone: 'danger' };
      }
    },
    [qc, handleAuthLoss],
  );

  // ---------- sales ----------
  const recordSale = useCallback(
    async (lines: { item: MenuItem; qty: number }[], pay: PayMode): Promise<Result> => {
      const valid = lines.filter((l) => l.qty >= 1);
      if (!valid.length) return { ok: false, message: 'Add an item first.' };
      if (valid.some((l) => l.qty > 100)) return { ok: false, message: 'Max 100 of one item per sale.' };
      const total = valid.reduce((a, l) => a + l.item.price * l.qty, 0);
      const who = meRef.current;
      if (modeRef.current === 'demo') {
        const d = demoRef.current;
        if (who.id !== DEMO_OWNER.id && !openShift(d, who.id)) {
          haptic('warn');
          return { ok: false, message: 'Clock in first (Shift tab).', tone: 'warning' };
        }
        const now = new Date().toISOString();
        updateDemo((s) => ({
          ...s,
          sales: [
            ...valid.map((l) => ({
              id: uid('d'),
              itemId: l.item.id,
              item: l.item.name,
              qty: l.qty,
              amount: l.item.price * l.qty,
              mode: pay,
              workerId: who.id,
              worker: who.name,
              soldAt: now,
            })),
            ...s.sales,
          ],
        }));
        haptic();
        return { ok: true, message: `Saved ${pay.toUpperCase()} sale of ${inrPlain(total)} on this phone (demo).`, tone: 'success' };
      }
      if (!memoryToken) return { ok: false, message: 'Sign in again to record sales.' };
      const soldAt = new Date().toISOString();
      const items: QueuedSale[] = valid.map((l) => ({
        client_id: uid('c'),
        item_id: l.item.id,
        qty: l.qty,
        payment_mode: pay,
        sold_at: soldAt,
        item: l.item.name,
        amount: l.item.price * l.qty,
        state: 'pending',
        attempts: 0,
      }));
      try {
        await queueOp((cur) => ({ next: [...cur, ...items], out: null }));
      } catch {
        return { ok: false, message: 'Could not save the sale on this phone. Nothing was recorded.', tone: 'danger' };
      }
      haptic();
      syncRef.current();
      return { ok: true, message: `${inrPlain(total)} ${pay.toUpperCase()} saved on phone, sending to server.`, tone: 'success' };
    },
    [queueOp, updateDemo],
  );

  const undoLast = useCallback(async (): Promise<Result> => {
    const who = meRef.current;
    if (modeRef.current === 'demo') {
      const d = demoRef.current;
      const mine = d.sales
        .filter((s) => s.workerId === who.id)
        .sort((a, b) => b.soldAt.localeCompare(a.soldAt))[0];
      if (!mine || Date.now() - new Date(mine.soldAt).getTime() > 10 * 60000)
        return { ok: false, message: 'Nothing to undo (only sales from the last 10 minutes).' };
      updateDemo((s) => ({ ...s, sales: s.sales.filter((x) => x.id !== mine.id) }));
      return { ok: true, message: `Removed ${mine.qty} x ${mine.item}.` };
    }
    await opChain.current;
    const pending = [...queueRef.current].filter((s) => s.state === 'pending').pop();
    if (pending && !syncingRef.current) {
      await queueOp((cur) => ({ next: cur.filter((s) => s.client_id !== pending.client_id), out: null }));
      return { ok: true, message: `Removed unsent ${pending.qty} x ${pending.item}.` };
    }
    return live(() => undoShopSale(), 'Last sale removed on the server.');
  }, [live, queueOp, updateDemo]);

  // ---------- menu ----------
  const addMenu = useCallback(
    async (name: string, price: number): Promise<Result> => {
      if (modeRef.current === 'demo') {
        const d = demoRef.current;
        if (d.menu.some((m) => m.name.toLowerCase() === name.toLowerCase()))
          return { ok: false, message: 'Item already exists.' };
        const id = Math.max(0, ...d.menu.map((m) => m.id)) + 1;
        updateDemo((s) => ({ ...s, menu: [...s.menu, { id, name, price, active: true }] }));
        return { ok: true, message: `${name} added.` };
      }
      return live(() => createShopMenu({ name, price }), `${name} added.`);
    },
    [live, updateDemo],
  );

  const updateMenu = useCallback(
    async (item: MenuItem, patch: { name?: string; price?: number; active?: boolean }): Promise<Result> => {
      if (modeRef.current === 'demo') {
        updateDemo((s) => ({ ...s, menu: s.menu.map((m) => (m.id === item.id ? { ...m, ...patch } : m)) }));
        return { ok: true, message: 'Menu updated.' };
      }
      const r = await live(() => updateShopMenu(item.id, patch), 'Menu updated.');
      if (r.ok && patch.active === false) setRetiredMenu((x) => [...x.filter((m) => m.id !== item.id), { ...item, ...patch, active: false }]);
      if (r.ok && patch.active === true) setRetiredMenu((x) => x.filter((m) => m.id !== item.id));
      return r;
    },
    [live, updateDemo],
  );

  // ---------- team ----------
  const addWorker = useCallback(
    async (b: { name: string; username: string; password: string; hourly_rate: number }): Promise<Result> => {
      if (modeRef.current === 'demo') {
        const d = demoRef.current;
        if (d.workers.some((w) => w.username === b.username) || b.username === DEMO_OWNER.username)
          return { ok: false, message: 'Username already taken.' };
        const id = Math.max(5, ...d.workers.map((w) => w.id)) + 1;
        updateDemo((s) => ({
          ...s,
          workers: [...s.workers, { id, name: b.name, username: b.username, role: 'worker', hourly_rate: b.hourly_rate, active: true }],
        }));
        return { ok: true, message: `${b.name} added (demo, password not stored).` };
      }
      return live(() => createShopWorker(b), `${b.name} can now sign in as ${b.username}.`);
    },
    [live, updateDemo],
  );

  const updateWorker = useCallback(
    async (id: number, patch: UpdateShopWorkerBody): Promise<Result> => {
      if (modeRef.current === 'demo') {
        const demoPatch = { ...patch };
        delete demoPatch.new_password;
        updateDemo((s) => ({ ...s, workers: s.workers.map((w) => (w.id === id ? { ...w, ...demoPatch } : w)) }));
        return {
          ok: true,
          message: patch.new_password ? 'Worker updated. Demo passwords are not stored.' : 'Worker updated.',
        };
      }
      return live(() => updateShopWorker(id, patch), 'Worker updated.');
    },
    [live, updateDemo],
  );

  const clockIn = useCallback(async (): Promise<Result> => {
    const who = meRef.current;
    if (modeRef.current === 'demo') {
      const d = demoRef.current;
      if (openShift(d, who.id)) return { ok: false, message: 'Already clocked in.' };
      if (who.id !== DEMO_OWNER.id && d.location && !hasRecentClockinPhoto(d, who.id))
        return { ok: false, message: 'Take a clock-in photo at the shop first.', tone: 'warning' };
      updateDemo((s) => ({
        ...s,
        shifts: [
          ...s.shifts.map((x) =>
            x.workerId === who.id && !x.clockOut
              ? { ...x, clockOut: new Date(new Date(x.clockIn).getTime() + 16 * 3600000).toISOString() }
              : x,
          ),
          { id: uid('sh'), workerId: who.id, clockIn: new Date().toISOString(), clockOut: null },
        ],
      }));
      haptic();
      return { ok: true, message: 'Clocked in. Shift started.', tone: 'success' };
    }
    return live(() => clockInShop(), 'Clocked in. Shift started.');
  }, [live, updateDemo]);

  const clockOut = useCallback(async (): Promise<Result> => {
    const who = meRef.current;
    if (modeRef.current === 'demo') {
      const d = demoRef.current;
      const sh = openShift(d, who.id);
      if (!sh) return { ok: false, message: 'Not clocked in.' };
      const hours = shiftHours(sh);
      const rate = d.workers.find((w) => w.id === who.id)?.hourly_rate ?? 0;
      updateDemo((s) => ({
        ...s,
        shifts: s.shifts.map((x) => (x.id === sh.id ? { ...x, clockOut: new Date().toISOString() } : x)),
      }));
      return { ok: true, message: `Clocked out after ${hours.toFixed(2)} h. Earned ${inrPlain(hours * rate)}.` };
    }
    return live(
      () => clockOutShop(),
      (r) => {
        const o = r as { hours?: number; earned?: number };
        return `Clocked out after ${o.hours ?? 0} h. Earned ${inrPlain(o.earned ?? 0)}.`;
      },
    );
  }, [live, updateDemo]);

  // ---------- settings ----------
  const setTarget = useCallback(
    async (n: number): Promise<Result> => {
      if (modeRef.current === 'demo') {
        updateDemo((s) => ({ ...s, target: n }));
        return { ok: true, message: `Daily target set to ${inrPlain(n)}.` };
      }
      return live(() => setShopTarget({ amount: n }), `Daily target set to ${inrPlain(n)}.`);
    },
    [live, updateDemo],
  );

  const setLocation = useCallback(
    async (lat: number, lng: number, radius: number): Promise<Result> => {
      if (modeRef.current === 'demo') {
        updateDemo((s) => ({ ...s, location: { lat, lng, radius_m: radius } }));
        return { ok: true, message: 'Shop location saved on this phone (demo).' };
      }
      return live(() => setShopLocation({ lat, lng, radius_m: radius }), 'Shop location saved. Photos are now checked against it.');
    },
    [live, updateDemo],
  );

  const addExpense = useCallback(
    async (category: string, amount: number, note: string): Promise<Result> => {
      if (modeRef.current === 'demo') {
        updateDemo((s) => ({
          ...s,
          expenses: [
            { id: uid('e'), category, amount, note: note || null, by: meRef.current.name, at: new Date().toISOString() },
            ...s.expenses,
          ],
        }));
        return { ok: true, message: `${category} ${inrPlain(amount)} added.` };
      }
      return live(() => createShopExpense({ category, amount, ...(note ? { note } : {}) }), `${category} ${inrPlain(amount)} added.`);
    },
    [live, updateDemo],
  );

  // ---------- photos ----------
  const savePhoto = useCallback(
    async (p: PhotoInput): Promise<Result> => {
      const who = meRef.current;
      if (modeRef.current === 'demo') {
        updateDemo((s) => ({
          ...s,
          photos: [
            {
              id: uid('p'),
              workerId: who.id,
              worker: who.name,
              kind: p.kind,
              takenAt: new Date().toISOString(),
              uri: p.uri,
              status: 'unverified',
              verified: null,
              lat: p.loc?.lat ?? null,
              lng: p.loc?.lng ?? null,
              accuracy: p.loc?.accuracy ?? null,
            },
            ...s.photos,
          ],
        }));
        return {
          ok: true,
          tone: 'warning',
          message: p.loc
            ? `Photo saved on this phone. GPS read (±${Math.round(p.loc.accuracy ?? 0)} m) but NOT verified: demo mode has no server check.`
            : 'Photo saved on this phone without location. Demo mode cannot verify where it was taken.',
        };
      }
      if (!memoryToken) return { ok: false, message: 'Sign in again to upload photos.' };
      try {
        let file: Blob;
        if (Platform.OS === 'web') {
          file = await (await fetch(p.uri)).blob();
        } else {
          file = { uri: p.uri, name: `${p.kind}.jpg`, type: p.mimeType ?? 'image/jpeg' } as unknown as Blob;
        }
        const r = (await uploadShopPhoto({
          file,
          kind: p.kind,
          ...(p.loc ? { lat: p.loc.lat, lng: p.loc.lng, ...(p.loc.accuracy != null ? { accuracy: p.loc.accuracy } : {}) } : {}),
        })) as { status?: string; reason?: string | null; distance_m?: number | null };
        await qc.invalidateQueries();
        switch (r.status) {
          case 'verified':
            haptic();
            return { ok: true, tone: 'success', message: `Verified at the shop${r.distance_m != null ? ` (${r.distance_m} m away)` : ''}.` };
          case 'unsure':
            return { ok: true, tone: 'warning', message: r.reason ?? 'Accepted, flagged for owner review.' };
          case 'outside':
            haptic('warn');
            return { ok: false, tone: 'danger', message: r.reason ?? 'You are outside the shop radius.' };
          case 'no_location':
            return { ok: false, tone: 'danger', message: r.reason ?? 'No location received. Allow location and retake.' };
          case 'no_shop':
            return { ok: true, tone: 'neutral', message: 'Uploaded. Shop location is not set, so it was not checked.' };
          default:
            return { ok: true, tone: 'neutral', message: 'Photo uploaded.' };
        }
      } catch (e) {
        handleAuthLoss(e);
        return { ok: false, tone: 'danger', message: `Upload failed: ${errMsg(e)}` };
      }
    },
    [qc, updateDemo, handleAuthLoss],
  );

  const value: ShopValue = {
    ready,
    mode,
    account,
    token,
    needsLogin,
    isLive,
    role,
    me,
    previewRole,
    setPreviewRole,
    demo,
    resetDemo,
    queue,
    syncing,
    lastSyncAt,
    syncNote,
    syncNow,
    retryFailed,
    discardQueued,
    recordSale,
    undoLast,
    login,
    logout,
    retiredMenu,
    cachedMenu,
    cacheMenu,
    reportAuthError: handleAuthLoss,
    addMenu,
    updateMenu,
    addWorker,
    updateWorker,
    clockIn,
    clockOut,
    setTarget,
    setLocation,
    addExpense,
    savePhoto,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function inrPlain(n: number) {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export function useShop(): ShopValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useShop must be used inside ShopProvider');
  return v;
}
