import { ShiftList, Counter } from '@/components/ShiftTools';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams } from 'expo-router';
import { useGetShopOverview } from '@workspace/api-client-react';
import { Button, Card, Field, F, Pill, Tap, serif, go } from '@/components/ui';
import { useFeedback } from '@/components/Feedback';
import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import { useHomeData, useTeamData, useExpensesData } from '@/hooks/useShopData';
import { inr } from '@/lib/shop';
import { todayIST, emptyBook, decimal, moveStock, totals, cashExpected, type Book, type Report } from '@/lib/operations';

const sections = ['Profit', 'Attendance', 'Stock', 'Cash', 'Bills', 'Today'];
const money = (n: number) => inr(n, true);

function Tabs({ labels, value, change }: { labels: string[]; value: number; change: (i:number)=>void }) {
  const c = useColors();
  return <View style={{flexDirection:'row', flexWrap:'wrap', gap:7}}>
    {labels.map((label,i) => <Tap key={label} onPress={() => change(i)}
      style={{ backgroundColor: i === value ? c.ink : c.card, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 13 }}>
      <Text style={{ fontFamily: F.s, color: i === value ? c.primaryForeground : c.mutedForeground }}>{label}</Text>
    </Tap>)}
  </View>;
}

function Note({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <Text style={{ fontFamily: F.r, color: c.mutedForeground, lineHeight: 20, fontSize: 13 }}>{children}</Text>;
}

function Line({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
    <Text style={{ flexGrow: 1, fontFamily: F.m, color: c.mutedForeground }}>{label}</Text>
    <Text style={{ fontFamily: F.b, color: c.ink, fontSize: 16 }}>{value}</Text>
  </View>;
}

export default function Operations() {
  const s = useShop();
  const params = useLocalSearchParams<{ section?: string }>();
  if (!s.ready || s.needsLogin || s.role !== 'owner' || (s.mode === 'live' && !s.isLive))
    return <Card><Note>Sign in as the shop owner to open reports.</Note></Card>;
  const scope = 'chai.owner.v1:' + JSON.stringify([s.mode, s.account?.serverUrl, s.account?.username, s.me.id]);
  return <Workspace key={scope} scope={scope} initial={Math.max(0, sections.indexOf(params.section ?? ''))} />;
}

function Workspace({ scope, initial }: { scope: string; initial: number }) {
  const s = useShop();
  const c = useColors();
  const [page, setPage] = useState(initial);
  return <View style={{ flex: 1, backgroundColor: c.background }}>
    <View style={{ padding: 16, paddingBottom: 4 }}>
      <Tabs labels={sections} value={page} change={setPage} />
    </View>
    <ScrollView key={page} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 84, gap: 14 }}>
      <Pill label={(s.mode === 'demo' ? 'DEMO  /  ' : 'OWNER  /  ') + todayIST() + ' IST'} tone="primary" />
      {page === 5 ? <ShiftList scope={scope} visit={label=>setPage(sections.indexOf(label))}/> : page < 2 ? <Reports attendance={page === 1} /> : page === 4 ? <Bills /> : <Ledger scope={scope} stock={page === 2} />}
      <Button variant="soft" icon="map-pin" label="Photo history & map" onPress={() => go('/photos')} />
    </ScrollView>
  </View>;
}

function Reports({ attendance }: { attendance: boolean }) {
  const s = useShop();
  const c = useColors();
  const home = useHomeData();
  const team = useTeamData();
  const [period, setPeriod] = useState(attendance ? 2 : 1);
  const [selected, select] = useState(-1);
  const days = [1,7,Number(todayIST().slice(-2))][period];
  const q = useGetShopOverview({ days }, { query: { enabled: s.isLive, refetchInterval: 60000 } });
  const d = home.data;
  const report = s.mode === 'demo' ? (d ? { daily: [{ date: todayIST(), sales: d.totalSales, profit: d.profit,
    salary: d.salary, expenses: d.expenses }], by_worker: (team.data ?? []).map(t => ({
      worker: t.worker.name, hours: t.hours, pay: t.earned, id: t.worker.id })) } as Report : undefined)
    : q.data as unknown as Report | undefined;
  if (s.isLive && q.isError) return <Button label="Retry shop report" onPress={() => void q.refetch()} />;
  if (!report?.daily?.length || !report.by_worker) return <Note>{q.isLoading ? 'Loading report…' : 'No report available.'}</Note>;
  const rows = report.daily;
  const sum = totals(rows);
  const active = rows[selected] ?? rows[rows.length - 1];
  const max = Math.max(1, ...rows.map(r => Math.abs(r.profit)));
  const staff = report.attendance ?? report.by_worker;
  return <>
    {s.isLive ? <Tabs labels={['Today','7 days','This month']} value={period} change={i => { setPeriod(i); select(-1); }} />
      : <Note>Demo shows today’s sample data only.</Note>}
    <Card tone="ink" style={{ gap: 10, padding: 22 }}>
      <Text style={{ fontFamily: F.b, color: c.accent, letterSpacing: 1.5, fontSize: 12 }}>{attendance ? 'SHIFT PAY' : 'NET PROFIT'}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: c.card, fontFamily: serif, fontSize: 38 }}>
        {money(attendance ? sum.salary : sum.profit)}
      </Text>
      <Text style={{ color: c.primaryForeground, fontFamily: F.m }}>{rows[0].date}   —   {rows[rows.length-1].date}</Text>
      {!attendance && <View style={{ flexDirection: 'row', height: 112, gap: 3 }}>
        {rows.map(r => <Tap key={r.date} onPress={() => select(rows.indexOf(r))}
          style={{ flex: 1, justifyContent: 'center', opacity: r === active ? 1 : 0.68 }}>
          <View style={{ height: 51, justifyContent: 'flex-end', alignItems: 'center' }}>
            <View style={{ width: '100%', maxWidth: 38, borderRadius: 4, height: r.profit >= 0 ? Math.max(2,50*r.profit/max) : 0, backgroundColor: c.accent }} />
          </View>
          <View style={{ height: 1, backgroundColor: '#ffffff55' }} />
          <View style={{ height: 51, alignItems: 'center' }}>
            <View style={{ width: '100%', maxWidth: 38, borderRadius: 4, height: Math.max(0,-50*r.profit/max), backgroundColor: '#FF987F' }} />
          </View>
        </Tap>)}
      </View>}
      {!attendance && <Text style={{ fontFamily: F.s, color: c.card }}>{active.date}   ·   {money(active.profit)}</Text>}
    </Card>
    {attendance ? <>
      <Note>Pay uses current hourly rates. Active shifts are included. {report.attendance ? 'Dates show shift starts in India.' : 'This server provides hours, not individual dates. Matching names may be grouped.'}</Note>
      {team.error && <Note>Could not retrieve rates. Refresh to retry.</Note>}
      {!staff.length && <Note>No shift or sales entries for this period.</Note>}
      {staff.map((w,i) => {
        const matches = team.data?.filter(t => t.worker.name === w.worker) ?? [];
        const rate = matches.length === 1 ? matches[0].worker.hourly_rate : null;
        const pay = w.pay ?? (rate != null ? rate * w.hours : null);
        return <Card key={w.id ?? 'row'+i} style={{ gap: 8 }}>
          <Line label={w.worker} value={pay == null ? 'Rate unavailable' : money(pay)} />
          <Note>{w.hours.toFixed(2)} hours{w.pay == null && rate != null ? ' · estimate at ' + money(rate) + '/h' : ''}</Note>
          {w.dates && <Note>{w.dates.length} days worked · {w.dates.map(date => date.slice(5)).join(', ')}</Note>}
        </Card>;
      })}
    </> : <>
      <Note>Tap a bar for daily profit. Gold shows gains, coral shows losses.</Note>
      <Card style={{ gap: 14 }}>
        <Line label="Sales" value={money(sum.sales)} /><Line label="Expenses" value={money(sum.expenses)} />
        <Line label="Shift pay" value={money(sum.salary)} />
        <Line label="Net margin" value={sum.sales ? (100*sum.profit/sum.sales).toFixed(1)+'%' : '—'} />
      </Card>
      <Card style={{ gap: 10 }}>
        <Line label={active.date} value={money(active.profit)} />
        <Note>Sales {money(active.sales)} · Costs {money(active.expenses)} · Pay {money(active.salary)}</Note>
      </Card>
    </>}
    <Button label="Refresh report" variant="ghost" icon="refresh-cw" onPress={() => { if(s.isLive) { void q.refetch(); team.refetch(); } }} />
  </>;
}

type Save = (next: Book) => Promise<boolean>;
function Ledger({scope,stock}: {scope:string; stock:boolean}) {
  const [book,setBook] = useState<Book>();
  const [failed,fail] = useState(false);
  const { notify } = useFeedback();
  const lock = useRef(false);
  useEffect(() => {
    let current = true;
    AsyncStorage.getItem(scope).then(raw => {
      if (!current) return;
      const data = raw == null ? emptyBook() : JSON.parse(raw);
      if (![data.items,data.closes,data.moves].every(Array.isArray)) throw Error();
      setBook(data);
    }).catch(() => { if(current) fail(true); });
    return () => { current = false; };
  },[scope]);
  if (!book) return <Note>{failed ? 'Cannot open the local ledger. No records were overwritten.' : 'Opening records…'}</Note>;
  const save: Save = async next => {
    if(lock.current) return false;
    lock.current = true;
    try {
      const prior = await AsyncStorage.getItem(scope);
      if (prior && prior !== JSON.stringify(book)) {
        notify('Ledger changed. Reopen this screen before saving.', 'warning');
        return false;
      }
      await AsyncStorage.setItem(scope, JSON.stringify(next));
      setBook(next);
      notify('Saved on this device.', 'success');
      return true;
    } catch { notify('Could not save on this device.', 'danger'); return false; }
    finally { lock.current = false; }
  };
  return <>
    <Note>On this device only · Separate from shop sales and expenses. Clearing app data removes these records.</Note>
    {stock ? <Stock book={book} save={save} /> : <Cash book={book} save={save} />}
  </>;
}

function Stock({book,save}: {book:Book;save:Save}) {
  const [index,choose] = useState(0);
  const [mode,setMode] = useState(0);
  const [qty,setQty] = useState('');
  const [name,setName] = useState('');
  const [unit,setUnit] = useState('');
  const [shopping,showShopping] = useState(false);
  const restock = book.items.filter(it=>it.qty<=it.low);
  const item = book.items[index];
  const [low,setLow] = useState(String(item.low));
  const {notify} = useFeedback();
  const update = async () => {
    try {
      const n = decimal(qty,3);
      const next = moveStock(book,index,mode === 1 ? -n : n,decimal(low,3));
      if(await save(next)) setQty('');
    } catch(e) { notify((e as Error).message,'danger'); }
  };
  const add = async () => {
    if (!name.trim() || !unit.trim() || book.items.some(x=>x.name.toLowerCase() === name.trim().toLowerCase()))
      return notify('Enter a unique item and unit.', 'warning');
    if(await save({...book,items:[...book.items,{name:name.trim(),unit:unit.trim(),qty:0,low:0}]})){
      choose(book.items.length); setLow('0'); setName(''); setUnit(''); setQty(''); setMode(0);
    }
  };
  return <>
    <Note>Start with your opening quantities. Record deliveries and usage manually. Tap an item to adjust it.</Note>
    <Button label={shopping?'Hide shopping list':'Shopping list · '+restock.length} variant="soft" icon="shopping-cart" onPress={()=>showShopping(!shopping)}/>
    {shopping && <Card style={{gap:8}}>
      <Note>Low stock · Select to copy. Quantities shown are what remains.</Note>
      <Text selectable style={{fontFamily:F.s,lineHeight:24}}>{restock.map(it=>it.name+' · '+it.qty+' '+it.unit+' left').join('\n') || 'All items above alert levels.'}</Text>
    </Card>}
    {book.items.map((it,i) => <Tap key={it.name} onPress={()=>{choose(i); setLow(String(it.low)); setQty('');}}>
      <Card style={{gap:8, borderWidth: index===i ? 2 : 1, borderColor:index===i ? '#B77B24' : '#E4DCCE'}}>
        <Line label={it.name} value={it.qty+' '+it.unit}/>
        <Pill label={(it.qty<=it.low ? 'Restock' : 'In stock')+' · Alert at '+it.low+' '+it.unit} tone={it.qty<=it.low?'warning':'success'} />
      </Card>
    </Tap>)}
    <Card style={{gap:12}}>
      <Tabs labels={['Received','Used']} value={mode} change={setMode}/>
      <Field label={item.name+' ('+item.unit+')'} keyboardType="decimal-pad" value={qty} onChangeText={setQty} placeholder="0"/>
      <Field label="Low-stock threshold" keyboardType="decimal-pad" value={low} onChangeText={setLow}/>
      <Button label="Update stock" onPress={update}/>
    </Card>
    <Card style={{gap:10}}>
      <Field label="New item" value={name} maxLength={36} onChangeText={setName}/>
      <Field label="Unit" value={unit} maxLength={10} onChangeText={setUnit} placeholder="kg, L, pcs"/>
      <Button label="Add item" variant="soft" onPress={add}/>
    </Card>
    {!!book.moves.length && <Card style={{gap:8}}><Line label="Recent changes" value={String(book.moves.length)}/>
      {book.moves.map((m,i)=><Note key={i}>{m}</Note>)}</Card>}
  </>;
}

function Cash({book,save}: {book:Book;save:Save}) {
  const home = useHomeData();
  const s = useShop();
  const [opening,start] = useState('0');
  const [actual,count] = useState('');
  const [paid,spend] = useState('');
  const [note,setNote] = useState('');
  const {confirm} = useFeedback();
  const d = home.data;
  if(!d || home.error) return <Button label={home.loading?'Loading…':'Retry cash summary'} onPress={home.refetch}/>;
  const expected = cashExpected(decimal(opening),d.cash,decimal(paid));
  const diff = Math.round((decimal(actual)-expected)*100)/100;
  const valid = Number.isFinite(diff);
  const close = async () => {
    if(!valid || s.queue.length) return;
    const answer = await confirm({title:'Save drawer count?', message:'Counted '+money(decimal(actual))+' · Difference '+money(diff)+'. This saves a snapshot only.',confirmLabel:'Save count'});
    if(answer !== 'confirm') return;
    const entry = {at:todayIST()+' '+new Date(Date.now()+19800000).toISOString().slice(11,16), expected, actual:decimal(actual), opening:decimal(opening), paid:decimal(paid), note:note.trim()};
    if(await save({...book,closes:[entry,...book.closes]})){ count(''); setNote(''); }
  };
  return <>
    <Card style={{gap:12}}>
      <Line label="Cash sales" value={money(d.cash)}/>
      <Line label="All expenses" value={money(d.expenses)}/>
      <Note>Exclude UPI. Enter cash taken from the drawer for expenses or withdrawals. Enter 0 if none.</Note>
      <Button label="Refresh sales" variant="ghost" onPress={home.refetch} loading={home.refreshing}/>
      <Field label="Opening float (₹)" keyboardType="decimal-pad" value={opening} onChangeText={start}/>
      <Field label="Paid from drawer (₹)" keyboardType="decimal-pad" value={paid} onChangeText={spend}/>
      <Line label="Expected" value={Number.isFinite(expected)?money(expected):'—'}/>
      <Counter apply={count}/>
      <Field label="Counted cash (₹)" keyboardType="decimal-pad" value={actual} onChangeText={count}/>
      <Pill label={valid ? diff===0 ? 'Balanced' : (diff<0?'Short ':'Over ')+money(Math.abs(diff)) : 'Enter amounts to compare'} tone={!valid?'neutral':diff===0?'success':'warning'}/>
      <Field label="Closing note" value={note} maxLength={120} onChangeText={setNote}/>
      {!!s.queue.length && <Note>Sync pending sales before saving a count.</Note>}
      <Button label="Save count" disabled={!valid || !!s.queue.length || home.refreshing} onPress={close}/>
    </Card>
    {book.closes.map((e,i)=><Card key={i} style={{gap:8}}>
      <Line label={e.at+' IST'} value={money(e.actual-e.expected)}/>
      <Note>Expected {money(e.expected)} · Counted {money(e.actual)} · Float {money(e.opening)} · Paid {money(e.paid)}</Note>
      {!!e.note && <Note>{e.note}</Note>}
    </Card>)}
  </>;
}

function Bills(){
  const s=useShop();
  const ex=useExpensesData();
  const {notify,confirm}=useFeedback();
  const [supplier,setSupplier]=useState('');
  const [ref,setRef]=useState('');
  const [item,setItem]=useState('');
  const [amount,setAmount]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const submit=async()=>{
    if(lock.current || !supplier.trim() || !item.trim() || !(decimal(amount)>0)) return;
    lock.current=true; setBusy(true);
    try{
      const note=supplier.trim()+(ref.trim()?' · Bill '+ref.trim():'')+' · '+item.trim();
      const match = ex.data?.some(e=>e.category==='Supplies' && e.amount===decimal(amount) && e.note===note);
      const decision=await confirm({title:match?'Possible duplicate':'Record purchase?',message:(match?'A matching purchase is already listed. Check before adding again. ':'')+note+' · '+money(decimal(amount))+
        (s.isLive?' will be added to today’s shop expenses.':' will be added to demo expenses.'),confirmLabel:match?'Add another purchase':'Record once'});
      if(decision!=='confirm') return;
      const r=await s.addExpense('Supplies',decimal(amount),note);
      notify(r.message,r.ok?'success':'danger');
      if(r.ok){setAmount('');setRef('');setItem('');setSupplier('');}
    } finally {lock.current=false;setBusy(false);}
  };
  return <>
    <Card style={{gap:12}}>
      <Note>Use this for new purchases only. An expense already entered in More counts toward profit. Stock is updated separately.</Note>
      <Field label="Supplier" value={supplier} maxLength={60} onChangeText={setSupplier}/>
      <Field label="Bill number (optional)" value={ref} maxLength={35} onChangeText={setRef}/>
      <Field label="Purchase details" value={item} maxLength={80} onChangeText={setItem}/>
      <Field label="Total (₹)" keyboardType="decimal-pad" value={amount} onChangeText={setAmount}/>
      <Button label="Review purchase" onPress={submit} loading={busy} disabled={!supplier.trim()||!item.trim()||!(decimal(amount)>0)}/>
    </Card>
    {ex.error ? <Button label="Retry expenses" onPress={ex.refetch}/> : <Card style={{gap:12}}>
      <Line label={s.isLive?'Expenses · 7 days':'Demo expenses'} value={ex.loading?'…':money((ex.data??[]).reduce((a,e)=>a+e.amount,0))}/>
      {ex.data?.map(e=><View key={e.id} style={{gap:4}}><Line label={e.category} value={money(e.amount)}/>
        <Note>{e.at.slice(0,10)} · {e.by} {e.note ? ' · '+e.note : ''}</Note></View>)}
    </Card>}
  </>;
}
