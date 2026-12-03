import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';

// Kodla çizilen minimal oyuncak gemi (üstten görünüm, burnu sağa bakar).
const W = 64;
const H = 28;
const BOX_H = H + 8;

// Geminin dolaşacağı alan (ekran oranı). Başlık ile butonlar arasındaki boş su.
const AREA = { x0: 0.1, x1: 0.9, y0: 0.26, y1: 0.62 };
// Liman (sağ üstteki iskelenin ucu). Gemi ara sıra buraya yanaşır.
const HARBOR = { x: 0.84, y: 0.22 };
const HARBOR_CHANCE = 0.3; // her yeni parçada limana gitme olasılığı

const SPEED = 70; // px/sn
const HARBOR_PAUSE = 700; // ms
const DS = 14; // örnekleme aralığı (px)

type Pt = { x: number; y: number };
// Geminin bir rotanın sonundaki durumu; sonraki rota buradan kesintisiz devam eder.
type Pose = { x: number; y: number; heading: number; flip: boolean; afterHarbor: boolean };
type Route = {
  p: Animated.Value;
  t: number[];
  x: number[];
  y: number[];
  rot: string[];
  sx: number[];
  duration: number;
  end: Pose;
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

// Dönüş yarıçapı (px): büyük = geniş, yumuşak dönüş. Limandan ayrılırken gemi biraz daha dar döner.
const R_NORMAL = 85;
const R_TIGHT = 60;

// Hedef, geminin iki dönüş çemberinden birinin içindeyse gemi ona doğrudan dönemez (etrafında döner).
function inTurnCircle(from: Pt, heading: number, wp: Pt, radius: number, margin = 0.98): boolean {
  const dx = wp.x - from.x;
  const dy = wp.y - from.y;
  const c = Math.cos(rad(heading));
  const s = Math.sin(rad(heading));
  const lx = dx * c + dy * s; // ileri
  const ly = -dx * s + dy * c; // yan
  const lim = radius * margin;
  return Math.hypot(lx, ly - radius) < lim || Math.hypot(lx, ly + radius) < lim;
}

// Alan içinde, mevcut yöne göre ileride rastgele bir sonraki nokta (hafif dönüşler).
function pickNext(prev: Pt, heading: number, width: number, height: number): Pt {
  const minX = AREA.x0 * width;
  const maxX = AREA.x1 * width;
  const minY = AREA.y0 * height;
  const maxY = AREA.y1 * height;
  for (let i = 0; i < 24; i++) {
    const spread = Math.min(25 + i * 3, 80);
    const a = rad(heading + rand(-spread, spread));
    const d = rand(240, 380);
    const c = { x: prev.x + Math.cos(a) * d, y: prev.y + Math.sin(a) * d };
    if (c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY && !inTurnCircle(prev, heading, c, R_NORMAL, 1.3)) return c;
  }
  // Sıkıştıysa alanın ortasına doğru (gemi zaten dönüş hızıyla sınırlı döner).
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return { x: cx, y: cy };
}

function buildRoute(width: number, height: number, start: Pose): Route {
  const hx = width * HARBOR.x;
  const hy = height * HARBOR.y;

  // 1) Gemi gibi sür: her adımda hedefe doğru en fazla dönüş hızı kadar döner (keskin dönüş yok).
  const px: number[] = [start.x];
  const py: number[] = [start.y];
  const ang: number[] = [start.heading];
  let x = start.x;
  let y = start.y;
  let hd = start.heading;
  // confine=true: gemi alanın üst sınırını (liman hattı) geçmesin. Limana yanaşma/ayrılma rotalarında false.
  const topWall = AREA.y0 * height;
  const goTo = (wp: Pt, radius: number, arrive: number, confine = true) => {
    const maxTurn = deg(DS / radius);
    const h0 = hd;
    for (let g = 0; g < 120 && Math.hypot(wp.x - x, wp.y - y) > arrive; g++) {
      if (Math.abs(hd - h0) > 360) break; // etrafında dönüp duruyorsa vazgeç
      // Hedef dönüş çemberinin içindeyse düz git, çemberden çıkınca dön (gemi gibi geniş yay çizer).
      // Sağ kenara yaklaşırken (liman tarafı) ekrandan taşmasın: içeri doğru dön.
      const edge = x > width - 40 && Math.cos(rad(hd)) > 0;
      // Üst duvar: yukarı bakarken sınıra yaklaşıyorsa erkenden aşağı doğru dön (liman üstünde gezmesin).
      const wall = confine && y < topWall + 80 && Math.sin(rad(hd)) < 0;
      if (wall || edge || !inTurnCircle({ x, y }, hd, wp, radius)) {
        const want = wall
          ? deg(Math.atan2(100, Math.cos(rad(hd)) * 100))
          : edge
            ? deg(Math.atan2(wp.y - y, width * 0.5 - x))
            : deg(Math.atan2(wp.y - y, wp.x - x));
        hd += Math.max(-maxTurn, Math.min(maxTurn, wrap180(want - hd)));
      }
      x += Math.cos(rad(hd)) * DS;
      y += Math.sin(rad(hd)) * DS;
      px.push(x);
      py.push(y);
      ang.push(hd);
    }
  };

  // Limandan ayrılıyorsa önce sola ya da sağa dön.
  if (start.afterHarbor) {
    goTo(Math.random() < 0.5 ? { x: hx - 130, y: hy + 90 } : { x: hx - 80, y: hy + 130 }, R_TIGHT, 25, false); // sola, ekran içine dön
  }

  const goHarbor = !start.afterHarbor && Math.random() < HARBOR_CHANCE;
  const count = goHarbor ? 1 : 3 + (Math.random() < 0.5 ? 1 : 0);
  for (let i = 0; i < count; i++) goTo(pickNext({ x, y }, hd, width, height), R_NORMAL, 28);

  if (goHarbor) {
    goTo({ x: rand(width * 0.25, width * 0.5), y: rand(height * 0.42, height * 0.55) }, R_NORMAL, 30);
    goTo({ x: hx + rand(-20, 20), y: hy + height * 0.2 }, R_NORMAL, 24, false); // limana alttan, uzun düz yaklaş
    goTo({ x: hx, y: hy }, R_NORMAL, 16, false);
  }

  // En az iki örnek olsun.
  if (px.length < 2) {
    px.push(x + Math.cos(rad(hd)) * DS);
    py.push(y + Math.sin(rad(hd)) * DS);
    ang.push(hd);
  }
  const n = px.length;
  const sd = px.map((_, i) => i * DS);
  const L = sd[n - 1];

  // 4) Sola giderken ters çevir (gemi baş aşağı kalmasın). Histerezis: dikey seyirde titremez.
  const rot: number[] = [];
  const sx: number[] = [];
  let flip = start.flip;
  for (let i = 0; i < n; i++) {
    const nrm = ((((ang[i] + 180) % 360) + 360) % 360) - 180;
    const abs = Math.abs(nrm);
    if (!flip && abs > 115) flip = true;
    else if (flip && abs < 65) flip = false;
    sx.push(flip ? -1 : 1);
    rot.push(flip ? (nrm > 0 ? nrm - 180 : nrm + 180) : nrm);
  }

  // 5) Zaman: her parçada hız biraz değişir; limana yaklaşırken yavaşlar ve orada bekler.
  const speedBase = SPEED * rand(0.9, 1.15);
  const T: number[] = [];
  const X: number[] = [];
  const Y: number[] = [];
  const R: string[] = [];
  const S: number[] = [];
  let t = 0;
  const push = (i: number) => {
    T.push(t);
    X.push(px[i] - W / 2);
    Y.push(py[i] - BOX_H / 2);
    R.push(`${rot[i].toFixed(1)}deg`);
    S.push(sx[i]);
  };
  for (let i = 0; i < n; i++) {
    push(i);
    if (i < n - 1) {
      const slow = goHarbor ? 0.45 + 0.55 * Math.min(1, (L - sd[i]) / 220) : 1;
      t += ((sd[i + 1] - sd[i]) / (speedBase * slow)) * 1000;
    }
  }
  if (goHarbor) {
    t += HARBOR_PAUSE;
    push(n - 1);
  }
  const duration = T[T.length - 1] || 1;

  return {
    p: new Animated.Value(0),
    t: T.map((v) => v / duration),
    x: X,
    y: Y,
    rot: R,
    sx: S,
    duration,
    end: { x: px[n - 1], y: py[n - 1], heading: ang[n - 1], flip, afterHarbor: goHarbor },
  };
}

// Menü suyunda alan içinde sürekli rastgele dolaşan, ara sıra limana yanaşıp dönen gemi.
export function SwimmingShip() {
  const { width, height } = useWindowDimensions();
  const bob = useRef(new Animated.Value(0)).current;
  const [route, setRoute] = useState<Route>(() =>
    // Soldan, ekranın dışından içeri girerek başlar.
    buildRoute(width, height, { x: -70, y: height * 0.42, heading: 0, flip: false, afterHarbor: false }),
  );

  // Sallanma (sürekli).
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob]);

  // Rota bitince, kaldığı yerden ve yönden yeni rastgele rota başlar (sıfırlanma yok).
  useEffect(() => {
    const anim = Animated.timing(route.p, {
      toValue: 1,
      duration: route.duration,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) setRoute(buildRoute(width, height, route.end));
    });
    return () => anim.stop();
  }, [route, width, height]);

  const m = useMemo(
    () => ({
      tx: route.p.interpolate({ inputRange: route.t, outputRange: route.x }),
      ty: route.p.interpolate({ inputRange: route.t, outputRange: route.y }),
      rotate: route.p.interpolate({ inputRange: route.t, outputRange: route.rot }),
      scaleX: route.p.interpolate({ inputRange: route.t, outputRange: route.sx }),
    }),
    [route],
  );

  const tilt = bob.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        s.wrap,
        // Sıra önemli: önce yansıt (scaleX), sonra döndür, sonra konumla.
        { transform: [{ translateX: m.tx }, { translateY: m.ty }, { rotate: m.rotate }, { scaleX: m.scaleX }] },
      ]}
    >
      <Animated.View style={{ transform: [{ rotate: tilt }] }}>
        <ShipShape />
      </Animated.View>
    </Animated.View>
  );
}

// Üstten görünüm, burnu sağda: köpük izi, kenar şeridi, tahta güverte, mal sandıkları, kaptan köşkü, bacası.
function ShipShape() {
  return (
    <View style={s.boat}>
      {/* Kıçtan uzayan köpük izi */}
      <View style={[s.wake, { left: -12, width: 14, height: 14, opacity: 0.5 }]} />
      <View style={[s.wake, { left: -24, width: 10, height: 10, opacity: 0.35 }]} />
      <View style={[s.wake, { left: -33, width: 7, height: 7, opacity: 0.22 }]} />
      <View style={s.halo} />
      <View style={s.shadow} />
      <View style={s.hull}>
        <View style={s.deck}>
          {/* tahta güverte çizgileri */}
          <View style={[s.plank, { top: DECK_H / 3 }]} />
          <View style={[s.plank, { top: (DECK_H * 2) / 3 }]} />
          {/* kıçta mal sandıkları */}
          <View style={[s.crate, { top: 3 }]} />
          <View style={[s.crate, { top: DECK_H - 3 - 7 }]} />
          {/* kaptan köşkü + cam + baca */}
          <View style={s.cabin}>
            <View style={s.window} />
          </View>
          <View style={s.funnelOuter}>
            <View style={s.funnelInner} />
          </View>
          {/* burunda can simidi */}
          <View style={s.buoy} />
        </View>
        {/* gövdede parlak yansıma */}
        <View style={s.gloss} />
      </View>
    </View>
  );
}

const DECK_H = H - 6;

const s = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, width: W, height: BOX_H, alignItems: 'center', justifyContent: 'center' },
  boat: { width: W, height: H },
  wake: { position: 'absolute', top: H / 2 - 7, borderRadius: 7, backgroundColor: '#FFFFFF' },
  // Geminin çevresinde köpük hâlesi.
  halo: {
    position: 'absolute',
    left: -5,
    top: -4,
    width: W + 10,
    height: H + 8,
    borderRadius: (H + 8) / 2,
    backgroundColor: 'rgba(255,255,255,0.32)',
  },
  shadow: {
    position: 'absolute',
    left: 2,
    top: 5,
    width: W,
    height: H,
    borderRadius: H / 2,
    backgroundColor: 'rgba(0,40,70,0.25)',
  },
  hull: {
    width: W,
    height: H,
    padding: 3,
    backgroundColor: '#F0562A',
    borderWidth: 1.5,
    borderColor: '#B8381A',
    borderTopLeftRadius: 8,
    borderBottomLeftRadius: 8,
    borderTopRightRadius: H / 2,
    borderBottomRightRadius: H / 2,
    overflow: 'hidden',
  },
  // Beyaz küpeşte şeridi + tahta güverte.
  deck: {
    flex: 1,
    backgroundColor: '#F3D9A4',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    borderTopLeftRadius: 5,
    borderBottomLeftRadius: 5,
    borderTopRightRadius: DECK_H / 2,
    borderBottomRightRadius: DECK_H / 2,
  },
  plank: { position: 'absolute', left: 2, right: 8, height: 1, backgroundColor: 'rgba(140,90,30,0.28)' },
  crate: {
    position: 'absolute',
    left: 4,
    width: 8,
    height: 7,
    borderRadius: 2,
    backgroundColor: '#B07A3B',
    borderWidth: 1,
    borderColor: '#7A4F1F',
  },
  cabin: {
    position: 'absolute',
    left: 17,
    top: (DECK_H - 3 - 14) / 2,
    width: 22,
    height: 14,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C9D6E2',
  },
  window: {
    position: 'absolute',
    right: 1.5,
    top: 2.5,
    width: 3,
    height: 7,
    borderRadius: 1.5,
    backgroundColor: '#1D8FE1',
  },
  funnelOuter: {
    position: 'absolute',
    left: 21,
    top: (DECK_H - 3 - 11) / 2,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#1D8FE1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  funnelInner: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#0B3C5D' },
  buoy: {
    position: 'absolute',
    left: 43,
    top: (DECK_H - 3 - 7) / 2,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#E63946',
  },
  gloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '35%',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
});