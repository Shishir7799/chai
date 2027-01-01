import { Feather } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Image, ScrollView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, F, serif } from '@/components/ui';
import { useColors } from '@/hooks/useColors';

type ToastTone = 'success' | 'warning' | 'danger' | 'neutral';
interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}
interface ConfirmOpts {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  altLabel?: string;
  previewUri?: string;
}
type ConfirmResult = 'confirm' | 'cancel' | 'alt';

const Ctx = createContext<{
  notify: (message: string, tone?: ToastTone) => void;
  confirm: (o: ConfirmOpts) => Promise<ConfirmResult>;
} | null>(null);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dlg, setDlg] = useState<ConfirmOpts | null>(null);
  const resolver = useRef<((r: ConfirmResult) => void) | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'neutral') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), message, tone });
    timer.current = setTimeout(() => setToast(null), tone === 'danger' || tone === 'warning' ? 6000 : 3400);
  }, []);

  const confirm = useCallback((o: ConfirmOpts) => {
    setDlg(o);
    return new Promise<ConfirmResult>((res) => {
      resolver.current = res;
    });
  }, []);

  const close = (r: ConfirmResult) => {
    resolver.current?.(r);
    resolver.current = null;
    setDlg(null);
  };

  const toneColor = toast
    ? { success: c.success, warning: c.accent, danger: c.destructive, neutral: c.primaryForeground }[toast.tone]
    : c.primary;
  const icon = toast ? ({ success: 'check-circle', warning: 'alert-triangle', danger: 'x-octagon', neutral: 'info' } as const)[toast.tone] : 'info';

  return (
    <Ctx.Provider value={{ notify, confirm }}>
      {children}
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={FadeInUp.duration(220)}
          exiting={FadeOutUp.duration(180)}
          style={[styles.toast, { top: (Platform.OS === 'web' ? 67 : insets.top) + 6, backgroundColor: c.ink }]}
        >
          <Pressable onPress={() => setToast(null)} style={styles.toastRow} testID="toast">
            <Feather name={icon} size={18} color={toneColor} />
            <Text style={{ flex: 1, color: c.primaryForeground, fontFamily: F.m, fontSize: 14, lineHeight: 19 }}>{toast.message}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
      <Modal visible={!!dlg} transparent animationType="fade" onRequestClose={() => close('cancel')}>
        <View style={styles.backdrop}>
          <ScrollView style={{ flexGrow: 0, borderRadius: 24, backgroundColor: c.card }} contentContainerStyle={styles.dialog}>
            <Text style={{ fontFamily: serif, fontSize: 22, color: c.foreground }}>{dlg?.title}</Text>
            {dlg?.previewUri ? <Image source={{ uri: dlg.previewUri }} accessibilityLabel="Shift photo preview" resizeMode="contain" style={{ height: 190, borderRadius: 14, backgroundColor: c.ink }} /> : null}
            <Text style={{ fontFamily: F.r, fontSize: 15, color: c.mutedForeground, lineHeight: 21 }}>{dlg?.message}</Text>
            <View style={{ gap: 10, marginTop: 8 }}>
              <Button
                label={dlg?.confirmLabel ?? 'OK'}
                variant={dlg?.destructive ? 'danger' : 'primary'}
                onPress={() => close('confirm')}
                testID="confirm-ok"
              />
              {dlg?.altLabel ? <Button label={dlg.altLabel} variant="soft" onPress={() => close('alt')} /> : null}
              <Button label="Cancel" variant="ghost" onPress={() => close('cancel')} testID="confirm-cancel" />
            </View>
          </ScrollView>
        </View>
      </Modal>
    </Ctx.Provider>
  );
}

export function useFeedback() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFeedback outside provider');
  return v;
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 14,
    right: 14,
    borderRadius: 16,
    shadowColor: '#17164A',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  toastRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(23,22,74,0.45)', justifyContent: 'center', padding: 24 },
  dialog: { borderRadius: 24, padding: 22, gap: 10 },
});
