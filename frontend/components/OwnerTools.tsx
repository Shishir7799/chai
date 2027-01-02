import React from 'react';
import { Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Svg, { Circle, Line } from 'react-native-svg';
import { Card, F, Tap, go, type IconName } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { useLocationData } from '@/hooks/useShopData';
import { offset } from '@/lib/operations';
import type { ShopPhoto } from '@/lib/shop';

const links: [string, IconName][] = [
  ['Profit','bar-chart-2'], ['Attendance','calendar'], ['Stock','package'],
  ['Cash','briefcase'], ['Bills','file-text'], ['Photos','map-pin'],
];

export function OwnerTools() {
  const c = useColors();
  return <Card style={{ gap: 12, padding: 14 }}>
    <Text style={{ fontFamily: F.b, color: c.mutedForeground, fontSize: 11, letterSpacing: 1.7 }}>SHOP TOOLS</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }}>
      {links.map(([label,icon],i) => <Tap key={label} testID={'tools-'+label}
        onPress={() => go(label === 'Photos' ? '/photos' : '/operations?section='+label)}
        style={{ width:'33.33%', alignItems:'center', gap: 6 }}>
        <View style={{ padding: 11, borderRadius: 16, backgroundColor:[c.primarySoft,c.accentSoft,c.successSoft][i%3] }}>
          <Feather name={icon} size={21} color={c.ink} />
        </View>
        <Text style={{ fontFamily: F.s, color:c.foreground, fontSize:13 }}>{label}</Text>
      </Tap>)}
    </View>
    <Tap onPress={()=>go('/operations?section=Today')} style={{flexDirection:'row',alignItems:'center',gap:10,padding:15,borderRadius:16,backgroundColor:c.ink}}>
      <Feather name="check-square" color={c.accent} size={20}/>
      <Text style={{flex:1,fontFamily:F.s,color:c.card}}>Daily checklist & reminders</Text>
      <Feather name="arrow-right" color={c.card} size={18}/>
    </Tap>
  </Card>;
}

export function PhotoMap({photo}: {photo: ShopPhoto}) {
  const {data: shop} = useLocationData();
  const c = useColors();
  if (photo.lat == null || photo.lng == null) return null;
  if (shop?.lat == null || shop.lng == null)
    return <Text style={{color:c.card}}>Shop coordinates unavailable. Set the shop location in More to see the radius.</Text>;
  const {x,y,distance} = offset(photo.lat,photo.lng,shop.lat,shop.lng);
  const radius = shop.radius_m ?? 100;
  const scale = 66 / Math.max(1, distance, radius);
  return <View style={{backgroundColor:c.card, padding:12, borderRadius:18, gap:6}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
      <Svg width="154" height="154" viewBox="0 0 154 154">
        <Circle cx={77} cy={77} r={radius*scale} fill={c.successSoft} stroke={c.success} strokeDasharray="4 3"/>
        <Line x1={77} y1={3} x2={77} y2={151} stroke={c.border}/>
        <Line x1={3} y1={77} x2={151} y2={77} stroke={c.border}/>
        <Line x1={77} y1={77} x2={77+x*scale} y2={77+y*scale} stroke={c.ink} strokeWidth={2}/>
        <Circle cx={77} cy={77} r={8} fill={c.ink}/>
        <Circle cx={77+x*scale} cy={77+y*scale} r={5} fill={c.accent} stroke={c.ink}/>
      </Svg>
      <View style={{flex:1,gap:8}}>
        <Text style={{fontFamily:F.b,color:c.ink}}>North ↑</Text>
        <Text style={{fontFamily:F.m,color:c.ink}}>● Shop</Text>
        <Text style={{fontFamily:F.s,color:'#935706'}}>● Photo</Text>
        <Text style={{fontFamily:F.m,color:c.success}}>Radius {radius} m</Text>
      </View>
    </View>
    <Text style={{fontFamily:F.m,color:c.mutedForeground}}>About {Math.round(distance)} m from the current shop pin. Historical checks use the settings at capture.</Text>
  </View>;
}
