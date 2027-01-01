import { Feather } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useShop } from '@/context/ShopContext';
import { useColors } from '@/hooks/useColors';
import { initials } from '@/lib/shop';

export const serif = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });
export const F = { r: 'Inter_400Regular', m: 'Inter_500Medium', s: 'Inter_600SemiBold', b: 'Inter_700Bold' };
export type IconName = React.ComponentProps<typeof Feather>['name'];
export type Tone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';

export const go = (path: string) => router.push(path as Href);

export function useTone() {
  const c = useColors();
  return (t: Tone) =>
    ({
      neutral: { bg: c.muted, fg: c.mutedForeground },
      primary: { bg: c.primarySoft, fg: c.primary },
      accent: { bg: c.accentSoft, fg: '#7A4E00' },
      success: { bg: c.successSoft, fg: c.success },
      warning: { bg: c.warningSoft, fg: c.warning },
      danger: { bg: c.destructiveSoft, fg: c.destructive },
    })[t];
}

export function useTabSpace() {
  const insets = useSafeAreaInsets();
  return Platform.OS === 'web' ? 84 : insets.bottom + 56;
}

export function Screen({
  title,
  kicker,
  right,
  children,
  onRefresh,
  refreshing,
  footer,
  testID,
}: {
  title: string;
  kicker?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  footer?: React.ReactNode;
  testID?: string;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const tab = useTabSpace();
  const top = Platform.OS === 'web' ? 67 : insets.top;
  return (
    <View style={{ flex: 1, backgroundColor: c.background }} testID={testID}>
      <ScrollView
        contentContainerStyle={{ paddingTop: top + 10, paddingBottom: tab + 28 + (footer ? 96 : 0), paddingHorizontal: 18, gap: 18 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.primary} /> : undefined}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            {kicker ? <Text style={[styles.kicker, { color: c.mutedForeground }]}>{kicker}</Text> : null}
            <Text style={[styles.title, { color: c.foreground }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
          {right}
        </View>
        {children}
      </ScrollView>
      {footer ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: tab }}>{footer}</View> : null}
    </View>
  );
}

type TapProps = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: React.ReactNode };
export function Tap({ style, children, disabled, ...p }: TapProps) {
  return (
    <Pressable
      {...p}
      disabled={disabled}
      style={({ pressed }) => [style, pressed && !disabled && { transform: [{ scale: 0.97 }], opacity: 0.9 }, disabled && { opacity: 0.45 }]}
    >
      {children}
    </Pressable>
  );
}

export function Card({ children, style, tone }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; tone?: 'ink' }) {
  const c = useColors();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: tone === 'ink' ? c.ink : c.card, borderColor: tone === 'ink' ? c.ink : c.border, borderRadius: c.radius + 4 },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Button({
  label,
  icon,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  small,
  testID,
  style,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'accent' | 'ghost' | 'danger' | 'soft';
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const v = {
    primary: { bg: c.primary, fg: c.primaryForeground, bd: c.primary },
    accent: { bg: c.accent, fg: c.accentForeground, bd: c.accent },
    ghost: { bg: 'transparent', fg: c.foreground, bd: c.input },
    danger: { bg: c.destructiveSoft, fg: c.destructive, bd: c.destructiveSoft },
    soft: { bg: c.primarySoft, fg: c.primary, bd: c.primarySoft },
  }[variant];
  return (
    <Tap
      testID={testID}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.btn,
        { backgroundColor: v.bg, borderColor: v.bd, borderRadius: c.radius, paddingVertical: small ? 9 : 14, paddingHorizontal: small ? 12 : 18 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} size="small" />
      ) : icon ? (
        <Feather name={icon} size={small ? 15 : 17} color={v.fg} />
      ) : null}
      <Text style={{ color: v.fg, fontFamily: F.s, fontSize: small ? 13 : 15 }}>{label}</Text>
    </Tap>
  );
}

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const t = useTone()(tone);
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      {icon ? <Feather name={icon} size={11} color={t.fg} /> : null}
      <Text style={{ color: t.fg, fontFamily: F.s, fontSize: 11, letterSpacing: 0.3 }}>{label}</Text>
    </View>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const c = useColors();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.section, { color: c.foreground }]}>{title}</Text>
      {action && onAction ? (
        <Tap onPress={onAction} hitSlop={10}>
          <Text style={{ color: c.primary, fontFamily: F.s, fontSize: 13 }}>{action}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

export function Field({ label, error, hint, ...p }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>{label}</Text>
      <TextInput
        placeholderTextColor={c.mutedForeground}
        {...p}
        style={[
          styles.input,
          { borderColor: error ? c.destructive : c.input, backgroundColor: c.background, color: c.foreground, borderRadius: c.radius - 2 },
        ]}
      />
      {error ? (
        <Text style={{ color: c.destructive, fontFamily: F.m, fontSize: 12 }}>{error}</Text>
      ) : hint ? (
        <Text style={{ color: c.mutedForeground, fontFamily: F.r, fontSize: 12 }}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(23,22,74,0.35)' }]} onPress={onClose} />
        <View style={{ flex: 1 }} pointerEvents="box-none" />
        <View style={[styles.sheet, { backgroundColor: c.card, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={[styles.handle, { backgroundColor: c.input }]} />
          <View style={styles.sheetHead}>
            <Text style={{ fontFamily: serif, fontSize: 22, color: c.foreground, flex: 1 }}>{title}</Text>
            <Tap onPress={onClose} hitSlop={12} style={[styles.iconBtn, { backgroundColor: c.muted }]} testID="sheet-close">
              <Feather name="x" size={18} color={c.foreground} />
            </Tap>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingBottom: 6 }} style={{ maxHeight: 520 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Empty({ icon, title, body, action, onAction }: { icon: IconName; title: string; body: string; action?: string; onAction?: () => void }) {
  const c = useColors();
  return (
    <View style={[styles.empty, { borderColor: c.border }]}>
      <View style={[styles.emptyIcon, { backgroundColor: c.accentSoft }]}>
        <Feather name={icon} size={22} color={c.primary} />
      </View>
      <Text style={{ fontFamily: serif, fontSize: 19, color: c.foreground, textAlign: 'center' }}>{title}</Text>
      <Text style={{ fontFamily: F.r, fontSize: 14, color: c.mutedForeground, textAlign: 'center', lineHeight: 20 }}>{body}</Text>
      {action && onAction ? <Button label={action} onPress={onAction} variant="soft" small /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const c = useColors();
  return (
    <View style={[styles.empty, { borderColor: c.destructiveSoft, backgroundColor: c.card }]}>
      <View style={[styles.emptyIcon, { backgroundColor: c.destructiveSoft }]}>
        <Feather name="wifi-off" size={22} color={c.destructive} />
      </View>
      <Text style={{ fontFamily: serif, fontSize: 19, color: c.foreground }}>Couldn't load from your shop</Text>
      <Text style={{ fontFamily: F.r, fontSize: 14, color: c.mutedForeground, textAlign: 'center' }}>{message}</Text>
      <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground, textAlign: 'center' }}>
        Showing nothing rather than guessing. Live numbers only come from your server.
      </Text>
      {onRetry ? <Button label="Try again" icon="refresh-cw" onPress={onRetry} variant="soft" small /> : null}
    </View>
  );
}

export function Skeleton({ h = 16, w = '100%', r = 8, style }: { h?: number; w?: number | `${number}%`; r?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const a = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(a, { toValue: 0.5, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={[{ height: h, width: w, borderRadius: r, backgroundColor: c.secondary, opacity: a }, style]} />;
}

export function SkeletonBlock() {
  return (
    <View style={{ gap: 14 }}>
      <Skeleton h={190} r={20} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Skeleton h={88} w="48%" r={16} />
        <Skeleton h={88} w="48%" r={16} />
      </View>
      <Skeleton h={22} w="40%" />
      <Skeleton h={64} r={14} />
      <Skeleton h={64} r={14} />
    </View>
  );
}

export function Avatar({ name, size = 40, dim }: { name: string; size?: number; dim?: boolean }) {
  const c = useColors();
  const hues = [c.primary, c.success, c.warning, c.destructive, c.inkSoft];
  const h = name.split('').reduce((a, ch) => a + ch.charCodeAt(0), 0) % hues.length;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: dim ? c.muted : hues[h], alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: dim ? c.mutedForeground : c.primaryForeground, fontFamily: F.b, fontSize: size * 0.36 }}>{initials(name)}</Text>
    </View>
  );
}

export function Progress({ value, track, fill }: { value: number; track: string; fill: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height: 10, borderRadius: 5, backgroundColor: track, overflow: 'hidden' }}>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: fill, width: `${pct * 100}%` }} />
    </View>
  );
}

export function Segment<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; icon?: IconName }[]; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={[styles.segment, { backgroundColor: c.secondary, borderRadius: c.radius }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap
            key={o.value}
            testID={`seg-${o.value}`}
            onPress={() => onChange(o.value)}
            style={[styles.segItem, { backgroundColor: on ? c.ink : 'transparent', borderRadius: c.radius - 3 }]}
          >
            {o.icon ? <Feather name={o.icon} size={15} color={on ? c.accent : c.mutedForeground} /> : null}
            <Text style={{ fontFamily: F.s, fontSize: 14, color: on ? c.primaryForeground : c.mutedForeground }}>{o.label}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

export function ModeBadge() {
  const s = useShop();
  if (s.mode === 'demo') return <Pill label={`DEMO · ${s.role === 'owner' ? 'OWNER' : 'WORKER'} PREVIEW`} tone="accent" icon="eye" />;
  if (s.needsLogin) return <Pill label="SIGNED OUT" tone="danger" icon="lock" />;
  return <Pill label={`LIVE · ${s.role.toUpperCase()}`} tone="success" icon="radio" />;
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, style]}>{children}</View>;
}

export function SignedOutState() {
  const s = useShop();
  return (
    <Empty
      icon="lock"
      title="Sign in to your shop again"
      body={`Your session ended or was rejected by the server. Sign in as ${s.account?.username ?? 'your account'} to see live numbers.${
        s.queue.length ? ` ${s.queue.length} sale(s) are waiting on this phone and will send after sign-in.` : ''
      }`}
      action="Sign in"
      onAction={() => go('/connect')}
    />
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  kicker: { fontFamily: F.s, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 2 },
  title: { fontFamily: serif, fontSize: 32, letterSpacing: -0.5 },
  card: { borderWidth: 1, padding: 16, shadowColor: '#191C42', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99, alignSelf: 'flex-start' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -6 },
  section: { fontFamily: F.b, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase' },
  input: { borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 12, fontFamily: F.m, fontSize: 16 },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 10 },
  handle: { width: 42, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  iconBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 10, padding: 24, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 20 },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', padding: 4, gap: 4 },
  segItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
});
