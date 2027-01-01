import type { UploadShopPhotoBodyKind } from '@workspace/api-client-react';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { useFeedback } from '@/components/Feedback';
import { useShop } from '@/context/ShopContext';

type Loc = { lat: number; lng: number; accuracy: number | null };

export async function readLocation(): Promise<{ loc: Loc | null; denied: boolean; canAskAgain: boolean; error?: string }> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return { loc: null, denied: true, canAskAgain: perm.canAskAgain };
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

  const [stage, setStage] = useState('');
  const locked = useRef(false);
  const capture = async (kind: UploadShopPhotoBodyKind, lens: 'front' | 'back'): Promise<boolean> => {
    if (locked.current) return false;
    locked.current = true;
    setStage('Opening camera…');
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
      for (;;) {
        setStage('Opening camera…');
        const shot = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'], quality: 0.55, allowsEditing: false,
          cameraType: lens === 'front' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
        });
        if (shot.canceled || !shot.assets?.[0]) return false;
        const asset = shot.assets[0];
        const captured = Date.now();
        for (;;) {
          setStage('Checking location…');
          const { loc, denied, canAskAgain, error } = await readLocation();
          if (!loc) {
            const blocked = denied && !canAskAgain && Platform.OS !== 'web';
            const answer = await confirm({
              title: denied ? 'Allow location' : 'GPS unavailable',
              message: (error || 'Location permission is required.') +
                ' The photo has not been sent. Enable precise location or step near a window.',
              confirmLabel: blocked ? 'Open Settings' : 'Retry GPS',
            });
            if (answer !== 'confirm') return false;
            if (blocked) {
              await Linking.openSettings();
              return false;
            }
            if (Date.now() - captured > 90000) break;
            continue;
          }
          if (Date.now() - captured > 90000) {
            notify('Please retake for a fresh location.', 'warning');
            break;
          }
          const accuracy = loc.accuracy == null ? 'Accuracy unknown' : 'Accuracy ±' + Math.ceil(loc.accuracy) + ' m';
          const weak = loc.accuracy == null || loc.accuracy > 100;
          setStage('Review photo and GPS');
          const choice = await confirm({
            title: kind === 'clockin' ? 'Clock-in photo' : 'Hourly photo',
            previewUri: asset.uri,
            message: loc.lat.toFixed(5) + ', ' + loc.lng.toFixed(5) + ' · ' + accuracy +
              (weak ? '\nWeak GPS. Retake near a window for a better reading.' : '') +
              (mode === 'live' ? '\nSend photo and location to your shop for verification?' : '\nDemo only. Saved on this phone without verification.'),
            confirmLabel: mode === 'live' ? 'Send photo + GPS' : 'Save on phone',
            altLabel: 'Retake photo',
          });
          if (choice === 'cancel') return false;
          if (choice === 'alt') break;
          if (Date.now() - captured > 90000) {
            notify('Photo expired. Please take a new one.', 'warning');
            return false;
          }
          setStage(mode === 'live' ? 'Sending photo…' : 'Saving photo…');
          const res = await savePhoto({ kind, uri: asset.uri, mimeType: asset.mimeType, loc });
          notify(res.message, res.tone ?? (res.ok ? 'success' : 'danger'));
          return res.ok;
        }
      }
    } catch {
      notify('Could not finish the photo check. Check camera and location settings.', 'danger');
      return false;
    } finally {
      locked.current = false;
      setStage('');
      setBusy(false);
    }
  };

  return { capture, busy, stage };
}
