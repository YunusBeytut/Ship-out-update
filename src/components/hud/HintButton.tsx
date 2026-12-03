import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '@/constants/theme';

type Props = { onPress: () => void; disabled?: boolean };

// TODO: sınırlı hak / ödüllü reklam bağlanınca burada sayaç gösterilecek
export function HintButton({ onPress, disabled }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.btn, (pressed || disabled) && s.dim]}
    >
      <Text style={s.text}>💡 İpucu</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: {
    backgroundColor: colors.accentDim,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  dim: { opacity: 0.6 },
  text: { color: colors.text, fontSize: 16, fontWeight: '600' },
});