import { Pressable, StyleSheet, Text, View } from 'react-native';

type Props = {
  onPress: () => void;
  /** Çevirme modu açık: buton turuncu yanar. */
  armed: boolean;
  disabled?: boolean;
};

/** Alt bardaki "gemi yönünü çevir" butonu. Oyun tarzı: kalın alt kenar + parlak şerit. */
export function FlipButton({ onPress, armed, disabled }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Gemi yönünü çevir"
      style={({ pressed }) => [
        s.btn,
        armed ? s.armed : s.idle,
        disabled && s.disabled,
        pressed && s.pressed,
      ]}
    >
      <View style={s.gloss} pointerEvents="none" />
      <Text style={s.icon}>🔄</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: {
    width: 58,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderBottomWidth: 6,
    overflow: 'hidden',
  },
  idle: { backgroundColor: '#14618F', borderColor: '#5FB4E0', borderBottomColor: '#0A3A5C' },
  armed: { backgroundColor: '#FF9F1C', borderColor: '#FFD36B', borderBottomColor: '#B35F00' },
  disabled: { opacity: 0.5 },
  pressed: { transform: [{ translateY: 3 }], borderBottomWidth: 3, marginBottom: 3 },
  gloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  icon: { fontSize: 22 },
});
