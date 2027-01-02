import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { Button, Card, F, Field, Pill, Progress, Tap, go } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { useFeedback } from '@/components/Feedback';
import { useHomeData } from '@/hooks/useShopData';
import { todayIST, noteTotal, denominations } from '@/lib/operations';
import { inr } from '@/lib/shop';

const tasks = [
  ['Opening stock checked','Stock'], ['Opening float counted','Cash'],
  ['Team checked in','Attendance'], ['Midday stock checked','Stock'],
  ['Supplier bills recorded','Bills'], ['End-of-day cash counted','Cash'],
  ['All shifts reviewed','Attendance'],
];

export function ShiftList({scope,visit}:{scope:string;visit:(page:string)=>void}) {
  const c = useColors();
  const {notify} = useFeedback();
  const {data} = useHomeData();
  const [day,setDay] = useState(todayIST());
  const [done,setDone] = useState<number[]>([]);
  const [ready,setReady] = useState(false);
  const [help,setHelp] = useState(false);
  const lock = useRef(false);
  const key = scope + ':checklist';
  useEffect(()=>{
    const timer = setInterval(()=>setDay(todayIST()),30000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    let active=true;
    setReady(false);
    AsyncStorage.getItem(key).then(raw=>{
      if(!active) return;
      const prior=JSON.parse(raw ?? 'null');
      setDone(prior?.day===day && Array.isArray(prior.done) ? prior.done : []);
      setReady(true);
    }).catch(()=>notify('Checklist unavailable on this device.','warning'));
    return ()=>{active=false;};
  },[day,key,notify]);
  async function toggle(i:number) {
    if(!ready || lock.current || todayIST()!==day) return;
    lock.current=true;
    const next=done.includes(i)?done.filter(v=>v!==i):[...done,i];
    try {
      await AsyncStorage.setItem(key,JSON.stringify({day,done:next}));
      setDone(next);
    } catch {notify('Checklist could not be saved.','danger');}
    finally {lock.current=false;}
  }
  return <>
    <Card tone="ink" style={{gap:12}}>
      <Text style={{color:c.accent,fontFamily:F.b,letterSpacing:1.4}}>TODAY’S ROUTINE</Text>
      <Text style={{color:c.card,fontFamily:F.b,fontSize:26}}>{done.length} of {tasks.length} complete</Text>
      <Progress value={done.length/tasks.length} track="#ffffff33" fill={c.accent}/>
      <Text style={{color:c.card,fontFamily:F.r}}>Manual checks on this device · resets at midnight IST</Text>
    </Card>
    {data && data.alerts.length>0 && <Button variant="accent" icon="camera" label={'Review photo alerts · '+data.alerts.length} onPress={()=>go('/photos')}/>}
    <Card style={{gap:8}}>
      {tasks.map(([label,page],i)=><View key={label} style={{flexDirection:'row',alignItems:'center',gap:6}}>
        <Tap accessibilityRole="checkbox" accessibilityState={{checked:done.includes(i)}} disabled={!ready}
          style={{flex:1,flexDirection:'row',alignItems:'center',minHeight:48,gap:10}} onPress={()=>toggle(i)}>
          <Feather name={done.includes(i)?'check-circle':'circle'} color={done.includes(i)?c.success:c.mutedForeground} size={21}/>
          <Text style={{flex:1,fontFamily:F.m,color:done.includes(i)?c.success:c.ink}}>{label}</Text>
        </Tap>
        <Tap accessibilityLabel={'Open '+page} onPress={()=>visit(page)} style={{padding:12,backgroundColor:c.primarySoft,borderRadius:14}}>
          <Feather name="arrow-up-right" color={c.primary} size={18}/>
        </Tap>
      </View>)}
    </Card>
    <Button icon="send" label={help?'Hide Telegram guide':'Telegram reminders'} variant="soft" onPress={()=>setHelp(!help)}/>
    {help && <Card style={{gap:12}}>
      <Pill label="Owner chat · Example times" tone="primary"/>
      <Text style={{fontFamily:F.r,color:c.ink}}>After the updated bot and scheduler are live, send each command separately to your paired bot. Select text to copy. This guide does not activate messages.</Text>
      {['/reminders','/remind open 07:00','/remind mid 14:00','/remind close 20:30','/remind close off','/goal'].map(cmd=>
        <Text selectable key={cmd} style={{fontFamily:F.s,color:c.primary,fontSize:16}}>{cmd}</Text>)}
    </Card>}
  </>;
}

export function Counter({apply}:{apply:(value:string)=>void}) {
  const [show,open]=useState(false);
  const [counts,setCounts]=useState<Record<number,string>>({});
  const sum=noteTotal(counts);
  return <>
    <Button variant="soft" icon="grid" label={show?'Hide cash calculator':'Count notes & coins'} onPress={()=>open(!show)}/>
    {show && <>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>
        {denominations.map(n=><View key={n} style={{width:'46%'}}>
          <Field label={inr(n)+' × count'} keyboardType="number-pad" value={counts[n]??''} maxLength={5} placeholder="0"
            onChangeText={v=>{if(/^\d*$/.test(v)) setCounts(old=>({...old,[n]:v}));}}/>
        </View>)}
      </View>
      <Button label={'Use '+inr(sum)} onPress={()=>{apply(String(sum));open(false);}}/>
      <Button variant="ghost" label="Reset calculator" onPress={()=>setCounts({})}/>
    </>}
  </>;
}
