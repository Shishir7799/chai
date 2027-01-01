import { OwnerTools } from '@/components/OwnerTools';
import { Feather } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import {
  Button,
  Card,
  Empty,
  ErrorState,
  F,
  ModeBadge,
  Pill,
  Progress,
  Row,
  SectionTitle,
  SignedOutState,
  SkeletonBlock,
  Avatar,
  Tap,
  go,
  serif,
  type Tone,
} from '@/components/ui';
import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import { useHomeData, useMySalary, useMySales, usePhotoState } from '@/hooks/useShopData';
import { DEMO_SHOP_NAME, agoLabel, inr, timeLabel, type TeamCard } from '@/lib/shop';
import { Screen } from '@/components/ui';

const dateLabel = () =>
  new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });

export default function HomeScreen() {
  const s = useShop();
  if (!s.ready)
    return (
      <Screen title="Namaste">
        <SkeletonBlock />
      </Screen>
    );
  if (s.needsLogin)
    return (
      <Screen title="Home" right={<ModeBadge />}>
        <SignedOutState />
      </Screen>
    );
  return s.role === 'owner' ? <OwnerHome /> : <WorkerHome />;
}

function NewSale() {
  const c = useColors();
  return (
    <Tap onPress={() => go('/sell')} testID="home-new-sale"
      style={{ backgroundColor: c.accent, borderRadius: 14, minHeight: 48, marginTop: 16,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <Feather name="plus-circle" color={c.ink} size={19} />
      <Text style={{ fontFamily: F.b, fontSize: 16, color: c.ink }}>New sale</Text>
    </Tap>
  );
}

function DemoNotice() {
  const c = useColors();
  return (
    <Tap onPress={() => go('/more')} style={[styles.demo, { backgroundColor: c.accentSoft, borderColor: c.accent }]} testID="demo-notice">
      <Feather name="eye" size={18} color={c.ink} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.b, fontSize: 13, color: c.ink }}>Demo shop: {DEMO_SHOP_NAME}</Text>
        <Text style={{ fontFamily: F.r, fontSize: 12, color: c.ink, lineHeight: 17 }}>
          Sample names and numbers. Your taps are saved on this phone only. No server is connected. Connect your own shop in More.
        </Text>
      </View>
      <Feather name="chevron-right" size={18} color={c.ink} />
    </Tap>
  );
}

const statusTone: Record<TeamCard['status'], { tone: Tone; label: string }> = {
  ok: { tone: 'success', label: 'Photos OK' },
  watch: { tone: 'warning', label: 'Photo due' },
  late: { tone: 'danger', label: 'Photo missed' },
  outside: { tone: 'danger', label: 'Outside shop' },
  off: { tone: 'neutral', label: 'Off shift' },
};

function OwnerHome() {
  const s = useShop();
  const c = useColors();
  const home = useHomeData();
  const d = home.data;
  const first = s.me.name.split(' ')[0] || 'Owner';
  const pct = d && d.target > 0 ? d.totalSales / d.target : 0;
  const onShift = d?.workers.filter((w) => w.onShift) ?? [];

  return (
    <Screen kicker={dateLabel()} title={`Namaste, ${first}`} right={<ModeBadge />} onRefresh={home.refetch} refreshing={home.refreshing} testID="home-owner">
      {s.mode === 'demo' ? <DemoNotice /> : null}
      {home.loading ? (
        <SkeletonBlock />
      ) : home.error ? (
        <ErrorState message={home.error} onRetry={home.refetch} />
      ) : d ? (
        <>
          <Animated.View entering={FadeInDown.duration(380)}>
            <View style={[styles.hero, { backgroundColor: c.ink }]}>
              <View style={[styles.ring, { borderColor: c.accent, width: 220, height: 220, right: -80, top: -90 }]} />
              <View style={[styles.ring, { borderColor: c.accent, width: 150, height: 150, right: -45, top: -55 }]} />
              <Text style={[styles.heroKicker, { color: c.accent }]}>Today's counter</Text>
              <Text style={[styles.heroNum, { color: c.primaryForeground }]} testID="home-total">
                {inr(d.totalSales)}
              </Text>
              <Text style={{ color: c.primaryForeground, opacity: 0.75, fontFamily: F.m, fontSize: 14 }}>
                {d.orders} orders · {d.totalQty} items{d.bestSeller ? ` · ${d.bestSeller} leads` : ''}
              </Text>
              {d.target > 0 && <View style={{ marginTop: 18, gap: 8 }}>
                <Progress value={pct} track="rgba(251,246,236,0.14)" fill={c.accent} />
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={{ color: c.primaryForeground, opacity: 0.7, fontFamily: F.m, fontSize: 12 }}>
                    Target {inr(d.target)} · {Math.round(pct * 100)}%
                  </Text>
                  <Text style={{ color: c.accent, fontFamily: F.b, fontSize: 12 }}>
                    {d.totalSales === d.target ? 'Target reached' : d.totalSales > d.target ? `Crossed by ${inr(d.totalSales - d.target)}` : `${inr(d.target - d.totalSales)} to go`}
                  </Text>
                </Row>
              </View>}
              {d.headline ? (
                <Text style={{ marginTop: 14, color: c.primaryForeground, fontFamily: serif, fontStyle: 'italic', fontSize: 16, lineHeight: 22 }}>
                  {d.headline}
                </Text>
              ) : null}
              <NewSale />
            </View>
          </Animated.View>

          <View style={styles.grid}>
            <Tile icon="archive" label="Cash in drawer" value={inr(d.cashDrawer)} sub={`${inr(d.cash)} cash − ${inr(d.expenses)} spent`} />
            <Tile icon="smartphone" label="UPI" value={inr(d.upi)} sub={d.totalSales ? `${Math.round((d.upi / d.totalSales) * 100)}% of sales` : 'No sales yet'} />
            <Tile
              icon="trending-up"
              label="Profit today"
              value={inr(d.profit)}
              sub={`after ${inr(d.salary)} pay + ${inr(d.expenses)} costs`}
              tone={d.profit < 0 ? 'danger' : 'success'}
            />
            <Tile icon="users" label="On shift" value={`${onShift.length}`} sub={onShift.map((w) => w.name.split(' ')[0]).join(', ') || 'Nobody yet'} />
          </View>

          <OwnerTools />
          <SectionTitle title="Photo alerts" action={d.alerts.length ? 'Review' : undefined} onAction={() => go('/photos')} />
          {d.alerts.length === 0 ? (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Feather name="check-circle" size={20} color={c.success} />
              <Text style={{ flex: 1, fontFamily: F.m, color: c.foreground, fontSize: 14 }}>No missed or flagged photos right now.</Text>
            </Card>
          ) : (
            d.alerts.map((a, i) => (
              <Tap key={`${a.worker}-${i}`} onPress={() => go('/photos')} style={[styles.alert, { backgroundColor: c.destructiveSoft }]}>
                <Feather name={a.type === 'missed_photo' ? 'clock' : 'map-pin'} size={18} color={c.destructive} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.s, color: c.foreground, fontSize: 14 }}>
                    {a.worker}: {a.type === 'missed_photo' ? 'hourly photo missed' : a.status === 'outside' ? 'photo outside the shop' : 'photo needs review'}
                  </Text>
                  <Text style={{ fontFamily: F.r, color: c.mutedForeground, fontSize: 12 }}>
                    {a.type === 'missed_photo' ? `Last OK photo ${agoLabel(a.minutesAgo)}` : `${timeLabel(a.at)}${a.distance != null ? ` · ${a.distance} m away` : ''}`}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={c.mutedForeground} />
              </Tap>
            ))
          )}

          <SectionTitle title="Team today" action="Manage" onAction={() => go('/team')} />
          {d.workers.length === 0 ? (
            <Empty icon="users" title="No workers yet" body="Add your first worker so they can clock in and record sales." action="Add worker" onAction={() => go('/team')} />
          ) : (
            <Card style={{ paddingVertical: 4 }}>
              {d.workers.map((w, i) => (
                <View key={w.id} style={[styles.listRow, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                  <Avatar name={w.name} size={38} dim={!w.onShift} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontFamily: F.s, color: c.foreground, fontSize: 15 }}>{w.name}</Text>
                    <Text style={{ fontFamily: F.r, color: c.mutedForeground, fontSize: 12 }}>
                      {w.hours} h · {inr(w.sales)} · {w.qty} items{w.onShift ? ` · photo ${agoLabel(w.minutesSincePhoto)}` : ''}
                    </Text>
                  </View>
                  <Pill label={statusTone[w.status].label} tone={statusTone[w.status].tone} />
                </View>
              ))}
            </Card>
          )}

          <SectionTitle title="Latest sales" action="Sell" onAction={() => go('/sell')} />
          {d.recent.length === 0 ? (
            <Empty icon="coffee" title="The first cup is still brewing" body="No sales recorded today. Tap Sell to ring one up." action="Open Sell" onAction={() => go('/sell')} />
          ) : (
            <Card style={{ paddingVertical: 4 }}>
              {d.recent.map((r, i) => (
                <View key={i} style={[styles.listRow, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                  <Text style={{ fontFamily: F.m, color: c.mutedForeground, fontSize: 12, width: 58 }}>{timeLabel(r.soldAt)}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: F.s, color: c.foreground, fontSize: 14 }}>
                      {r.qty} × {r.item}
                    </Text>
                    <Text style={{ fontFamily: F.r, color: c.mutedForeground, fontSize: 12 }}>{r.worker}</Text>
                  </View>
                  <Pill label={r.mode.toUpperCase()} tone={r.mode === 'upi' ? 'primary' : 'accent'} />
                  <Text style={{ fontFamily: serif, color: c.foreground, fontSize: 17, minWidth: 56, textAlign: 'right' }}>{inr(r.amount)}</Text>
                </View>
              ))}
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function Tile({ icon, label, value, sub, tone }: { icon: React.ComponentProps<typeof Feather>['name']; label: string; value: string; sub: string; tone?: 'danger' | 'success' }) {
  const c = useColors();
  return (
    <View style={[styles.tile, { backgroundColor: c.card, borderColor: c.border }]}>
      <Row style={{ gap: 6 }}>
        <Feather name={icon} size={14} color={c.mutedForeground} />
        <Text style={{ fontFamily: F.s, fontSize: 12, color: c.mutedForeground }}>{label}</Text>
      </Row>
      <Text style={{ fontFamily: serif, fontSize: 24, color: tone === 'danger' ? c.destructive : tone === 'success' ? c.success : c.foreground }}>{value}</Text>
      <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }} numberOfLines={2}>
        {sub}
      </Text>
    </View>
  );
}

function WorkerHome() {
  const s = useShop();
  const c = useColors();
  const sales = useMySales();
  const pay = useMySalary();
  const photo = usePhotoState();
  const first = s.me.name.split(' ')[0] || 'there';
  const err = sales.error ?? pay.error ?? photo.error;
  const loading = sales.loading || pay.loading || photo.loading;
  const refetch = () => {
    sales.refetch();
    pay.refetch();
    photo.refetch();
  };
  const items = Object.entries(sales.data?.by_item ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <Screen kicker={dateLabel()} title={`Namaste, ${first}`} right={<ModeBadge />} onRefresh={refetch} refreshing={sales.refreshing} testID="home-worker">
      {s.mode === 'demo' ? <DemoNotice /> : null}
      {loading ? (
        <SkeletonBlock />
      ) : err ? (
        <ErrorState message={err} onRetry={refetch} />
      ) : (
        <>
          {photo.data?.due ? (
            <Tap onPress={() => go('/team')} style={[styles.alert, { backgroundColor: c.accent }]} testID="photo-due">
              <Feather name="camera" size={20} color={c.ink} />
              <Text style={{ flex: 1, fontFamily: F.b, color: c.ink, fontSize: 15 }}>Hourly photo is due now</Text>
              <Feather name="chevron-right" size={18} color={c.ink} />
            </Tap>
          ) : null}
          <View style={[styles.hero, { backgroundColor: c.ink }]}>
            <View style={[styles.ring, { borderColor: c.accent, width: 200, height: 200, right: -70, top: -80 }]} />
            <Text style={[styles.heroKicker, { color: c.accent }]}>My sales today</Text>
            <Text style={[styles.heroNum, { color: c.primaryForeground }]}>{inr(sales.data?.total_amount ?? 0)}</Text>
            <Text style={{ color: c.primaryForeground, opacity: 0.75, fontFamily: F.m }}>{sales.data?.total_qty ?? 0} items sold by you</Text>
            <NewSale />
          </View>
          <View style={styles.grid}>
            <Tile icon="clock" label={pay.data?.on_shift ? 'On shift' : 'Off shift'} value={`${(pay.data?.hours ?? 0).toFixed(1)} h`} sub="worked today" />
            <Tile icon="credit-card" label="Earned today" value={inr(pay.data?.earned ?? 0)} sub={`at ${inr(pay.data?.rate ?? 0)}/hour`} />
          </View>
          <Button
            label={pay.data?.on_shift ? 'Open my shift' : 'Clock in to start selling'}
            icon={pay.data?.on_shift ? 'clock' : 'log-in'}
            variant={pay.data?.on_shift ? 'soft' : 'accent'}
            onPress={() => go('/team')}
          />
          <SectionTitle title="What I sold" />
          {items.length === 0 ? (
            <Empty icon="coffee" title="Nothing sold yet" body="Your sales show up here as you record them." action="Open Sell" onAction={() => go('/sell')} />
          ) : (
            <Card style={{ paddingVertical: 4 }}>
              {items.map(([name, q], i) => (
                <View key={name} style={[styles.listRow, i > 0 && { borderTopWidth: 1, borderTopColor: c.border }]}>
                  <Text style={{ flex: 1, fontFamily: F.s, color: c.foreground }}>{name}</Text>
                  <Text style={{ fontFamily: serif, fontSize: 18, color: c.foreground }}>× {q}</Text>
                </View>
              ))}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  demo: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1.5 },
  hero: { borderRadius: 24, padding: 22, overflow: 'hidden' },
  ring: { position: 'absolute', borderWidth: 1.5, borderRadius: 999, opacity: 0.22 },
  heroKicker: { fontFamily: F.b, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase' },
  heroNum: { fontFamily: serif, fontSize: 48, letterSpacing: -1, marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexBasis: '46%', flexGrow: 1, borderWidth: 1, borderRadius: 18, padding: 14, gap: 6 },
  alert: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
});
