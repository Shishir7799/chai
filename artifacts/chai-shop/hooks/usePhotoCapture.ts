import type { UploadShopPhotoBodyKind } from '@workspace/api-client-react';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Linking, Platform } from 'react-native';

import { useFeedback } from '@/components/Feedback';
import { useShop } from '@/context/ShopContext';

type Loc = { lat: number; lng: number; accuracy: number | null };

export async function readLocation(): Promise<{ loc: Loc | null; denied: boolean; canAskAgain: boolean; error?: string }> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') return { loc: null, denied: true, canAskAgain: perm.canAskAgain };
  try {
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), 15000)),
    ]);
    if (!pos) return { loc: null, denied: false, canAskAgain: true, error: 'GPS took too long to respond.' };
    return {
      loc: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null },
      denied: false,
      canAskAgain: true,
    };
  } catch {
    return { loc: null, denied: false, canAskAgain: true, error: 'Location services seem to be off.' };
  }
}

export function usePhotoCapture() {
  const { savePhoto, mode } = useShop();
  const { notify, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);

  const capture = async (kind: UploadShopPhotoBodyKind): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const cam = await ImagePicker.requestCameraPermissionsAsync();
      if (!cam.granted) {
        if (!cam.canAskAgain && Platform.OS !== 'web') {
          const r = await confirm({
            title: 'Camera is blocked',
            message: 'Shift photos need the camera. Turn it on for this app in Settings, then try again.',
            confirmLabel: 'Open Settings',
          });
          if (r === 'confirm') Linking.openSettings().catch(() => {});
        } else {
          notify('Camera permission was denied. No photo taken.', 'danger');
        }
        return false;
      }
      const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.55, allowsEditing: false });
      if (shot.canceled || !shot.assets?.[0]) {
        notify('Photo cancelled.', 'neutral');
        return false;
      }
      const asset = shot.assets[0];
      let { loc, denied, canAskAgain, error } = await readLocation();
      if (!loc) {
        const r = await confirm({
          title: denied ? 'Location is off' : 'No GPS fix',
          message:
            (denied
              ? 'Without location the shop cannot confirm you are there.'
              : `${error ?? 'Could not read GPS.'} Without it the shop cannot confirm you are there.`) +
            (mode === 'live' ? ' The server will mark this photo as failed.' : ' In demo it is simply saved as unverified.'),
          confirmLabel: 'Send without location',
          altLabel: denied && !canAskAgain && Platform.OS !== 'web' ? 'Open Settings' : 'Try GPS again',
        });
        if (r === 'cancel') return false;
        if (r === 'alt') {
          if (denied && !canAskAgain && Platform.OS !== 'web') {
            Linking.openSettings().catch(() => {});
            return false;
          }
          ({ loc } = await readLocation());
        }
      }
      const res = await savePhoto({ kind, uri: asset.uri, mimeType: asset.mimeType, loc });
      notify(res.message, res.tone ?? (res.ok ? 'success' : 'danger'));
      return res.ok;
    } catch {
      notify('Camera could not open on this device.', 'danger');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { capture, busy };
}
