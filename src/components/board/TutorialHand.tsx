import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';

type Props = {
  /** Gemi merkezi, tahtaya göre piksel. */
  x: number;
  y: number;
  cell: number;
};

/** "Buraya dokun" eli: gemi merkezine doğru yukarı aşağı oynar. Dokunmayı yutmaz. */
export function TutorialHand({ x, y, cell }: Props) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const size = Math.max(34, Math.min(56, cell * 0.7));
  const width = size * 1.3;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.wrap,
        {
          width,
          left: x - width / 2,
          top: y - size * 0.1,
          transform: [
            { translateY: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) },
            { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }) },
          ],
        },
      ]}
    >
      <Text style={[styles.hand, { fontSize: size }]}>👆</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'center' },
  hand: {
    textAlign: 'center',
    textShadowColor: 'rgba(0,30,60,0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 3,
  },
});
