import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useFeedback } from '@/components/Feedback';
import {
  Button,
  Card,
  Empty,
  ErrorState,
  F,
  ModeBadge,
  Pill,
  Row,
  Screen,
  SectionTitle,
  Segment,
  SignedOutState,
  Skeleton,
  Tap,
  go,
  serif,
} from '@/components/ui';
import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import { useMenuData, useMySales } from '@/hooks/useShopData';
import { inr, timeLabel, type PayMode } from '@/lib/shop';

export default function SellScreen() {
  const s = useShop();
  const c = useColors();
  const { notify, confirm } = useFeedback();
  const menu = useMenuData();
  const mine = useMySales();
  const [query, setQuery] = useState('');
  const [ticket, setTicket] = useState<Record<number, number>>({});
  const [pay, setPay] = useState<PayMode>('cash');
  const [busy, setBusy] = useState(false);
  const [undoing, setUndoing] = useState(false);

  if (s.needsLogin)
    return (
      <Screen title="Sell" right={<ModeBadge />}>
        <SignedOutState />
        {s.queue.length ? <QueuePanel /> : null}
      </Screen>
    );

  const items = (menu.data ?? []).filter((m) => m.active);
  const term = query.trim().toLowerCase();
  const matches = items.filter(m => m.name.toLowerCase().includes(term));
  const visibleItems = term ? items.filter(m => ticket[m.id] || matches.includes(m)) : items;
  const lines = items.filter((m) => ticket[m.id]).map((m) => ({ item: m, qty: ticket[m.id] }));
  const total = lines.reduce((a, l) => a + l.item.price * l.qty, 0);
  const count = lines.reduce((a, l) => a + l.qty, 0);

  const setQuantity = (itemId: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    const qty = Math.min(100, Number(value));
    setTicket((current) => {
      const next = { ...current };
      if (qty > 0) next[itemId] = qty;
      else delete next[itemId];
      return next;
    });
  };

  const record = async () => {
    setBusy(true);
    const r = await s.recordSale(lines, pay);
    setBusy(false);
    notify(r.message, r.tone ?? (r.ok ? 'success' : 'danger'));
    if (r.ok) { setTicket({}); setQuery(''); }
  };

  const undo = async () => {
    const ok = await confirm({
      title: 'Undo last sale?',
      message:
        s.mode === 'live'
          ? 'Removes your most recent unsent sale from this phone, or your last sale on the server if it is under 10 minutes old.'
          : 'Removes your most recent sale from the last 10 minutes.',
      confirmLabel: 'Undo sale',
      destructive: true,
    });
    if (ok !== 'confirm') return;
    setUndoing(true);
    const r = await s.undoLast();
    setUndoing(false);
    notify(r.message, r.ok ? 'success' : 'warning');
  };

  const footer = (
    <View style={[styles.ticket, { backgroundColor: c.ink }]}>
      {count ? (
        <>
          <Tap onPress={() => setTicket({})} hitSlop={10} testID="ticket-clear" style={styles.clear}>
            <Feather name="x" size={18} color={c.primaryForeground} />
          </Tap>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.primaryForeground, opacity: 0.7, fontFamily: F.m, fontSize: 12 }} numberOfLines={1}>
              {count} item{count > 1 ? 's' : ''} · {pay.toUpperCase()}
            </Text>
            <Text style={{ color: c.primaryForeground, fontFamily: serif, fontSize: 26 }}>{inr(total)}</Text>
          </View>
          <Button label="Record sales" icon="check" variant="accent" onPress={record} loading={busy} testID="record-sale" />
        </>
      ) : (
        <Text style={{ color: c.primaryForeground, opacity: 0.75, fontFamily: F.m, fontSize: 13, flex: 1, textAlign: 'center', paddingVertical: 12 }}>
          Enter quantities beside the items, then record them together.
        </Text>
      )}
    </View>
  );

  return (
    <Screen
      kicker={s.mode === 'demo' ? `Selling as ${s.me.name} (demo)` : `Selling as ${s.me.name}`}
      title="Sell"
      right={<ModeBadge />}
      onRefresh={() => {
        menu.refetch();
        mine.refetch();
        s.syncNow();
      }}
      refreshing={menu.refreshing}
      footer={items.length ? footer : undefined}
      testID="sell"
    >
      <Segment
        value={pay}
        onChange={setPay}
        options={[
          { value: 'cash', label: 'Cash', icon: 'archive' },
          { value: 'upi', label: 'UPI', icon: 'smartphone' },
        ]}
      />
      {menu.loading ? (
        <View style={styles.grid}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} h={96} w="47%" r={18} />
          ))}
        </View>
      ) : menu.error ? (
        <ErrorState message={menu.error} onRetry={menu.refetch} />
      ) : items.length === 0 ? (
        <Empty
          icon="book-open"
          title="Menu is empty"
          body={s.role === 'owner' ? 'Add your chai and snacks in More > Menu.' : 'Ask the owner to add menu items.'}
          action={s.role === 'owner' ? 'Edit menu' : undefined}
          onAction={() => go('/more')}
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14,
            borderRadius: 14, borderWidth: 1, borderColor: c.input, backgroundColor: c.card }}>
            <Feather name="search" size={18} color={c.mutedForeground} />
            <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Search menu"
              placeholder="Search menu" placeholderTextColor={c.mutedForeground}
              autoCorrect={false} returnKeyType="search"
              style={{ flex: 1, minHeight: 48, color: c.text, fontFamily: F.m, fontSize: 16 }} />
            {query.length > 0 && <Tap onPress={() => setQuery('')} style={{ padding: 13 }}>
              <Text style={{ fontFamily: F.b, color: c.primary }}>Clear</Text>
            </Tap>}
          </View>
          {!!term && <Text style={{ color: c.mutedForeground, fontFamily: F.m }}>
            {matches.length ? matches.length + (matches.length === 1 ? ' match' : ' matches') : 'No matches'}
            {visibleItems.length > matches.length ? ' + selected items' : ''}
          </Text>}
          {!!visibleItems.length && <View style={styles.entryHeader}>
            <Text style={{ flex: 1, fontFamily: F.m, color: c.mutedForeground, fontSize: 12 }}>Item</Text>
            <Text style={[styles.entryPrice, { fontFamily: F.m, color: c.mutedForeground }]}>Price</Text>
            <Text style={[styles.entryQuantity, { fontFamily: F.m, color: c.mutedForeground }]}>Qty</Text>
          </View>}
          <Card style={{ paddingVertical: 2, gap: 0 }}>
            {visibleItems.map((m, i) => (
              <View key={m.id} style={[styles.entryRow, !!ticket[m.id] && { backgroundColor: c.accentSoft, borderRadius: 10 }, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                <Text style={{ flex: 1, fontFamily: F.s, color: c.foreground, fontSize: 14 }} numberOfLines={2}>
                  {m.name}
                </Text>
                <Text style={[styles.entryPrice, { fontFamily: serif, color: c.foreground, fontSize: 16 }]}>{inr(m.price)}</Text>
                <TextInput
                  accessibilityLabel={`Quantity of ${m.name}`}
                  testID={`menu-${m.id}`}
                  value={ticket[m.id] ? String(ticket[m.id]) : ''}
                  onChangeText={(value) => setQuantity(m.id, value)}
                  keyboardType="number-pad"
                  maxLength={3}
                  returnKeyType="done"
                  placeholder="0"
                  selectTextOnFocus
                  style={[styles.qtyInput, { backgroundColor: c.background, color: c.foreground, borderColor: c.border }]}
                />
              </View>
            ))}
          </Card>
        </>
      )}

      <Row>
        <Button label="Undo last" icon="rotate-ccw" variant="ghost" onPress={undo} loading={undoing} small style={{ flex: 1 }} testID="undo" />
        {s.mode === 'live' ? (
          <Button label={s.syncing ? 'Syncing' : 'Sync now'} icon="upload-cloud" variant="soft" small onPress={() => s.syncNow()} loading={s.syncing} style={{ flex: 1 }} />
        ) : null}
      </Row>

      {s.mode === 'live' ? <QueuePanel /> : null}

      <SectionTitle title="My sales today" />
      {mine.loading ? (
        <Skeleton h={60} r={14} />
      ) : mine.error ? (
        <ErrorState message={mine.error} onRetry={mine.refetch} />
      ) : (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontFamily: F.m, color: c.mutedForeground }}>{mine.data?.total_qty ?? 0} items{s.mode === 'live' ? ' confirmed by server' : ''}</Text>
            <Text style={{ fontFamily: serif, fontSize: 22, color: c.foreground }}>{inr(mine.data?.total_amount ?? 0)}</Text>
          </Row>
          {Object.entries(mine.data?.by_item ?? {}).length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {Object.entries(mine.data?.by_item ?? {}).map(([k, v]) => (
                <Pill key={k} label={`${k} × ${v}`} tone="neutral" />
              ))}
            </View>
          ) : null}
        </Card>
      )}
    </Screen>
  );
}

function QueuePanel() {
  const s = useShop();
  const c = useColors();
  const { confirm, notify } = useFeedback();
  const pending = s.queue.filter((q) => q.state === 'pending');
  const failed = s.queue.filter((q) => q.state === 'failed');
  if (!s.queue.length)
    return (
      <Row style={{ paddingHorizontal: 4 }}>
        <Feather name="check-circle" size={16} color={c.success} />
        <Text style={{ fontFamily: F.m, fontSize: 13, color: c.mutedForeground, flex: 1 }}>
          All sales on server{s.lastSyncAt ? ` · last sync ${timeLabel(s.lastSyncAt)}` : ''}
        </Text>
      </Row>
    );
  return (
    <Card style={{ gap: 10, borderColor: failed.length ? c.destructive : c.accent, borderWidth: 1.5 }}>
      <Row>
        <Feather name={failed.length ? 'alert-triangle' : 'upload-cloud'} size={18} color={failed.length ? c.destructive : c.warning} />
        <Text style={{ flex: 1, fontFamily: F.b, color: c.foreground }}>
          {pending.length ? `${pending.length} waiting to send` : ''}
          {pending.length && failed.length ? ' · ' : ''}
          {failed.length ? `${failed.length} rejected` : ''}
        </Text>
      </Row>
      {s.syncNote ? <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>{s.syncNote}</Text> : null}
      {s.queue.map((q) => (
        <View key={q.client_id} style={[styles.qRow, { borderTopColor: c.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.s, color: c.foreground, fontSize: 14 }}>
              {q.qty} × {q.item} · {inr(q.amount)} {q.payment_mode.toUpperCase()}
            </Text>
            <Text style={{ fontFamily: F.r, fontSize: 12, color: q.state === 'failed' ? c.destructive : c.mutedForeground }}>
              {timeLabel(q.sold_at)} · {q.state === 'failed' ? q.error ?? 'Rejected' : 'Saved on phone, not sent yet'}
            </Text>
          </View>
          {q.state === 'failed' ? (
            <Tap
              hitSlop={8}
              onPress={async () => {
                const r = await confirm({
                  title: 'Discard this sale?',
                  message: `The server rejected ${q.qty} × ${q.item}: "${q.error}". Discarding removes it from this phone for good.`,
                  confirmLabel: 'Discard',
                  destructive: true,
                });
                if (r === 'confirm') {
                  await s.discardQueued(q.client_id);
                  notify('Rejected sale discarded.', 'neutral');
                }
              }}
            >
              <Feather name="trash-2" size={18} color={c.destructive} />
            </Tap>
          ) : (
            <Pill label="QUEUED" tone="warning" />
          )}
        </View>
      ))}
      {failed.length ? <Button label="Retry rejected" icon="refresh-cw" small variant="soft" onPress={() => s.retryFailed()} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  entryHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 9 },
  entryPrice: { width: 76, textAlign: 'right', fontSize: 12 },
  entryQuantity: { width: 58, textAlign: 'center', fontSize: 12 },
  qtyInput: { width: 58, minHeight: 44, borderWidth: 1, borderRadius: 11, paddingHorizontal: 6, textAlign: 'center', fontFamily: F.b, fontSize: 16 },
  ticket: { marginHorizontal: 12, marginBottom: 10, borderRadius: 22, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  clear: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(251,246,236,0.12)' },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, paddingTop: 10 },
});
