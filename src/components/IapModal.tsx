import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

type Kind = 'success' | 'info' | 'error';

type ModalState = {
  visible: boolean;
  title: string;
  message: string;
  kind: Kind;
  show: (title: string, message: string, kind?: Kind) => void;
  hide: () => void;
};

export const useIapModalStore = create<ModalState>((set) => ({
  visible: false,
  title: '',
  message: '',
  kind: 'info',
  show: (title, message, kind = 'info') => set({ visible: true, title, message, kind }),
  hide: () => set({ visible: false }),
}));

export const showIapModal = (title: string, message: string, kind: Kind = 'info') =>
  useIapModalStore.getState().show(title, message, kind);

const KIND_STYLE: Record<Kind, { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  success: { icon: 'checkmark', color: '#22C55E' },
  info: { icon: 'time-outline', color: '#0173E6' },
  error: { icon: 'close', color: '#EF4444' },
};

export function IapModal() {
  const { visible, title, message, kind, hide } = useIapModalStore();
  const scale = useRef(new Animated.Value(0.85)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      scale.setValue(0.85);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 7, tension: 90, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, scale, opacity]);

  const { icon, color } = KIND_STYLE[kind];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={hide}
    >
      <Pressable style={styles.backdrop} onPress={hide}>
        <Animated.View style={[styles.card, { opacity, transform: [{ scale }] }]}>
          <Pressable>
            <View style={[styles.iconWrap, { backgroundColor: color + '22', borderColor: color }]}>
              <Ionicons name={icon} size={44} color={color} />
            </View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.message}>{message}</Text>
            <Pressable
              onPress={hide}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: color, opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityRole="button"
            >
              <Ionicons name="checkmark" size={26} color="#fff" />
            </Pressable>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 20, 35, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#0B3C5D',
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  iconWrap: {
    alignSelf: 'center',
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 24,
  },
  button: {
    alignSelf: 'center',
    width: '100%',
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
