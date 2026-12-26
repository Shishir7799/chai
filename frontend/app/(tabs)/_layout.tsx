import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useShop } from '@/context/ShopContext';
import { Feather } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { SymbolView, type SFSymbol } from 'expo-symbols';

function NativeTabLayout() {
  const { role } = useShop();
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="sell">
        <NativeTabs.Trigger.Icon sf={{ default: 'cup.and.saucer', selected: 'cup.and.saucer.fill' }} />
        <NativeTabs.Trigger.Label>Sell</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="team">
        <NativeTabs.Trigger.Icon sf={{ default: role === 'owner' ? 'person.3' : 'clock', selected: role === 'owner' ? 'person.3.fill' : 'clock.fill' }} />
        <NativeTabs.Trigger.Label>{role === 'owner' ? 'Team' : 'Shift'}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Icon sf={{ default: 'slider.horizontal.3', selected: 'slider.horizontal.3' }} />
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

function ClassicTabLayout() {
  const colors = useColors();
  const { role } = useShop();
  const isIOS = Platform.OS === 'ios';
  const isWeb = Platform.OS === 'web';
  const icon = (sf: SFSymbol, fe: React.ComponentProps<typeof Feather>['name']) =>
    function TabIcon({ color }: { color: unknown }) {
      return isIOS ? <SymbolView name={sf} tintColor={String(color)} size={24} /> : <Feather name={fe} size={22} color={String(color)} />;
    };

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        headerShown: false,
        tabBarLabelStyle: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: isIOS ? 'transparent' : colors.card,
          borderTopWidth: isWeb ? 1 : 0,
          borderTopColor: colors.border,
          elevation: 0,
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () =>
          isIOS ? (
            <BlurView intensity={100} tint="light" style={StyleSheet.absoluteFill} />
          ) : isWeb ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.card }]} />
          ) : null,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('house', 'home') }} />
      <Tabs.Screen name="sell" options={{ title: 'Sell', tabBarIcon: icon('cup.and.saucer', 'coffee') }} />
      <Tabs.Screen
        name="team"
        options={{
          title: role === 'owner' ? 'Team' : 'Shift',
          tabBarIcon: role === 'owner' ? icon('person.3', 'users') : icon('clock', 'clock'),
        }}
      />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('slider.horizontal.3', 'sliders') }} />
    </Tabs>
  );
}

export default function TabLayout() {
  if (isLiquidGlassAvailable()) {
    return <NativeTabLayout />;
  }
  return <ClassicTabLayout />;
}
