import { playSound } from '@/audio/sounds';
import { MenuButton } from '@/components/ui/MenuButton';
import { Screen } from '@/components/ui/Screen';
import { tNow, useLanguageStore, useT } from '@/i18n';
import { haptic } from '@/services/haptics';
import { restorePurchases } from '@/services/iap';
import { useProgressStore } from '@/state/progressStore';
import { useSettingsStore } from '@/state/settingsStore';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

// TODO: gerçek linkleri buraya yaz.
const PRIVACY_URL = 'https://waveforgecontact.github.io/PrivacyPolicyShipOut/';
const FEEDBACK_URL = 'https://formspree.io/f/myeeayaj'; // Formspree form adresin
const OTHER_GAME = {
  name: 'Blub Sort',
  url: 'https://play.google.com/store/apps/details?id=com.blubsort.app',
};

const open = (url: string) => {
  playSound('click');
  Linking.openURL(url).catch(() => Alert.alert(tNow('settings.linkError')));
};

export default function Settings() {
  const router = useRouter();
  const t = useT();
  // Dil artık cihazdan otomatik seçiliyor; burada sadece geri bildirimle birlikte gönderiyoruz.
  const lang = useLanguageStore((st) => st.lang);
  const soundOn = useSettingsStore((s) => s.soundOn);
  const setSound = useSettingsStore((s) => s.setSound);
  const musicOn = useSettingsStore((s) => s.musicOn);
  const setMusic = useSettingsStore((s) => s.setMusic);
  const hapticsOn = useSettingsStore((s) => s.hapticsOn);
  const setHaptics = useSettingsStore((s) => s.setHaptics);
  const currentLevel = useProgressStore((s) => s.currentLevel);

  const [fbOpen, setFbOpen] = useState(false);
  const [fbText, setFbText] = useState('');
  const [fbSending, setFbSending] = useState(false);

  const sendFeedback = async () => {
    const message = fbText.trim();
    if (!message || fbSending) return;
    setFbSending(true);
    try {
      const res = await fetch(FEEDBACK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ message, level: currentLevel, platform: Platform.OS, language: lang }),
      });
      if (!res.ok) throw new Error('send failed');
      setFbText('');
      setFbOpen(false);
      Alert.alert(t('feedback.thanksTitle'), t('feedback.thanksBody'));
    } catch {
      Alert.alert(t('feedback.failTitle'), t('feedback.failBody'));
    } finally {
      setFbSending(false);
    }
  };

  // Diğer oyun kartı dikkat çeksin diye hafifçe nabız gibi atar, ikon sallanır.
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] });
  const wiggle = pulse.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '6deg'] });

  const confirmReset = () => {
    Alert.alert(
      t('reset.title'),
      t('reset.body'),
      [
        { text: t('common.dismiss'), style: 'cancel' },
        {
          text: t('settings.resetBtn'),
          style: 'destructive',
          onPress: () => useProgressStore.getState().reset(),
        },
      ],
    );
  };

  return (
    <Screen title={t('settings.title')}>
      <View style={s.card}>
        <View style={s.row}>
          <Text style={s.label}>{t('settings.music')}</Text>
          <Switch
            value={musicOn}
            onValueChange={(v) => {
              setMusic(v);
              playSound('click');
            }}
            trackColor={{ false: '#0A3A5C', true: '#FF9F1C' }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={s.divider} />

        <View style={s.row}>
          <Text style={s.label}>{t('settings.sound')}</Text>
          <Switch
            value={soundOn}
            onValueChange={(v) => {
              setSound(v);
              if (v) playSound('click');
            }}
            trackColor={{ false: '#0A3A5C', true: '#FF9F1C' }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={s.divider} />

        <View style={s.row}>
          <Text style={s.label}>{t('settings.haptics')}</Text>
          <Switch
            value={hapticsOn}
            onValueChange={(v) => {
              setHaptics(v);
              // Açılırken hissettir: kullanıcı çalıştığını anlasın.
              if (v) haptic.medium();
            }}
            trackColor={{ false: '#0A3A5C', true: '#FF9F1C' }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={s.divider} />

        <Pressable style={s.row} onPress={() => open(PRIVACY_URL)}>
          <Text style={s.label}>{t('settings.privacy')}</Text>
          <Text style={s.chevron}>›</Text>
        </Pressable>

        <View style={s.divider} />

        <Pressable
          style={s.row}
          onPress={() => {
            playSound('click');
            setFbOpen(true);
          }}
        >
          <Text style={s.label}>{t('settings.feedback')}</Text>
          <Text style={s.chevron}>›</Text>
        </Pressable>

        <View style={s.divider} />

        <Pressable
          style={s.row}
          onPress={() => {
            playSound('click');
            void restorePurchases();
          }}
        >
          <Text style={s.label}>{t('settings.restore')}</Text>
          <Text style={s.chevron}>›</Text>
        </Pressable>

        <View style={s.divider} />

        <View style={s.row}>
          <Text style={s.label}>{t('settings.reset')}</Text>
          <Pressable
            onPress={() => {
              playSound('click');
              confirmReset();
            }}
            style={({ pressed }) => [s.danger, pressed && s.dangerPressed]}
          >
            <Text style={s.dangerText}>{t('settings.resetBtn')}</Text>
          </Pressable>
        </View>
      </View>

      {/* Diğer oyun reklamı: ana temadan bilerek farklı, canlı mor-pembe. */}
      <Animated.View style={[s.promoShadow, { transform: [{ scale }] }]}>
        <Pressable
          onPress={() => open(OTHER_GAME.url)}
          style={({ pressed }) => [s.promo, pressed && s.promoPressed]}
        >
          <View style={s.promoGloss} pointerEvents="none" />
          <View style={s.promoBlob} pointerEvents="none" />
          <Animated.View style={[s.promoIcon, { transform: [{ rotate: wiggle }] }]}>
            <Text style={s.promoEmoji}>🐟</Text>
          </Animated.View>
          <View style={s.promoTextWrap}>
            <Text style={s.promoKicker}>{t('promo.kicker')}</Text>
            <Text style={s.promoTitle} numberOfLines={1}>
              {OTHER_GAME.name}
            </Text>
            <Text style={s.promoSub} numberOfLines={1}>
              {t('promo.tagline')}
            </Text>
          </View>
          <View style={s.promoCta}>
            <Text style={s.promoCtaText}>{t('promo.cta')}</Text>
          </View>
          <View style={s.newBadge}>
            <Text style={s.newBadgeText}>{t('promo.new')}</Text>
          </View>
        </Pressable>
      </Animated.View>

      <MenuButton variant="secondary" label={t('common.back')} onPress={() => router.back()} />

      <Modal visible={fbOpen} transparent animationType="fade" onRequestClose={() => setFbOpen(false)}>
        <KeyboardAvoidingView
          style={s.fbOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.fbCard}>
            <Text style={s.fbTitle}>{t('feedback.title')}</Text>
            <Text style={s.fbSub}>{t('feedback.sub')}</Text>
            <TextInput
              style={s.fbInput}
              value={fbText}
              onChangeText={setFbText}
              placeholder={t('feedback.placeholder')}
              placeholderTextColor="rgba(255,255,255,0.4)"
              multiline
              maxLength={1000}
              textAlignVertical="top"
            />
            <View style={s.fbActions}>
              <Pressable
                onPress={() => {
                  playSound('click');
                  setFbOpen(false);
                }}
                style={({ pressed }) => [s.fbBtn, s.fbBtnSecondary, pressed && s.fbBtnPressed]}
              >
                <Text style={s.fbBtnText}>{t('common.dismiss')}</Text>
              </Pressable>
              <Pressable
                onPress={sendFeedback}
                disabled={!fbText.trim() || fbSending}
                style={({ pressed }) => [
                  s.fbBtn,
                  s.fbBtnPrimary,
                  (!fbText.trim() || fbSending) && s.fbBtnDisabled,
                  pressed && s.fbBtnPressed,
                ]}
              >
                <Text style={s.fbBtnText}>{fbSending ? t('feedback.sending') : t('feedback.send')}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const s = StyleSheet.create({
  // Oyundaki "Canların bitti" / Bölgeler kartıyla aynı koyu denizci mavisi.
  card: {
    backgroundColor: 'rgba(11,60,93,0.92)',
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    borderBottomWidth: 5,
    borderBottomColor: '#06263D',
    paddingHorizontal: 18,
    paddingVertical: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
  },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.15)' },
  label: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  chevron: { color: '#FFD36B', fontSize: 28, fontWeight: '900', marginTop: -4 },
  danger: {
    backgroundColor: '#D64545',
    borderColor: '#FF8A8A',
    borderWidth: 2,
    borderBottomWidth: 4,
    borderBottomColor: '#8F2121',
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 16,
  },
  dangerPressed: { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
  dangerText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },

  fbOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,25,45,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  fbCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#0B3C5D',
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    borderBottomWidth: 5,
    borderBottomColor: '#06263D',
    padding: 18,
    gap: 12,
  },
  fbTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  fbSub: { color: '#FFE9C7', fontSize: 13, fontWeight: '700' },
  fbInput: {
    minHeight: 120,
    maxHeight: 200,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    color: '#FFFFFF',
    fontSize: 16,
    padding: 12,
  },
  fbActions: { flexDirection: 'row', gap: 10 },
  fbBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 2.5,
    borderBottomWidth: 5,
  },
  fbBtnPrimary: { backgroundColor: '#FF9F1C', borderColor: '#FFD36B', borderBottomColor: '#B35F00' },
  fbBtnSecondary: { backgroundColor: '#14618F', borderColor: '#5FB4E0', borderBottomColor: '#0A3A5C' },
  fbBtnDisabled: { opacity: 0.5 },
  fbBtnPressed: { transform: [{ translateY: 2 }], borderBottomWidth: 3 },
  fbBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },

  promoShadow: {
    shadowColor: '#B23CFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.7,
    shadowRadius: 14,
    elevation: 10,
  },
  promo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#8E2DE2',
    borderRadius: 24,
    borderWidth: 2.5,
    borderColor: '#E4B8FF',
    borderBottomWidth: 6,
    borderBottomColor: '#4A1394',
    paddingVertical: 14,
    paddingHorizontal: 14,
    overflow: 'hidden',
  },
  promoPressed: { transform: [{ translateY: 3 }], borderBottomWidth: 3 },
  promoGloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  // Sağ alttan taşan pembe daire: düz renge derinlik katar (gradient paketi gerekmez).
  promoBlob: {
    position: 'absolute',
    right: -40,
    bottom: -60,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: '#FF4FA3',
    opacity: 0.55,
  },
  promoIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#FFD23F',
    borderWidth: 2.5,
    borderColor: '#FFF1A8',
    borderBottomWidth: 5,
    borderBottomColor: '#C98A00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoEmoji: { fontSize: 28 },
  promoTextWrap: { flex: 1 },
  promoKicker: { color: '#FFE9FF', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  promoTitle: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '900',
    textShadowColor: 'rgba(40,0,80,0.7)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 1,
  },
  promoSub: { color: '#F6DCFF', fontSize: 12, fontWeight: '700' },
  promoCta: {
    backgroundColor: '#FFD23F',
    borderRadius: 14,
    borderBottomWidth: 4,
    borderBottomColor: '#C98A00',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  promoCtaText: { color: '#4A1394', fontSize: 14, fontWeight: '900', letterSpacing: 0.5 },
  newBadge: {
    position: 'absolute',
    top: 8,
    right: -26,
    backgroundColor: '#FF3B6B',
    paddingVertical: 2,
    paddingHorizontal: 30,
    transform: [{ rotate: '35deg' }],
  },
  newBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
});