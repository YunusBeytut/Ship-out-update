import { memo, useEffect, useState } from 'react';
import { Animated, AppState, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { bodyCells, DIR_VEC } from '@/game/rules';
import type { Ship } from '@/game/types';
import { ARROWS, colors } from '@/constants/theme';
import { SHIP_SPRITES, spriteViewFor } from '@/constants/ships';
import { slideBackMs, slideForwardMs } from './slide';

/** Sprite'ın burnu yönü gösterir; yardımcı ok istenirse true yap. */
const SHOW_ARROW = false;

/**
 * YÖN İPUÇLARI (burun tarafı sivri köpük çizgisi + burna doğru süzülme).
 * Testlerde A/B yapmak için tek yerden aç/kapat. İleride ayarlara bağlanacaksa bu sabiti
 * bir store değerine çevirmen yeterli (aşağıda `DIR_CUES` sadece bir yerde okunuyor).
 */
const DIR_CUES = true;

/** Süzülme: gemi, burnuna doğru bu kadar (hücre oranı) ileri-geri kayar. 0.06 ≈ 2 px. */
const DRIFT_AMOUNT = 0.06;
/** İleri yavaş, geri hızlı: hareketin asimetrisi "burun nerede" bilgisini verir. */
const DRIFT_FORWARD_MS = 1500;
const DRIFT_BACK_MS = 900;

/**
 * Çevreleyen köpük çizgisinin burun tarafı ne kadar sivri olsun.
 * 0 = yuvarlak/küt, 0.6 = hafif sivri (varsayılan), 1 = 90° keskin uç.
 */
const TIP_SHARPNESS = 0.6;

/**
 * Yukarı/aşağı sprite'ları bazı gemilerde (feribot, römorkör, denizaltı) sağa bakana göre
 * daha tombul çizildi. Kalınlık hücreye sığmazsa önce en fazla bu orana kadar sıkıştırılır
 * (0.88 = en fazla %12). Daha fazlası gerekirse resim bozulmadan küçültülür.
 */
const MIN_SQUEEZE = 0.88;

/**
 * Yatay (sağ/sol) sprite'lar dikey olanlara göre ince kalıyordu; kalınlıkları bu oranda büyütülür
 * (hücreye sığdığı kadar). Balıkçı ve tanker zaten dengeli, 1 = dokunma.
 */
const HORIZONTAL_THICKNESS: Record<string, number> = {
  balikci: 1,
  tanker: 1,
};
const HORIZONTAL_THICKNESS_DEFAULT = 1.12;

/** Gölge her zaman ekranda sağ-aşağı düşer. Koyu mavi: gemi suyun İÇİNDE görünür, üstünde değil. */
const SHADOW_COLOR = '#0A3C6E';
const SHADOW_LAYERS = [
  { offset: 0.07, opacity: 0.3 },
  { offset: 0.12, opacity: 0.18 },
];
const SHADOW_DIR = { x: 0.75, y: 1 };

/** Köpük halkası (geminin altında) ve arkasındaki köpük izi. */
const WAKE_FILL = 'rgba(190,245,255,0.22)';
const WAKE_BORDER = 'rgba(255,255,255,0.38)';
/** Sivri köpük çizgisi: parçalar opak renkle çizilir, saydamlık grup olarak verilir (birleşim yerinde çizgi kalmaz). */
const WAKE_FILL_SOLID = '#BEF5FF';
const WAKE_FILL_OPACITY = 0.22;
const WAKE_LINE_SOLID = '#FFFFFF';
const WAKE_LINE_OPACITY = 0.38;
const WAKE_TAIL = [
  { d: 0.18, s: 0.2, o: 0.5 },
  { d: 0.42, s: 0.15, o: 0.35 },
  { d: 0.66, s: 0.1, o: 0.22 },
];

/** Bağlı gemi çiftlerinin renkleri (ship.pair indeksine göre): mor, yeşil, pembe. Rozet numarası da aynı indeksten gelir. */
export const PAIR_COLORS = ['#B65CFF', '#34D27B', '#FF5FA2'];

/** Çevirme modunda gemileri saran nabız halkası. */
const ARMED_RING = '#7CF7FF';

/** Sallanma ve köpük nefesi: tüm gemiler tek zamanlayıcıdan beslenir, suyla aynı ritimde kalır. */
const pulse = new Animated.Value(0);
/** Burna doğru süzülme: yine tek paylaşılan değer, gemi sayısı performansı etkilemez. */
const drift = new Animated.Value(0);
/**
 * Döngüler "bir kez başlat, hep çalışır" değil: ekran kapanıp açılınca (yeni level) ya da uygulama
 * arka plandan dönünce native animasyon durabiliyor ve gemiler donuyordu. Artık ekrandaki ilk gemi
 * açılınca başlar, son gemi kapanınca durur, uygulama öne dönünce yeniden başlar.
 */
let loops: Animated.CompositeAnimation[] = [];
let mountedShips = 0;
let appStateHooked = false;

function stopLoops() {
  loops.forEach((l) => l.stop());
  loops = [];
}

function runLoops() {
  stopLoops();
  pulse.setValue(0);
  drift.setValue(0);
  loops.push(
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    ),
  );
  if (DIR_CUES) {
    loops.push(
      Animated.loop(
        Animated.sequence([
          Animated.timing(drift, {
            toValue: 1,
            duration: DRIFT_FORWARD_MS,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(drift, {
            toValue: 0,
            duration: DRIFT_BACK_MS,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      ),
    );
  }
  loops.forEach((l) => l.start());
}

function shipMounted() {
  mountedShips++;
  if (!appStateHooked) {
    appStateHooked = true;
    AppState.addEventListener('change', (s) => {
      if (s === 'active' && mountedShips > 0) runLoops();
    });
  }
  if (mountedShips === 1) runLoops();
}

function shipUnmounted() {
  mountedShips = Math.max(0, mountedShips - 1);
  if (mountedShips === 0) stopLoops();
}

/** Sivri uç dönüşü: köşe sağ-üstte başlar, 45° ile sağı gösterir. */
const TIP_ROT = { E: '45deg', S: '135deg', W: '225deg', N: '315deg' } as const;

/** Köpük çizgisi gövdesi: burun tarafı açık (sivri uç oraya eklenir), kıç tarafı yuvarlak. */
function capsuleBodyShape(dir: 'E' | 'W' | 'N' | 'S', r: number) {
  switch (dir) {
    case 'E':
      return { borderRightWidth: 0, borderTopLeftRadius: r, borderBottomLeftRadius: r };
    case 'W':
      return { borderLeftWidth: 0, borderTopRightRadius: r, borderBottomRightRadius: r };
    case 'S':
      return { borderBottomWidth: 0, borderTopLeftRadius: r, borderTopRightRadius: r };
    case 'N':
      return { borderTopWidth: 0, borderBottomLeftRadius: r, borderBottomRightRadius: r };
  }
}

/** Sadece köşe yarıçapları (dolgu parçası için, kenarlıksız). */
function capsuleRadii(dir: 'E' | 'W' | 'N' | 'S', r: number) {
  switch (dir) {
    case 'E':
      return { borderTopLeftRadius: r, borderBottomLeftRadius: r };
    case 'W':
      return { borderTopRightRadius: r, borderBottomRightRadius: r };
    case 'S':
      return { borderTopLeftRadius: r, borderTopRightRadius: r };
    case 'N':
      return { borderBottomLeftRadius: r, borderBottomRightRadius: r };
  }
}

/**
 * Geminin gidiş (exit) ve çarpma (bump) hareketi. Gölge ve gemi katmanı AYNI değerleri kullanır,
 * hareketi sadece gemi katmanı başlatır: iki katman ayrı animasyon çalıştırınca yavaş cihazda
 * başlangıçları arasında fark oluşuyor ve gölge gemiden önce gidiyordu.
 */
export type ShipMotion = { exit: Animated.Value; bump: Animated.Value };

type Props = {
  /** 'shadow': köpük + gölge (tüm gemilerin altında); 'hull': gemi + dokunma. */
  layer: 'shadow' | 'hull';
  /** İki katmanın paylaştığı hareket değerleri (Board verir). Verilmezse bileşen kendi değerlerini kullanır. */
  motion?: ShipMotion;
  ship: Ship;
  cell: number;
  boardSize: number;
  exited: boolean;
  /** Bu gemi kapalı yola dokunulduğunda artan sayaç, yoksa 0. */
  blockedN: number;
  /** Kapalı dokunuşta geminin engele kadar ilerleyebileceği boş hücre sayısı. */
  blockedCells: number;
  /** Bu gemiye çevirme denemesi yapıldığında artan sayaç, yoksa 0. */
  flipN: number;
  /** Çevirme başarılıysa true (dönüş animasyonu), reddedildiyse false (sallanma). */
  flipOk: boolean;
  /** Çevirme modu açık: gemi turkuaz halkayla parlar. */
  armed: boolean;
  hinted: boolean;
  /** Kimliği sabit olmalı (memo): gemiye parmak değdiği anda id ile çağrılır. */
  onTap: (id: number) => void;
};

function ShipSpriteImpl({
  layer,
  motion,
  ship,
  cell,
  boardSize,
  exited,
  blockedN,
  blockedCells,
  flipN,
  flipOk,
  armed,
  hinted,
  onTap,
}: Props) {
  const [ownExit] = useState(() => new Animated.Value(0));
  const [ownBump] = useState(() => new Animated.Value(0));
  const exit = motion?.exit ?? ownExit;
  const bump = motion?.bump ?? ownBump;
  const [spin] = useState(() => new Animated.Value(0));
  const [burst] = useState(() => new Animated.Value(1));
  const [wob] = useState(() => new Animated.Value(0));

  useEffect(() => {
    shipMounted();
    return shipUnmounted;
  }, []);

  const { dx, dy } = DIR_VEC[ship.dir];
  const sign = dx + dy; // E,S = +1; W,N = -1
  const horizontal = dx !== 0;
  const cells = bodyCells(ship);
  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  const w = (horizontal ? ship.len : 1) * cell;
  const h = (horizontal ? 1 : ship.len) * cell;
  const pad = Math.max(3, cell * 0.08);

  // Yöne göre sprite: E = right, W = right (yatay çevrilmiş), N = up, S = down.
  const sprites = SHIP_SPRITES[ship.kind];
  const { view, flip } = spriteViewFor(ship.dir);
  const sprite = sprites[view];

  // Boyut: uzunluk (L) sağa bakan sprite'ın oranından hesaplanır, böylece gemi dört yönde
  // aynı uzunlukta kalır. Kalınlık (T) o yönün kendi oranından gelir.
  const maxL = ship.len * cell - pad * 2;
  const maxT = cell - pad * 2;
  let L = Math.min(maxL, maxT * sprites.right.ratio);
  let T = L / sprite.ratio;
  if (horizontal) {
    // Yatay sprite'lar ince kalıyordu: kalınlığı hücreye sığdığı kadar büyüt.
    T = Math.min(maxT, T * (HORIZONTAL_THICKNESS[ship.kind] ?? HORIZONTAL_THICKNESS_DEFAULT));
  }
  if (T > maxT) {
    if (T * MIN_SQUEEZE <= maxT) {
      T = maxT; // hafif sıkıştır
    } else {
      const k = maxT / (T * MIN_SQUEEZE); // sıkıştırma sınırında, kalanı küçült
      L *= k;
      T = maxT;
    }
  }
  const imgW = horizontal ? L : T;
  const imgH = horizontal ? T : L;
  // Resim kutunun ortasına konur.
  const imgLeft = (w - imgW) / 2;
  const imgTop = (h - imgH) / 2;
  const flipTransform = flip ? [{ scaleX: -1 }] : [];

  useEffect(() => {
    if (layer !== 'hull') return; // hareketi sadece gemi katmanı sürer, gölge aynı değeri okur
    if (exited) {
      Animated.timing(exit, {
        toValue: 1,
        duration: 480,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start();
    } else {
      exit.setValue(0);
    }
  }, [exited, exit, layer]);

  useEffect(() => {
    if (layer !== 'hull' || !blockedN) return;
    bump.stopAnimation();
    bump.setValue(0);
    if (blockedCells <= 0) {
      // Hemen önü kapalı: yerinde küçük sarsıntı.
      Animated.sequence([
        Animated.timing(bump, { toValue: 0.18, duration: 70, useNativeDriver: true }),
        Animated.timing(bump, { toValue: 0, duration: 90, useNativeDriver: true }),
        Animated.timing(bump, { toValue: 0.09, duration: 60, useNativeDriver: true }),
        Animated.timing(bump, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
      return;
    }
    // Gidebildiği kadar ilerler, engele çarpar, hafif geri tepip yerine döner.
    const reach = blockedCells;
    Animated.sequence([
      Animated.timing(bump, {
        toValue: reach,
        duration: slideForwardMs(reach),
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(bump, { toValue: reach - 0.12, duration: 70, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(bump, { toValue: reach, duration: 50, useNativeDriver: true }),
      Animated.timing(bump, {
        toValue: 0,
        duration: slideBackMs(reach),
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [blockedN, blockedCells, bump, layer]);

  // Çevirme: yön anında değişir, ama gemi 180° dönmüş halde başlayıp yaylanarak yerine oturur
  // (yeni sprite 180° döndürülünce eski yöne benzer, yani gerçekten "dönüyormuş" gibi görünür).
  // Aynı anda hafifçe büyür ve etrafında bir halka yayılır. Reddedilirse sağa sola sallanır.
  useEffect(() => {
    if (!flipN) return;
    if (flipOk) {
      spin.stopAnimation();
      spin.setValue(1);
      burst.stopAnimation();
      burst.setValue(0);
      Animated.parallel([
        Animated.timing(spin, {
          toValue: 0,
          duration: 440,
          easing: Easing.out(Easing.back(1.3)),
          useNativeDriver: true,
        }),
        Animated.timing(burst, { toValue: 1, duration: 520, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start();
    } else {
      wob.stopAnimation();
      wob.setValue(0);
      Animated.sequence([
        Animated.timing(wob, { toValue: 1, duration: 60, useNativeDriver: true }),
        Animated.timing(wob, { toValue: -1, duration: 100, useNativeDriver: true }),
        Animated.timing(wob, { toValue: 0.6, duration: 80, useNativeDriver: true }),
        Animated.timing(wob, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
    }
  }, [flipN, flipOk, spin, burst, wob]);

  const distance = (boardSize + ship.len) * cell;
  const baseAxis = Animated.add(
    exit.interpolate({ inputRange: [0, 1], outputRange: [0, distance * sign] }),
    Animated.multiply(bump, cell * sign),
  );
  // Burna doğru süzülme: gölge ve gemi aynı kapsayıcıda olduğu için birlikte kayar.
  const axis = DIR_CUES
    ? Animated.add(
        baseAxis,
        drift.interpolate({
          inputRange: [0, 1],
          outputRange: [-cell * DRIFT_AMOUNT * sign, cell * DRIFT_AMOUNT * sign],
        }),
      )
    : baseAxis;
  const opacity = exit.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] });

  // Sallanma: gemilerin yarısı ters fazda, hepsi aynı anda aynı yöne gitmesin.
  const phase = ship.id % 2 ? 1 : -1;
  const bobY = pulse.interpolate({ inputRange: [0, 1], outputRange: [-cell * 0.02 * phase, cell * 0.02 * phase] });
  const bobRot = pulse.interpolate({ inputRange: [0, 1], outputRange: [`${-1.2 * phase}deg`, `${1.2 * phase}deg`] });
  const wakeScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const spinRot = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const spinScale = spin.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.2, 1] });
  const wobRot = wob.interpolate({ inputRange: [-1, 1], outputRange: ['-9deg', '9deg'] });
  const burstScale = burst.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1.55] });
  const burstOpacity = burst.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.85, 0] });
  const armedOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const pairColor = ship.pair !== undefined ? PAIR_COLORS[ship.pair % PAIR_COLORS.length] : null;
  const badge = cell * 0.52;

  // Köpük halkası: geminin etrafında, hafif nefes alır.
  const wakeW = imgW + pad * 1.4;
  const wakeH = imgH + pad * 1.4;
  const behind = -sign; // +1: izin x/y'nin artan tarafında olduğu anlamına gelir

  // Sivri köpük çizgisi geometrisi. "Eksen" = geminin gidiş ekseni; konumlar kıçtan başlayarak ölçülür.
  const capLen = horizontal ? wakeW : wakeH; // eski halkanın eksen boyu
  const capThk = horizontal ? wakeH : wakeW; // eski halkanın eni
  const tipProt = (capThk / 2) * TIP_SHARPNESS; // sivri ucun uzunluğu
  const bodyLen = capLen - tipProt * 0.5; // gövde: uç eklenince toplam boy sadece biraz uzar
  const alongPos = (aStart: number, aLen: number) => (sign > 0 ? aStart : capLen - aStart - aLen);
  const bodyPos = alongPos(0, bodyLen);
  const tipPos = alongPos(bodyLen, tipProt);
  const sq = capThk / Math.SQRT2; // döndürülünce köşegeni halka eni kadar olan kare

  // Sivri uç halka kutusunun dışına taşar; saydamlık grubu kutuyu keser, bu yüzden grup marjla büyütülür.
  const capMargin = Math.ceil(tipProt + 4);
  // Dolgu gövdesi burna doğru 1 px taşar: opak parçalar grup içinde üst üste biner, aralarında boşluk kalmaz.
  const fillBodyPos = sign > 0 ? bodyPos : bodyPos - 1;
  const fillBodyLen = bodyLen + 1;
  const noseBody = (line: boolean) => (
    <View
      style={{
        position: 'absolute',
        left: horizontal ? (line ? bodyPos : fillBodyPos) : 0,
        top: horizontal ? 0 : line ? bodyPos : fillBodyPos,
        width: horizontal ? (line ? bodyLen : fillBodyLen) : capThk,
        height: horizontal ? capThk : line ? bodyLen : fillBodyLen,
        ...(line
          ? { borderWidth: 2, borderColor: WAKE_LINE_SOLID, ...capsuleBodyShape(ship.dir, capThk / 2) }
          : { backgroundColor: WAKE_FILL_SOLID, ...capsuleRadii(ship.dir, capThk / 2) }),
      }}
    />
  );
  const noseTip = (line: boolean) => (
    <View
      style={{
        position: 'absolute',
        left: horizontal ? tipPos : 0,
        top: horizontal ? 0 : tipPos,
        width: horizontal ? tipProt : capThk,
        height: horizontal ? capThk : tipProt,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: (horizontal ? (sign > 0 ? 0 : tipProt) : capThk / 2) - sq / 2,
          top: (horizontal ? capThk / 2 : sign > 0 ? 0 : tipProt) - sq / 2,
          width: sq,
          height: sq,
          transform: [horizontal ? { scaleX: TIP_SHARPNESS } : { scaleY: TIP_SHARPNESS }],
        }}
      >
        <View
          style={{
            width: sq,
            height: sq,
            borderTopRightRadius: sq * 0.25,
            transform: [{ rotate: TIP_ROT[ship.dir] }],
            ...(line
              ? { borderTopWidth: 2, borderRightWidth: 2, borderColor: WAKE_LINE_SOLID }
              : { backgroundColor: WAKE_FILL_SOLID }),
          }}
        />
      </View>
    </View>
  );

  return (
    <Animated.View
      pointerEvents={layer === 'shadow' ? 'none' : 'auto'}
      style={{
        position: 'absolute',
        left: minX * cell,
        top: minY * cell,
        width: w,
        height: h,
        opacity,
        transform: horizontal ? [{ translateX: axis }] : [{ translateY: axis }],
      }}
    >
      {layer === 'shadow' ? (
        <>
          {DIR_CUES ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: (w - wakeW) / 2,
                top: (h - wakeH) / 2,
                width: wakeW,
                height: wakeH,
                transform: [{ scale: wakeScale }],
              }}
            >
              {/* Dolgu ve çizgi AYRI gruplarda, parçalar opak çizilir, saydamlık grup olarak uygulanır:
                  gövde ile burun birleşiminde çift saydamlık / ince boşluk çizgisi oluşmaz. */}
              <View
                pointerEvents="none"
                needsOffscreenAlphaCompositing
                style={{ position: 'absolute', left: -capMargin, top: -capMargin, width: wakeW + capMargin * 2, height: wakeH + capMargin * 2, opacity: WAKE_FILL_OPACITY }}
              >
                <View style={{ position: 'absolute', left: capMargin, top: capMargin, width: wakeW, height: wakeH }}>
                  {noseBody(false)}
                  {noseTip(false)}
                </View>
              </View>
              <View
                pointerEvents="none"
                needsOffscreenAlphaCompositing
                style={{ position: 'absolute', left: -capMargin, top: -capMargin, width: wakeW + capMargin * 2, height: wakeH + capMargin * 2, opacity: WAKE_LINE_OPACITY }}
              >
                <View style={{ position: 'absolute', left: capMargin, top: capMargin, width: wakeW, height: wakeH }}>
                  {noseBody(true)}
                  {noseTip(true)}
                </View>
              </View>
            </Animated.View>
          ) : (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: (w - wakeW) / 2,
                top: (h - wakeH) / 2,
                width: wakeW,
                height: wakeH,
                borderRadius: Math.min(wakeW, wakeH) / 2,
                backgroundColor: WAKE_FILL,
                borderWidth: 2,
                borderColor: WAKE_BORDER,
                transform: [{ scale: wakeScale }],
              }}
            />
          )}
          {WAKE_TAIL.map((p, i) => {
            const dist = p.d * cell;
            const size = p.s * cell;
            const cx = horizontal ? (behind > 0 ? imgLeft + imgW + dist : imgLeft - dist) : w / 2;
            const cy = horizontal ? h / 2 : behind > 0 ? imgTop + imgH + dist : imgTop - dist;
            return (
              <View
                key={`tail-${i}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: cx - size / 2,
                  top: cy - size / 2,
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  backgroundColor: '#fff',
                  opacity: p.o,
                }}
              />
            );
          })}
          {SHADOW_LAYERS.map((l, i) => (
            <Image
              key={i}
              source={sprite.source}
              resizeMode="stretch"
              style={{
                position: 'absolute',
                left: imgLeft,
                top: imgTop,
                width: imgW,
                height: imgH,
                tintColor: SHADOW_COLOR,
                opacity: l.opacity,
                // Önce ekran uzayında kaydır, sonra (gerekirse) çevir: gölge hep sağ-aşağı düşer.
                transform: [
                  { translateX: cell * l.offset * SHADOW_DIR.x },
                  { translateY: cell * l.offset * SHADOW_DIR.y },
                  ...flipTransform,
                ],
              }}
            />
          ))}
        </>
      ) : (
        <Pressable
          disabled={exited}
          // Parmak değdiği an tetikle: bırakmayı beklemek her dokunuşa ~100 ms gecikme ekler.
          onPressIn={() => onTap(ship.id)}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        >
          {hinted && (
            <Animated.View
              pointerEvents="none"
              style={[styles.hint, { left: pad / 2, top: pad / 2, right: pad / 2, bottom: pad / 2 }]}
            />
          )}
          {pairColor && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.pairRing,
                {
                  left: pad / 2,
                  top: pad / 2,
                  right: pad / 2,
                  bottom: pad / 2,
                  borderColor: pairColor,
                  backgroundColor: pairColor + '40',
                  opacity: armedOpacity,
                },
              ]}
            />
          )}
          {armed && !hinted && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.armed,
                { left: pad / 2, top: pad / 2, right: pad / 2, bottom: pad / 2, opacity: armedOpacity },
              ]}
            />
          )}
          {/* Çevirme anında geminin etrafında yayılıp sönen halka. */}
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: (w - wakeW) / 2,
              top: (h - wakeH) / 2,
              width: wakeW,
              height: wakeH,
              borderRadius: Math.min(wakeW, wakeH) / 2,
              borderWidth: 3,
              borderColor: '#D5FDFF',
              backgroundColor: 'rgba(160,248,255,0.2)',
              opacity: burstOpacity,
              transform: [{ scale: burstScale }],
            }}
          />
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: imgLeft,
              top: imgTop,
              width: imgW,
              height: imgH,
              transform: [
                { translateY: bobY },
                { rotate: bobRot },
                { rotate: spinRot },
                { scale: spinScale },
                { rotate: wobRot },
              ],
            }}
          >
            <Image
              source={sprite.source}
              resizeMode="stretch"
              style={{ width: imgW, height: imgH, transform: flipTransform }}
            />
          </Animated.View>
          {/* Güvertede aynı renkte ve aynı numaralı rozet: eşini renkten ve sayıdan tanırsın. */}
          {pairColor && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: (w - badge) / 2,
                top: (h - badge) / 2,
                width: badge,
                height: badge,
                borderRadius: badge / 2,
                backgroundColor: pairColor,
                borderWidth: 2,
                borderColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontSize: badge * 0.64,
                  lineHeight: badge * 0.9,
                  fontWeight: '800',
                  color: '#FFFFFF',
                  includeFontPadding: false,
                  textShadowColor: 'rgba(0,0,0,0.45)',
                  textShadowRadius: 2,
                }}
              >
                {ship.pair! + 1}
              </Text>
            </View>
          )}
          {SHOW_ARROW && (
            <Text
              style={[
                styles.arrow,
                {
                  left: (ship.x - minX) * cell,
                  top: (ship.y - minY) * cell,
                  width: cell,
                  height: cell,
                  lineHeight: cell,
                  fontSize: cell * 0.4,
                },
              ]}
            >
              {ARROWS[ship.dir]}
            </Text>
          )}
        </Pressable>
      )}
    </Animated.View>
  );
}

/** Sadece değişen gemi yeniden çizilir: 50+ gemili tahtada dokunma ve animasyon akıcı kalır. */
export const ShipSprite = memo(ShipSpriteImpl);

const styles = StyleSheet.create({
  hint: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: colors.hint,
    borderRadius: 14,
  },
  pairRing: {
    position: 'absolute',
    borderWidth: 3.5,
    borderRadius: 14,
  },
  armed: {
    position: 'absolute',
    borderWidth: 2.5,
    borderColor: ARMED_RING,
    backgroundColor: 'rgba(124,247,255,0.12)',
    borderRadius: 14,
  },
  arrow: { position: 'absolute', textAlign: 'center', color: colors.textDark, fontWeight: '700' },
});