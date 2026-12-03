import { IconButton } from '@/components/ui/IconButton';
import { MenuButton } from '@/components/ui/MenuButton';
import { Screen } from '@/components/ui/Screen';
import { startMusic } from '@/audio/sounds';
import { useT } from '@/i18n';
import { haptic } from '@/services/haptics';
import { buyRemoveAds, useAdsStore } from '@/services/iap';
import { todayKey, useProgressStore } from '@/state/progressStore';
import { useSettingsStore } from '@/state/settingsStore';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

// Köşedeki dört yuvarlak butonun (reklam kaldır, günlük, ses, ayarlar) ortak çapı.
// Büyütmek için artır, küçültmek için azalt: hepsi birlikte ölçeklenir.
const TOP_BUTTON_SIZE = 56;

// Sol üstteki tatlı yuvarlak "reklamları kaldır" butonu: üstü çizili hoparlör + fiyat etiketi.
function RemoveAdsButton({ price, onPress }: { price: string | null; onPress: () => void }) {
  const t = useT();
  // Dikkat çekmek için hafif nabız animasyonu.
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('menu.removeAds')}
      style={({ pressed }) => [s.adsWrap, pressed && { opacity: 0.8 }]}
    >
      <Animated.View style={[s.adsCircle, { transform: [{ scale }] }]}>
        <Text style={s.adsIcon}>📢</Text>
        <View style={s.adsSlash} />
      </Animated.View>
      {price ? (
        <View style={s.priceTag}>
          <Text style={s.priceText}>{price}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// Reklam butonunun altındaki günlük oyun butonu: hak varken mor, nabız gibi atar ve sallanır, kırmızı "!" taşır.
// Bugünkü hak kullanıldıysa sönük görünür, "YARIN" yazar.
function DailyButton({ available, onPress }: { available: boolean; onPress: () => void }) {
  const t = useT();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!available) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [available, pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });
  const wiggle = pulse.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '8deg'] });

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('menu.daily')}
      style={({ pressed }) => [s.dailyWrap, pressed && { opacity: 0.8 }, !available && { opacity: 0.6 }]}
    >
      <Animated.View style={[s.dailyCircle, { transform: [{ scale }, { rotate: wiggle }] }]}>
        <Text style={s.dailyIcon}>🎁</Text>
      </Animated.View>
      {available ? (
        <View style={s.dailyBadge}>
          <Text style={s.dailyBadgeText}>!</Text>
        </View>
      ) : null}
      <View style={s.dailyTag}>
        <Text style={s.dailyTagText}>{available ? t('menu.dailyTag') : t('menu.tomorrowTag')}</Text>
      </View>
    </Pressable>
  );
}

export default function Index() {
  const router = useRouter();
  const t = useT();
  const hydrated = useProgressStore((s) => s.hydrated);
  const currentLevel = useProgressStore((s) => s.currentLevel);
  const dailyWonDate = useProgressStore((s) => s.dailyWonDate);
  const soundOn = useSettingsStore((s) => s.soundOn);
  const setSound = useSettingsStore((s) => s.setSound);
  const musicOn = useSettingsStore((s) => s.musicOn);
  const setMusic = useSettingsStore((s) => s.setMusic);
  const hapticsOn = useSettingsStore((s) => s.hapticsOn);
  const setHaptics = useSettingsStore((s) => s.setHaptics);
  const adsRemoved = useAdsStore((s) => s.adsRemoved);
  const price = useAdsStore((s) => s.price);

  // Arka plan müziği menüde başlar; oyuna geçince kesilmeden devam eder.
  useEffect(() => {
    startMusic();
  }, []);

  if (!hydrated) return <Screen title={t('app.title')} />;

  // Günlük buton, ödül alınana kadar canlı kalır (kaybedip reklamla tekrar denemek mümkün).
  const dailyAvailable = dailyWonDate !== todayKey();

  return (
    <Screen
      hero
      title={t('app.title')}
      subtitle={t('app.subtitle')}
      topLeft={
        <View style={s.leftCol}>
          {!adsRemoved ? <RemoveAdsButton price={price} onPress={() => void buyRemoveAds()} /> : null}
          <DailyButton available={dailyAvailable} onPress={() => router.push('/daily' as never)} />
        </View>
      }
      topRight={
        <>
          <IconButton
            icon={musicOn ? '🎵' : '🔕'}
            dimmed={!musicOn}
            size={TOP_BUTTON_SIZE}
            onPress={() => setMusic(!musicOn)}
          />
          <IconButton
            icon={soundOn ? '🔊' : '🔇'}
            dimmed={!soundOn}
            size={TOP_BUTTON_SIZE}
            onPress={() => setSound(!soundOn)}
          />
          <IconButton
            icon={hapticsOn ? '📳' : '📴'}
            dimmed={!hapticsOn}
            size={TOP_BUTTON_SIZE}
            onPress={() => {
              setHaptics(!hapticsOn);
              // Açılırken hissettir: kullanıcı çalıştığını anlasın.
              if (!hapticsOn) haptic.medium();
            }}
          />
          <IconButton icon="⚙️" size={TOP_BUTTON_SIZE} onPress={() => router.push('/settings')} />
        </>
      }
    >
      <MenuButton
        label={t('menu.play', { level: currentLevel })}
        onPress={() => router.push({ pathname: '/game', params: { level: String(currentLevel) } })}
      />
      <MenuButton
        variant="secondary"
        label={t('menu.regions')}
        onPress={() => router.push('/regions')}
      />
      <MenuButton variant="secondary" label={t('menu.harbor')} onPress={() => router.push('/harbor' as never)} />
    </Screen>
  );
}

const s = StyleSheet.create({
  // Sol üst sütun: reklam kaldır butonu, altında günlük oyun butonu.
  leftCol: { alignItems: 'center', gap: 14 },
  adsWrap: { alignItems: 'center' },
  adsCircle: {
    width: TOP_BUTTON_SIZE,
    height: TOP_BUTTON_SIZE,
    borderRadius: TOP_BUTTON_SIZE / 2,
    backgroundColor: '#FFB020',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    borderBottomWidth: 5,
    borderBottomColor: '#C97A00',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#06263D',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  adsIcon: { fontSize: Math.round(TOP_BUTTON_SIZE * 0.43) },
  // Simgenin üstünden geçen kırmızı çapraz çizgi ("yok" anlamı).
  adsSlash: {
    position: 'absolute',
    width: 4,
    height: Math.round(TOP_BUTTON_SIZE * 0.73),
    borderRadius: 2,
    backgroundColor: '#E53935',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    transform: [{ rotate: '-45deg' }],
  },
  priceTag: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: '#0B3C5D',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  priceText: { color: '#FFE9C7', fontSize: 11, fontWeight: '800' },

  dailyWrap: { alignItems: 'center' },
  dailyCircle: {
    width: TOP_BUTTON_SIZE,
    height: TOP_BUTTON_SIZE,
    borderRadius: TOP_BUTTON_SIZE / 2,
    backgroundColor: '#8E2DE2',
    borderWidth: 3,
    borderColor: '#E4B8FF',
    borderBottomWidth: 5,
    borderBottomColor: '#4A1394',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#B23CFF',
    shadowOpacity: 0.6,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  dailyIcon: { fontSize: Math.round(TOP_BUTTON_SIZE * 0.46) },
  dailyBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FF3B6B',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dailyBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900', marginTop: -1 },
  dailyTag: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: '#4A1394',
    borderWidth: 1.5,
    borderColor: 'rgba(228,184,255,0.7)',
  },
  dailyTagText: { color: '#FFE9FF', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
});