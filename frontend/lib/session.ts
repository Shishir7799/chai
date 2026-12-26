import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Native: OS keychain/keystore. Web: sessionStorage (cleared when the tab closes).
const KEY = 'chai_session_v1';

export interface StoredSession {
  serverUrl: string;
  username: string;
  token: string;
}

export async function loadSession(): Promise<StoredSession | null> {
  try {
    const raw =
      Platform.OS === 'web'
        ? typeof sessionStorage !== 'undefined'
          ? sessionStorage.getItem(KEY)
          : null
        : await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export async function saveSession(s: StoredSession): Promise<void> {
  const raw = JSON.stringify(s);
  if (Platform.OS === 'web') {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(KEY, raw);
    return;
  }
  await SecureStore.setItemAsync(KEY, raw);
}

export async function clearSession(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(KEY);
      return;
    }
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // nothing stored
  }
}
