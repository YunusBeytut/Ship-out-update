import { Water } from '@/components/board/Water';
import { DailyHeroShip } from '@/components/ui/DailyHeroShip';
import { ShipLogo } from '@/components/ui/ShipLogo';
import { SwimmingShip } from '@/components/ui/SwimmingShip';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type Props = {
  title: string;
  subtitle?: string;
  children?: ReactNode;
  topRight?: ReactNode;
  /** Sol üst köşe (ör. reklamları kaldır butonu). */
  topLeft?: ReactNode;
  /** true: gemi logosu üstte değil, yazıların altında ekranın ortasında büyük ve hareketli durur. */
  hero?: boolean;
  /** true: üstteki gemi logosu hiç gösterilmez (ör. liman mağazası). */
  hideLogo?: boolean;
};

// Hero modunda ana butonların ekranın altından uzaklığı. Butonlar bu değere göre sabit durur
// (reklam butonu kalksa da yerleri değişmez).
const HERO_BOTTOM_PAD = 56;

// Hero modunda başlık + alt yazıyı aşağı kaydırır. Aşağı almak için artır, yukarı almak için azalt.
// Küçüldükçe yazı ile gemi arasındaki boşluk büyür.
const HERO_SHIFT_DOWN = 40;

// Gemi alanının ışık halkasının (halo) dışında bırakılan en az boşluk: yazı ve butonlar ışığa değmesin.
// Artırırsan yazı/butonlarla ışık arası açılır.
const HALO_SIZE = 160;
const HALO_MAX_SCALE = 1.12;
const HERO_HALO_CLEARANCE = 16;
const HERO_AREA_MIN_HEIGHT = Math.ceil(HALO_SIZE * HALO_MAX_SCALE) + HERO_HALO_CLEARANCE * 2;

// Hero gemisinin ölçeği. Küçültmek için azalt.
const HERO_SHIP_SCALE = 0.66;

// Hero modunda ana butonlar arasındaki boşluk.
const HERO_BUTTON_GAP = 12;

// Sol üst (reklam kaldır) ve sağ üst (ses, ayarlar) butonlarının yukarıdan uzaklığı.
const TOP_OFFSET = 40;

// Logo gizliyken başlığın yukarıdan boşluğu.
const NO_LOGO_TOP = 64;

export function Screen({ title, subtitle, children, topRight, topLeft, hero, hideLogo }: Props) {
  // Açılış animasyonu: başlık yukarıdan, butonlar aşağıdan yumuşakça gelir.
  const intro = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(intro, { toValue: 1, duration: 700, useNativeDriver: true }).start();
  }, [intro]);

  // Hero gemi: suda hafifçe sallanır, arkasındaki hale nefes alır.
  const bob = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!hero) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [hero, bob]);
  const bobY = bob.interpolate({ inputRange: [0, 1], outputRange: [-10, 10] });
  const bobRot = bob.interpolate({ inputRange: [0, 1], outputRange: ['-2.5deg', '2.5deg'] });
  const glow = bob.interpolate({ inputRange: [0, 1], outputRange: [0.85, HALO_MAX_SCALE] });

  // Hero modunda yazılar limanın altına insin (liman ekranın üst ~%20'sinde).
  const { height } = useWindowDimensions();
  const headerTop = hero ? Math.round(height * 0.17) + HERO_SHIFT_DOWN : hideLogo ? NO_LOGO_TOP : 32;

  const headerY = intro.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] });
  const bodyY = intro.interpolate({ inputRange: [0, 1], outputRange: [32, 0] });

  return (
    <View style={styles.root}>
      {/* Oyundaki su arka planı: menü ile oyun aynı dünyada dursun. */}
      <Water />
      <SwimmingShip />

      <SafeAreaView style={styles.safe}>
        {topLeft ? <View style={styles.topLeft}>{topLeft}</View> : null}
        {topRight ? <View style={styles.topRight}>{topRight}</View> : null}
        <Animated.View
          style={[styles.header, { marginTop: headerTop, opacity: intro, transform: [{ translateY: headerY }] }]}
        >
          {hero || hideLogo ? null : <ShipLogo />}
          <GameTitle text={title} />
          {subtitle ? (
            <View style={styles.ribbon}>
              <View style={[styles.rivet, { left: 10 }]} />
              <Text style={styles.subtitle}>{subtitle}</Text>
              <View style={[styles.rivet, { right: 10 }]} />
            </View>
          ) : null}
        </Animated.View>
        {hero ? (
          <Animated.View style={[styles.hero, { opacity: intro }]}>
            <Animated.View style={[styles.halo, { transform: [{ scale: glow }] }]} />
            <Animated.View style={[styles.haloInner, { transform: [{ scale: glow }] }]} />
            <Animated.View
              style={{ transform: [{ translateY: bobY }, { rotate: bobRot }, { scale: HERO_SHIP_SCALE }] }}
            >
              <DailyHeroShip />
            </Animated.View>
          </Animated.View>
        ) : null}
        <Animated.View
          style={[styles.body, hero && styles.bodyHero, { opacity: intro, transform: [{ translateY: bodyY }] }]}
        >
          {children}
        </Animated.View>
      </SafeAreaView>
    </View>
  );
}

const OUT = 3; // kontur kalınlığı
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

// Çizgi film başlığı: koyu kontur + alt kalınlık (3D) + beyaz/turuncu dolgu.
function GameTitle({ text }: { text: string }) {
  // Uzun başlıklar (ör. "Level 9 complete") taşmasın: yazı ekran genişliğine göre küçülür.
  // 48'den büyümez; 0.6 = 900 kalınlığındaki bir harfin yaklaşık genişlik/punto oranı.
  const { width } = useWindowDimensions();
  const avail = width - 48 - OUT * 2 - 8;
  const fit = Math.floor((avail / Math.max(text.length, 1) - 1.5) / 0.6);
  const titleSize = { fontSize: Math.max(22, Math.min(48, fit)) };
  const words = text.split(' ');
  const head = words.length > 1 ? words.slice(0, -1).join(' ') + ' ' : '';
  const tail = words[words.length - 1];
  return (
    <View style={styles.titleWrap}>
      {[8, 5].map((dy) => (
        <Text key={dy} numberOfLines={1} style={[styles.title, titleSize, styles.titleAbs, { color: '#06263D', top: dy + OUT }]}>
          {text}
        </Text>
      ))}
      {DIRS.map(([dx, dy], i) => (
        <Text
          key={i}
          numberOfLines={1}
          style={[styles.title, titleSize, styles.titleAbs, { color: '#0B3C5D', left: dx * OUT, top: dy * OUT }]}
        >
          {text}
        </Text>
      ))}
      <Text numberOfLines={1} style={[styles.title, titleSize]}>
        {head ? <Text style={{ color: '#FFFFFF' }}>{head}</Text> : null}
        <Text style={{ color: head ? '#FFB020' : '#FFFFFF' }}>{tail}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Yedek renk: shader derlenemezse bile ekran boş kalmasın.
  root: { flex: 1, backgroundColor: '#2BC4E6' },
  safe: { flex: 1, paddingHorizontal: 24 },
  // Üst köşe butonlarının yukarıdan uzaklığı (TOP_OFFSET): aşağı almak için artır, yukarı için azalt.
  topRight: { position: 'absolute', top: TOP_OFFSET, right: 16, flexDirection: 'row', gap: 10, zIndex: 1 },
  topLeft: { position: 'absolute', top: TOP_OFFSET, left: 16, zIndex: 1 },
  header: { alignItems: 'center', marginTop: 32 },
  titleWrap: { alignSelf: 'center', paddingBottom: 8 },
  title: { fontSize: 48, fontWeight: '900', letterSpacing: 1.5 },
  titleAbs: { position: 'absolute', width: '300%' },
  // Gemi plakası/şerit gibi: koyu denizci mavisi, kalın alt kenar, iki perçin.
  ribbon: {
    marginTop: 14,
    paddingHorizontal: 28,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#0B3C5D',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    borderBottomWidth: 4,
    borderBottomColor: '#06263D',
  },
  rivet: {
    position: 'absolute',
    top: '50%',
    marginTop: -3,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  subtitle: { color: '#FFE9C7', fontSize: 14, fontWeight: '800', letterSpacing: 0.3 },
  body: { flex: 1, justifyContent: 'flex-end', gap: 18, paddingBottom: 72 },
  bodyHero: { flex: 0, gap: HERO_BUTTON_GAP, paddingBottom: HERO_BOTTOM_PAD },
  hero: { flex: 1, minHeight: HERO_AREA_MIN_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  halo: {
    position: 'absolute',
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  haloInner: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(255,210,63,0.18)',
  },
});