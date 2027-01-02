import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decimal } from '@/lib/operations';
import React, { useEffect, useRef, useState } from 'react';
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
  SectionTitle, Sheet, Field,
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

type Draft = { quantities: Record<number,number>; mode: PayMode; tender: string };

export default function SellScreen() {
  const s = useShop();
  const scope = 'chai.pins.v1:' + JSON.stringify([s.account?.serverUrl,s.mode,s.me.id,s.role,s.needsLogin]);
  return <CounterScreen key={scope} scope={scope} />;
}

function CounterScreen({scope}: {scope:string}) {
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

  const [held, setHeld] = useState<Draft | null>(null);
  const [recent, setRecent] = useState<Draft | null>(null);
  const [review, setReview] = useState(false);
  const [tender, setTender] = useState('');
  const [pinned, setPinned] = useState<number[]>([]);
  const [onlyPins, setOnlyPins] = useState(false);
  const [pinReady, setPinReady] = useState(false);
  const saving = useRef(false);
  const pinWrite = useRef(Promise.resolve());
  useEffect(() => {
    let current = true;
    AsyncStorage.getItem(scope).then(raw=>{
      const ids = JSON.parse(raw ?? '[]');
      if(current && Array.isArray(ids)) setPinned(ids.filter(Number.isInteger));
    }).catch(()=>{}).finally(()=>{if(current)setPinReady(true);});
    return ()=>{current=false;};
  },[scope]);

  if (s.needsLogin)
    return (
      <Screen title="Sell" right={<ModeBadge />}>
        <SignedOutState />
        {s.queue.length ? <QueuePanel /> : null}
      </Screen>
    );

  const items = (menu.data ?? []).filter((m) => m.active);
  const term = query.trim().toLowerCase();
  const matches = items.filter(m => (!onlyPins || pinned.includes(m.id)) && m.name.toLowerCase().includes(term));
  const visibleItems = term || onlyPins ? items.filter(m => ticket[m.id] || matches.includes(m)) : items;
  const lines = items.filter((m) => ticket[m.id]).map((m) => ({ item: m, qty: ticket[m.id] }));
  const total = lines.reduce((a,l)=>a+Math.round(l.item.price*l.qty*100),0)/100;
  const stale = Object.keys(ticket).length !== lines.length;
  const cash = pay === 'cash' && tender.trim() ? decimal(tender) : total;
  const change = Math.round((cash-total)*100)/100;
  const togglePin = (id:number) => {
    const ids=pinned.includes(id)?pinned.filter(n=>n!==id):[...pinned,id];
    setPinned(ids);
    pinWrite.current=pinWrite.current.then(()=>AsyncStorage.setItem(scope,JSON.stringify(ids)))
      .catch(()=>{notify('Favourites could not be stored on this phone.','warning');});
  };
  const restore = (draft: Draft | null) => {
    setTicket(draft?.quantities ?? {});setPay(draft?.mode ?? 'cash');
    setTender(draft?.tender ?? '');setQuery('');setOnlyPins(false);
  };
  const swap = () => {
    setHeld(Object.keys(ticket).length ? {quantities:ticket,mode:pay,tender} : null);
    restore(held);
  };
  const clear = async () => {
    const choice=await confirm({title:'Clear current order?',message:'This clears only the unsaved items on screen.',confirmLabel:'Clear items'});
    if(choice==='confirm')restore(null);
  };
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

  const step = (id:number,delta:number) => {
    if (busy) return;
    setTicket(old=>{
      const next={...old};
      const n=Math.min(100,(old[id] || 0)+delta);
      if(n>0) next[id]=n;
      else delete next[id];
      return next;
    });
  };

  const record = async () => {
    if(saving.current || !count || stale || !(change>=0))return;
    saving.current=true;
    setBusy(true);
    try {
      const r=await s.recordSale(lines,pay);
      if(r.ok){
        setRecent({quantities:ticket,mode:pay,tender:''});
        setReview(false);restore(null);
      } else setReview(false);
      notify(r.message,r.tone ?? (r.ok?'success':'danger'));
    } finally {saving.current=false;setBusy(false);}
  };

  const undo = async () => {
    const ok = await confirm({
      title: 'Undo last sale line?',
      message:
        s.mode === 'live'
          ? 'Removes one line only. Removes your most recent unsent sale from this phone, or your last sale on the server if it is under 10 minutes old.'
          : 'Removes your most recent sale from the last 10 minutes.',
      confirmLabel: 'Undo sale',
      destructive: true,
    });
    if (ok !== 'confirm') return;
    setUndoing(true);
    const r = await s.undoLast();
    setUndoing(false);
    if(r.ok)setRecent(null);
    notify(r.message, r.ok ? 'success' : 'warning');
  };

  const footer = (
    <View style={[styles.ticket, { backgroundColor: c.ink }]}>
      {count ? (
        <>
          <Tap onPress={clear} accessibilityLabel="Clear ticket" hitSlop={10} testID="ticket-clear" style={styles.clear}>
            <Feather name="x" size={18} color={c.primaryForeground} />
          </Tap>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.primaryForeground, opacity: 0.7, fontFamily: F.m, fontSize: 12 }} numberOfLines={1}>
              {count} item{count > 1 ? 's' : ''} · {pay.toUpperCase()}
            </Text>
            <Text style={{ color: c.primaryForeground, fontFamily: serif, fontSize: 26 }}>{inr(total,true)}</Text>
          </View>
          <Button label="Review" icon="arrow-right" variant="accent" onPress={()=>setReview(true)} disabled={stale} testID="review-sale" />
        </>
      ) : (
        <Text style={{ color: c.primaryForeground, opacity: 0.75, fontFamily: F.m, fontSize: 13, flex: 1, textAlign: 'center', paddingVertical: 12 }}>
          Tap a name to add one, or enter a quantity.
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
      <Segment<PayMode>
        value={pay}
        onChange={setPay}
        options={[
          { value: 'cash', label: 'Cash', icon: 'archive' },
          { value: 'upi', label: 'UPI', icon: 'smartphone' },
        ]}
      />
      <Row style={{gap:8}}>
        <Button small style={{flex:1}} label={held?(count?'Swap orders':'Resume'):'Hold order'} variant="soft"
          disabled={!held&&!count} onPress={swap} />
        <Button small style={{flex:1}} label="Repeat last" variant="soft" disabled={!recent||!!count||stale}
          onPress={()=>restore(recent)} />
      </Row>
      {held && <Text style={{fontFamily:F.m,color:c.mutedForeground}}>Held on this screen · {Object.values(held.quantities).reduce((n,v)=>n+v,0)} items · {held.mode.toUpperCase()}</Text>}
      {stale && !menu.loading && <Button label="Menu changed · Clear unavailable order" variant="soft" onPress={clear}/>}
      <Sheet title="Review order" visible={review} onClose={()=>{if(!busy)setReview(false);}}>
        {lines.map(({item,qty})=><Row key={item.id} style={{gap:10}}>
          <Text style={{flex:1,fontFamily:F.m,color:c.text}}>{qty} × {item.name}</Text>
          <Text style={{fontFamily:F.b,color:c.ink}}>{inr(item.price*qty,true)}</Text>
        </Row>)}
        <Text style={{fontFamily:serif,fontSize:32,color:c.ink}}>Total {inr(total,true)}</Text>
        <Segment<PayMode> value={pay} onChange={v=>{if(!busy)setPay(v);}} options={[
          {value:'cash',label:'Cash',icon:'archive'},{value:'upi',label:'UPI',icon:'smartphone'}]}/>
        {pay==='cash'?<>
          <Field label="Cash received (optional)" value={tender} onChangeText={setTender} keyboardType="decimal-pad"
            editable={!busy} placeholder="Exact cash"/>
          <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
            <Button small variant="soft" label="Exact" disabled={busy} onPress={()=>setTender('')}/>
            {[20,50,100,200,500].filter(n=>n>=total).slice(0,3).map(n=>
              <Button small variant="soft" key={n} disabled={busy} label={inr(n)} onPress={()=>setTender(String(n))}/>)}
          </View>
          <Text accessibilityLiveRegion="polite" style={{fontFamily:F.b,color:change>=0?c.success:c.destructive}}>
            {!Number.isFinite(change)?'Enter a valid amount':change<0?'Still due '+inr(-change,true):'Change to return '+inr(change,true)}
          </Text>
        </>:<Text style={{fontFamily:F.m,color:c.ink}}>Check your account for the UPI payment before recording.</Text>}
        {stale && <Text style={{color:c.destructive}}>Menu changed. Close this review and check your items.</Text>}
        <Button testID="record-sale" label={'Record '+pay.toUpperCase()+' · '+inr(total,true)} disabled={stale||!count||!(change>=0)}
          onPress={record} variant="accent" loading={busy}/>
      </Sheet>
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
          <Tap onPress={()=>setOnlyPins(!onlyPins)} style={{paddingVertical:10}}>
            <Text style={{color:c.primary,fontFamily:F.s}}>{onlyPins?'Show all menu items':'★ Favourites · '+pinned.length}</Text>
          </Tap>
          {(!!term||onlyPins) && <Text style={{ color: c.mutedForeground, fontFamily: F.m }}>
            {matches.length ? matches.length + (matches.length === 1 ? ' match' : ' matches') : 'No matches'}
            {visibleItems.length > matches.length ? ' + selected items' : ''}
          </Text>}
          {visibleItems.map(m=><Card key={m.id} style={{gap:10,padding:12,backgroundColor:ticket[m.id]?c.successSoft:c.card}}>
            <Row style={{gap:8}}>
              <Tap onPress={()=>step(m.id,1)} style={{flex:1,paddingVertical:8}}>
                <Text style={{fontFamily:F.b,color:c.ink,fontSize:16}}>{m.name}</Text>
              </Tap>
              <Text style={{fontFamily:F.s,color:c.primary}}>{inr(m.price,true)}</Text>
              <Tap disabled={!pinReady} accessibilityLabel={'Favourite '+m.name} accessibilityState={{selected:pinned.includes(m.id)}}
                onPress={()=>togglePin(m.id)} style={{padding:9}}>
                <Feather name="star" size={21} color={pinned.includes(m.id)?c.warning:c.mutedForeground}/>
              </Tap>
            </Row>
            <Row style={{gap:6}}>
              <Button small label="−" variant="soft" style={{flex:1}} disabled={!ticket[m.id]} onPress={()=>step(m.id,-1)}/>
                <TextInput
                  accessibilityLabel={`Quantity of ${m.name}`}
                  editable={!busy}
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
              <Button small label="+1" style={{flex:1}} disabled={ticket[m.id]>=100} onPress={()=>step(m.id,1)}/>
              <Button small label="+5" variant="soft" style={{flex:1}} disabled={ticket[m.id]>95} onPress={()=>step(m.id,5)}/>
            </Row>
          </Card>)}
        </>
      )}

      <Row>
        <Button label="Undo line" icon="rotate-ccw" variant="ghost" onPress={undo} loading={undoing} small style={{ flex: 1 }} testID="undo" />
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
  qtyInput: { width: 58, minHeight: 44, borderWidth: 1, borderRadius: 11, paddingHorizontal: 6, textAlign: 'center', fontFamily: F.b, fontSize: 16 },
  ticket: { marginHorizontal: 12, marginBottom: 10, borderRadius: 22, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  clear: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(251,246,236,0.12)' },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, paddingTop: 10 },
});
