import { Feather } from '@expo/vector-icons';
import { getGetShopPhotoFileQueryKey, useGetShopPhotoFile } from '@workspace/api-client-react';
import { Image } from 'expo-image';
import React, { useEffect, useMemo } from 'react';
import { Platform, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { F } from '@/components/ui';
import { initials } from '@/lib/shop';
import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import type { ShopPhoto } from '@/lib/shop';

function Placeholder({ photo, style, note }: { photo: ShopPhoto; style?: StyleProp<ViewStyle>; note: string }) {
  const c = useColors();
  return (
    <View style={[{ backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', gap: 4 }, style]}>
      <Text style={{ fontFamily: F.b, fontSize: 22, color: c.primary }}>{initials(photo.worker)}</Text>
      <Text style={{ fontFamily: F.m, fontSize: 10, color: c.mutedForeground }}>{note}</Text>
    </View>
  );
}

function WebLivePhoto({ id, style }: { id: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const q = useGetShopPhotoFile(id, {
    query: { queryKey: getGetShopPhotoFileQueryKey(id), staleTime: Infinity },
    request: { responseType: 'blob' },
  });
  const url = useMemo(() => (q.data instanceof Blob ? URL.createObjectURL(q.data) : null), [q.data]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  if (q.error)
    return (
      <View style={[{ backgroundColor: c.destructiveSoft, alignItems: 'center', justifyContent: 'center' }, style]}>
        <Feather name="image" size={20} color={c.destructive} />
      </View>
    );
  if (!url) return <View style={[{ backgroundColor: c.secondary }, style]} />;
  return <Image source={{ uri: url }} style={style as never} contentFit="cover" />;
}

export function PhotoImage({ photo, style }: { photo: ShopPhoto; style?: StyleProp<ViewStyle> }) {
  const s = useShop();
  if (typeof photo.id === 'string' || s.mode === 'demo') {
    if (photo.uri) return <Image source={{ uri: photo.uri }} style={style as never} contentFit="cover" transition={150} />;
    return <Placeholder photo={photo} style={style} note={photo.demo ? 'sample, no image' : 'no image'} />;
  }
  if (!s.account || !s.token) return <Placeholder photo={photo} style={style} note="sign in to view" />;
  if (Platform.OS === 'web') return <WebLivePhoto id={photo.id} style={style} />;
  return (
    <Image
      source={{ uri: `${s.account.serverUrl}/photos/${photo.id}/file`, headers: { Authorization: `Bearer ${s.token}` } }}
      style={style as never}
      contentFit="cover"
      transition={150}
    />
  );
}
