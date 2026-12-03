import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

type Tone = 'orange' | 'teal' | 'blue';

type Props = {
  icon: string;
  label: string;
  onPress: () => void;
  tone?: Tone;
  /** Mod açık: buton parlar ve beyaz bir halka nabız gibi atar (ör. çevirme modu). */
  active?: boolean;
  disabled?: boolean;
  /** Sağ üst rozet: kalan hak sayısı ya da ▶ (reklam izle). */
  badge?: string | number;
  /** Rozet turuncu olur (hak bitti, reklamla kazanılır). */
  badgeAd?: boolean;
};

const TONES: Record<Tone, { bg: string; border: string; bottom: string }> = {
  orange: { bg: '#FF9F1C', border: '#FFD36B', bottom: '#B35F00' },
  teal: { bg: '#10A8A2', border: '#6EE7DF', bottom: '#066A66' },
  blue: { bg: '#14618F', border: '#5FB4E0', bottom: '#0A3A5C' },
};
/** Aktif durumda teal buton daha açık görünür. */
const ACTIVE_TEAL = { bg: '#2BD9D0', border: '#C9FFFB', bottom: '#0C8C86' };

/**
 * Alt bardaki üç buton (ipucu, çevir, yeniden) için ortak buton: aynı boyut, aynı dil.
 * Her biri bulunduğu satırda eşit pay alır (flex: 1).
 */
export function HudButton({
  icon,
  label,
  onPress,
  tone = 'blue',
  active = false,
  disabled = false,
  badge,
  badgeAd = false,
}: Props) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const colors = active && tone === 'teal' ? ACTIVE_TEAL : TONES[tone];
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });

  return (
    <View style={s.cell}>
      {active ? (
        <Animated.View
          pointerEvents="none"
          style={[s.ring, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
        />
      ) : null}
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          s.btn,
          { backgroundColor: colors.bg, borderColor: colors.border, borderBottomColor: colors.bottom },
          disabled && s.disabled,
          pressed && s.pressed,
        ]}
      >
        <View style={s.gloss} pointerEvents="none" />
        <Text style={s.icon}>{icon}</Text>
        <Text style={s.label} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
      {badge !== undefined ? (
        <View style={[s.badge, badgeAd && s.badgeAd]} pointerEvents="none">
          <Text style={s.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  // Satırdaki eşit pay: üç buton aynı genişlikte.
  cell: { flex: 1 },
  btn: {
    height: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderBottomWidth: 6,
    overflow: 'hidden',
  },
  disabled: { opacity: 0.5 },
  pressed: { transform: [{ translateY: 3 }], borderBottomWidth: 3, marginBottom: 3 },
  gloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  icon: { fontSize: 22, lineHeight: 26 },
  label: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.3,
    marginTop: 1,
    textShadowColor: 'rgba(0,30,60,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1,
  },
  // Aktif mod halkası: butonun etrafında beyaz nabız.
  ring: {
    position: 'absolute',
    top: -5,
    left: -5,
    right: -5,
    bottom: -5,
    borderRadius: 23,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  badge: {
    position: 'absolute',
    top: -8,
    right: -4,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: '#E53935',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeAd: { backgroundColor: '#FF9F1C' },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
});
