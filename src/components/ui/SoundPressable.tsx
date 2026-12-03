import { Pressable as RNPressable, type GestureResponderEvent, type PressableProps } from 'react-native';
import { playSound, type SoundName } from '@/audio/sounds';

type Props = PressableProps & {
  /** Çalınacak ses. Varsayılan 'click'. `false`: bu düğme ses çıkarmasın (ör. kendi sesi olan düğmeler). */
  sound?: SoundName | false;
  /**
   * 'pressIn' (varsayılan): parmak değince çalar, en canlı his. Kaydırılabilir listelerde 'press' kullan:
   * ses parmak bırakılınca (dokunma onaylanınca) çalar, kaydırırken tık sesi çıkmaz.
   */
  trigger?: 'pressIn' | 'press';
};

/**
 * Pressable'ın yerine geçer: parmak değdiği anda tık sesi çalar, geri kalan her şey aynıdır.
 * Kullanım: `import { Pressable } from '@/components/ui/SoundPressable';` (react-native'den Pressable'ı çıkar).
 * Devre dışı (`disabled`) düğme ses çıkarmaz. (ref iletmez: projede kullanılmıyor, tip sürümlerine bağımlılık yok.)
 */
export function Pressable({ sound = 'click', trigger = 'pressIn', onPressIn, onPress, disabled, ...rest }: Props) {
  return (
    <RNPressable
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        if (trigger === 'pressIn' && sound && !disabled) playSound(sound);
        onPressIn?.(e);
      }}
      onPress={(e: GestureResponderEvent) => {
        if (trigger === 'press' && sound && !disabled) playSound(sound);
        onPress?.(e);
      }}
      {...rest}
    />
  );
}