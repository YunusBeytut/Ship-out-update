import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './SoundPressable';

type Props = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
};

export function MenuButton({ label, onPress, variant = 'primary' }: Props) {
  const primary = variant === 'primary';
  const press = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(1)).current;

  // Ana buton "bas bana" diye hafifçe nabız gibi atar.
  useEffect(() => {
    if (!primary) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.04, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [primary, pulse]);

  const to = (v: number) =>
    Animated.spring(press, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 10 }).start();

  return (
    <Animated.View
      style={[
        styles.shadow,
        { width: primary ? '78%' : '66%', transform: [{ scale: Animated.multiply(press, pulse) }] },
      ]}
    >
      <Pressable
        onPress={onPress}
        onPressIn={() => to(0.94)}
        onPressOut={() => to(1)}
        style={({ pressed }) => [
          styles.button,
          primary ? styles.primary : styles.secondary,
          pressed && styles.pressed,
        ]}
      >
        {/* parlak üst şerit + gemi plakası gibi iki perçin */}
        <View style={styles.gloss} pointerEvents="none" />
        <View style={[styles.rivet, { left: 14 }]} pointerEvents="none" />
        <View style={[styles.rivet, { right: 14 }]} pointerEvents="none" />
        <Text style={[styles.label, primary && styles.labelPrimary]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    alignSelf: 'center',
    shadowColor: '#001A2E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  button: {
    borderRadius: 20,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 2.5,
    borderBottomWidth: 7, // kalın, "basılabilir" oyun butonu kenarı
    overflow: 'hidden',
  },
  // Turuncu = can simidi/gemi, koyu denizci mavisi = ikincil (oyundaki kart rengiyle uyumlu).
  primary: { backgroundColor: '#FF9F1C', borderColor: '#FFD36B', borderBottomColor: '#B35F00' },
  secondary: { backgroundColor: '#14618F', borderColor: '#5FB4E0', borderBottomColor: '#0A3A5C' },
  // Basınca alt kenar küçülüp buton aşağı iner.
  pressed: { transform: [{ translateY: 4 }], borderBottomWidth: 3, marginBottom: 4 },
  gloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  rivet: {
    position: 'absolute',
    top: '50%',
    marginTop: -3,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  // Koyu konturlu çizgi film yazısı.
  label: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,30,60,0.75)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 1,
  },
  labelPrimary: { fontSize: 21, letterSpacing: 1 },
});