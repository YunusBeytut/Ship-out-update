import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

// app.json içindeki expo-splash-screen ayarlarıyla birebir aynı olmalı;
// böylece native splash'tan bu ekrana geçerken göz kırpması olmaz.
const SPLASH_IMAGE = require('@/assets/images/splash-icon.png');
const LOGO_SIZE = 200;
const BACKGROUND = '#0B3C5D';

// Animasyonu buradan ayarlayabilirsin.
const SHOW_MS = 1600; // ekranda kalma süresi
const FADE_MS = 350; // kaybolma süresi
const ROCK_MS = 750; // bir sallanma yönünün süresi
const ROCK_DEG = 5; // sallanma açısı
const BOB_PX = 6; // yukarı-aşağı süzülme mesafesi

type Props = { onFinish: () => void };

export function AnimatedSplash({ onFinish }: Props) {
  const rock = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const started = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
      rock.stopAnimation();
      fade.stopAnimation();
    };
  }, [rock, fade]);

  const handleLayout = () => {
    if (started.current) return;
    started.current = true;

    // Kendi ekranımız çizildi; native splash'ı artık kaldırabiliriz.
    SplashScreen.hideAsync().catch(() => {});

    Animated.loop(
      Animated.sequence([
        Animated.timing(rock, {
          toValue: 1,
          duration: ROCK_MS,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(rock, {
          toValue: 0,
          duration: ROCK_MS,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    ).start();

    timer.current = setTimeout(() => {
      Animated.timing(fade, {
        toValue: 0,
        duration: FADE_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onFinish();
      });
    }, SHOW_MS);
  };

  const rotate = rock.interpolate({
    inputRange: [0, 1],
    outputRange: [`-${ROCK_DEG}deg`, `${ROCK_DEG}deg`],
  });
  const translateY = rock.interpolate({
    inputRange: [0, 1],
    outputRange: [BOB_PX, -BOB_PX],
  });

  return (
    <Animated.View style={[styles.container, { opacity: fade }]} onLayout={handleLayout}>
      <Animated.Image
        source={SPLASH_IMAGE}
        resizeMode="contain"
        style={{
          width: LOGO_SIZE,
          height: LOGO_SIZE,
          transform: [{ translateY }, { rotate }],
        }}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    elevation: 9999,
  },
});