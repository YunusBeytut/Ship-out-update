import { AnimatedSplash } from '@/components/AnimatedSplash';
import { IapModal } from '@/components/IapModal';
import { initAds } from '@/services/ads';
import { useIapManager } from '@/services/iap';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

// Native splash, kendi animasyonlu ekranımız çizilene kadar açık kalsın.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  useIapManager();
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    initAds().catch(() => {});
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }} />
      <IapModal />
      {showSplash && <AnimatedSplash onFinish={() => setShowSplash(false)} />}
    </View>
  );
}