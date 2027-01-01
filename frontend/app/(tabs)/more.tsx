import { Feather } from '@expo/vector-icons';
import type { MenuItem } from '@workspace/api-client-react';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useFeedback } from '@/components/Feedback';
import {
  Button,
  Card,
  Empty,
  ErrorState,
  F,
  Field,
  ModeBadge,
  Pill,
  Row,
  Screen,
  SectionTitle,
  Segment,
  Sheet,
  Skeleton,
  Tap,
  go,
  serif,
} from '@/components/ui';
import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import { readLocation } from '@/hooks/usePhotoCapture';
import { useExpensesData, useLocationData, useMenuData, useTargetData } from '@/hooks/useShopData';
import { DEMO_SHOP_NAME, inr, timeLabel, type Role } from '@/lib/shop';

export default function MoreScreen() {
  const s = useShop();
  const owner = s.role === 'owner' && !s.needsLogin;
  return (
    <Screen kicker="Shop settings" title="More" right={<ModeBadge />} testID="more">
      <ConnectionCard />
      {owner ? (
        <>
          <TargetCard />
          <MenuCard />
          <Button label="Shop tools & reports" icon="bar-chart-2" onPress={() => go('/operations')} />
          <ExpensesCard />
          <LocationCard />
        </>
      ) : !s.needsLogin ? (
        <ExpensesCard addOnly />
      ) : null}
    </Screen>
  );
}

function ConnectionCard() {
  const s = useShop();
  const c = useColors();
  const { notify, confirm } = useFeedback();

  const logout = async () => {
    const r = await confirm({
      title: 'Sign out?',
      message: 'You will return to the demo shop. You can sign in again any time.',
      confirmLabel: 'Sign out',
    });
    if (r !== 'confirm') return;
    const res = await s.logout();
    notify(res.message, res.ok ? 'neutral' : 'warning');
  };

  if (s.mode === 'demo') {
    return (
      <>
        <Card tone="ink" style={{ gap: 12 }}>
          <Pill label="DEMO MODE" tone="accent" icon="eye" />
          <Text style={{ fontFamily: serif, fontSize: 22, color: c.primaryForeground }}>{DEMO_SHOP_NAME}</Text>
          <Text style={{ fontFamily: F.r, fontSize: 13, color: c.primaryForeground, opacity: 0.8, lineHeight: 19 }}>
            A sample tea stall with invented workers and sales, regenerated each morning. Everything you change is saved on this phone only. No server is connected yet.
          </Text>
          <Button label="Connect your shop" icon="link" variant="accent" onPress={() => go('/connect')} testID="connect-shop" />
        </Card>
        <SectionTitle title="Preview as" />
        <Card style={{ gap: 10 }}>
          <Segment<Role>
            value={s.previewRole}
            onChange={(r) => {
              s.setPreviewRole(r);
              notify(r === 'owner' ? 'Previewing the owner view.' : `Previewing worker view as ${s.demo.workers.find((w) => w.id === 2)?.name ?? 'Ravi'}.`, 'neutral');
            }}
            options={[
              { value: 'owner', label: 'Owner', icon: 'briefcase' },
              { value: 'worker', label: 'Worker', icon: 'user' },
            ]}
          />
          <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
            Preview only. On a real shop the role comes from the account you sign in with.
          </Text>
          <Button
            label="Reset demo data"
            icon="rotate-ccw"
            variant="ghost"
            small
            onPress={async () => {
              const r = await confirm({
                title: 'Reset the demo?',
                message: 'Restores the sample menu, team and today’s sample sales. Your demo changes are cleared.',
                confirmLabel: 'Reset demo',
                destructive: true,
              });
              if (r === 'confirm') {
                s.resetDemo();
                notify('Demo shop reset.', 'neutral');
              }
            }}
          />
        </Card>
      </>
    );
  }

  return (
    <Card style={{ gap: 12 }}>
      <Row>
        <View style={[styles.icon, { backgroundColor: s.needsLogin ? c.destructiveSoft : c.successSoft }]}>
          <Feather name="server" size={18} color={s.needsLogin ? c.destructive : c.success} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: F.s, color: c.foreground, fontSize: 15 }}>{s.account?.name ?? 'Your shop'}</Text>
          <Text style={{ fontFamily: F.r, color: c.mutedForeground, fontSize: 12 }} numberOfLines={1}>
            @{s.account?.username} · {s.account?.role} · {s.account?.serverUrl.replace(/^https:\/\//, '')}
          </Text>
        </View>
      </Row>
      {s.queue.length ? (
        <Text style={{ fontFamily: F.m, fontSize: 13, color: c.warning }}>
          {s.queue.length} sale(s) not on the server yet. Sign-out is blocked until they are sent or resolved in Sell.
        </Text>
      ) : null}
      {s.needsLogin ? <Button label="Sign in again" icon="log-in" onPress={() => go('/connect')} /> : null}
      <Button label={s.needsLogin ? 'Leave and use demo' : 'Sign out'} icon="log-out" variant="ghost" onPress={logout} testID="logout" />
    </Card>
  );
}

function TargetCard() {
  const s = useShop();
  const c = useColors();
  const { notify } = useFeedback();
  const t = useTargetData();
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0 || n > 10000000) return setErr('Enter an amount above ₹0.');
    setBusy(true);
    const r = await s.setTarget(n);
    setBusy(false);
    notify(r.message, r.ok ? 'success' : 'danger');
    if (r.ok) setOpen(false);
  };
  return (
    <>
      <SectionTitle title="Daily target" />
      <Tap
        onPress={() => {
          setVal(String(t.data ?? ''));
          setErr(null);
          setOpen(true);
        }}
        style={[styles.rowCard, { backgroundColor: c.card, borderColor: c.border }]}
        testID="edit-target"
      >
        <Feather name="target" size={20} color={c.primary} />
        <View style={{ flex: 1 }}>
          {t.loading ? <Skeleton h={22} w={120} /> : t.error ? (
            <Text style={{ fontFamily: F.m, color: c.destructive }}>{t.error}</Text>
          ) : (
            <Text style={{ fontFamily: serif, fontSize: 24, color: c.foreground }}>{inr(t.data ?? 0)}</Text>
          )}
          <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>Sales goal shown on Home</Text>
        </View>
        <Feather name="edit-2" size={16} color={c.mutedForeground} />
      </Tap>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Daily target">
        <Field label="Target (₹)" value={val} onChangeText={setVal} keyboardType="number-pad" error={err} />
        <Button label="Save target" icon="check" onPress={save} loading={busy} />
      </Sheet>
    </>
  );
}

function MenuCard() {
  const s = useShop();
  const c = useColors();
  const { notify, confirm } = useFeedback();
  const menu = useMenuData();
  const [edit, setEdit] = useState<MenuItem | 'new' | null>(null);
  const list = s.mode === 'live' ? [...(menu.data ?? []), ...s.retiredMenu.filter((r) => !(menu.data ?? []).some((m) => m.id === r.id))] : menu.data ?? [];

  const toggle = async (m: MenuItem) => {
    if (m.active) {
      const r = await confirm({
        title: `Hide ${m.name}?`,
        message:
          s.mode === 'live'
            ? 'It disappears from Sell. Your server only lists active items, so after this session you would need the item id to bring it back.'
            : 'It disappears from Sell. You can bring it back here.',
        confirmLabel: 'Deactivate',
        destructive: true,
      });
      if (r !== 'confirm') return;
    }
    const res = await s.updateMenu(m, { active: !m.active });
    notify(res.message, res.ok ? 'success' : 'danger');
  };

  return (
    <>
      <SectionTitle title="Menu" action="Add item" onAction={() => setEdit('new')} />
      {menu.loading ? (
        <Skeleton h={120} r={16} />
      ) : menu.error ? (
        <ErrorState message={menu.error} onRetry={menu.refetch} />
      ) : list.length === 0 ? (
        <Empty icon="book-open" title="No menu yet" body="Add cutting chai, snacks, anything you sell." action="Add item" onAction={() => setEdit('new')} />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {list.map((m, i) => (
            <View key={m.id} style={[styles.line, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
              <Tap onPress={() => setEdit(m)} style={{ flex: 1 }} testID={`edit-menu-${m.id}`}>
                <Text style={{ fontFamily: F.s, fontSize: 15, color: m.active ? c.foreground : c.mutedForeground, textDecorationLine: m.active ? 'none' : 'line-through' }}>
                  {m.name}
                </Text>
                <Text style={{ fontFamily: serif, fontSize: 15, color: c.primary }}>{inr(m.price)}</Text>
              </Tap>
              <Tap onPress={() => toggle(m)} hitSlop={8}>
                <Pill label={m.active ? 'ON MENU' : 'HIDDEN'} tone={m.active ? 'success' : 'neutral'} />
              </Tap>
            </View>
          ))}
        </Card>
      )}
      <MenuSheet item={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function MenuSheet({ item, onClose }: { item: MenuItem | 'new' | null; onClose: () => void }) {
  const s = useShop();
  const { notify } = useFeedback();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const k = item === 'new' ? 'new' : item ? String(item.id) : null;
  if (k !== key) {
    setKey(k);
    setName(item && item !== 'new' ? item.name : '');
    setPrice(item && item !== 'new' ? String(item.price) : '');
    setErrs({});
  }
  const save = async () => {
    const e: Record<string, string> = {};
    if (!name.trim() || name.trim().length > 40) e.name = 'Name is required (max 40).';
    const p = Number(price);
    if (!Number.isFinite(p) || p <= 0 || p > 100000) e.price = 'Price must be above ₹0.';
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const r = item === 'new' ? await s.addMenu(name.trim(), p) : item ? await s.updateMenu(item, { name: name.trim(), price: p }) : null;
    setBusy(false);
    if (!r) return;
    notify(r.message, r.ok ? 'success' : 'danger');
    if (r.ok) onClose();
  };
  return (
    <Sheet visible={!!item} onClose={onClose} title={item === 'new' ? 'New menu item' : 'Edit item'}>
      <Field label="Name" value={name} onChangeText={setName} error={errs.name} placeholder="Kesar Chai" />
      <Field label="Price (₹)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" error={errs.price} placeholder="20" />
      <Button label={item === 'new' ? 'Add to menu' : 'Save changes'} icon="check" onPress={save} loading={busy} testID="menu-save" />
    </Sheet>
  );
}

const CATS = ['Milk', 'Sugar', 'Tea leaves', 'Gas', 'Snacks stock', 'Cups', 'Rent', 'Other'];

function ExpensesCard({ addOnly }: { addOnly?: boolean }) {
  const s = useShop();
  const c = useColors();
  const { notify } = useFeedback();
  const ex = useExpensesData(); // owner-only list; never rendered when addOnly
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState('Milk');
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = Number(amt);
    if (!Number.isFinite(n) || n <= 0) return setErr('Enter an amount above ₹0.');
    if (note.length > 200) return setErr('Note is too long (200 max).');
    setBusy(true);
    const r = await s.addExpense(cat, n, note.trim());
    setBusy(false);
    notify(r.message, r.ok ? 'success' : 'danger');
    if (r.ok) {
      setAmt('');
      setNote('');
      setOpen(false);
    }
  };
  const rows = ex.data ?? [];
  const total = rows.reduce((a, e) => a + e.amount, 0);
  return (
    <>
      <SectionTitle title={addOnly ? 'Shop expense' : s.mode === 'live' ? 'Expenses · 7 days' : 'Expenses'} action="Add" onAction={() => { setErr(null); setOpen(true); }} />
      {addOnly ? (
        <Button label="Log a shop expense" icon="plus" variant="soft" onPress={() => { setErr(null); setOpen(true); }} testID="worker-expense" />
      ) : ex.loading ? (
        <Skeleton h={100} r={16} />
      ) : ex.error ? (
        <ErrorState message={ex.error} onRetry={ex.refetch} />
      ) : rows.length === 0 ? (
        <Empty icon="file-text" title="No expenses logged" body="Milk, gas, cups. Log them so profit is honest." action="Add expense" onAction={() => setOpen(true)} />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 10 }}>
            <Text style={{ fontFamily: F.m, color: c.mutedForeground }}>{rows.length} entries</Text>
            <Text style={{ fontFamily: serif, fontSize: 20, color: c.destructive }}>{inr(total)}</Text>
          </Row>
          {rows.slice(0, 12).map((e) => (
            <View key={String(e.id)} style={[styles.line, { borderTopWidth: 1, borderTopColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.s, color: c.foreground }}>{e.category}</Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }} numberOfLines={1}>
                  {new Date(e.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} {timeLabel(e.at)} · {e.by}
                  {e.note ? ` · ${e.note}` : ''}
                </Text>
              </View>
              <Text style={{ fontFamily: serif, fontSize: 16, color: c.foreground }}>{inr(e.amount)}</Text>
            </View>
          ))}
        </Card>
      )}
      <Sheet visible={open} onClose={() => setOpen(false)} title="Add expense">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CATS.map((x) => (
            <Tap key={x} onPress={() => setCat(x)} style={[styles.chip, { backgroundColor: cat === x ? c.ink : c.muted }]}>
              <Text style={{ fontFamily: F.s, fontSize: 13, color: cat === x ? c.primaryForeground : c.foreground }}>{x}</Text>
            </Tap>
          ))}
        </View>
        <Field label="Amount (₹)" value={amt} onChangeText={setAmt} keyboardType="decimal-pad" error={err} placeholder="450" />
        <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="10 L from Gokul dairy" maxLength={200} />
        <Button label="Add expense" icon="plus" onPress={save} loading={busy} testID="expense-save" />
      </Sheet>
    </>
  );
}

function LocationCard() {
  const s = useShop();
  const c = useColors();
  const { notify } = useFeedback();
  const loc = useLocationData();
  const [reading, setReading] = useState<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  const [radius, setRadius] = useState('150');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);

  const read = async () => {
    setLocating(true);
    const r = await readLocation();
    setLocating(false);
    if (r.denied) return notify('Location permission denied. Allow it in Settings to set the shop location.', 'danger');
    if (!r.loc) return notify(r.error ?? 'Could not read GPS.', 'danger');
    setReading(r.loc);
    setRadius(String(loc.data?.radius_m ?? 150));
    setErr(null);
  };
  const save = async () => {
    const n = Number(radius);
    if (!Number.isFinite(n) || n < 20 || n > 2000) return setErr('Radius must be 20 to 2000 m.');
    if (!reading) return;
    setBusy(true);
    const r = await s.setLocation(reading.lat, reading.lng, n);
    setBusy(false);
    notify(r.message, r.ok ? 'success' : 'danger');
    if (r.ok) setReading(null);
  };

  return (
    <>
      <SectionTitle title="Shop location" />
      <Card style={{ gap: 12 }}>
        {loc.loading ? (
          <Skeleton h={40} />
        ) : loc.error ? (
          <ErrorState message={loc.error} onRetry={loc.refetch} />
        ) : loc.data?.configured ? (
          <Row>
            <Feather name="map-pin" size={20} color={c.success} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.s, color: c.foreground }}>
                {loc.data.lat?.toFixed(5)}, {loc.data.lng?.toFixed(5)}
              </Text>
              <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>Photos within {loc.data.radius_m} m count as at the shop</Text>
            </View>
          </Row>
        ) : (
          <Row>
            <Feather name="map-pin" size={20} color={c.mutedForeground} />
            <Text style={{ flex: 1, fontFamily: F.r, fontSize: 13, color: c.mutedForeground }}>
              Not set. Worker photos are not checked against a location until you set it, standing at the counter.
            </Text>
          </Row>
        )}
        <Button label="Use this phone's location" icon="crosshair" variant="soft" onPress={read} loading={locating} testID="read-location" />
      </Card>
      <Sheet visible={!!reading} onClose={() => setReading(null)} title="Set shop location">
        <Text style={{ fontFamily: F.m, color: c.foreground }}>
          {reading?.lat.toFixed(5)}, {reading?.lng.toFixed(5)}
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground }}>
          GPS accuracy ±{Math.round(reading?.accuracy ?? 0)} m. Stand at the counter for the best fix.
        </Text>
        <Field label="Radius (m)" value={radius} onChangeText={setRadius} keyboardType="number-pad" error={err} hint="20–2000 m. 100–200 m suits most stalls." />
        <Button label="Save location" icon="check" onPress={save} loading={busy} testID="location-save" />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderRadius: 18, padding: 16 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99 },
});
