import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ScrollView, FlatList, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhotoMap } from '@/components/OwnerTools';
import { PhotoImage } from '@/components/PhotoImage';
import { Empty, ErrorState, F, Pill, SignedOutState, Skeleton, Tap, serif } from '@/components/ui';
import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import { usePhotosData } from '@/hooks/useShopData';
import { photoStatusLabel, timeLabel, type ShopPhoto } from '@/lib/shop';

export default function PhotosScreen() {
  const s = useShop();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const photos = usePhotosData();
  const [filter,setFilter] = useState(false);
  const [open, setOpen] = useState<ShopPhoto | null>(null);

  if (s.needsLogin)
    return (
      <View style={{ flex: 1, padding: 20, backgroundColor: c.background }}>
        <SignedOutState />
      </View>
    );
  if (s.role !== 'owner')
    return (
      <View style={{ flex: 1, padding: 20, backgroundColor: c.background }}>
        <Empty icon="lock" title="Owner only" body="Photo review is for the shop owner." />
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {photos.loading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Skeleton h={180} r={16} />
          <Skeleton h={180} r={16} />
        </View>
      ) : photos.error ? (
        <View style={{ padding: 16 }}>
          <ErrorState message={photos.error} onRetry={photos.refetch} />
        </View>
      ) : (
        <FlatList
          data={(photos.data ?? []).filter(p => !filter || !['verified','passed'].includes(p.status))}
          keyExtractor={(p) => String(p.id)}
          numColumns={2}
          columnWrapperStyle={{ gap: 12 }}
          contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + (Platform.OS === 'web' ? 34 : 0) + 24 }}
          onRefresh={photos.refetch}
          refreshing={photos.refreshing}
          ListHeaderComponent={
            <View style={{gap:8, marginBottom:8}}>
              <Tap style={{padding:12,borderRadius:16,backgroundColor:c.primarySoft}} onPress={()=>setFilter(!filter)}>
                <Text style={{fontFamily:F.s,color:c.primary}}>{filter ? 'Review only · Show all' : 'All recent photos · Filter for review'}</Text>
              </Tap>
            <Text style={{ fontFamily: F.r, fontSize: 13, color: c.mutedForeground, marginBottom: 4 }}>
              {s.mode === 'demo'
                ? 'Sample photos have no image and are not verified. Photos you take in demo show here, also unverified.'
                : 'Latest photos from your server, checked against the shop location.'}
            </Text>
            </View>
          }
          ListEmptyComponent={<Empty icon="camera" title={filter?'No photos to review':'No photos yet'} body="Clock-in and hourly photos appear here." />}
          renderItem={({ item }) => {
            const st = photoStatusLabel(item);
            return (
              <Tap onPress={() => setOpen(item)} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
                <PhotoImage photo={item} style={styles.img} />
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.foreground }} numberOfLines={1}>
                  {item.worker}
                </Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                  {item.kind} · {item.takenAt.slice(0,10)} · {timeLabel(item.takenAt)}
                  {item.distance != null ? ` · ${item.distance} m` : ''}
                </Text>
                <Pill label={st.label} tone={st.tone} />
              </Tap>
            );
          }}
        />
      )}
      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} style={{backgroundColor:c.ink}}><Pressable style={[styles.viewer, { backgroundColor: 'rgba(23,22,74,0.92)' }]} onPress={() => setOpen(null)}>
          {open ? (
            <View style={{ width: '100%', gap: 12 }}>
              <PhotoImage photo={open} style={styles.big} />
              <Text style={{ fontFamily: serif, fontSize: 22, color: c.primaryForeground }}>{open.worker}</Text>
              <Text style={{ fontFamily: F.m, color: c.primaryForeground, opacity: 0.8 }}>
                {open.kind} photo · {new Date(open.takenAt).toLocaleString('en-IN')}
              </Text>
              <Text style={{ fontFamily: F.r, color: c.primaryForeground, opacity: 0.7, fontSize: 13 }}>
                {open.lat != null && open.lng != null
                  ? `GPS ${open.lat.toFixed(5)}, ${open.lng.toFixed(5)}${open.accuracy != null ? ` ±${Math.round(open.accuracy)} m` : ''}`
                  : 'No location attached'}
                {open.distance != null ? ` · ${open.distance} m from shop` : ''}
              </Text>
              <Pill label={photoStatusLabel(open).label} tone={photoStatusLabel(open).tone} />
              <PhotoMap photo={open} />
              <Row />
            </View>
          ) : null}
        </Pressable></ScrollView>
      </Modal>
    </View>
  );
}

function Row() {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
      <Feather name="x" size={14} color={c.primaryForeground} />
      <Text style={{ fontFamily: F.m, color: c.primaryForeground, fontSize: 12 }}>Tap anywhere to close</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, borderWidth: 1, borderRadius: 18, padding: 8, gap: 5 },
  img: { width: '100%', height: 150, borderRadius: 12, overflow: 'hidden' },
  viewer: { flex: 1, justifyContent: 'center', padding: 20, paddingTop: 48, paddingBottom: 44 },
  big: { width: '100%', aspectRatio: 3 / 4, borderRadius: 18, overflow: 'hidden' },
});
