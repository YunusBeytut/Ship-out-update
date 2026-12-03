import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

type Props = { lives: number; max: number };

const FULL = '#FF4D5E';
const EMPTY = 'rgba(255,255,255,0.35)';

// Tek kalp: dolu/boş durumu değişince (can kaybı ya da kazanımı) kısa bir "pop" animasyonu yapar.
// Can kaybında ayrıca kırmızı bir "hayalet" kalp büyüyüp aşağı süzülerek kaybolur (kalp kopup gider).
function Heart({ filled, index }: { filled: boolean; index: number }) {
  const scale = useRef(new Animated.Value(1)).current;
  // 0 = animasyon başı, 1 = bitti (görünmez). 1'den başlar ki ilk çizimde görünmesin.
  const ghost = useRef(new Animated.Value(1)).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    scale.setValue(filled ? 1.5 : 1.6);
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 12 }).start();

    if (!filled) {
      ghost.setValue(0);
      Animated.timing(ghost, {
        toValue: 1,
        duration: 700,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    }
  }, [filled, scale, ghost]);

  const dir = index % 2 === 0 ? -1 : 1;

  return (
    <View>
      <Animated.Text
        style={[
          styles.heart,
          filled ? styles.full : styles.empty,
          { transform: [{ scale }] },
        ]}
      >
        {filled ? '♥' : '♡'}
      </Animated.Text>
      <Animated.Text
        pointerEvents="none"
        style={[
          styles.heart,
          styles.full,
          styles.ghost,
          {
            opacity: ghost.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0.7, 0] }),
            transform: [
              { translateY: ghost.interpolate({ inputRange: [0, 1], outputRange: [0, 34] }) },
              { translateX: ghost.interpolate({ inputRange: [0, 1], outputRange: [0, dir * 10] }) },
              { rotate: ghost.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${dir * 28}deg`] }) },
              { scale: ghost.interpolate({ inputRange: [0, 1], outputRange: [1.1, 1.9] }) },
            ],
          },
        ]}
      >
        ♥
      </Animated.Text>
    </View>
  );
}

export function Hearts({ lives, max }: Props) {
  // Can kaybında kalp sırası kısa süre yana sallanır.
  const shake = useRef(new Animated.Value(0)).current;
  const prevLives = useRef(lives);

  useEffect(() => {
    if (lives < prevLives.current) {
      const step = (to: number) => Animated.timing(shake, { toValue: to, duration: 55, useNativeDriver: true });
      Animated.sequence([step(-8), step(8), step(-6), step(6), step(-3), step(0)]).start();
    }
    prevLives.current = lives;
  }, [lives, shake]);

  return (
    <Animated.View style={[styles.row, { transform: [{ translateX: shake }] }]}>
      {Array.from({ length: max }, (_, i) => (
        <Heart key={i} index={i} filled={i < lives} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4 },
  heart: { fontSize: 26 },
  full: {
    color: FULL,
    textShadowColor: 'rgba(0,40,70,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  empty: { color: EMPTY },
  // Hayalet kalp, gerçek kalbin tam üstünde başlar.
  ghost: { position: 'absolute', top: 0, left: 0 },
});