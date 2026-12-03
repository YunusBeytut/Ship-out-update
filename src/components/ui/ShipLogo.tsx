import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';

const SHIP = { source: require('../../../assets/ships/balikci/right.png'), ratio: 2.09 };
const SHIP_W = 230;
const SHIP_H = SHIP_W / SHIP.ratio;

// Oyundaki gemi görseli, suda hafifçe sallanır.
export function ShipLogo() {
  const t = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t]);

  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['-2deg', '2deg'] });

  return (
    <View style={s.wrap}>
      <Animated.Image
        source={SHIP.source}
        resizeMode="contain"
        style={{ width: SHIP_W, height: SHIP_H, transform: [{ translateY }, { rotate }] }}
      />
      {/* köpük */}
      <View style={s.foam} />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { width: 260, height: SHIP_H + 24, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  foam: {
    position: 'absolute',
    bottom: 6,
    width: SHIP_W * 0.9,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
});