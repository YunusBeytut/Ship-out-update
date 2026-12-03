import { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { EPOCH, MAX_RIPPLES, MAX_WAKES, addMiniRipple, rippleData, wakeData } from './ripples';

/**
 * Suda serbestçe sürüklenen aksesuar (ördekli can simidi vb.). Tek bir cisim vardır; hangi aksesuar
 * seçiliyse onun görseli (source) kullanılır, her aksesuar için ayrı bileşen gerekmez.
 * Gemilerin bıraktığı dalgalar (ripples.ts) cismi savurur. Fizik modeli:
 *  - Eğim kuvveti: simit dalganın yamacından aşağı kayar (kütle + atalet).
 *  - Sürtünme: doğrusal + hız karesiyle artan (kuadratik) su direnci. Yavaşken süzülür, hızlıyken çabuk yavaşlar.
 *  - Yatma (roll): yaylı-sönümlü sistem. Dalga geçince yatar, geri gelirken hafifçe sallanıp oturur.
 *  - Yükselme (heave): yaylı-sönümlü. Dalga tepesine biraz gecikmeyle çıkar, dalga geçince geri iner.
 *  - Kıyı: sert duvar yerine yumuşak yay + hafif sekme.
 *  - Dalga yokken çok hafif akıntı ve sallanma, simit tamamen donmaz.
 *
 * Kullanım: game.tsx'te <Water /> satırının hemen altına <FloatingAccessory key={levelNo} source={...} size={...} />.
 * Görseller arka planı şeffaf PNG olmalı (state/accessories.ts kataloğunda tanımlı).
 *
 * Dalga hesabı Water.tsx'teki shader ile aynı formülleri kullanır. Ayar noktaları aşağıdaki sabitlerdir.
 */
/** Başlangıç yeri: ekran oranı aralığı (0-1). Her seferinde bu kutunun içinde rastgele seçilir. */
const SPAWN_X: [number, number] = [0.12, 0.88];
const SPAWN_Y: [number, number] = [0.58, 0.82];
/** Simidin gezebileceği alan (ekran oranı). Kıyıya/limana ve alt butonlara girmesin diye sınırlı. */
const BOUND_X: [number, number] = [0.07, 0.93];
const BOUND_Y: [number, number] = [0.34, 0.86];
/** Sınıra çarpınca hızının ne kadarı kalır (0 = yapışır, 1 = tam sekme). */
const BOUNCE = 0.35;
/** Sınıra bu kadar dp kala yumuşak yay itmesi başlar (kıyıdan hafifçe geri yüzer). */
const SOFT_EDGE = 36;
/** Yumuşak kenar yayının sertliği. Artır = kenardan daha sert geri itilir. */
const EDGE_SPRING = 14;
/** Varsayılan cisim boyutu (dp). Katalogda aksesuara özel boyut verilebilir. */
const DEFAULT_SIZE = 76;

/** Eğimden gelen kayma kuvveti. Artır = dalga simidi daha çok sallar. */
const SLOPE_FORCE = 4000;
/** Dalganın ilerleme yönündeki net savurma (Stokes sürüklenmesi gibi). Artır = daha uzağa kayar. */
const PUSH_FORCE = 320;
/** Doğrusal su sürtünmesi. Küçült = daha uzun süzülür. */
const DRAG_LINEAR = 0.7;
/** Kuadratik su direnci (hız karesi). Artır = hızlıyken daha çabuk yavaşlar. */
const DRAG_QUAD = 0.0035;
/** En yüksek hız (dp/sn). */
const MAX_SPEED = 280;
/** Dalga yokken çok hafif akıntı (dp/sn²). 0 yaparsan tamamen durur. */
const CURRENT = 4;

/** Yatma: yay sertliği (1/sn²) ve sönüm. Sönüm küçük = daha çok sallanır. */
const ROLL_K = 55;
const ROLL_C = 5;
/** Dalga eğiminin yatma hedefine etkisi ve hızdan gelen eğilme. */
const TILT_GAIN = 40;
const MAX_TILT = 14;
/** Yükselme yayı: sertlik ve sönüm. Dalga tepesine gecikmeli çıkar. */
const HEAVE_K = 38;
const HEAVE_C = 4.5;
/** Dalga yüksekliğinin simit boyutuna etkisi (yükselme hissi). */
const SCALE_GAIN = 0.05;
const MAX_SCALE_DELTA = 0.08;

/** Minik halkalar: bu hızın (dp/sn) altında bırakılmaz. */
const MINI_MIN_SPEED = 22;
/** Halkalar arası süre (sn): yavaşken uzun, hızlıyken kısa (alt sınır MINI_MIN_INTERVAL). */
const MINI_INTERVAL = 0.5;
const MINI_MIN_INTERVAL = 0.22;

// Shader sabitleri (Water.tsx ile aynı olmalı).
const RING_MAX = 230.0;
const RING_TIME = 2.8;
const RING_SOFT = 1.0;
const RIPPLE_K = 0.09;
const CORE_GAIN = 2.5;
const CORE_FREQ = 6.0;
const WAKE_TM = 0.48;
const WAKE_LMAX = 130.0;
const WAKE_GAIN = 1.1;
const WAKE_LIFE = 4.5;
/** İz kollarının simidi yanlara itme gücü (halka savurmasıyla aynı birim). */
const WAKE_PUSH = 1.2;

function clamp(v: number, lo: number, hi: number) {
  'worklet';
  return Math.min(Math.max(v, lo), hi);
}

function smoothstep(e0: number, e1: number, v: number) {
  'worklet';
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Gemi izinin (V) tek noktadaki yüksekliği. Shader'daki wakeEval().x ile aynı.
function wakeH(
  x: number,
  y: number,
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  time: number,
) {
  'worklet';
  const age = time - az;
  const rx = x - ax;
  const ry = y - ay;
  const a = rx * bx + ry * by;
  const b = rx * -by + ry * bx;
  const total = bz;
  const u = clamp(age / WAKE_TM, 0, 1);
  const sNow = total * u * u;
  if (age <= 0 || a < -20 || a > sNow + 10) return 0;
  const ac = clamp(a, 0, total);
  const te = WAKE_TM * Math.sqrt(ac / total);
  const ageE = Math.max(age - te, 0);
  const L = WAKE_LMAX * (1 - Math.exp(-2.2 * ageE));
  const dte = (WAKE_TM * 0.5) / Math.sqrt(Math.max(ac, 6) * total);
  const slope = WAKE_LMAX * 2.2 * Math.exp(-2.2 * ageE) * dte;
  const dperp = (Math.abs(b) - L) / Math.sqrt(1 + slope * slope);
  const w = 9 + 22 * clamp(ageE / 2.5, 0, 1);
  const q = dperp / w;
  const arm = Math.exp(-q * q);
  const ends = smoothstep(-20, 10, a) * (1 - smoothstep(sNow - 30, sNow + 10, a));
  const rise = smoothstep(0, 0.12, age);
  const decay = 1 - smoothstep(1.2, 3.6, age);
  const amp = rise * decay * decay * Math.exp(-ageE * 0.8) * aw * WAKE_GAIN;
  const scallop = 0.75 + 0.25 * Math.sin(a * 0.11 - ageE * 3.0);
  const cw = 16 + 10 * ageE;
  const trough = 0.3 * Math.exp(-(b / cw) * (b / cw));
  return amp * ends * (arm * scallop - trough);
}

// Bir noktadaki toplam dalga: [yükseklik H, eğim Gx, eğim Gy, savurma Px, savurma Py].
// Ördeğin kendi minik halkaları (negatif güç) hesaba katılmaz, yoksa kendi kendini iter.
function sampleWaves(x: number, y: number, time: number, rip: number[], wa: number[], wb: number[]) {
  'worklet';
  let H = 0;
  let Gx = 0;
  let Gy = 0;
  let Px = 0;
  let Py = 0;

  for (let i = 0; i < MAX_RIPPLES; i++) {
    const str = rip[i * 4 + 3];
    if (str <= 0) continue;
    const age = time - rip[i * 4 + 2];
    if (age > 0 && age < RING_TIME + 0.9) {
      const dx = x - rip[i * 4];
      const dy = y - rip[i * 4 + 1];
      const d = Math.sqrt(dx * dx + dy * dy);
      const nx = dx / Math.max(d, 1);
      const ny = dy / Math.max(d, 1);
      const maxR = RING_MAX * (0.5 + 0.5 * str);

      for (let k = 0; k < 3; k++) {
        const a = age - k * 0.28;
        if (a > 0 && a < RING_TIME) {
          const p = a / RING_TIME;
          const r = maxR * (1 - Math.pow(1 - p, 1.6));
          const rise = smoothstep(0, 0.22, p);
          const decay = 1 - smoothstep(0.25, 1.0, p);
          const spread = 1 / Math.sqrt(1 + r / 60);
          const fade = rise * decay * decay * spread * (1 - 0.32 * k) * str * 2.2;
          const width = (26 + (85 - 26) * p) * RING_SOFT;
          const e = (d - r) / width;
          if (Math.abs(e) < 3.2) {
            const env = Math.exp(-e * e);
            const K = RIPPLE_K * (1 - 0.45 * p);
            const ph = (r - d) * K;
            const s = Math.sin(ph);
            H += s * env * fade;
            const gm = fade * env * (-K * Math.cos(ph) - (s * 2 * e) / width);
            Gx += nx * gm;
            Gy += ny * gm;
            // Dalga önünden geçerken simidi ilerleme yönünde iter.
            Px += nx * env * fade;
            Py += ny * env * fade;
          }
        }
      }

      const sigma = 30 + 45 * clamp(age / RING_TIME, 0, 1);
      if (d < sigma * 3) {
        const osc = Math.cos(age * CORE_FREQ) * Math.exp(-age * 1.5) * smoothstep(0, 0.18, age);
        const g = Math.exp(-(d / sigma) * (d / sigma));
        const amp = osc * str * CORE_GAIN;
        H += amp * g;
        const gm = amp * g * ((-2 * d) / (sigma * sigma));
        Gx += nx * gm;
        Gy += ny * gm;
      }
    }
  }

  for (let j = 0; j < MAX_WAKES; j++) {
    const ax = wa[j * 4];
    const ay = wa[j * 4 + 1];
    const az = wa[j * 4 + 2];
    const aw = wa[j * 4 + 3];
    const bx = wb[j * 4];
    const by = wb[j * 4 + 1];
    const bz = wb[j * 4 + 2];
    const wAge = time - az;
    if (wAge > 0 && wAge < WAKE_LIFE) {
      const rx = x - ax;
      const ry = y - ay;
      const pa = rx * bx + ry * by;
      const pb = rx * -by + ry * bx;
      if (Math.abs(pb) < WAKE_LMAX + 70 && pa > -30 && pa < bz + 20) {
        const h0 = wakeH(x, y, ax, ay, az, aw, bx, by, bz, time);
        const hx = wakeH(x + 1.5, y, ax, ay, az, aw, bx, by, bz, time);
        const hy = wakeH(x, y + 1.5, ax, ay, az, aw, bx, by, bz, time);
        H += h0;
        Gx += (hx - h0) / 1.5;
        Gy += (hy - h0) / 1.5;
        // İzin kolları simidi yola dik, yoldan uzağa iter.
        const side = pb >= 0 ? 1 : -1;
        const m = Math.abs(h0) * WAKE_PUSH;
        Px += -by * side * m;
        Py += bx * side * m;
      }
    }
  }

  return [H, Gx, Gy, Px, Py];
}

const rand = (range: [number, number]) => range[0] + Math.random() * (range[1] - range[0]);

type Props = {
  /** Cismin görseli (require ile gelen sayı). */
  source: number;
  /** Cisim boyutu (dp). Verilmezse DEFAULT_SIZE. */
  size?: number;
};

/** Suda serbestçe sürüklenen, gemi dalgalarından savrulan aksesuar. Dokunmayı yutmaz. */
export function FloatingAccessory({ source, size = DEFAULT_SIZE }: Props) {
  const { width, height } = useWindowDimensions();
  // Rastgele başlangıç: bileşen her oluştuğunda bir kez seçilir.
  const [spawn] = useState(() => ({
    x: rand(SPAWN_X),
    y: rand(SPAWN_Y),
    phase: Math.random() * 6.28,
  }));

  const x = useSharedValue(width * spawn.x);
  const y = useSharedValue(height * spawn.y);
  const vx = useSharedValue(0);
  const vy = useSharedValue(0);
  // Yatma açısı ve açısal hızı.
  const rot = useSharedValue(0);
  const rotV = useSharedValue(0);
  // Yükselme (heave) ve hızı.
  const heave = useSharedValue(0);
  const heaveV = useSharedValue(0);
  const bob = useSharedValue(0);
  const lastEmit = useSharedValue(0);
  const bounds = useSharedValue({
    x0: width * BOUND_X[0],
    x1: width * BOUND_X[1],
    y0: height * BOUND_Y[0],
    y1: height * BOUND_Y[1],
  });

  useEffect(() => {
    bounds.value = {
      x0: width * BOUND_X[0],
      x1: width * BOUND_X[1],
      y0: height * BOUND_Y[0],
      y1: height * BOUND_Y[1],
    };
  }, [width, height, bounds]);

  useFrameCallback((info) => {
    const dt = clamp((info.timeSincePreviousFrame ?? 16) / 1000, 0.001, 0.05);
    const time = (Date.now() - EPOCH) / 1000;
    const w = sampleWaves(x.value, y.value, time, rippleData.value, wakeData.value.a, wakeData.value.b);

    const b = bounds.value;

    // --- Kuvvetler ---
    // Dalga: yamaçtan kayma + ilerleme yönünde savurma.
    let fx = -w[1] * SLOPE_FORCE + w[3] * PUSH_FORCE;
    let fy = -w[2] * SLOPE_FORCE + w[4] * PUSH_FORCE;

    // Çok hafif akıntı: dalga yokken bile simit yavaşça süzülür.
    fx += Math.sin(time * 0.23 + spawn.phase) * CURRENT;
    fy += Math.cos(time * 0.31 + spawn.phase * 1.7) * CURRENT * 0.7;

    // Kıyıya yaklaşınca yumuşak yay geri iter (duvara çarpmadan önce yavaşlar).
    const dl = x.value - b.x0;
    const dr = b.x1 - x.value;
    const dtp = y.value - b.y0;
    const dbt = b.y1 - y.value;
    if (dl < SOFT_EDGE) fx += (SOFT_EDGE - dl) * EDGE_SPRING;
    if (dr < SOFT_EDGE) fx -= (SOFT_EDGE - dr) * EDGE_SPRING;
    if (dtp < SOFT_EDGE) fy += (SOFT_EDGE - dtp) * EDGE_SPRING;
    if (dbt < SOFT_EDGE) fy -= (SOFT_EDGE - dbt) * EDGE_SPRING;

    // Su direnci: doğrusal + kuadratik. Hızlı giderken daha çok frenler.
    const sp0 = Math.sqrt(vx.value * vx.value + vy.value * vy.value);
    const drag = DRAG_LINEAR + DRAG_QUAD * sp0;
    fx -= drag * vx.value;
    fy -= drag * vy.value;

    vx.value = clamp(vx.value + fx * dt, -MAX_SPEED, MAX_SPEED);
    vy.value = clamp(vy.value + fy * dt, -MAX_SPEED, MAX_SPEED);

    // Sert sınır: sadece yedek, kenardan hafifçe seker.
    let nx = x.value + vx.value * dt;
    let ny = y.value + vy.value * dt;
    if (nx < b.x0) {
      nx = b.x0;
      vx.value = Math.abs(vx.value) * BOUNCE;
    } else if (nx > b.x1) {
      nx = b.x1;
      vx.value = -Math.abs(vx.value) * BOUNCE;
    }
    if (ny < b.y0) {
      ny = b.y0;
      vy.value = Math.abs(vy.value) * BOUNCE;
    } else if (ny > b.y1) {
      ny = b.y1;
      vy.value = -Math.abs(vy.value) * BOUNCE;
    }
    x.value = nx;
    y.value = ny;

    // Hareket ederken altında minik halka bırakır; hızlandıkça sıklaşır.
    const speed = Math.sqrt(vx.value * vx.value + vy.value * vy.value);
    if (speed > MINI_MIN_SPEED) {
      const gap = Math.max(MINI_MIN_INTERVAL, MINI_INTERVAL - speed * 0.0015);
      if (time - lastEmit.value > gap) {
        lastEmit.value = time;
        runOnJS(addMiniRipple)(nx, ny);
      }
    }

    // --- Yatma: yaylı-sönümlü (underdamped). Hedefe gecikmeyle gider, hafifçe sallanıp oturur. ---
    const tiltTarget =
      clamp(-w[1] * TILT_GAIN + vx.value * 0.02, -MAX_TILT, MAX_TILT) + Math.sin(time * 1.6 + spawn.phase) * 2;
    const rotAcc = ROLL_K * (tiltTarget - rot.value) - ROLL_C * rotV.value;
    rotV.value += rotAcc * dt;
    rot.value = clamp(rot.value + rotV.value * dt, -MAX_TILT * 1.6, MAX_TILT * 1.6);

    // --- Yükselme: dalga tepesine yaylı çıkar, dalga geçince geri iner. ---
    const heaveTarget = clamp(w[0] * SCALE_GAIN, -MAX_SCALE_DELTA, MAX_SCALE_DELTA);
    const heaveAcc = HEAVE_K * (heaveTarget - heave.value) - HEAVE_C * heaveV.value;
    heaveV.value += heaveAcc * dt;
    heave.value = clamp(heave.value + heaveV.value * dt, -MAX_SCALE_DELTA * 1.5, MAX_SCALE_DELTA * 1.5);

    bob.value = Math.sin(time * 1.3 + spawn.phase) * 2.5;
  });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value - size / 2 },
      { translateY: y.value - size / 2 + bob.value },
      { rotate: `${rot.value}deg` },
      { scale: 1 + heave.value },
    ],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.Image
        source={source}
        style={[styles.item, { width: size, height: size }, style]}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  item: { position: 'absolute', left: 0, top: 0 },
});
