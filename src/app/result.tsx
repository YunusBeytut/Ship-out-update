import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/ui/Screen';
import { useT } from '@/i18n';
import { MenuButton } from '@/components/ui/MenuButton';
import { starsFor } from '@/game/session';
import { useHarborStore } from '@/harbor/harborStore';
import { onLevelComplete } from '@/services/ads';
import { haptic } from '@/services/haptics';
import { useGameStore } from '@/state/gameStore';
import { useProgressStore } from '@/state/progressStore';

// Limandaki toplam yıldız sayısı. Store'daki alanın adı farklıysa SADECE burayı değiştir.
const selectTotalStars = (s: ReturnType<typeof useHarborStore.getState>) => s.stars;

// Animasyon zamanlaması (ms).
const CARD_DELAY = 150;
const STAR_START = 550;
const STAR_STEP = 300;

const CONFETTI_COLORS = ['#FF9F1C', '#FFD23F', '#FFFFFF', '#1D8FE1', '#FF4D6D'];
const SPARK_ANGLES = [0, 60, 120, 180, 240, 300];

// Bir kerelik konfeti yağmuru (döngü yok): en az 1 yıldız kazanılınca ekranın üstünden süzülür.
function Confetti() {
  const { width: W, height: H } = useWindowDimensions();
  const pieces = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        x: Math.random() * W,
        size: 8 + Math.random() * 8,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        delay: Math.random() * 500,
        dur: 1300 + Math.random() * 900,
        rot: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 360),
        v: new Animated.Value(0),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    const anim = Animated.parallel(
      pieces.map((p) =>
        Animated.sequence([
          Animated.delay(STAR_START + p.delay),
          Animated.timing(p.v, { toValue: 1, duration: p.dur, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    anim.start();
    return () => anim.stop();
  }, [pieces]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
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
    </View>
  );
}

// Bir kerelik patlama: genişleyen halka + dışarı uçan altı kıvılcım. progress 0 → 1 giderken oynar.
// Ebeveyn View'ın ortasında durur (absolute).
function BurstFx({ progress, size, dist }: { progress: Animated.Value; size: number; dist: number }) {
  return (
    <>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 4,
          borderColor: '#FFD23F',
          opacity: progress.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.9, 0] }),
          transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2] }) }],
        }}
      />
      {SPARK_ANGLES.map((a) => {
        const rad = (a * Math.PI) / 180;
        return (
          <Animated.View
            key={a}
            style={{
              position: 'absolute',
              width: 9,
              height: 9,
              borderRadius: 5,
              backgroundColor: a % 120 === 0 ? '#FFFFFF' : '#FFD23F',
              opacity: progress.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 0] }),
              transform: [
                { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(rad) * dist] }) },
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(rad) * dist] }) },
                { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.3] }) },
              ],
            }}
          />
        );
      })}
    </>
  );
}

// Çizgi film yıldızı, YUMUŞAK köşeli. Ek paket gerekmez (SVG yok).
// Yöntem: küçültülmüş yıldızı daire şeklinde birçok yöne kaydırıp üst üste basarız; bu, sivri uçları
// yuvarlar (yıldızı bir "yuvarlak fırçayla" şişirmek gibi). İki kat var:
//   1) arkada koyu kontur (+ alt kalınlık için aşağı kaydırılmış),
//   2) üstte altın dolgu.
// Yuvarlaklık: STAR_ROUND artır = uçlar daha yuvarlak ama yıldız tombullaşır. 0.02 neredeyse sivri, 0.05 belirgin yuvarlak.
// Kontur kalınlığı: STAR_OUTLINE.
const STAR_ROUND = 0.035;
const STAR_OUTLINE = 0.04;
const STAR_DEPTH = 0.04;
const RING_OUTER = 16;
const RING_INNER = 12;
const ring = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)] as const;
  });
const OUTER_DIRS = ring(RING_OUTER);
const INNER_DIRS = ring(RING_INNER);

const StarGlyph = memo(function StarGlyph({ size, filled }: { size: number; filled: boolean }) {
  const core = size * 0.84; // çekirdek yıldızın punto boyu (şişirilince yaklaşık `size` olur)
  const rFill = size * STAR_ROUND;
  const rOut = rFill + size * STAR_OUTLINE;
  const depth = size * STAR_DEPTH;
  const outline = filled ? '#B45F00' : '#06263D';
  const fill = filled ? '#FFD23F' : '#1B5478';
  const base = { fontSize: core, lineHeight: core * 1.15, includeFontPadding: false } as const;
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      {OUTER_DIRS.map(([c, sn], i) => (
        <Text
          key={`o${i}`}
          style={[base, s.starAbs, { color: outline, transform: [{ translateX: c * rOut }, { translateY: sn * rOut + depth }] }]}
        >
          ★
        </Text>
      ))}
      {INNER_DIRS.map(([c, sn], i) => (
        <Text
          key={`f${i}`}
          style={[base, s.starAbs, { color: fill, transform: [{ translateX: c * rFill }, { translateY: sn * rFill }] }]}
        >
          ★
        </Text>
      ))}
      <Text style={[base, { color: fill }]}>★</Text>
    </View>
  );
});

// Kazanılan yıldızlar sırayla "damga gibi" çakılır: büyükten gelip yerine oturur, yerine oturunca
// bir kez halka + kıvılcım patlar ve titreşim verir. Sonrasında hepsi sabit kalır.
function StarRow({ earned }: { earned: number }) {
  const anims = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const bursts = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const intro = Animated.sequence([
      Animated.delay(STAR_START),
      Animated.stagger(
        STAR_STEP,
        anims.map((v) => Animated.spring(v, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true })),
      ),
    ]);
    intro.start();

    const burst = Animated.parallel(
      [0, 1, 2]
        .filter((i) => i < earned)
        .map((i) =>
          Animated.sequence([
            Animated.delay(STAR_START + i * STAR_STEP + 110),
            Animated.timing(bursts[i], { toValue: 1, duration: 550, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          ]),
        ),
    );
    burst.start();

    const timers = [0, 1, 2]
      .filter((i) => i < earned)
      .map((i) => setTimeout(() => haptic.medium(), STAR_START + i * STAR_STEP + 110));

    return () => {
      intro.stop();
      burst.stop();
      timers.forEach(clearTimeout);
    };
  }, [anims, bursts, earned]);

  return (
    <View style={s.starRow}>
      {anims.map((v, i) => {
        const filled = i < earned;
        const size = i === 1 ? 84 : 62;
        const box = size + 28;
        return (
          <View key={i} style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center', marginTop: i === 1 ? 0 : 18 }}>
            {filled ? <BurstFx progress={bursts[i]} size={size} dist={size * 0.5 + 38} /> : null}
            <Animated.View
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                opacity: v.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
                transform: [
                  { scale: v.interpolate({ inputRange: [0, 1], outputRange: [2.4, 1] }) },
                  { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['-25deg', '0deg'] }) },
                ],
              }}
            >
              <StarGlyph size={size} filled={filled} />
            </Animated.View>
          </View>
        );
      })}
    </View>
  );
}

// Limandaki toplam yıldız rozeti. Kazanım varsa yıldızlar çakıldıktan sonra sayı eski toplamdan
// yeni toplama sayarak artar; rozet zıplar ve yıldız simgesinden bir kez patlama çıkar.
// Kazanım yoksa (ör. tekrar oynama) rozet sabit kalır.
function StarTotal({ from, to, delay }: { from: number; to: number; delay: number }) {
  const [shown, setShown] = useState(from);
  const count = useRef(new Animated.Value(from)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (to <= from) return;
    const id = count.addListener(({ value }) => setShown(Math.round(value)));
    const anim = Animated.sequence([
      Animated.delay(delay),
      Animated.parallel([
        Animated.timing(count, { toValue: to, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.sequence([
          Animated.timing(pop, { toValue: 1, duration: 120, useNativeDriver: true }),
          Animated.spring(pop, { toValue: 0, friction: 4, tension: 160, useNativeDriver: true }),
        ]),
        Animated.timing(burst, { toValue: 1, duration: 550, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    ]);
    anim.start();
    const timer = setTimeout(() => haptic.medium(), delay);
    return () => {
      anim.stop();
      clearTimeout(timer);
      count.removeListener(id);
    };
  }, [from, to, delay, count, pop, burst]);

  return (
    <Animated.View
      style={[
        s.totalPill,
        { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] },
      ]}
    >
      <View style={s.totalIconBox}>
        <BurstFx progress={burst} size={22} dist={34} />
        <Text style={s.totalIcon}>★</Text>
      </View>
      <Text style={s.totalText}>{shown}</Text>
    </Animated.View>
  );
}

export default function Result() {
  const router = useRouter();
  const t = useT();
  const session = useGameStore((s) => s.session);
  const won = session?.status === 'won';

  // Limandaki toplam yıldız. İlk çizimdeki değer (kazanım eklenmeden önceki) başlangıç olarak saklanır.
  const total = useHarborStore(selectTotalStars);
  const startTotal = useRef(total).current;

  // Oturum yoksa (doğrudan açılış) menüye dön.
  const hasSession = !!session;
  useEffect(() => {
    if (!hasSession) router.replace('/');
  }, [hasSession, router]);

  // İlerlemeyi kaydet ve liman yıldızını ver.
  // recordWin, level'ın önceki en iyi sonucuna göre sadece YENİ kazanılan farkı döndürür:
  // ilk geçişte 1-3, iyileştirmede fark, tekrarda 0. Ekran yeniden çizilse bile ikinci kez yıldız eklenmez.
  const levelNo = session?.level.levelNo;
  const mistakes = session?.mistakes ?? 0;
  useEffect(() => {
    if (!won || !levelNo) return;
    const gain = useProgressStore.getState().recordWin(levelNo, starsFor(mistakes));
    if (gain > 0) useHarborStore.getState().addStars(gain);
  }, [won, levelNo, mistakes]);

  // Geçiş reklamı: ilk 7 level yok, sonra her 3 levelde bir (10, 13, 16...).
  useEffect(() => {
    if (won && levelNo) onLevelComplete(levelNo);
  }, [won, levelNo]);

  // Kart girişi: hafifçe büyüyerek gelir.
  const cardIn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.sequence([
      Animated.delay(CARD_DELAY),
      Animated.spring(cardIn, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [cardIn]);

  if (!session || !levelNo) return null;

  const earned = Math.max(0, Math.min(3, starsFor(session.mistakes)));
  const go = (n: number) => router.replace({ pathname: '/game', params: { level: String(n) } });

  return (
    <>
      <Screen title={t('result.title', { level: levelNo })}>
        <Animated.View
          style={[
            s.card,
            {
              opacity: cardIn,
              transform: [{ scale: cardIn.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
            },
          ]}
        >
          <StarRow earned={earned} />
          <View style={s.metaRow}>
            <View style={s.chip}>
              <Text style={s.chipText}>{t('result.mistakes', { n: session.mistakes })}</Text>
            </View>
            <StarTotal from={startTotal} to={total} delay={STAR_START + earned * STAR_STEP + 250} />
          </View>
        </Animated.View>

        <View style={s.buttons}>
          <MenuButton label={t('result.next')} onPress={() => go(levelNo + 1)} />
          <MenuButton
            variant="secondary"
            label={t('result.replay')}
            onPress={() => {
              useGameStore.getState().restart();
              go(levelNo);
            }}
          />
          <MenuButton variant="secondary" label={t('common.mainMenu')} onPress={() => router.replace('/')} />
        </View>
      </Screen>
      {earned > 0 ? <Confetti /> : null}
    </>
  );
}

const s = StyleSheet.create({
  // Gemi plakası gibi: koyu denizci mavisi, kalın alt kenar.
  card: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: '#0B3C5D',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    borderBottomWidth: 6,
    borderBottomColor: '#06263D',
    shadowColor: '#06263D',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  starRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  // Dolu yıldız: altın dolgu + koyu turuncu kalın alt gölge (çizgi film görünümü).
  starAbs: { position: 'absolute', left: 0, top: 0 },
  starFilled: { color: '#FFD23F' },
  starEmpty: { color: '#1B5478' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  chipText: { color: '#FFE9C7', fontSize: 15, fontWeight: '800', letterSpacing: 0.3 },
  // Limandaki toplam yıldız rozeti: altın, kalın alt kenar.
  totalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 10,
    paddingRight: 14,
    paddingVertical: 3,
    borderRadius: 16,
    backgroundColor: '#FFB020',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    borderBottomWidth: 4,
    borderBottomColor: '#C97A00',
  },
  totalIconBox: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  totalIcon: {
    fontSize: 22,
    lineHeight: 26,
    includeFontPadding: false,
    color: '#FFF3C4',
    textShadowColor: '#B45F00',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 0,
  },
  totalText: { fontSize: 18, fontWeight: '900', color: '#06263D', minWidth: 14, textAlign: 'left' },
  buttons: { gap: 12 },
});