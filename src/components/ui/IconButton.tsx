import { StyleSheet, Text } from 'react-native';
import { Pressable } from './SoundPressable';

type Props = {
  icon: string;
  onPress: () => void;
  dimmed?: boolean;
  /** Buton çapı. Verilmezse 46 (Bölgeler vb. ekranlar eskisi gibi kalır). */
  size?: number;
};

const DEFAULT_SIZE = 46;

// Menü köşesindeki küçük yuvarlak 3D buton (MenuButton ile aynı dil).
export function IconButton({ icon, onPress, dimmed, size = DEFAULT_SIZE }: Props) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        s.btn,
        { width: size, height: size, borderRadius: size / 2 },
        pressed && s.pressed,
        dimmed && s.dimmed,
      ]}
    >
      <Text style={{ fontSize: Math.round(size * 0.43) }}>{icon}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1D8FE1',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    borderBottomWidth: 4,
    borderBottomColor: '#0F5E9E',
  },
  pressed: { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
  dimmed: { opacity: 0.6 },
});