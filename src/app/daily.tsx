import { playSound } from '@/audio/sounds';
import { Water } from '@/components/board/Water';
import { Hearts } from '@/components/hud/Hearts';
import { SHIP_SPRITES } from '@/constants/ships';
import { useT } from '@/i18n';
import { showRewarded } from '@/services/ads';
import { haptic } from '@/services/haptics';
import { todayKey, useProgressStore } from '@/state/progressStore';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// ---- Ayarlar: zorluğu buradan oynayabilirsin ----
const COLS = 4; // 4x4 ızgara
const PAIRS = 6; // 6 gemi, her biri iki kez = 12 kart (kalan 4 kart boş)
const LIVES = 5;
const SHOW_SECONDS = 5; // kartların açık göründüğü süre
const SWAP_COUNT = 7; // karıştırmada kaç takas
const SWAP_MS = 650; // her takasın süresi (büyütürsen daha kolay izlenir)
const SWAP_GAP_MS = 120; // takaslar arası bekleme
const MISMATCH_MS = 900; // yanlış çiftin açık kalma süresi
const REWARD_HINTS = 2;
const REWARD_FLIPS = 1;

type Kind = keyof typeof SHIP_SPRITES;
type Phase = 'intro' | 'show' | 'shuffle' | 'play' | 'won' | 'lost' | 'done';

const KINDS = (Object.keys(SHIP_SPRITES) as Kind[]).slice(0, PAIRS);
const TOTAL = COLS * COLS;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Her gemiden iki tane + kalan yerler boş (null), rastgele dizilmiş. */
function makeDeck(): (Kind | null)[] {
  const deck: (Kind | null)[] = [];
  KINDS.forEach((k) => deck.push(k, k));
  while (deck.length < TOTAL) deck.push(null);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// ---- Kart ----
function Card({
  size,
  kind,
  faceUp,
  matched,
  raised,
  pos,
  lift,
  onPress,
}: {
  size: number;
  kind: Kind | null;
  faceUp: boolean;
  matched: boolean;
  raised: boolean;
  pos: Animated.ValueXY;
  lift: Animated.Value;
  onPress: () => void;
}) {
  // Yüz değişince küçük bir "pop" animasyonu.
  const pop = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    pop.setValue(0.82);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 10 }).start();
  }, [faceUp, pop]);

  const scale = Animated.multiply(pop, lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }));

  let content: React.ReactNode = <Text style={[s.back, { fontSize: size * 0.4 }]}>⚓</Text>;
  if (faceUp && kind) {
    const sprite = SHIP_SPRITES[kind].right;
    let iw = size * 0.8;
    let ih = iw / sprite.ratio;
    if (ih > size * 0.8) {
      ih = size * 0.8;
      iw = ih * sprite.ratio;
    }
    content = <Image source={sprite.source} resizeMode="stretch" style={{ width: iw, height: ih }} />;
  } else if (faceUp) {
    content = null; // boş kart
  }

  const faceStyle = !faceUp ? s.cardDown : kind ? s.cardUp : s.cardBlank;

  return (
    <Animated.View
      style={[
        s.cardWrap,
        { width: size, height: size, zIndex: raised ? 5 : 1 },
        { transform: [...pos.getTranslateTransform(), { scale }] },
      ]}
    >
      <Pressable
        onPress={onPress}
        style={[s.card, faceStyle, matched && s.cardMatched, { borderRadius: size * 0.2 }]}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

// ---- Kart-stili buton ----
function Btn({
  label,
  onPress,
  variant = 'secondary',
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        playSound('click');
        onPress();
      }}
      style={({ pressed }) => [s.obtn, primary ? s.obtnPrimary : s.obtnSecondary, pressed && s.obtnPressed]}
    >
      <View style={s.gloss} pointerEvents="none" />
      <Text style={[s.obtnText, primary && s.obtnTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

function InfoCard({
  icon,
  title,
  sub,
  children,
}: {
  icon: string;
  title: string;
  sub: string;
  children: React.ReactNode;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 10 }).start();
  }, [anim]);
  return (
    <View style={s.overlay}>
      <Animated.View
        style={[
          s.infoCard,
          { opacity: anim, transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] },
        ]}
      >
        <Text style={s.infoIcon}>{icon}</Text>
        <Text style={[s.infoTitle, s.shadowText]}>{title}</Text>
        <Text style={s.infoSub}>{sub}</Text>
        <View style={s.actions}>{children}</View>
      </Animated.View>
    </View>
  );
}

/**
 * Dış kabuk: her yeni oyun (reklamla "baştan dene") yeni bir `round` ile tamamen yeniden kurulur,
 * böylece dizilim, karışma, canlar ve eşleşmeler sıfırdan başlar.
 */
export default function Daily() {
  const [round, setRound] = useState(0);
  return <DailyGame key={round} autoStart={round > 0} onRetry={() => setRound((r) => r + 1)} />;
}

function DailyGame({ autoStart, onRetry }: { autoStart: boolean; onRetry: () => void }) {
  const router = useRouter();
  const t = useT();
  const { width } = useWindowDimensions();
  const gap = 10;
  const size = Math.floor(Math.min((width - 48 - gap * (COLS - 1)) / COLS, 84));
  const boardPx = size * COLS + gap * (COLS - 1);
  const slotXY = (slot: number) => ({
    x: (slot % COLS) * (size + gap),
    y: Math.floor(slot / COLS) * (size + gap),
  });

  // Bugünün ödülü alındıysa oyun biter. Ücretsiz deneme kullanıldıysa yeni deneme reklam ister.
  const [freeUsed] = useState(() => useProgressStore.getState().dailyDate === todayKey());
  const [phase, setPhase] = useState<Phase>(() =>
    useProgressStore.getState().dailyWonDate === todayKey() ? 'done' : 'intro',
  );
  const [deck] = useState<(Kind | null)[]>(() => makeDeck());
  const [faceUp, setFaceUp] = useState<boolean[]>(() => Array(TOTAL).fill(true));
  const [matched, setMatched] = useState<boolean[]>(() => Array(TOTAL).fill(false));
  const [lives, setLives] = useState(LIVES);
  const [countdown, setCountdown] = useState(SHOW_SECONDS);
  const [moving, setMoving] = useState<number[]>([]);
  const [adError, setAdError] = useState(false);

  // Kart kimliği = başlangıç yuvası. slotOf[kart] = kartın şu anki yuvası.
  const pos = useRef(Array.from({ length: TOTAL }, (_, i) => new Animated.ValueXY(slotXY(i)))).current;
  const lift = useRef(Array.from({ length: TOTAL }, () => new Animated.Value(0))).current;
  const slotOf = useRef<number[]>(Array.from({ length: TOTAL }, (_, i) => i));

  const alive = useRef(true);
  const started = useRef(false);
  const lockRef = useRef(true);
  const selRef = useRef<number[]>([]);
  const livesRef = useRef(LIVES);
  const matchedCount = useRef(0);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const setFace = (ids: number[], value: boolean) =>
    setFaceUp((f) => f.map((v, i) => (ids.includes(i) ? value : v)));

  /** İki yuvadaki kartı yer değiştirir: ikisi de yukarı kalkıp birbirinin yerine kayar. */
  const swapOnce = (slotA: number, slotB: number) =>
    new Promise<void>((resolve) => {
      const a = slotOf.current.indexOf(slotA);
      const b = slotOf.current.indexOf(slotB);
      setMoving([a, b]);
      const move = (card: number, slot: number) =>
        Animated.timing(pos[card], {
          toValue: slotXY(slot),
          duration: SWAP_MS,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        });
      const bump = (card: number) =>
        Animated.sequence([
          Animated.timing(lift[card], { toValue: 1, duration: SWAP_MS * 0.4, useNativeDriver: true }),
          Animated.timing(lift[card], { toValue: 0, duration: SWAP_MS * 0.6, useNativeDriver: true }),
        ]);
      Animated.parallel([move(a, slotB), move(b, slotA), bump(a), bump(b)]).start(() => {
        slotOf.current[a] = slotB;
        slotOf.current[b] = slotA;
        setMoving([]);
        resolve();
      });
    });

  const start = async () => {
    if (started.current) return;
    started.current = true;
    useProgressStore.getState().markDailyPlayed();
    setPhase('show');
    // Ezberleme: hepsi açık, geri sayım.
    for (let sec = SHOW_SECONDS; sec >= 1; sec--) {
      setCountdown(sec);
      await sleep(1000);
      if (!alive.current) return;
    }
    setFaceUp(Array(TOTAL).fill(false));
    setPhase('shuffle');
    await sleep(600);
    if (!alive.current) return;

    let last = '';
    for (let i = 0; i < SWAP_COUNT; i++) {
      let a = 0;
      let b = 0;
      let key = '';
      do {
        a = Math.floor(Math.random() * TOTAL);
        b = Math.floor(Math.random() * TOTAL);
        key = `${Math.min(a, b)}-${Math.max(a, b)}`;
      } while (a === b || key === last);
      last = key;
      playSound('click');
      await swapOnce(a, b);
      if (!alive.current) return;
      await sleep(SWAP_GAP_MS);
    }
    lockRef.current = false;
    setPhase('play');
  };

  // Reklamla "baştan dene" ile açılan yeni oyun kendiliğinden başlar.
  useEffect(() => {
    if (autoStart) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onCardPress = async (id: number) => {
    if (phase !== 'play' || lockRef.current) return;
    if (matched[id] || faceUp[id] || selRef.current.includes(id)) return;

    haptic.select();
    playSound('click');
    setFace([id], true);
    selRef.current.push(id);
    if (selRef.current.length < 2) return;

    lockRef.current = true;
    const [a, b] = selRef.current;
    selRef.current = [];
    const ok = deck[a] != null && deck[a] === deck[b];

    if (ok) {
      await sleep(350);
      if (!alive.current) return;
      setMatched((m) => m.map((v, i) => v || i === a || i === b));
      haptic.success();
      playSound('hint');
      matchedCount.current += 1;
      if (matchedCount.current >= PAIRS) {
        useProgressStore.getState().addHints(REWARD_HINTS);
        useProgressStore.getState().addFlips(REWARD_FLIPS);
        useProgressStore.getState().markDailyWon();
        playSound('win');
        haptic.success();
        setPhase('won');
        return;
      }
      lockRef.current = false;
      return;
    }

    // Yanlış eşleşme (boş kart da buna dahil): bir can gider.
    livesRef.current -= 1;
    setLives(livesRef.current);
    haptic.heavy();
    playSound('bump');
    await sleep(MISMATCH_MS);
    if (!alive.current) return;
    setFace([a, b], false);
    if (livesRef.current <= 0) {
      playSound('fail');
      haptic.error();
      setPhase('lost');
      return;
    }
    lockRef.current = false;
  };

  /** Ödüllü reklamı gösterir; izlenirse then çalışır, reklam hazır değilse uyarı çıkar. */
  const watchAd = (then: () => void) => {
    const shown = showRewarded(() => {
      playSound('lifeGain');
      haptic.success();
      then();
    });
    setAdError(!shown);
  };

  const goMenu = () => router.replace('/');

  const showBoard = phase !== 'intro' && phase !== 'done';
  const status =
    phase === 'show'
      ? t('daily.memorize', { n: countdown })
      : phase === 'shuffle'
        ? t('daily.shuffling')
        : phase === 'play'
          ? t('daily.findPairs')
          : '';
  const rewardItems = t('daily.rewardItems', { hints: REWARD_HINTS, flips: REWARD_FLIPS });
  const rewardLine = t('daily.reward', { items: rewardItems });
  const adErrorText = adError ? `\n${t('common.adNotReadyLong')}` : '';

  return (
    <View style={s.root}>
      <Water />
      <SafeAreaView style={s.safe}>
        <View style={s.top}>
          <Pressable
            onPress={() => {
              playSound('click');
              haptic.select();
              goMenu();
            }}
            hitSlop={12}
          >
            <Text style={[s.backText, s.shadowText]}>{t('common.menuBack')}</Text>
          </Pressable>
          <Text style={[s.title, s.shadowText]}>{t('daily.title')}</Text>
          {showBoard ? <Hearts lives={lives} max={LIVES} /> : <View style={{ width: 60 }} />}
        </View>

        <View style={s.boardWrap}>
          {status ? <Text style={[s.status, s.shadowText]}>{status}</Text> : null}
          {showBoard ? (
            <View style={{ width: boardPx, height: boardPx }}>
              {deck.map((kind, id) => (
                <Card
                  key={id}
                  size={size}
                  kind={kind}
                  faceUp={faceUp[id]}
                  matched={matched[id]}
                  raised={moving.includes(id)}
                  pos={pos[id]}
                  lift={lift[id]}
                  onPress={() => void onCardPress(id)}
                />
              ))}
            </View>
          ) : null}
        </View>

        {phase === 'intro' && !freeUsed && (
          <InfoCard
            icon="🧠"
            title={t('daily.title')}
            sub={`${t('daily.introSub', { pairs: PAIRS, lives: LIVES })}\n${rewardLine}`}
          >
            <Btn variant="primary" label={t('daily.start')} onPress={() => void start()} />
            <Btn label={t('common.mainMenu')} onPress={goMenu} />
          </InfoCard>
        )}

        {phase === 'intro' && freeUsed && (
          <InfoCard
            icon="🔁"
            title={t('daily.retryTitle')}
            sub={`${t('daily.retrySub')}\n${rewardLine}${adErrorText}`}
          >
            <Btn variant="primary" label={t('daily.watchRestart')} onPress={() => watchAd(() => void start())} />
            <Btn label={t('common.mainMenu')} onPress={goMenu} />
          </InfoCard>
        )}

        {phase === 'done' && (
          <InfoCard icon="🌙" title={t('daily.doneTitle')} sub={t('daily.doneSub')}>
            <Btn variant="primary" label={t('common.mainMenu')} onPress={goMenu} />
          </InfoCard>
        )}

        {phase === 'won' && (
          <InfoCard
            icon="🎉"
            title={t('daily.wonTitle')}
            sub={`${t('daily.wonSub')}\n${rewardItems}`}
          >
            <Btn variant="primary" label={t('common.mainMenu')} onPress={goMenu} />
          </InfoCard>
        )}

        {phase === 'lost' && (
          <InfoCard
            icon="💔"
            title={t('daily.lostTitle')}
            sub={`${t('daily.lostSub')}${adErrorText}`}
          >
            <Btn variant="primary" label={t('daily.watchRestart')} onPress={() => watchAd(onRetry)} />
            <Btn label={t('common.mainMenu')} onPress={goMenu} />
          </InfoCard>
        )}
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#2BC4E6' },
  safe: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  shadowText: {
    textShadowColor: 'rgba(0,40,70,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  backText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  // zIndex: 0 ile kartların katmanı bu kutuya hapsolur, üstteki kartları aşamaz.
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, zIndex: 0 },
  status: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },

  cardWrap: { position: 'absolute', left: 0, top: 0 },
  card: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderBottomWidth: 6,
    overflow: 'hidden',
  },
  cardDown: { backgroundColor: '#14618F', borderColor: '#5FB4E0', borderBottomColor: '#0A3A5C' },
  cardUp: { backgroundColor: '#FFF7E6', borderColor: '#FFD36B', borderBottomColor: '#C9A04A' },
  cardBlank: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: 'rgba(255,255,255,0.5)',
    borderBottomColor: 'rgba(255,255,255,0.35)',
    borderStyle: 'dashed',
  },
  cardMatched: { borderColor: '#5BE37A', borderBottomColor: '#2E9E4A' },
  back: { opacity: 0.85 },

  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,25,45,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    // Kartların (zIndex 1-5) her zaman üstünde dursun.
    zIndex: 100,
    elevation: 100,
  },
  infoCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: 'rgba(11,60,93,0.95)',
    borderRadius: 26,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    borderBottomWidth: 5,
    borderBottomColor: '#06263D',
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    shadowColor: '#001A2E',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 12,
  },
  infoIcon: { fontSize: 44, marginBottom: 4 },
  infoTitle: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: 0.5 },
  infoSub: {
    color: '#FFE9C7',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 20,
    textAlign: 'center',
    lineHeight: 21,
  },
  actions: { width: '100%', gap: 12 },
  obtn: {
    width: '100%',
    borderRadius: 18,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 2.5,
    borderBottomWidth: 6,
    overflow: 'hidden',
  },
  obtnPrimary: { backgroundColor: '#FF9F1C', borderColor: '#FFD36B', borderBottomColor: '#B35F00' },
  obtnSecondary: { backgroundColor: '#14618F', borderColor: '#5FB4E0', borderBottomColor: '#0A3A5C' },
  obtnPressed: { transform: [{ translateY: 3 }], borderBottomWidth: 3, marginBottom: 3 },
  gloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  obtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
    textShadowColor: 'rgba(0,30,60,0.75)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 1,
  },
  obtnTextPrimary: { fontSize: 18 },
});