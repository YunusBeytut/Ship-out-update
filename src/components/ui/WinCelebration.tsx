import { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';

const { width: W, height: H } = Dimensions.get('window');
const COLORS = ['#FF9F1C', '#FFD23F', '#FFFFFF', '#1D8FE1', '#FF4D6D'];
const START_DELAY = 450; // son geminin çıkış animasyonu önce görünsün

// Level kazanınca: karartma + "Level N tamam!" kartı + 3 yıldız + konfeti.
export function WinCelebration({ levelNo }: { levelNo: number }) {
  const fade = useRef(new Animated.Value(0)).current;
  const banner = useRef(new Animated.Value(0)).current;
  const stars = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;

  const pieces = useMemo(
    () =>
      Array.from({ length: 20 }, (_, i) => ({
        x: Math.random() * W,
        size: 8 + Math.random() * 8,
        color: COLORS[i % COLORS.length],
        delay: Math.random() * 500,
        dur: 1100 + Math.random() * 700,
        rot: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 360),
        v: new Animated.Value(0),
      })),
    [],
  );

  useEffect(() => {
    const main = Animated.sequence([
      Animated.delay(START_DELAY),
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 250, useNativeDriver: true }),
        Animated.spring(banner, { toValue: 1, friction: 5, tension: 110, useNativeDriver: true }),
      ]),
      Animated.stagger(
        140,
        stars.map((v) => Animated.spring(v, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true })),
      ),
    ]);
    const confetti = Animated.parallel(
      pieces.map((p) =>
        Animated.sequence([
          Animated.delay(START_DELAY + p.delay),
          Animated.timing(p.v, { toValue: 1, duration: p.dur, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    main.start();
    confetti.start();
    return () => {
      main.stop();
      confetti.stop();
    };
  }, [fade, banner, stars, pieces]);

  return (
    <View style={s.fill} pointerEvents="none">
      <Animated.View style={[s.fill, s.backdrop, { opacity: fade }]} />

      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: p.x,
            top: -24,
            width: p.size,
            height: p.size * 1.6,
            borderRadius: 2,
            backgroundColor: p.color,
            opacity: p.v.interpolate({ inputRange: [0, 0.05, 0.9, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateY: p.v.interpolate({ inputRange: [0, 1], outputRange: [0, H + 48] }) },
              { rotate: p.v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.rot}deg`] }) },
            ],
          }}
        />
      ))}

      <View style={s.center}>
        <Animated.View
          style={[
            s.card,
            {
              opacity: banner,
              transform: [{ scale: banner.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
            },
          ]}
        >
          <Text style={s.title}>Level {levelNo}</Text>
          <Text style={s.sub}>Tamamlandı!</Text>
          <View style={s.starRow}>
            {stars.map((v, i) => (
              <Animated.Text
                key={i}
                style={[
                  s.star,
                  i === 1 && s.starMid,
                  { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }] },
                ]}
              >
                ⭐
              </Animated.Text>
            ))}
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,25,45,0.45)' },
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  card: {
    width: '72%',
    backgroundColor: '#0B3C5D',
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    paddingVertical: 24,
    alignItems: 'center',
  },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' },
  sub: { color: '#FFD23F', fontSize: 22, fontWeight: '700', marginTop: 4 },
  starRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 16 },
  star: { fontSize: 40, lineHeight: 52 },
  starMid: { fontSize: 52, lineHeight: 64 },
});